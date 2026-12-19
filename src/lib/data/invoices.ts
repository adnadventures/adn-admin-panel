import "server-only";
import { randomUUID } from "node:crypto";
import { unstable_cache } from "next/cache";
import { FieldValue } from "firebase-admin/firestore";
import { adminDb } from "@/lib/firebase/admin";
import { COL, serializeDoc } from "@/lib/firestore/helpers";
import type { Invoice } from "@/types/models";
import { todayIST } from "@/lib/format";

const read = (doc: FirebaseFirestore.DocumentSnapshot) => serializeDoc<Invoice>(doc);

function compareInvoicesDesc(a: Invoice, b: Invoice): number {
  const aMatch = /^([A-Za-z]+)-?(\d{4})-(\d+)$/.exec(a.invoiceNo.trim());
  const bMatch = /^([A-Za-z]+)-?(\d{4})-(\d+)$/.exec(b.invoiceNo.trim());

  if (aMatch && bMatch) {
    const seqDiff = Number(bMatch[3]) - Number(aMatch[3]);
    if (seqDiff !== 0) return seqDiff;
    const yearDiff = Number(bMatch[2]) - Number(aMatch[2]);
    if (yearDiff !== 0) return yearDiff;
    const prefixCmp = aMatch[1].toUpperCase().localeCompare(bMatch[1].toUpperCase());
    if (prefixCmp !== 0) return prefixCmp;
  } else if (aMatch && !bMatch) {
    return -1;
  } else if (!aMatch && bMatch) {
    return 1;
  } else {
    const aTokens = a.invoiceNo.trim().toUpperCase().match(/[A-Z]+|\d+/g) ?? [];
    const bTokens = b.invoiceNo.trim().toUpperCase().match(/[A-Z]+|\d+/g) ?? [];
    const len = Math.min(aTokens.length, bTokens.length);
    for (let i = 0; i < len; i++) {
      const at = aTokens[i];
      const bt = bTokens[i];
      if (/^\d+$/.test(at) && /^\d+$/.test(bt)) {
        const diff = Number(bt) - Number(at);
        if (diff !== 0) return diff;
      } else {
        const cmp = bt.localeCompare(at);
        if (cmp !== 0) return cmp;
      }
    }
    if (aTokens.length !== bTokens.length) return bTokens.length - aTokens.length;
  }

  const issueCmp = b.issueDate.localeCompare(a.issueDate);
  if (issueCmp !== 0) return issueCmp;
  const createdCmp = (b.createdAt ?? "").localeCompare(a.createdAt ?? "");
  if (createdCmp !== 0) return createdCmp;
  return b.id.localeCompare(a.id);
}

export const listInvoices = unstable_cache(
  async (): Promise<Invoice[]> => {
    const snapshot = await adminDb.collection(COL.invoices)
      .where("isDeleted", "==", false)
      .get();
    return snapshot.docs.map(read).sort(compareInvoicesDesc);
  },
  ["invoices-list-v1"],
  { revalidate: 60, tags: ["invoices"] },
);

/**
 * Lightweight projection used only for dashboard financial aggregation.
 * Fetches only the fields needed for revenue/pending-collection calculations.
 */
export const listInvoicesForDashboard = unstable_cache(
  async (): Promise<
    Array<Pick<Invoice, "id" | "status" | "currency" | "amountPaid" | "remainingBalance" | "issueDate">>
  > => {
    const snapshot = await adminDb.collection(COL.invoices)
      .where("isDeleted", "==", false)
      .select("status", "currency", "amountPaid", "remainingBalance", "issueDate")
      .get();
    return snapshot.docs.map((d) => serializeDoc<Invoice>(d));
  },
  ["dashboard-invoices-v1"],
  { revalidate: 60, tags: ["invoices"] },
);

export async function getInvoice(id: string): Promise<Invoice | null> {
  const snapshot = await adminDb.collection(COL.invoices).doc(id).get();
  if (!snapshot.exists || snapshot.data()?.isDeleted) return null;
  return read(snapshot);
}

export async function listStrangerSessionInvoices(sessionId: string): Promise<Invoice[]> {
  if (!sessionId) return [];
  const snapshot = await adminDb
    .collection(COL.invoices)
    .where("strangerSessionId", "==", sessionId)
    .where("isDeleted", "==", false)
    .get();
  return snapshot.docs.map(read).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export type InvoiceActivationState = {
  enabled: boolean;
  activeInvoiceNo: string;
};

export async function getInvoiceActivationState(): Promise<InvoiceActivationState> {
  const snap = await adminDb.collection(COL.counters).doc("invoice-activation").get();
  const data = snap.data();
  return {
    enabled: Boolean(data?.enabled),
    activeInvoiceNo: typeof data?.activeInvoiceNo === "string" ? data.activeInvoiceNo : "",
  };
}

export const GLOBAL_INVOICE_COUNTER_ID = "invoice-global";

export function parseInvoiceSequence(invoiceNo: string): { year: string; seq: number } | null {
  const match = /^ADN-(\d{4})-(\d+)$/.exec(invoiceNo.trim());
  if (!match) return null;
  const seq = Number(match[2]);
  if (!Number.isSafeInteger(seq) || seq <= 0) return null;
  return { year: match[1], seq };
}

export function formatInvoiceNumber(year: string, seq: number): string {
  return `ADN-${year}-${String(seq).padStart(4, "0")}`;
}

export async function suggestInvoiceNumber(issueDate: string): Promise<string> {
  const year = /^\d{4}-\d{2}-\d{2}$/.test(issueDate)
    ? issueDate.slice(0, 4)
    : todayIST().slice(0, 4);
  const currentYear = todayIST().slice(0, 4);
  const [globalCounterSnap, yearCounterSnap, activeInvoicesSnap] = await Promise.all([
    adminDb.collection(COL.counters).doc(GLOBAL_INVOICE_COUNTER_ID).get(),
    adminDb.collection(COL.counters).doc(`invoice-${currentYear}`).get(),
    adminDb.collection(COL.invoices).where("isDeleted", "==", false).select("invoiceNo").get(),
  ]);
  const globalVal = (globalCounterSnap.data()?.value as number | undefined) ?? 0;
  const legacyYearVal = (yearCounterSnap.data()?.value as number | undefined) ?? 0;
  let maxExistingSeq = 0;
  for (const doc of activeInvoicesSnap.docs) {
    const parsed = parseInvoiceSequence(String(doc.data()?.invoiceNo ?? ""));
    if (parsed && parsed.seq > maxExistingSeq) {
      maxExistingSeq = parsed.seq;
    }
  }
  const next = Math.max(globalVal, legacyYearVal, maxExistingSeq) + 1;
  return formatInvoiceNumber(year, next);
}

export type StrangerSessionState = {
  active: boolean;
  sessionId: string;
  invoiceNo: string;
  year: string;
  invoiceCount: number;
};

export async function getStrangerSessionState(): Promise<StrangerSessionState> {
  const snap = await adminDb.collection(COL.counters).doc("invoice-stranger-session").get();
  const data = snap.data();
  return {
    active: Boolean(data?.active && data?.invoiceNo && data?.sessionId),
    sessionId: typeof data?.sessionId === "string" ? data.sessionId : "",
    invoiceNo: typeof data?.invoiceNo === "string" ? data.invoiceNo : "",
    year: typeof data?.year === "string" ? data.year : todayIST().slice(0, 4),
    invoiceCount: typeof data?.invoiceCount === "number" ? data.invoiceCount : 0,
  };
}

export async function ensureActiveStrangerSession(userUid: string): Promise<StrangerSessionState> {
  const year = todayIST().slice(0, 4);
  const sessionRef = adminDb.collection(COL.counters).doc("invoice-stranger-session");
  const counterRef = adminDb.collection(COL.counters).doc(GLOBAL_INVOICE_COUNTER_ID);
  const legacyCounterRef = adminDb.collection(COL.counters).doc(`invoice-${year}`);

  return adminDb.runTransaction(async (tx) => {
    const [sessionSnap, counterSnap, legacySnap, activeInvoicesSnap] = await Promise.all([
      tx.get(sessionRef),
      tx.get(counterRef),
      tx.get(legacyCounterRef),
      tx.get(adminDb.collection(COL.invoices).where("isDeleted", "==", false).select("invoiceNo")),
    ]);
    let maxExistingSeq = 0;
    for (const doc of activeInvoicesSnap.docs) {
      const parsed = parseInvoiceSequence(String(doc.data()?.invoiceNo ?? ""));
      if (parsed && parsed.seq > maxExistingSeq) {
        maxExistingSeq = parsed.seq;
      }
    }
    const currentCounterVal = Math.max(
      (counterSnap.data()?.value as number | undefined) ?? 0,
      (legacySnap.data()?.value as number | undefined) ?? 0,
      maxExistingSeq,
    );
    const nextSeq = currentCounterVal + 1;
    const existing = sessionSnap.data();

    if (
      existing?.active
      && typeof existing.invoiceNo === "string"
      && existing.invoiceNo
      && typeof existing.sessionId === "string"
      && existing.sessionId
    ) {
      const existingCount = typeof existing.invoiceCount === "number" ? existing.invoiceCount : 0;
      const existingSeq = typeof existing.seq === "number" ? existing.seq : 0;

      // If no invoices were saved yet in this session and normal numbering changed (advanced or rolled back),
      // sync the session to the latest current normal invoice number.
      if (existingCount === 0 && existingSeq !== nextSeq) {
        const refreshedNo = formatInvoiceNumber(year, nextSeq);
        tx.set(
          sessionRef,
          {
            invoiceNo: refreshedNo,
            year,
            seq: nextSeq,
            updatedAt: FieldValue.serverTimestamp(),
          },
          { merge: true },
        );
        return {
          active: true,
          sessionId: existing.sessionId,
          invoiceNo: refreshedNo,
          year,
          invoiceCount: 0,
        };
      }

      return {
        active: true,
        sessionId: existing.sessionId,
        invoiceNo: existing.invoiceNo,
        year: typeof existing.year === "string" ? existing.year : year,
        invoiceCount: existingCount,
      };
    }

    const invoiceNo = formatInvoiceNumber(year, nextSeq);
    const sessionId = randomUUID();

    // Do not advance counterRef until the first stranger invoice in this session is actually saved.
    tx.set(sessionRef, {
      active: true,
      sessionId,
      invoiceNo,
      year,
      seq: nextSeq,
      invoiceCount: 0,
      startedAt: FieldValue.serverTimestamp(),
      startedBy: userUid,
    });

    return {
      active: true,
      sessionId,
      invoiceNo,
      year,
      invoiceCount: 0,
    };
  });
}
