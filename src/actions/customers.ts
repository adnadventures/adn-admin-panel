"use server";
import { randomUUID } from "node:crypto";
import { revalidatePath, revalidateTag } from "next/cache";
import { adminDb } from "@/lib/firebase/admin";
import { requireModule, requireModuleEditor } from "@/lib/auth/session";
import { listCustomersPage } from "@/lib/data/customers";
import { buildPrimaryInvoiceSortKey, recomputeCustomerSortKeys } from "@/lib/data/customer-sort-key";
import {
  COL, auditEntry, createMeta, isValidDocId, toSearchName, updateMeta,
} from "@/lib/firestore/helpers";
import { decrypt, encrypt } from "@/lib/security/crypto";
import {
  ID_TYPES, MAX_ID_DOCS, customerInputSchema, normalizeIdNumber, validateIdNumber,
  type CustomerInput,
} from "@/lib/validators/customer";

type Result =
  | { ok: true; id?: string }
  | { ok: false; error: string; duplicate?: boolean };

const MANAGEMENT = ["admin", "manager"] as const;

/* ---------- helpers ---------- */
function baseFields(d: CustomerInput) {
  return {
    name: d.name,
    searchName: toSearchName(d.name),
    phone: d.phone,
    phoneDigits: d.phone.replace(/\D/g, "").slice(-10),
    email: d.email.toLowerCase(),
    country: d.country,
    address: d.address,
    notes: d.notes,
  };
}

function encryptNewDocs(docs: CustomerInput["newIdDocs"]) {
  const out: { id: string; type: string; last4: string; encrypted: string }[] = [];
  for (const d of docs) {
    const number = normalizeIdNumber(d.number);
    const err = validateIdNumber(d.type, number);
    if (err) return { error: `${ID_TYPES[d.type]}: ${err}` };
    out.push({ id: randomUUID(), type: d.type, last4: number.slice(-4), encrypted: encrypt(number) });
  }
  return { docs: out };
}

async function findDuplicate(f: ReturnType<typeof baseFields>, exceptId?: string) {
  const col = adminDb.collection(COL.customers);
  if (f.phoneDigits.length >= 7) {
    const s = await col.where("isDeleted", "==", false).where("phoneDigits", "==", f.phoneDigits).limit(3).get();
    const hit = s.docs.find((d) => d.id !== exceptId);
    if (hit) return `A customer with this phone already exists: ${hit.data().name}`;
  }
  if (f.email) {
    const s = await col.where("isDeleted", "==", false).where("email", "==", f.email).limit(3).get();
    const hit = s.docs.find((d) => d.id !== exceptId);
    if (hit) return `A customer with this email already exists: ${hit.data().name}`;
  }
  return null;
}

/* ---------- list (called by the client for search and load more) ---------- */
export async function fetchCustomers(query: string, cursor?: string | null) {
  await requireModule("customers");
  return listCustomersPage(query, cursor);
}

/* ---------- create ---------- */
export async function createCustomer(input: unknown, force = false): Promise<Result> {
  const user = await requireModuleEditor("customers");

  const parsed = customerInputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };

  const fields = baseFields(parsed.data);
  if (!force) {
    const dup = await findDuplicate(fields);
    if (dup) return { ok: false, error: dup, duplicate: true };
  }

  const enc = encryptNewDocs(parsed.data.newIdDocs);
  if (enc.error) return { ok: false, error: enc.error };

  const ref = adminDb.collection(COL.customers).doc();
  const primaryInvoiceSortKey = buildPrimaryInvoiceSortKey({
    primaryInvoice: null,
    searchName: fields.searchName,
    name: fields.name,
    sourceSno: null,
  });
  const batch = adminDb.batch();
  batch.set(ref, { ...fields, primaryInvoiceSortKey, invoiceNumbers: [], idDocs: enc.docs, ...createMeta(user) });
  batch.set(
    adminDb.collection(COL.auditLogs).doc(),
    auditEntry(user, "customer.create", "customer", ref.id, {
      name: fields.name,
      idDocTypes: enc.docs!.map((d) => d.type),
    }),
  );
  await batch.commit();

  revalidateTag("customers", "max");
  revalidatePath("/customers");
  revalidatePath("/");
  return { ok: true, id: ref.id };
}

/* ---------- update ---------- */
export async function updateCustomer(id: string, input: unknown, force = false): Promise<Result> {
  const user = await requireModuleEditor("customers");

  const parsed = customerInputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };

  const ref = adminDb.collection(COL.customers).doc(id);
  const snap = await ref.get();
  if (!snap.exists || snap.data()?.isDeleted) return { ok: false, error: "Customer not found" };

  const fields = baseFields(parsed.data);
  if (!force) {
    const dup = await findDuplicate(fields, id);
    if (dup) return { ok: false, error: dup, duplicate: true };
  }

  const existing = (snap.data()?.idDocs ?? []) as { id: string }[];
  const kept = existing.filter((d) => parsed.data.keepIdDocIds.includes(d.id));
  if (kept.length + parsed.data.newIdDocs.length > MAX_ID_DOCS) {
    return { ok: false, error: `A customer can have at most ${MAX_ID_DOCS} ID proofs` };
  }

  const enc = encryptNewDocs(parsed.data.newIdDocs);
  if (enc.error) return { ok: false, error: enc.error };

  const batch = adminDb.batch();
  batch.update(ref, { ...fields, idDocs: [...kept, ...enc.docs!], ...updateMeta(user) });
  batch.set(
    adminDb.collection(COL.auditLogs).doc(),
    auditEntry(user, "customer.update", "customer", id, {
      name: fields.name,
      idDocsAdded: enc.docs!.length,
      idDocsRemoved: existing.length - kept.length,
    }),
  );
  await batch.commit();
  await recomputeCustomerSortKeys([id]);

  revalidateTag("customers", "max");
  revalidatePath("/customers");
  revalidatePath(`/customers/${id}`);
  return { ok: true };
}

/* ---------- delete (permanent) ---------- */
export async function deleteCustomer(id: string): Promise<Result> {
  if (!isValidDocId(id)) return { ok: false, error: "Invalid customer ID" };
  try {
    const user = await requireModuleEditor("customers", [...MANAGEMENT]);

    const ref = adminDb.collection(COL.customers).doc(id);
    const snap = await ref.get();
    if (!snap.exists || snap.data()?.isDeleted) return { ok: false, error: "Customer not found" };

    // Block deletion while the customer is an active member of a live booking
    const memberships = await adminDb.collectionGroup("members").where("customerId", "==", id).get();
    const activeRefs = new Map(
      memberships.docs
        .filter((m) => m.data().status === "active")
        .map((m) => [m.ref.parent.parent!.path, m.ref.parent.parent!]),
    );
    if (activeRefs.size) {
      const live = (await adminDb.getAll(...activeRefs.values())).some(
        (b) => b.exists && !b.data()?.isDeleted && ["open", "closed"].includes(b.data()?.status),
      );
      if (live) {
        return {
          ok: false,
          error: "This customer is in an upcoming booking. Cancel their membership first.",
        };
      }
    }

    const batch = adminDb.batch();
    batch.delete(ref);
    batch.set(
      adminDb.collection(COL.auditLogs).doc(),
      auditEntry(user, "customer.delete", "customer", id, { name: snap.data()?.name }),
    );
    await batch.commit();

    revalidateTag("customers", "max");
  revalidatePath("/customers");
    revalidatePath(`/customers/${id}`);
    revalidatePath("/");
    return { ok: true };
  } catch (error) {
    console.error("[deleteCustomer]", error);
    return { ok: false, error: "Could not delete customer. Please try again." };
  }
}

export async function deleteCustomersBulk(
  ids: string[],
  options?: { skipRevalidate?: boolean },
): Promise<{
  deletedIds: string[];
  failedIds: string[];
  errors: string[];
}> {
  const uniqueIds = Array.from(new Set(ids));
  const deletedIds: string[] = [];
  const failedIds: string[] = [];
  const errors: string[] = [];

  if (uniqueIds.length === 0) {
    return { deletedIds, failedIds, errors };
  }

  try {
    const user = await requireModuleEditor("customers", [...MANAGEMENT]);
    const validIds: string[] = [];
    for (const id of uniqueIds) {
      if (isValidDocId(id)) validIds.push(id);
      else {
        failedIds.push(id);
        errors.push("Invalid customer ID");
      }
    }

    if (validIds.length === 0) {
      return { deletedIds, failedIds, errors: Array.from(new Set(errors)) };
    }

    // 1. Fetch customer documents in chunks of 100
    const customersCol = adminDb.collection(COL.customers);
    const existing = new Map<string, { ref: FirebaseFirestore.DocumentReference; name: string }>();
    for (let i = 0; i < validIds.length; i += 100) {
      const chunk = validIds.slice(i, i + 100);
      const snaps = await adminDb.getAll(...chunk.map((id) => customersCol.doc(id)));
      for (const snap of snaps) {
        if (!snap.exists || snap.data()?.isDeleted) {
          failedIds.push(snap.id);
          errors.push("Customer not found");
        } else {
          existing.set(snap.id, {
            ref: snap.ref,
            name: String(snap.data()?.name ?? ""),
          });
        }
      }
    }

    const candidateIds = Array.from(existing.keys());
    if (candidateIds.length === 0) {
      return { deletedIds, failedIds, errors: Array.from(new Set(errors)) };
    }

    // 2. Check active booking memberships in batches of 30 (Firestore `in` limit)
    const activeBookingRefsByCustomer = new Map<string, Set<string>>();
    const allBookingRefs = new Map<string, FirebaseFirestore.DocumentReference>();
    for (let i = 0; i < candidateIds.length; i += 30) {
      const chunk = candidateIds.slice(i, i + 30);
      const memberships = await adminDb
        .collectionGroup("members")
        .where("customerId", "in", chunk)
        .select("customerId", "status")
        .get();
      for (const m of memberships.docs) {
        if (m.data().status !== "active") continue;
        const cid = m.data().customerId;
        const bookingRef = m.ref.parent.parent;
        if (typeof cid !== "string" || !bookingRef) continue;
        allBookingRefs.set(bookingRef.path, bookingRef);
        const set = activeBookingRefsByCustomer.get(cid) ?? new Set<string>();
        set.add(bookingRef.path);
        activeBookingRefsByCustomer.set(cid, set);
      }
    }

    const liveBookingPaths = new Set<string>();
    const bookingRefList = Array.from(allBookingRefs.values());
    for (let i = 0; i < bookingRefList.length; i += 100) {
      const chunk = bookingRefList.slice(i, i + 100);
      const bookingSnaps = await adminDb.getAll(...chunk);
      for (const b of bookingSnaps) {
        if (b.exists && !b.data()?.isDeleted && ["open", "closed"].includes(b.data()?.status)) {
          liveBookingPaths.add(b.ref.path);
        }
      }
    }

    const deletableIds: string[] = [];
    for (const id of candidateIds) {
      const bookingPaths = activeBookingRefsByCustomer.get(id);
      const hasLiveBooking = bookingPaths
        ? Array.from(bookingPaths).some((path) => liveBookingPaths.has(path))
        : false;
      if (hasLiveBooking) {
        failedIds.push(id);
        errors.push("This customer is in an upcoming booking. Cancel their membership first.");
      } else {
        deletableIds.push(id);
      }
    }

    // 3. Delete in safe Firestore WriteBatch chunks (200 customers = 400 writes < 500 limit)
    for (let i = 0; i < deletableIds.length; i += 200) {
      const chunk = deletableIds.slice(i, i + 200);
      const batch = adminDb.batch();
      for (const id of chunk) {
        const entry = existing.get(id)!;
        batch.delete(entry.ref);
        batch.set(
          adminDb.collection(COL.auditLogs).doc(),
          auditEntry(user, "customer.delete", "customer", id, { name: entry.name }),
        );
      }
      try {
        await batch.commit();
        deletedIds.push(...chunk);
      } catch (batchError) {
        console.error("[deleteCustomersBulk] batch commit failed:", batchError);
        failedIds.push(...chunk);
        errors.push("Some selected customers could not be deleted. Please try again.");
      }
    }

    if (deletedIds.length > 0 && !options?.skipRevalidate) {
      revalidateTag("customers", "max");
      revalidatePath("/customers");
      revalidatePath("/");
    }

    return { deletedIds, failedIds, errors: Array.from(new Set(errors)) };
  } catch (error) {
    console.error("[deleteCustomersBulk]", error);
    const remainingFailed = uniqueIds.filter((id) => !deletedIds.includes(id) && !failedIds.includes(id));
    failedIds.push(...remainingFailed);
    errors.push("Could not complete bulk deletion. Please try again.");
    return { deletedIds, failedIds, errors: Array.from(new Set(errors)) };
  }
}

/* ---------- reveal a full ID number (Admin / Manager, always logged) ---------- */
export async function revealCustomerId(customerId: string, docId: string) {
  const user = await requireModule("customers", [...MANAGEMENT]);

  const snap = await adminDb.collection(COL.customers).doc(customerId).get();
  if (!snap.exists || snap.data()?.isDeleted) return { ok: false as const, error: "Customer not found" };

  const doc = ((snap.data()?.idDocs ?? []) as { id: string; type: string; encrypted: string }[])
    .find((d) => d.id === docId);
  if (!doc) return { ok: false as const, error: "ID proof not found" };

  let number: string;
  try {
    number = decrypt(doc.encrypted);
  } catch {
    return { ok: false as const, error: "Could not decrypt. Check ID_ENCRYPTION_KEY." };
  }

  await adminDb.collection(COL.auditLogs).add(
    auditEntry(user, "customer.revealId", "customer", customerId, { docId, type: doc.type }),
  );
  return { ok: true as const, number };
}