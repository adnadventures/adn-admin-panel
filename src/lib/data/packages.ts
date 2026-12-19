import "server-only";
import { unstable_cache } from "next/cache";
import { adminDb } from "@/lib/firebase/admin";
import { COL, serializeDoc } from "@/lib/firestore/helpers";
import type { TravelPackage } from "@/types/models";

/** Fills in the new fields for packages saved before group pricing existed */
function normalize(p: TravelPackage): TravelPackage {
  const min = p.minPersons ?? 1;
  return {
    ...p,
    groupType: p.groupType ?? "open_group",
    minPersons: min,
    maxPersons: p.maxPersons ?? 0,
    priceTiers: p.priceTiers?.length
      ? [{ ...p.priceTiers[0], fromPersons: 1 }, ...p.priceTiers.slice(1)]
      : [{ fromPersons: 1, amount: p.price.amount }],
    rooms: p.rooms ?? (p.roomImages?.length
      ? [{ name: "Existing room photos", phone: "", photos: p.roomImages }]
      : []),
    travelProviders: p.travelProviders ?? (p.transportImages?.length
      ? [{ name: "Existing transport photos", phone: "", photos: p.transportImages }]
      : []),
  };
}

const read = (d: FirebaseFirestore.DocumentSnapshot) => normalize(serializeDoc<TravelPackage>(d));

export const listPackages = unstable_cache(
  async (): Promise<TravelPackage[]> => {
    const snap = await adminDb.collection(COL.packages).where("isDeleted", "==", false).get();
    return snap.docs.map(read).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  },
  ["packages-list-v1"],
  { revalidate: 60, tags: ["packages"] },
);

/**
 * Lightweight projection used only for dashboard cost aggregation.
 * Only fetches id and cost — avoids large image/itinerary fields.
 */
export const listPackagesForDashboard = unstable_cache(
  async (): Promise<Pick<TravelPackage, "id" | "cost">[]> => {
    const snap = await adminDb.collection(COL.packages)
      .where("isDeleted", "==", false)
      .select("cost")
      .get();
    return snap.docs.map((d) => ({
      id: d.id,
      cost: d.data().cost as TravelPackage["cost"],
    }));
  },
  ["dashboard-packages-v1"],
  { revalidate: 60, tags: ["packages"] },
);

/** For the booking form in the next phase */
export const listActivePackages = unstable_cache(
  async (): Promise<TravelPackage[]> => {
    const snap = await adminDb
      .collection(COL.packages)
      .where("isDeleted", "==", false)
      .where("status", "==", "active")
      .get();
    return snap.docs.map(read).sort((a, b) => a.name.localeCompare(b.name));
  },
  ["packages-active-v1"],
  { revalidate: 60, tags: ["packages"] },
);

export async function getPackage(id: string): Promise<TravelPackage | null> {
  const snap = await adminDb.collection(COL.packages).doc(id).get();
  if (!snap.exists || snap.data()?.isDeleted) return null;
  return read(snap);
}