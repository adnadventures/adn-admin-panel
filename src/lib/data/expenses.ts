import "server-only";
import { unstable_cache } from "next/cache";
import { adminDb } from "@/lib/firebase/admin";
import { COL, serializeDoc } from "@/lib/firestore/helpers";
import type { FinanceExpense } from "@/types/models";

export const listExpenses = unstable_cache(
  async (): Promise<FinanceExpense[]> => {
    const snapshot = await adminDb.collection(COL.transactions)
      .where("isDeleted", "==", false)
      .where("type", "==", "expense")
      .get();
    return snapshot.docs
      .map((doc) => serializeDoc<FinanceExpense>(doc))
      .sort((a, b) => b.date.localeCompare(a.date));
  },
  ["expenses-list-v1"],
  { revalidate: 60, tags: ["expenses"] },
);

/**
 * Lightweight projection used only for dashboard financial aggregation.
 * Only fetches bookingId, money, date, type — avoids large description/notes fields.
 */
export const listExpensesForDashboard = unstable_cache(
  async (): Promise<FinanceExpense[]> => {
    const snapshot = await adminDb.collection(COL.transactions)
      .where("isDeleted", "==", false)
      .where("type", "==", "expense")
      .select("bookingId", "money", "date", "type", "isDeleted")
      .get();
    return snapshot.docs.map((doc) => serializeDoc<FinanceExpense>(doc));
  },
  ["dashboard-expenses-v1"],
  { revalidate: 60, tags: ["expenses"] },
);

export async function listExpensesForBooking(bookingId: string): Promise<FinanceExpense[]> {
  const snapshot = await adminDb.collection(COL.transactions)
    .where("bookingId", "==", bookingId)
    .where("isDeleted", "==", false)
    .where("type", "==", "expense")
    .get();
  return snapshot.docs
    .map((doc) => serializeDoc<FinanceExpense>(doc))
    .sort((a, b) => b.date.localeCompare(a.date));
}

export async function getExpense(id: string): Promise<FinanceExpense | null> {
  const snapshot = await adminDb.collection(COL.transactions).doc(id).get();
  if (!snapshot.exists || snapshot.data()?.isDeleted || snapshot.data()?.type !== "expense") {
    return null;
  }
  return serializeDoc<FinanceExpense>(snapshot);
}
