import "server-only";
import { FieldPath } from "firebase-admin/firestore";
import { unstable_cache } from "next/cache";
import { adminDb } from "@/lib/firebase/admin";
import { COL, serializeDoc } from "@/lib/firestore/helpers";
import type { Customer } from "@/types/models";
import {
  compareInvoiceNumbers,
  isValidInvoiceNumber,
} from "./customer-sort-key";

export { compareInvoiceNumbers };

const PAGE_SIZE = 20;
export type CustomersPage = {
  items: Array<Customer & { invoiceNumbers: string[]; dateOfBirth: string | null }>;
  nextCursor: string | null;
};

type CustomerWithMeta = CustomersPage["items"][number];

function isMissingIndexError(error: unknown): boolean {
  if (!(error instanceof Error) || !("code" in error)) return false;
  return (
    (error.code === 9 || error.code === "failed-precondition" || error.code === "FAILED_PRECONDITION") &&
    /requires an index/i.test(error.message)
  );
}

function compareCustomersByInvoice(a: CustomerWithMeta, b: CustomerWithMeta): number {
  const aInv = a.invoiceNumbers.find(isValidInvoiceNumber) ?? null;
  const bInv = b.invoiceNumbers.find(isValidInvoiceNumber) ?? null;

  if (aInv && bInv) {
    const invCmp = compareInvoiceNumbers(aInv, bInv);
    if (invCmp !== 0) return invCmp;
  } else if (aInv && !bInv) {
    return -1;
  } else if (!aInv && bInv) {
    return 1;
  }

  const nameCmp = (a.searchName || a.name.toLowerCase()).localeCompare(
    b.searchName || b.name.toLowerCase(),
  );
  if (nameCmp !== 0) return nameCmp;

  const snoCmp = (a.sourceSno ?? Number.MAX_SAFE_INTEGER) - (b.sourceSno ?? Number.MAX_SAFE_INTEGER);
  if (snoCmp !== 0) return snoCmp;

  return a.id.localeCompare(b.id);
}

/** Strips the encrypted ID numbers so they can never reach the browser */
export function toCustomer(snap: FirebaseFirestore.DocumentSnapshot): Customer {
  const c = serializeDoc<Customer & { idDocs?: Array<Record<string, string>> }>(snap);
  return {
    ...c,
    idDocs: (c.idDocs ?? []).map((d) => ({
      id: d.id,
      type: d.type as Customer["idDocs"][number]["type"],
      last4: d.last4,
    })),
  };
}

export async function getCustomer(id: string): Promise<Customer | null> {
  const snap = await adminDb.collection(COL.customers).doc(id).get();
  if (!snap.exists || snap.data()?.isDeleted) return null;
  return toCustomer(snap);
}

async function fetchAllSortedCustomers(): Promise<CustomerWithMeta[]> {
  const [customersSnap, membershipsSnap, invoicesSnap] = await Promise.all([
    adminDb.collection(COL.customers).where("isDeleted", "==", false).get(),
    adminDb
      .collectionGroup("members")
      .select("customerId", "dateOfBirth", "status")
      .get(),
    adminDb
      .collection(COL.invoices)
      .where("isDeleted", "==", false)
      .select("invoiceNo", "customer.id", "bookingId", "isDeleted")
      .get(),
  ]);

  const customers = customersSnap.docs.map(toCustomer);
  const invoiceNumbersByCustomer = new Map(customers.map((customer) => [customer.id, new Set<string>()]));
  const dateOfBirthByCustomer = new Map<string, { date: string; status: string }>();
  const customersByBooking = new Map<string, Set<string>>();

  for (const membership of membershipsSnap.docs) {
    const member = membership.data();
    const customerId = member.customerId;
    const bookingId = membership.ref.parent.parent?.id;
    if (typeof customerId !== "string" || !bookingId || !invoiceNumbersByCustomer.has(customerId)) continue;

    if (typeof member.dateOfBirth === "string") {
      const existing = dateOfBirthByCustomer.get(customerId);
      if (!existing || (member.status === "active" && existing.status !== "active")) {
        dateOfBirthByCustomer.set(customerId, {
          date: member.dateOfBirth,
          status: member.status,
        });
      }
    }
    const bookingCustomers = customersByBooking.get(bookingId) ?? new Set<string>();
    bookingCustomers.add(customerId);
    customersByBooking.set(bookingId, bookingCustomers);
  }

  for (const invoice of invoicesSnap.docs) {
    const data = invoice.data();
    if (data.isDeleted || typeof data.invoiceNo !== "string") continue;

    const directCustomerId = data.customer?.id;
    if (typeof directCustomerId === "string" && invoiceNumbersByCustomer.has(directCustomerId)) {
      invoiceNumbersByCustomer.get(directCustomerId)?.add(data.invoiceNo);
    }
    const bookingId = data.bookingId;
    if (typeof bookingId === "string") {
      for (const customerId of customersByBooking.get(bookingId) ?? []) {
        invoiceNumbersByCustomer.get(customerId)?.add(data.invoiceNo);
      }
    }
  }

  const enriched: CustomerWithMeta[] = customers.map((customer) => {
    const invoices = new Set(invoiceNumbersByCustomer.get(customer.id) ?? []);
    if (customer.sourceInvoiceNo?.trim()) {
      invoices.add(customer.sourceInvoiceNo.trim());
    }
    return {
      ...customer,
      invoiceNumbers: Array.from(invoices).sort(compareInvoiceNumbers),
      dateOfBirth: dateOfBirthByCustomer.get(customer.id)?.date ?? customer.dateOfBirth ?? null,
    };
  });

  enriched.sort(compareCustomersByInvoice);
  return enriched;
}

const getCachedSortedCustomers = unstable_cache(
  fetchAllSortedCustomers,
  ["customers-sorted-list-v1"],
  { revalidate: 300, tags: ["customers", "invoices", "bookings"] },
);

async function enrichCustomersPage(customers: Customer[]): Promise<CustomerWithMeta[]> {
  if (customers.length === 0) return [];
  const customerIds = customers.map((customer) => customer.id);
  const invoiceNumbersByCustomer = new Map(customers.map((customer) => [customer.id, new Set<string>()]));
  const dateOfBirthByCustomer = new Map<string, { date: string; status: string }>();
  const customersByBooking = new Map<string, Set<string>>();

  for (let offset = 0; offset < customerIds.length; offset += 30) {
    const idBatch = customerIds.slice(offset, offset + 30);
    const [memberships, directInvoices] = await Promise.all([
      adminDb
        .collectionGroup("members")
        .where("customerId", "in", idBatch)
        .select("customerId", "dateOfBirth", "status")
        .get(),
      adminDb
        .collection(COL.invoices)
        .where("customer.id", "in", idBatch)
        .select("invoiceNo", "customer.id", "isDeleted")
        .get(),
    ]);

    for (const membership of memberships.docs) {
      const member = membership.data();
      const customerId = member.customerId;
      const bookingId = membership.ref.parent.parent?.id;
      if (typeof customerId !== "string" || !bookingId) continue;
      if (typeof member.dateOfBirth === "string") {
        const existing = dateOfBirthByCustomer.get(customerId);
        if (!existing || (member.status === "active" && existing.status !== "active")) {
          dateOfBirthByCustomer.set(customerId, {
            date: member.dateOfBirth,
            status: member.status,
          });
        }
      }
      const bookingCustomers = customersByBooking.get(bookingId) ?? new Set<string>();
      bookingCustomers.add(customerId);
      customersByBooking.set(bookingId, bookingCustomers);
    }

    for (const invoice of directInvoices.docs) {
      const data = invoice.data();
      if (data.isDeleted || typeof data.invoiceNo !== "string") continue;
      const directCustomerId = data.customer?.id;
      if (typeof directCustomerId === "string") {
        invoiceNumbersByCustomer.get(directCustomerId)?.add(data.invoiceNo);
      }
    }
  }

  const bookingIds = Array.from(customersByBooking.keys());
  for (let offset = 0; offset < bookingIds.length; offset += 30) {
    const bookingIdBatch = bookingIds.slice(offset, offset + 30);
    const bookingInvoices = await adminDb
      .collection(COL.invoices)
      .where("bookingId", "in", bookingIdBatch)
      .select("invoiceNo", "bookingId", "isDeleted")
      .get();
    for (const invoice of bookingInvoices.docs) {
      const data = invoice.data();
      if (data.isDeleted || typeof data.invoiceNo !== "string") continue;
      const bookingId = data.bookingId;
      if (typeof bookingId === "string") {
        for (const customerId of customersByBooking.get(bookingId) ?? []) {
          invoiceNumbersByCustomer.get(customerId)?.add(data.invoiceNo);
        }
      }
    }
  }

  return customers.map((customer) => {
    const invoices = new Set(invoiceNumbersByCustomer.get(customer.id) ?? []);
    if (customer.sourceInvoiceNo?.trim()) {
      invoices.add(customer.sourceInvoiceNo.trim());
    }
    return {
      ...customer,
      invoiceNumbers: Array.from(invoices).sort(compareInvoiceNumbers),
      dateOfBirth: dateOfBirthByCustomer.get(customer.id)?.date ?? customer.dateOfBirth ?? null,
    };
  });
}

/**
 * Returns customers sorted by associated invoice number (ascending, structured numeric order),
 * using Firestore cursor-based pagination on `primaryInvoiceSortKey` (or `searchName`/`phoneDigits` when searching).
 * Falls back to cached in-memory sort only if the Firestore composite index is not yet deployed.
 */
export async function listCustomersPage(rawQuery = "", cursor?: string | null): Promise<CustomersPage> {
  const q = rawQuery.trim().toLowerCase();
  const digits = q.replace(/[\s+-]/g, "");
  const byPhone = /^\d{3,}$/.test(digits);
  const term = byPhone ? digits : q;
  const orderField = term ? (byPhone ? "phoneDigits" : "searchName") : "primaryInvoiceSortKey";

  // Legacy numeric offset cursor fallback (used only when index is missing)
  const isLegacyOffsetCursor = Boolean(cursor && /^\d+$/.test(cursor));
  if (!isLegacyOffsetCursor) {
    try {
      let query: FirebaseFirestore.Query = adminDb
        .collection(COL.customers)
        .where("isDeleted", "==", false)
        .orderBy(orderField)
        .orderBy(FieldPath.documentId());

      if (term) {
        query = query.where(orderField, ">=", term).where(orderField, "<", term + "\uf8ff");
      }
      if (cursor) {
        const sep = cursor.lastIndexOf("|");
        if (sep > 0) {
          query = query.startAfter(cursor.slice(0, sep), cursor.slice(sep + 1));
        }
      }

      const snap = await query.limit(PAGE_SIZE + 1).get();
      const docs = snap.docs.slice(0, PAGE_SIZE);
      const hasMore = snap.docs.length > PAGE_SIZE;
      const last = docs[docs.length - 1];
      const customers = docs.map(toCustomer);
      const items = await enrichCustomersPage(customers);
      if (term) {
        items.sort(compareCustomersByInvoice);
      }

      return {
        items,
        nextCursor: hasMore && last ? `${String(last.get(orderField) ?? "")}|${last.id}` : null,
      };
    } catch (error) {
      if (!isMissingIndexError(error)) throw error;
    }
  }

  // Fallback path if composite index is not yet deployed
  const offset = cursor ? Math.max(0, Number.parseInt(cursor, 10) || 0) : 0;
  const allCustomers = await getCachedSortedCustomers();
  const filtered = term
    ? allCustomers.filter((customer) =>
        byPhone
          ? (customer.phoneDigits ?? "").startsWith(term)
          : (customer.searchName ?? "").startsWith(term),
      )
    : allCustomers;

  const items = filtered.slice(offset, offset + PAGE_SIZE);
  const nextOffset = offset + items.length;
  return {
    items,
    nextCursor: nextOffset < filtered.length ? String(nextOffset) : null,
  };
}

export type CustomerTrip = {
  memberId: string;
  bookingId: string;
  title: string;
  bookingNo: string;
  travelStart: string;
  travelEnd: string;
  bookingStatus: string;
  currency: string;
  category: string;
  price: number;
  memberStatus: "active" | "cancelled";
  dateOfBirth: string | null;
  hasAadhaarCard: boolean;
};

export async function listCustomerTrips(customerId: string): Promise<CustomerTrip[]> {
  const snap = await adminDb.collectionGroup("members").where("customerId", "==", customerId).get();
  if (snap.empty) return [];

  const refs = new Map(snap.docs.map((m) => [m.ref.parent.parent!.path, m.ref.parent.parent!]));
  const bookings = new Map(
    (await adminDb.getAll(...refs.values())).map((b) => [b.ref.path, b]),
  );

  const trips: CustomerTrip[] = [];
  for (const m of snap.docs) {
    const b = bookings.get(m.ref.parent.parent!.path);
    const bd = b?.data();
    if (!b?.exists || !bd || bd.isDeleted) continue;
    const member = m.data();
    trips.push({
      memberId: m.id,
      bookingId: b.id,
      title: bd.title,
      bookingNo: bd.bookingNo,
      travelStart: bd.travelStart,
      travelEnd: bd.travelEnd,
      bookingStatus: bd.status,
      currency: bd.currency,
      category: member.category,
      price: member.price,
      memberStatus: member.status,
      dateOfBirth: typeof member.dateOfBirth === "string" ? member.dateOfBirth : null,
      hasAadhaarCard: typeof member.aadhaarCard?.objectPath === "string",
    });
  }
  return trips.sort((a, b) => b.travelStart.localeCompare(a.travelStart));
}