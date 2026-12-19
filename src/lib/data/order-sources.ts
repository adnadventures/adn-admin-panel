import "server-only";
import { unstable_cache } from "next/cache";
import { adminDb } from "@/lib/firebase/admin";
import { COL, serializeDoc } from "@/lib/firestore/helpers";
import type { OrderSource } from "@/types/models";

export const listOrderSources = unstable_cache(
  async (): Promise<OrderSource[]> => {
    const snap = await adminDb
      .collection(COL.orderSources)
      .where("isDeleted", "==", false)
      .get();

    return snap.docs
      .map((d) => serializeDoc<OrderSource>(d))
      .sort((a, b) => a.name.localeCompare(b.name));
  },
  ["order-sources-list-v1"],
  { revalidate: 60, tags: ["order-sources"] },
);