"use server";

import { revalidatePath, revalidateTag } from "next/cache";
import { randomUUID } from "node:crypto";
import { adminDb } from "@/lib/firebase/admin";
import { requireModuleEditor } from "@/lib/auth/session";
import {
  COL,
  auditEntry,
  createMeta,
  isValidDocId,
  updateMeta,
} from "@/lib/firestore/helpers";
import type { BrochureData } from "@/lib/package-builder/brochure-defaults";
import type { Role } from "@/types/roles";

type Result =
  | { ok: true; id: string; saveVersion?: number; revision?: number }
  | { ok: false; error: string };
const MANAGE: Role[] = ["admin", "manager", "staff"];
const ASSET_PREFIX = "asset://";
const CHUNKED_ASSET_PREFIX = "asset-chunked://";
const INLINE_DATA_URL_THRESHOLD = 20_000; // offload base64 images to subcollection so main doc stays well under 1 MiB
const MAX_ASSET_DOC_CHARS = 700_000; // keep each asset doc safely under Firestore's 1 MiB limit

function extractSummary(data: BrochureData) {
  const customHeading = data.priceHeading?.trim();
  const dest = data.cover?.destination?.trim() || "";
  const sub = data.cover?.subtitle?.trim() || "";
  const name = customHeading || (dest && sub ? `${dest} ${sub}` : dest || "Untitled Package");

  const nights = String(data.cover?.nights ?? "").trim();
  const days = String(data.cover?.days ?? "").trim();
  const duration =
    nights && days ? `${nights}N / ${days}D` : nights ? `${nights} Nights` : days ? `${days} Days` : "—";

  const basePrice = data.priceRows?.[0]?.rate?.trim() || "—";
  return { name, destination: dest || "—", duration, basePrice };
}

function splitLargeAssets(
  value: unknown,
  assets: Map<string, string>,
): unknown {
  if (typeof value === "string" && value.startsWith("data:") && value.length > INLINE_DATA_URL_THRESHOLD) {
    const key = randomUUID();
    if (value.length <= MAX_ASSET_DOC_CHARS) {
      assets.set(key, value);
      return `${ASSET_PREFIX}${key}`;
    }
    const count = Math.ceil(value.length / MAX_ASSET_DOC_CHARS);
    for (let i = 0; i < count; i += 1) {
      assets.set(
        `${key}__${i}`,
        value.slice(i * MAX_ASSET_DOC_CHARS, (i + 1) * MAX_ASSET_DOC_CHARS),
      );
    }
    return `${CHUNKED_ASSET_PREFIX}${key}:${count}`;
  }
  if (Array.isArray(value)) {
    return value.map((item) => splitLargeAssets(item, assets));
  }
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>).map(([k, v]) => [
        k,
        splitLargeAssets(v, assets),
      ]),
    );
  }
  return value;
}

function formatFirestoreWriteError(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error ?? "");
  if (message.includes("longer than") || message.includes("exceeds the maximum allowed size")) {
    return "Package data or uploaded images exceed Firestore size limits. Please use smaller images.";
  }
  return "Could not save package to Firestore. Your local draft remains available.";
}

export async function createBrochurePackage(
  data: BrochureData,
  draftId?: string,
  revision?: number,
  writerId?: string,
): Promise<Result> {
  const user = await requireModuleEditor("package-builder", MANAGE);
  if (!data || typeof data !== "object" || !data.cover) {
    return { ok: false, error: "Invalid package data" };
  }

  try {
    const assets = new Map<string, string>();
    const cleanData = splitLargeAssets(data, assets) as BrochureData;
    const summary = extractSummary(data);

    if (draftId !== undefined) {
      if (
        !isValidDocId(draftId) ||
        !Number.isSafeInteger(revision) ||
        (revision ?? 0) < 1 ||
        typeof writerId !== "string" ||
        writerId.length < 1 ||
        writerId.length > 128
      ) {
        return { ok: false, error: "Invalid package draft identity" };
      }

      const ref = adminDb.collection(COL.brochurePackages).doc(draftId);
      const auditRef = adminDb.collection(COL.auditLogs).doc();
      const outcome = await adminDb.runTransaction(async (transaction) => {
        const snap = await transaction.get(ref);
        if (snap.exists) {
          const current = snap.data();
          const lastEditor = current?.lastEditor as
            | { writerId?: unknown; revision?: unknown }
            | undefined;
          const currentSaveVersion =
            typeof current?.saveVersion === "number" && Number.isSafeInteger(current.saveVersion)
              ? current.saveVersion
              : 1;
          if (lastEditor?.writerId === writerId && lastEditor.revision === revision) {
            return { saveVersion: currentSaveVersion };
          }
          if (
            !current?.isDeleted &&
            lastEditor?.writerId === writerId &&
            typeof lastEditor.revision === "number" &&
            (revision as number) > lastEditor.revision
          ) {
            const existingAssets = await transaction.get(ref.collection("assets"));
            for (const asset of existingAssets.docs) {
              transaction.delete(asset.ref);
            }
            for (const [assetId, dataUrl] of assets) {
              transaction.set(ref.collection("assets").doc(assetId), { dataUrl });
            }
            const nextSaveVersion = currentSaveVersion + 1;
            transaction.update(ref, {
              ...summary,
              data: cleanData,
              saveVersion: nextSaveVersion,
              lastEditor: { writerId, revision },
              ...updateMeta(user),
            });
            transaction.set(
              auditRef,
              auditEntry(user, "brochure_package.update", "brochurePackage", ref.id, {
                name: summary.name,
                destination: summary.destination,
              }),
            );
            return { saveVersion: nextSaveVersion };
          }
          return { error: "This package ID is already in use. Your local draft is still available." } as const;
        }

        for (const [assetId, dataUrl] of assets) {
          transaction.set(ref.collection("assets").doc(assetId), { dataUrl });
        }
        transaction.set(ref, {
          ...summary,
          data: cleanData,
          saveVersion: 1,
          lastEditor: { writerId, revision },
          ...createMeta(user),
        });
        transaction.set(
          auditRef,
          auditEntry(user, "brochure_package.create", "brochurePackage", ref.id, {
            name: summary.name,
            destination: summary.destination,
          }),
        );
        return { saveVersion: 1 };
      });

      if ("error" in outcome && typeof outcome.error === "string") {
        return { ok: false, error: outcome.error };
      }
      revalidateTag("brochure-packages", "max");
      revalidatePath("/package-builder");
      return { ok: true, id: ref.id, saveVersion: outcome.saveVersion, revision };
    }

    const ref = adminDb.collection(COL.brochurePackages).doc();
    const batch = adminDb.batch();
    batch.set(ref, {
      ...summary,
      data: cleanData,
      saveVersion: 0,
      ...createMeta(user),
    });
    for (const [assetId, dataUrl] of assets) {
      batch.set(ref.collection("assets").doc(assetId), { dataUrl });
    }
    batch.set(
      adminDb.collection(COL.auditLogs).doc(),
      auditEntry(user, "brochure_package.create", "brochurePackage", ref.id, {
        name: summary.name,
        destination: summary.destination,
      }),
    );
    await batch.commit();

    revalidateTag("brochure-packages", "max");
    revalidatePath("/package-builder");
    return { ok: true, id: ref.id };
  } catch (error) {
    console.error("[createBrochurePackage]", error);
    return { ok: false, error: formatFirestoreWriteError(error) };
  }
}

export async function updateBrochurePackage(
  id: string,
  data: BrochureData,
  expectedSaveVersion: number,
  revision: number,
  writerId: string,
): Promise<Result> {
  const user = await requireModuleEditor("package-builder", MANAGE);
  if (
    !isValidDocId(id) ||
    !data ||
    typeof data !== "object" ||
    !data.cover ||
    !Number.isSafeInteger(expectedSaveVersion) ||
    expectedSaveVersion < 0 ||
    !Number.isSafeInteger(revision) ||
    revision < 1 ||
    typeof writerId !== "string" ||
    writerId.length < 1 ||
    writerId.length > 128
  ) {
    return { ok: false, error: "Invalid package data" };
  }

  try {
    const ref = adminDb.collection(COL.brochurePackages).doc(id);
    const assets = new Map<string, string>();
    const cleanData = splitLargeAssets(data, assets) as BrochureData;
    const summary = extractSummary(data);
    const auditRef = adminDb.collection(COL.auditLogs).doc();

    const outcome = await adminDb.runTransaction(async (transaction) => {
      const snap = await transaction.get(ref);
      if (!snap.exists || snap.data()?.isDeleted) {
        return { error: "Package not found in Firestore" } as const;
      }
      const current = snap.data();
      const currentSaveVersion =
        typeof current?.saveVersion === "number" && Number.isSafeInteger(current.saveVersion)
          ? current.saveVersion
          : 0;
      const lastEditor = current?.lastEditor as
        | { writerId?: unknown; revision?: unknown }
        | undefined;

      if (
        lastEditor?.writerId === writerId &&
        lastEditor.revision === revision &&
        (currentSaveVersion === expectedSaveVersion || currentSaveVersion > expectedSaveVersion)
      ) {
        return { saveVersion: currentSaveVersion };
      }
      if (currentSaveVersion !== expectedSaveVersion) {
        return {
          error: "This package was changed in another session. Reload the package before retrying.",
        } as const;
      }
      if (
        lastEditor?.writerId === writerId &&
        typeof lastEditor.revision === "number" &&
        revision <= lastEditor.revision
      ) {
        return { error: "A stale package revision was rejected. Your local draft is still available." } as const;
      }

      const existingAssets = await transaction.get(ref.collection("assets"));
      for (const asset of existingAssets.docs) {
        transaction.delete(asset.ref);
      }
      for (const [assetId, dataUrl] of assets) {
        transaction.set(ref.collection("assets").doc(assetId), { dataUrl });
      }
      const saveVersion = currentSaveVersion + 1;
      transaction.update(ref, {
        ...summary,
        data: cleanData,
        saveVersion,
        lastEditor: { writerId, revision },
        ...updateMeta(user),
      });
      transaction.set(
        auditRef,
        auditEntry(user, "brochure_package.update", "brochurePackage", id, {
          name: summary.name,
          destination: summary.destination,
        }),
      );
      return { saveVersion };
    });

    if ("error" in outcome && typeof outcome.error === "string") {
      return { ok: false, error: outcome.error };
    }

    revalidateTag("brochure-packages", "max");
    revalidatePath("/package-builder");
    return { ok: true, id, saveVersion: outcome.saveVersion, revision };
  } catch (error) {
    console.error("[updateBrochurePackage]", error);
    return { ok: false, error: formatFirestoreWriteError(error) };
  }
}

export async function deleteBrochurePackage(id: string): Promise<Result> {
  if (!isValidDocId(id)) return { ok: false, error: "Invalid package ID" };
  try {
    const user = await requireModuleEditor("package-builder", MANAGE);
    const ref = adminDb.collection(COL.brochurePackages).doc(id);
    const snap = await ref.get();
    if (!snap.exists || snap.data()?.isDeleted) {
      return { ok: false, error: "Package not found" };
    }

    const assetsSnap = await ref.collection("assets").get();
    const batch = adminDb.batch();
    for (const assetDoc of assetsSnap.docs) {
      batch.delete(assetDoc.ref);
    }
    batch.delete(ref);
    batch.set(
      adminDb.collection(COL.auditLogs).doc(),
      auditEntry(user, "brochure_package.delete", "brochurePackage", id),
    );
    await batch.commit();

    revalidateTag("brochure-packages", "max");
  revalidatePath("/package-builder");
    revalidatePath(`/package-builder/${id}/edit`);
    return { ok: true, id };
  } catch (error) {
    console.error("[deleteBrochurePackage]", error);
    return { ok: false, error: "Could not delete package. Please try again." };
  }
}
