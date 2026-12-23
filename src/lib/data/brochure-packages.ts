import "server-only";
import { unstable_cache } from "next/cache";
import { adminDb } from "@/lib/firebase/admin";
import { COL, serializeDoc } from "@/lib/firestore/helpers";
import type { BrochureData } from "@/lib/package-builder/brochure-defaults";

export type BrochurePackageRecord = {
  id: string;
  name: string;
  destination: string;
  duration: string;
  basePrice: string;
  data: BrochureData;
  createdAt: string;
  updatedAt: string;
  createdBy: string;
  updatedBy: string;
  isDeleted: boolean;
  saveVersion?: number;
};

export type BrochurePackageSummary = Omit<BrochurePackageRecord, "data">;

const ASSET_PREFIX = "asset://";
const CHUNKED_ASSET_PREFIX = "asset-chunked://";

async function rehydrateAssets(
  docId: string,
  value: unknown,
  assetMap?: Map<string, string>,
): Promise<unknown> {
  if (typeof value === "string" && value.startsWith(CHUNKED_ASSET_PREFIX)) {
    const rest = value.slice(CHUNKED_ASSET_PREFIX.length);
    const sep = rest.lastIndexOf(":");
    if (sep > 0) {
      const key = rest.slice(0, sep);
      const count = Number.parseInt(rest.slice(sep + 1), 10);
      if (Number.isSafeInteger(count) && count > 0) {
        const parts: string[] = [];
        for (let i = 0; i < count; i += 1) {
          const part = assetMap?.get(`${key}__${i}`);
          if (typeof part !== "string") return null;
          parts.push(part);
        }
        return parts.join("");
      }
    }
    return null;
  }
  if (typeof value === "string" && value.startsWith(ASSET_PREFIX)) {
    const key = value.slice(ASSET_PREFIX.length);
    return assetMap?.get(key) ?? null;
  }
  if (Array.isArray(value)) {
    return Promise.all(value.map((item) => rehydrateAssets(docId, item, assetMap)));
  }
  if (value && typeof value === "object") {
    const entries = await Promise.all(
      Object.entries(value as Record<string, unknown>).map(async ([k, v]) => [
        k,
        await rehydrateAssets(docId, v, assetMap),
      ]),
    );
    return Object.fromEntries(entries);
  }
  return value;
}

export const listBrochurePackages = unstable_cache(
  async (): Promise<BrochurePackageSummary[]> => {
    const snap = await adminDb
      .collection(COL.brochurePackages)
      .where("isDeleted", "==", false)
      .select("name", "destination", "duration", "basePrice", "createdAt", "updatedAt", "createdBy", "updatedBy", "isDeleted")
      .get();

    return snap.docs
      .map((doc) => serializeDoc<BrochurePackageSummary>(doc))
      .sort((a, b) => (b.updatedAt || b.createdAt || "").localeCompare(a.updatedAt || a.createdAt || ""));
  },
  ["brochure-packages-list-v1"],
  { revalidate: 60, tags: ["brochure-packages"] },
);

export async function getBrochurePackage(id: string): Promise<BrochurePackageRecord | null> {
  const ref = adminDb.collection(COL.brochurePackages).doc(id);
  const snap = await ref.get();
  if (!snap.exists || snap.data()?.isDeleted) return null;

  const record = serializeDoc<BrochurePackageRecord>(snap);
  const assetsSnap = await ref.collection("assets").get();
  if (assetsSnap.empty) return record;

  const assetMap = new Map<string, string>();
  for (const assetDoc of assetsSnap.docs) {
    const content = assetDoc.data()?.dataUrl;
    if (typeof content === "string") {
      assetMap.set(assetDoc.id, content);
    }
  }

  const hydratedData = (await rehydrateAssets(id, record.data, assetMap)) as BrochureData;
  return { ...record, data: hydratedData };
}
