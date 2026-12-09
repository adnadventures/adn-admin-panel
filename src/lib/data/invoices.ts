import "server-only";
import { randomUUID } from "node:crypto";
import { FieldValue } from "firebase-admin/firestore";
import { adminDb } from "@/lib/firebase/admin";
import { COL, serializeDoc } from "@/lib/firestore/helpers";
import type { Invoice } from "@/types/models";
import { todayIST } from "@/lib/format";

const read = (doc: FirebaseFirestore.DocumentSnapshot) => serializeDoc<Invoice>(doc);

export async function listInvoices(): Promise<Invoice[]> {
  const snapshot = await adminDb.collection(COL.invoices)
    .where("isDeleted", "==", false)
    .get();
  return snapshot.docs.map(read).sort((a, b) => b.issueDate.localeCompare(a.issueDate));
}

/**
 * Lightweight projection used only for dashboard financial aggregation.
 * Fetches only the fields needed for revenue/pending-collection calculations.
 */
export async function listInvoicesForDashboard(): Promise<Pick<Invoice, "id" | "status" | "currency" | "amountPaid" | "remainingBalance" | "issueDate">> {
  const snapshot = await adminDb.collection(COL.invoices)
    .where("isDeleted", "==", false)
    .select("status", "currency", "amountPaid", "remainingBalance", "issueDate")
    .get();
  return snapshot.docs.map((d) => serializeDoc<Invoice>(d)) as unknown as Promise<Pick<Invoice, "id" | "status" | "currency" | "amountPaid" | "remainingBalance" | "issueDate">>;
}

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

export function formatInvoiceNumber(year: string, seq: number): string {
  return `ADN-${year}-${String(seq).padStart(4, "0")}`;
}

export async function suggestInvoiceNumber(issueDate: string): Promise<string> {
  const year = /^\d{4}-\d{2}-\d{2}$/.test(issueDate)
    ? issueDate.slice(0, 4)
    : todayIST().slice(0, 4);
  const counter = await adminDb.collection(COL.counters).doc(`invoice-${year}`).get();
  const next = ((counter.data()?.value as number | undefined) ?? 0) + 1;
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
  const counterRef = adminDb.collection(COL.counters).doc(`invoice-${year}`);

  return adminDb.runTransaction(async (tx) => {
    const [sessionSnap, counterSnap] = await Promise.all([
      tx.get(sessionRef),
      tx.get(counterRef),
    ]);
    const currentCounterVal = (counterSnap.data()?.value as number | undefined) ?? 0;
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

      // If no invoices were saved yet in this session and normal numbering has advanced,
      // sync the session to the latest current normal invoice number.
      if (existingCount === 0 && existingSeq <= currentCounterVal) {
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
