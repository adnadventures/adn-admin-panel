import "server-only";
import { adminDb } from "@/lib/firebase/admin";
import { COL } from "@/lib/firestore/helpers";

export function isValidInvoiceNumber(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return false;
  if (/^(?:[-—–]+|n\/?a|none|null|undefined)$/i.test(trimmed)) return false;
  return /\d/.test(trimmed);
}

export function tokenizeInvoiceNumber(value: string): Array<string | number> {
  const tokens: Array<string | number> = [];
  const matches = value.trim().toUpperCase().match(/[A-Z]+|\d+/g) ?? [];
  for (const part of matches) {
    if (/^\d+$/.test(part)) {
      tokens.push(Number.parseInt(part, 10));
    } else {
      tokens.push(part);
    }
  }
  return tokens;
}

export function compareInvoiceNumbers(a: string, b: string): number {
  const ta = tokenizeInvoiceNumber(a);
  const tb = tokenizeInvoiceNumber(b);
  const len = Math.min(ta.length, tb.length);
  for (let i = 0; i < len; i++) {
    const va = ta[i];
    const vb = tb[i];
    if (typeof va === "number" && typeof vb === "number") {
      if (va !== vb) return va - vb;
    } else if (typeof va === "string" && typeof vb === "string") {
      const cmp = va.localeCompare(vb);
      if (cmp !== 0) return cmp;
    } else {
      return typeof va === "number" ? -1 : 1;
    }
  }
  if (ta.length !== tb.length) return ta.length - tb.length;
  return a.localeCompare(b);
}

function encodeInvoiceForSortKey(invoiceNo: string): string {
  const tokens = tokenizeInvoiceNumber(invoiceNo);
  return tokens
    .map((t) =>
      typeof t === "number"
        ? `N${String(Math.min(t, 999_999_999_999)).padStart(12, "0")}`
        : `S${t}`,
    )
    .join("!");
}

/**
 * Builds a deterministic, lexicographically sortable Firestore key that matches
 * `compareCustomersByInvoice` exactly:
 *   1. Valid primary invoice number (0|encoded) before no-invoice (1|)
 *   2. Normalized customer name (searchName || name.toLowerCase())
 *   3. sourceSno zero-padded to 12 digits (999999999999 if absent)
 */
export function buildPrimaryInvoiceSortKey(params: {
  primaryInvoice: string | null;
  searchName?: string | null;
  name?: string | null;
  sourceSno?: number | null;
}): string {
  const invPart = params.primaryInvoice
    ? `0|${encodeInvoiceForSortKey(params.primaryInvoice)}`
    : "1|";
  const namePart = (params.searchName || params.name || "").trim().toLowerCase();
  const snoVal =
    typeof params.sourceSno === "number" && Number.isFinite(params.sourceSno) && params.sourceSno >= 0
      ? Math.floor(params.sourceSno)
      : 999_999_999_999;
  const snoPart = String(Math.min(snoVal, 999_999_999_999)).padStart(12, "0");
  return `${invPart}|${namePart}|${snoPart}`;
}

export async function recomputeCustomerSortKeys(customerIds: string[]): Promise<void> {
  const uniqueIds = Array.from(new Set(customerIds.filter(Boolean)));
  if (uniqueIds.length === 0) return;

  const customersCol = adminDb.collection(COL.customers);
  const customerDocs = new Map<
    string,
    {
      ref: FirebaseFirestore.DocumentReference;
      name: string;
      searchName: string;
      sourceInvoiceNo: string | null;
      sourceSno: number | null;
      currentSortKey: string | null;
    }
  >();

  for (let i = 0; i < uniqueIds.length; i += 100) {
    const chunk = uniqueIds.slice(i, i + 100);
    const snaps = await adminDb.getAll(...chunk.map((id) => customersCol.doc(id)));
    for (const snap of snaps) {
      if (!snap.exists || snap.data()?.isDeleted) continue;
      const d = snap.data()!;
      customerDocs.set(snap.id, {
        ref: snap.ref,
        name: String(d.name ?? ""),
        searchName: String(d.searchName ?? ""),
        sourceInvoiceNo: typeof d.sourceInvoiceNo === "string" ? d.sourceInvoiceNo : null,
        sourceSno: typeof d.sourceSno === "number" ? d.sourceSno : null,
        currentSortKey: typeof d.primaryInvoiceSortKey === "string" ? d.primaryInvoiceSortKey : null,
      });
    }
  }

  const targetIds = Array.from(customerDocs.keys());
  if (targetIds.length === 0) return;

  const invoicesByCustomer = new Map<string, Set<string>>(
    targetIds.map((id) => [id, new Set<string>()]),
  );
  const customersByBooking = new Map<string, Set<string>>();

  for (let i = 0; i < targetIds.length; i += 30) {
    const chunk = targetIds.slice(i, i + 30);
    const [membersSnap, directInvSnap] = await Promise.all([
      adminDb
        .collectionGroup("members")
        .where("customerId", "in", chunk)
        .select("customerId")
        .get(),
      adminDb
        .collection(COL.invoices)
        .where("customer.id", "in", chunk)
        .select("invoiceNo", "customer.id", "isDeleted")
        .get(),
    ]);

    for (const m of membersSnap.docs) {
      const cid = m.data().customerId;
      const bid = m.ref.parent.parent?.id;
      if (typeof cid !== "string" || !bid) continue;
      const set = customersByBooking.get(bid) ?? new Set<string>();
      set.add(cid);
      customersByBooking.set(bid, set);
    }

    for (const inv of directInvSnap.docs) {
      const data = inv.data();
      if (data.isDeleted || typeof data.invoiceNo !== "string") continue;
      const cid = data.customer?.id;
      if (typeof cid === "string") {
        invoicesByCustomer.get(cid)?.add(data.invoiceNo);
      }
    }
  }

  const bookingIds = Array.from(customersByBooking.keys());
  for (let i = 0; i < bookingIds.length; i += 30) {
    const chunk = bookingIds.slice(i, i + 30);
    const bookingInvSnap = await adminDb
      .collection(COL.invoices)
      .where("bookingId", "in", chunk)
      .select("invoiceNo", "bookingId", "isDeleted")
      .get();
    for (const inv of bookingInvSnap.docs) {
      const data = inv.data();
      if (data.isDeleted || typeof data.invoiceNo !== "string") continue;
      const bid = data.bookingId;
      if (typeof bid === "string") {
        for (const cid of customersByBooking.get(bid) ?? []) {
          invoicesByCustomer.get(cid)?.add(data.invoiceNo);
        }
      }
    }
  }

  const updates: Array<{ ref: FirebaseFirestore.DocumentReference; key: string }> = [];
  for (const [id, info] of customerDocs.entries()) {
    const set = invoicesByCustomer.get(id) ?? new Set<string>();
    if (info.sourceInvoiceNo?.trim()) {
      set.add(info.sourceInvoiceNo.trim());
    }
    const sorted = Array.from(set).sort(compareInvoiceNumbers);
    const primaryInvoice = sorted.find(isValidInvoiceNumber) ?? null;
    const nextKey = buildPrimaryInvoiceSortKey({
      primaryInvoice,
      searchName: info.searchName,
      name: info.name,
      sourceSno: info.sourceSno,
    });
    if (nextKey !== info.currentSortKey) {
      updates.push({ ref: info.ref, key: nextKey });
    }
  }

  for (let i = 0; i < updates.length; i += 400) {
    const batch = adminDb.batch();
    for (const u of updates.slice(i, i + 400)) {
      batch.update(u.ref, { primaryInvoiceSortKey: u.key });
    }
    await batch.commit();
  }
}

export async function recomputeBookingCustomerSortKeys(bookingId: string | null | undefined): Promise<void> {
  if (!bookingId) return;
  const membersSnap = await adminDb
    .collection(COL.bookings)
    .doc(bookingId)
    .collection("members")
    .select("customerId")
    .get();
  const customerIds = membersSnap.docs
    .map((d) => d.data().customerId)
    .filter((id): id is string => typeof id === "string" && id.length > 0);
  if (customerIds.length > 0) {
    await recomputeCustomerSortKeys(customerIds);
  }
}
