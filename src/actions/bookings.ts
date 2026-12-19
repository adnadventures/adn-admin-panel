"use server";
import { revalidatePath, revalidateTag } from "next/cache";
import type { QueryDocumentSnapshot } from "firebase-admin/firestore";
import { adminDb } from "@/lib/firebase/admin";
import { requireModuleEditor } from "@/lib/auth/session";
import { toMinor } from "@/lib/finance/currency";
import { todayIST } from "@/lib/format";
import {
  COL, auditEntry, createMeta, isValidDocId, toSearchName, updateMeta,
} from "@/lib/firestore/helpers";
import { recomputeCustomerSortKeys } from "@/lib/data/customer-sort-key";
import { deleteInvoiceStorageObjects } from "@/lib/r2/invoice-storage";
import { bookingInputSchema } from "@/lib/validators/booking";
import type {
  AgeCategory,
  BookingStatus,
  BookingVendorSummary,
  PerCategory,
  Vendor,
  VendorImage,
} from "@/types/models";
import type { Role } from "@/types/roles";

type Result = { ok: true; id: string } | { ok: false; error: string };
const MANAGE: Role[] = ["admin", "manager"];

class UserError extends Error {}
function fail(e: unknown): Result {
  if (e instanceof UserError) return { ok: false, error: e.message };
  console.error("[bookings action error]", e);
  return {
    ok: false,
    error: e instanceof Error ? e.message : "Unable to save booking. Please try again.",
  };
}

async function resolveBookingVendors(vendorIds: string[]): Promise<BookingVendorSummary[]> {
  if (!vendorIds || vendorIds.length === 0) return [];
  const snaps = await Promise.all(
    vendorIds.map((vid) => adminDb.collection(COL.vendors).doc(vid).get())
  );
  return snaps
    .filter((snap) => snap.exists)
    .map((snap) => {
      const data = snap.data() as Partial<Vendor>;
      return {
        id: snap.id,
        name: data.name ?? "",
        type: data.type ?? "travels",
        destination: data.destination ?? "",
        contactPerson: data.contactPerson ?? "",
        phone: data.phone ?? "",
        imageUrls: (data.images && data.images.length > 0)
          ? data.images.map((img: VendorImage) => img.url)
          : (data.imageUrls ?? []),
      };
    });
}

type Raw = {
  isDeleted: boolean; status: BookingStatus; bookingNo?: string;
  memberCount: number; totalAmount: number; rates: PerCategory;
};

function parseBookingNumber(bookingNo: string): { year: string; seq: number } | null {
  const match = /^ADN-B-(\d{4})-(\d+)$/.exec(bookingNo.trim());
  if (!match) return null;
  const seq = Number(match[2]);
  if (!Number.isSafeInteger(seq) || seq <= 0) return null;
  return { year: match[1], seq };
}

function formatBookingNumber(year: string, seq: number): string {
  return `ADN-B-${year}-${String(seq).padStart(4, "0")}`;
}

export async function createBooking(input: unknown): Promise<Result> {
  try {
    const user = await requireModuleEditor("bookings", MANAGE);
    const parsed = bookingInputSchema.safeParse(input);
    if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
    const d = parsed.data;

    const vendorSummaries = await resolveBookingVendors(d.vendorIds);
    const id = await adminDb.runTransaction(async (tx) => {
      const year = todayIST().slice(0, 4);
      const counterRef = adminDb.collection(COL.counters).doc(`booking-${year}`);

      let packageId = "";
      let packageName = d.customPackageName.trim();
      let destination = d.destination.trim();
      let currency: "INR" | "USD" | "EUR" | "GBP" | "AED" | "SGD" | "THB" | "MYR" = "INR";

      const bookingsCol = adminDb.collection(COL.bookings);
      const [counterSnap, activeBookingsSnap, pkgSnap] = await Promise.all([
        tx.get(counterRef),
        tx.get(bookingsCol.where("isDeleted", "==", false).select("bookingNo")),
        !d.isCustomPackage
          ? tx.get(adminDb.collection(COL.packages).doc(d.packageId))
          : Promise.resolve(null),
      ]);

      if (!d.isCustomPackage) {
        const pkg = pkgSnap?.data();
        if (!pkgSnap?.exists || !pkg || pkg.isDeleted) throw new UserError("Package not found");
        if (pkg.status !== "active") throw new UserError("Only Active packages can be booked");
        packageId = d.packageId;
        packageName = pkg.name ?? "";
        destination = d.destination.trim() || pkg.destination || "";
        currency = pkg.price?.currency ?? "INR";
      }

      let maxExistingSeq = 0;
      const existingNos = new Set<string>();
      for (const doc of activeBookingsSnap.docs) {
        const no = String(doc.data()?.bookingNo ?? "");
        if (no) existingNos.add(no);
        const parsedNo = parseBookingNumber(no);
        if (parsedNo && parsedNo.year === year && parsedNo.seq > maxExistingSeq) {
          maxExistingSeq = parsedNo.seq;
        }
      }

      void counterSnap;
      let n = maxExistingSeq + 1;
      while (existingNos.has(formatBookingNumber(year, n))) {
        n++;
      }
      const bookingNo = formatBookingNumber(year, n);
      const ref = bookingsCol.doc();

      tx.set(counterRef, { value: n }, { merge: true });
      tx.set(ref, {
        bookingNo,
        title: d.title,
        contactName: d.contactName,
        contactPhone: d.contactPhone,
        searchName: toSearchName(d.title),
        packageId,
        packageName,
        isCustomPackage: Boolean(d.isCustomPackage),
        destination,
        currency,
        travelStart: d.travelStart,
        travelEnd: d.travelEnd,
        minPersons: d.minPersons,
        maxPersons: d.maxPersons,
        rates: { adult: toMinor(d.adultPrice), child: toMinor(d.childPrice), senior: toMinor(d.seniorPrice) },
        counts: { adult: 0, child: 0, senior: 0 },
        memberCount: 0,
        totalAmount: 0,
        status: "open",
        notes: d.notes,
        vendorIds: d.vendorIds ?? [],
        vendors: vendorSummaries,
        ...createMeta(user),
      });
      tx.set(
        adminDb.collection(COL.auditLogs).doc(),
        auditEntry(user, "booking.create", "booking", ref.id, {
          bookingNo, title: d.title, contactName: d.contactName,
        }),
      );
      return ref.id;
    });
    revalidatePath("/bookings");
    revalidateTag("bookings", "max");
  revalidatePath("/");
    return { ok: true, id };
  } catch (e) {
    return fail(e);
  }
}

export async function updateBooking(id: string, input: unknown): Promise<Result> {
  const user = await requireModuleEditor("bookings", MANAGE);
  const parsed = bookingInputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const d = parsed.data;
  const rates: PerCategory = {
    adult: toMinor(d.adultPrice), child: toMinor(d.childPrice), senior: toMinor(d.seniorPrice),
  };

  try {
    const vendorSummaries = await resolveBookingVendors(d.vendorIds);
    await adminDb.runTransaction(async (tx) => {
      const ref = adminDb.collection(COL.bookings).doc(id);
      const snap = await tx.get(ref);
      const b = snap.data() as Raw | undefined;
      if (!snap.exists || !b || b.isDeleted) throw new UserError("Booking not found");
      if (b.status === "completed" || b.status === "cancelled") {
        throw new UserError("A completed or cancelled booking can't be edited");
      }
      if (d.maxPersons > 0 && d.maxPersons < b.memberCount) {
        throw new UserError(`${b.memberCount} members have already joined, so the maximum can't be lower.`);
      }

      const ratesChanged = (["adult", "child", "senior"] as const).some((k) => rates[k] !== b.rates[k]);
      let members: QueryDocumentSnapshot[] = [];
      if (d.repriceExisting && ratesChanged) {
        members = (await tx.get(ref.collection("members").where("status", "==", "active"))).docs;
      }

      // ---- all reads done; writes below ----
      let total = b.totalAmount;
      let repriced = 0;
      if (members.length) {
        total = 0;
        for (const m of members) {
          const md = m.data();
          let price = md.price as number;
          if (!md.priceOverridden) {
            price = rates[md.category as AgeCategory];
            tx.update(m.ref, { price, ...updateMeta(user) });
            repriced++;
          }
          total += price;
        }
      }

      tx.update(ref, {
        title: d.title,
        contactName: d.contactName,
        contactPhone: d.contactPhone,
        ...(d.isCustomPackage
          ? {
              packageName: d.customPackageName.trim(),
              destination: d.destination.trim(),
              isCustomPackage: true,
            }
          : {}),
        searchName: toSearchName(d.title),
        travelStart: d.travelStart,
        travelEnd: d.travelEnd,
        minPersons: d.minPersons,
        maxPersons: d.maxPersons,
        rates,
        totalAmount: total,
        notes: d.notes,
        vendorIds: d.vendorIds ?? [],
        vendors: vendorSummaries,
        ...updateMeta(user),
      });
      tx.set(
        adminDb.collection(COL.auditLogs).doc(),
        auditEntry(user, "booking.update", "booking", id, {
          before: { rates: b.rates },
          after: { rates, contactName: d.contactName },
          membersRepriced: repriced,
        }),
      );
    });
    revalidatePath("/bookings");
    revalidatePath(`/bookings/${id}`);
    revalidateTag("bookings", "max");
  revalidatePath("/");
    return { ok: true, id };
  } catch (e) {
    return fail(e);
  }
}

export async function setBookingStatus(id: string, status: BookingStatus): Promise<Result> {
  const user = await requireModuleEditor("bookings", MANAGE);
  if (!["open", "closed", "completed", "cancelled"].includes(status)) {
    return { ok: false, error: "Invalid status" };
  }

  const ref = adminDb.collection(COL.bookings).doc(id);
  const snap = await ref.get();
  const b = snap.data() as Raw | undefined;
  if (!snap.exists || !b || b.isDeleted) return { ok: false, error: "Booking not found" };

  const batch = adminDb.batch();
  batch.update(ref, { status, ...updateMeta(user) });
  batch.set(
    adminDb.collection(COL.auditLogs).doc(),
    auditEntry(user, "booking.status", "booking", id, { from: b.status, to: status }),
  );
  await batch.commit();

  revalidatePath("/bookings");
  revalidatePath(`/bookings/${id}`);
  revalidateTag("bookings", "max");
  revalidatePath("/");
  return { ok: true, id };
}

export async function deleteBooking(id: string): Promise<Result> {
  if (!isValidDocId(id)) return { ok: false, error: "Invalid booking ID" };
  try {
    const user = await requireModuleEditor("bookings", MANAGE);
    const ref = adminDb.collection(COL.bookings).doc(id);
    const membersSnap = await ref.collection("members").get();
    const aadhaarPaths: string[] = [];
    const affectedCustomerIds: string[] = [];
    for (const m of membersSnap.docs) {
      const cid = m.data()?.customerId;
      if (typeof cid === "string" && cid.length > 0) affectedCustomerIds.push(cid);
      const path = m.data()?.aadhaarCard?.objectPath;
      if (typeof path === "string" && path.startsWith("booking-aadhaar/")) {
        aadhaarPaths.push(path);
      }
    }

    await adminDb.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      const b = snap.data() as Raw | undefined;
      if (!snap.exists || !b || b.isDeleted) {
        throw new UserError("Booking not found");
      }
      if (b.status !== "cancelled") {
        throw new UserError("Only cancelled bookings can be deleted. Cancel the booking first.");
      }

      const parsedNo = parseBookingNumber(String(b.bookingNo ?? ""));
      const counterRef = parsedNo
        ? adminDb.collection(COL.counters).doc(`booking-${parsedNo.year}`)
        : null;
      const activeBookingsSnap = parsedNo
        ? await tx.get(adminDb.collection(COL.bookings).where("isDeleted", "==", false).select("bookingNo"))
        : null;

      if (parsedNo && counterRef && activeBookingsSnap) {
        let maxRemainingSeq = 0;
        for (const doc of activeBookingsSnap.docs) {
          if (doc.id === id) continue;
          const other = parseBookingNumber(String(doc.data()?.bookingNo ?? ""));
          if (other && other.year === parsedNo.year && other.seq > maxRemainingSeq) {
            maxRemainingSeq = other.seq;
          }
        }
        tx.set(counterRef, { value: maxRemainingSeq }, { merge: true });
      }

      for (const m of membersSnap.docs) {
        tx.delete(m.ref);
      }
      tx.delete(ref);
      tx.set(
        adminDb.collection(COL.auditLogs).doc(),
        auditEntry(user, "booking.delete", "booking", id, {
          ...(b.bookingNo ? { bookingNo: b.bookingNo } : {}),
        }),
      );
    });

    await deleteInvoiceStorageObjects(aadhaarPaths, "deleteBooking");
    if (affectedCustomerIds.length > 0) {
      await recomputeCustomerSortKeys(affectedCustomerIds);
      revalidateTag("customers", "max");
    }

    revalidatePath("/bookings");
    revalidatePath(`/bookings/${id}`);
    revalidateTag("bookings", "max");
  revalidatePath("/");
    return { ok: true, id };
  } catch (error) {
    if (error instanceof UserError) return { ok: false, error: error.message };
    console.error("[deleteBooking]", error);
    return { ok: false, error: "Could not delete booking. Please try again." };
  }
}