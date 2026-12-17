import "server-only";
import { adminDb } from "@/lib/firebase/admin";
import { COL, serializeDoc } from "@/lib/firestore/helpers";
import type { Customer } from "@/types/models";

const PAGE_SIZE = 20;
export type CustomersPage = {
  items: Array<Customer & { invoiceNumbers: string[]; dateOfBirth: string | null }>;
  nextCursor: string | null;
};

type CustomerWithMeta = CustomersPage["items"][number];

function isValidInvoiceNumber(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return false;
  if (/^(?:[-—–]+|n\/?a|none|null|undefined)$/i.test(trimmed)) return false;
  return /\d/.test(trimmed);
}

function tokenizeInvoiceNumber(value: string): Array<string | number> {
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

/**
 * Returns customers sorted by associated invoice number (ascending, structured numeric order),
 * with customers lacking a valid invoice reference placed after those with invoice numbers.
 * Prefix search on name, or phone when 3+ digits are entered.
 * cursor = numeric offset string for the next page.
 */
export async function listCustomersPage(rawQuery = "", cursor?: string | null): Promise<CustomersPage> {
  const q = rawQuery.trim().toLowerCase();
  const digits = q.replace(/[\s+-]/g, "");
  const byPhone = /^\d{3,}$/.test(digits);
  const term = byPhone ? digits : q;
  const offset = cursor ? Math.max(0, Number.parseInt(cursor, 10) || 0) : 0;

  const [customersSnap, membershipsSnap, invoicesSnap] = await Promise.all([
    adminDb.collection(COL.customers).where("isDeleted", "==", false).get(),
    adminDb.collectionGroup("members").get(),
    adminDb.collection(COL.invoices).where("isDeleted", "==", false).get(),
  ]);

  let customers = customersSnap.docs.map(toCustomer);
  if (term) {
    customers = customers.filter((customer) =>
      byPhone
        ? (customer.phoneDigits ?? "").startsWith(term)
        : (customer.searchName ?? "").startsWith(term),
    );
  }

  const matchedCustomerIds = new Set(customers.map((customer) => customer.id));
  const invoiceNumbersByCustomer = new Map(customers.map((customer) => [customer.id, new Set<string>()]));
  const dateOfBirthByCustomer = new Map<string, { date: string; status: string }>();
  const customersByBooking = new Map<string, Set<string>>();

  for (const membership of membershipsSnap.docs) {
    const member = membership.data();
    const customerId = member.customerId;
    const bookingId = membership.ref.parent.parent?.id;
    if (typeof customerId !== "string" || !bookingId || !matchedCustomerIds.has(customerId)) continue;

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
    if (typeof directCustomerId === "string" && matchedCustomerIds.has(directCustomerId)) {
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

  const items = enriched.slice(offset, offset + PAGE_SIZE);
  const nextOffset = offset + items.length;
  return {
    items,
    nextCursor: nextOffset < enriched.length ? String(nextOffset) : null,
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