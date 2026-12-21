import { randomUUID } from "node:crypto";
import { GetObjectCommand, PutObjectCommand, type S3Client } from "@aws-sdk/client-s3";
import { getAboutUsContactStorageConfig } from "@/lib/r2/about-us-contact-storage";
import { createInvoiceStorageConfig } from "@/lib/r2/invoice-storage";
import { getPtDayKey, type OperationCategory } from "./quota-math";

export type DailyUsageCounts = {
  dayKey: string;
  read: number;
  write: number;
  delete: number;
  failed: number;
  lastUpdatedAt: string;
};

type UsageDelta = {
  dayKey: string;
  read: number;
  write: number;
  delete: number;
  failed: number;
  lastUpdatedAt: string;
};

type UsageStoreState = {
  instanceId: string;
  startedAt: string;
  sharedStoreActive: boolean;
  sharedBucketName: string | null;
  lastSyncError: string | null;
  current: DailyUsageCounts;
  pendingDelta: UsageDelta;
  history: Record<string, DailyUsageCounts>;
  flushTimer: ReturnType<typeof setTimeout> | null;
  flushPromise: Promise<void> | null;
};

const GLOBAL_KEY = "__adnFirestoreAppUsageStore";
const FLUSH_DEBOUNCE_MS = 1_500;
const MAX_ETAG_RETRIES = 6;

function emptyCounts(dayKey: string, nowMs: number): DailyUsageCounts {
  return {
    dayKey,
    read: 0,
    write: 0,
    delete: 0,
    failed: 0,
    lastUpdatedAt: new Date(nowMs).toISOString(),
  };
}

function emptyDelta(dayKey: string, nowMs: number): UsageDelta {
  return {
    dayKey,
    read: 0,
    write: 0,
    delete: 0,
    failed: 0,
    lastUpdatedAt: new Date(nowMs).toISOString(),
  };
}

function getStore(nowMs = Date.now()): UsageStoreState {
  const g = globalThis as unknown as Record<string, UsageStoreState | undefined>;
  const dayKey = getPtDayKey(nowMs);
  const existing = g[GLOBAL_KEY];

  if (!existing) {
    const initial = emptyCounts(dayKey, nowMs);
    const created: UsageStoreState = {
      instanceId: randomUUID().slice(0, 8),
      startedAt: new Date(nowMs).toISOString(),
      sharedStoreActive: false,
      sharedBucketName: null,
      lastSyncError: null,
      current: initial,
      pendingDelta: emptyDelta(dayKey, nowMs),
      history: { [dayKey]: { ...initial } },
      flushTimer: null,
      flushPromise: null,
    };
    g[GLOBAL_KEY] = created;
    return created;
  }

  if (existing.current.dayKey !== dayKey) {
    // Preserve previous PT day in history and reset current day at 00:00 America/Los_Angeles
    existing.history[existing.current.dayKey] = { ...existing.current };
    const next = emptyCounts(dayKey, nowMs);
    existing.current = next;
    existing.pendingDelta = emptyDelta(dayKey, nowMs);
    existing.history[dayKey] = { ...next };

    // Keep last 30 PT days in memory
    const keys = Object.keys(existing.history).sort();
    while (keys.length > 30) {
      const oldest = keys.shift();
      if (oldest) delete existing.history[oldest];
    }
  }

  return existing;
}

export function sharedUsageObjectKey(dayKey: string): string {
  return `audit-log/usage-${dayKey}.json`;
}

export function resolveAuditStorageConfig():
  | { ok: true; client: S3Client; bucketName: string; source: "package" | "invoice" }
  | { ok: false; error: string } {
  try {
    const pkg = getAboutUsContactStorageConfig();
    return { ok: true, client: pkg.client, bucketName: pkg.bucketName, source: "package" };
  } catch (pkgErr) {
    const inv = createInvoiceStorageConfig();
    if (inv.ok) {
      return { ok: true, client: inv.client, bucketName: inv.bucketName, source: "invoice" };
    }
    return {
      ok: false,
      error: pkgErr instanceof Error ? pkgErr.message : inv.error,
    };
  }
}

async function readSharedFromR2(
  storage: { client: S3Client; bucketName: string },
  dayKey: string,
  nowMs: number,
): Promise<{ counts: DailyUsageCounts; etag: string | null }> {
  try {
    const res = await storage.client.send(
      new GetObjectCommand({
        Bucket: storage.bucketName,
        Key: sharedUsageObjectKey(dayKey),
      }),
    );
    const text = await res.Body?.transformToString("utf8");
    if (!text) {
      return { counts: emptyCounts(dayKey, nowMs), etag: res.ETag ?? null };
    }
    const parsed = JSON.parse(text) as Partial<DailyUsageCounts>;
    return {
      counts: {
        dayKey,
        read: Math.max(0, Math.floor(Number(parsed.read) || 0)),
        write: Math.max(0, Math.floor(Number(parsed.write) || 0)),
        delete: Math.max(0, Math.floor(Number(parsed.delete) || 0)),
        failed: Math.max(0, Math.floor(Number(parsed.failed) || 0)),
        lastUpdatedAt:
          typeof parsed.lastUpdatedAt === "string"
            ? parsed.lastUpdatedAt
            : new Date(nowMs).toISOString(),
      },
      etag: res.ETag ?? null,
    };
  } catch (err: unknown) {
    const status = (err as { $metadata?: { httpStatusCode?: number } })?.$metadata?.httpStatusCode;
    const name = err instanceof Error ? err.name : "";
    if (status === 404 || name === "NoSuchKey" || name === "NotFound") {
      return { counts: emptyCounts(dayKey, nowMs), etag: null };
    }
    throw err;
  }
}

async function runFlushAndSync(nowMs = Date.now()): Promise<void> {
  const store = getStore(nowMs);
  const dayKey = store.current.dayKey;
  const storage = resolveAuditStorageConfig();
  if (!storage.ok) {
    store.sharedStoreActive = false;
    store.sharedBucketName = null;
    store.lastSyncError = storage.error;
    return;
  }

  store.sharedBucketName = storage.bucketName;

  for (let round = 0; round < 2; round++) {
    const deltaToFlush = {
      read: store.pendingDelta.read,
      write: store.pendingDelta.write,
      delete: store.pendingDelta.delete,
      failed: store.pendingDelta.failed,
      lastUpdatedAt: store.pendingDelta.lastUpdatedAt,
    };
    const hasDelta =
      deltaToFlush.read > 0 ||
      deltaToFlush.write > 0 ||
      deltaToFlush.delete > 0 ||
      deltaToFlush.failed > 0;

    if (round > 0 && !hasDelta) return;

    for (let attempt = 0; attempt < MAX_ETAG_RETRIES; attempt++) {
      let remote: { counts: DailyUsageCounts; etag: string | null };
      try {
        remote = await readSharedFromR2(storage, dayKey, nowMs);
      } catch (err: unknown) {
        store.lastSyncError = err instanceof Error ? err.message : "Failed to read shared R2 usage";
        return;
      }

      if (!hasDelta) {
        store.sharedStoreActive = true;
        store.lastSyncError = null;
        store.current = {
          ...remote.counts,
          read: Math.max(remote.counts.read, store.current.read),
          write: Math.max(remote.counts.write, store.current.write),
          delete: Math.max(remote.counts.delete, store.current.delete),
          failed: Math.max(remote.counts.failed, store.current.failed),
        };
        store.history[dayKey] = { ...store.current };
        return;
      }

      const merged: DailyUsageCounts = {
        dayKey,
        read: remote.counts.read + deltaToFlush.read,
        write: remote.counts.write + deltaToFlush.write,
        delete: remote.counts.delete + deltaToFlush.delete,
        failed: remote.counts.failed + deltaToFlush.failed,
        lastUpdatedAt:
          deltaToFlush.lastUpdatedAt > remote.counts.lastUpdatedAt
            ? deltaToFlush.lastUpdatedAt
            : remote.counts.lastUpdatedAt,
      };

      try {
        await storage.client.send(
          new PutObjectCommand({
            Bucket: storage.bucketName,
            Key: sharedUsageObjectKey(dayKey),
            Body: JSON.stringify(merged),
            ContentType: "application/json",
            CacheControl: "private, no-store",
            ...(remote.etag ? { IfMatch: remote.etag } : { IfNoneMatch: "*" }),
          }),
        );

        // Subtract flushed delta only after optimistic write succeeds
        if (store.pendingDelta.dayKey === dayKey) {
          store.pendingDelta.read = Math.max(0, store.pendingDelta.read - deltaToFlush.read);
          store.pendingDelta.write = Math.max(0, store.pendingDelta.write - deltaToFlush.write);
          store.pendingDelta.delete = Math.max(0, store.pendingDelta.delete - deltaToFlush.delete);
          store.pendingDelta.failed = Math.max(0, store.pendingDelta.failed - deltaToFlush.failed);
        }

        store.sharedStoreActive = true;
        store.lastSyncError = null;
        store.current = {
          ...merged,
          read: merged.read + store.pendingDelta.read,
          write: merged.write + store.pendingDelta.write,
          delete: merged.delete + store.pendingDelta.delete,
          failed: merged.failed + store.pendingDelta.failed,
        };
        store.history[dayKey] = { ...store.current };
        break;
      } catch (err: unknown) {
        const status = (err as { $metadata?: { httpStatusCode?: number } })?.$metadata?.httpStatusCode;
        if ((status === 412 || status === 409) && attempt < MAX_ETAG_RETRIES - 1) {
          await new Promise((r) => setTimeout(r, 20 + Math.floor(Math.random() * 40)));
          continue;
        }
        store.lastSyncError = err instanceof Error ? err.message : "Failed to write shared R2 usage";
        return;
      }
    }
  }
}

export async function flushAndSyncSharedUsage(nowMs = Date.now()): Promise<void> {
  const store = getStore(nowMs);
  if (store.flushTimer) {
    clearTimeout(store.flushTimer);
    store.flushTimer = null;
  }
  if (store.flushPromise) {
    await store.flushPromise;
    return;
  }
  store.flushPromise = runFlushAndSync(nowMs).finally(() => {
    store.flushPromise = null;
  });
  await store.flushPromise;
}

function scheduleSharedFlush(): void {
  const store = getStore();
  if (store.flushTimer) return;
  store.flushTimer = setTimeout(() => {
    store.flushTimer = null;
    void flushAndSyncSharedUsage().catch(() => {});
  }, FLUSH_DEBOUNCE_MS);
  if (typeof store.flushTimer === "object" && "unref" in store.flushTimer) {
    store.flushTimer.unref();
  }
}

export function recordFirestoreOps(
  ops: Partial<Record<OperationCategory | "failed", number>>,
  nowMs = Date.now(),
): void {
  const store = getStore(nowMs);
  const r = Math.max(0, Math.floor(ops.read ?? 0));
  const w = Math.max(0, Math.floor(ops.write ?? 0));
  const d = Math.max(0, Math.floor(ops.delete ?? 0));
  const f = Math.max(0, Math.floor(ops.failed ?? 0));
  if (r === 0 && w === 0 && d === 0 && f === 0) return;

  const iso = new Date(nowMs).toISOString();
  store.current.read += r;
  store.current.write += w;
  store.current.delete += d;
  store.current.failed += f;
  store.current.lastUpdatedAt = iso;
  store.history[store.current.dayKey] = { ...store.current };

  store.pendingDelta.read += r;
  store.pendingDelta.write += w;
  store.pendingDelta.delete += d;
  store.pendingDelta.failed += f;
  store.pendingDelta.lastUpdatedAt = iso;

  scheduleSharedFlush();
}

export function getAppUsageSnapshot(nowMs = Date.now()): {
  instanceId: string;
  startedAt: string;
  sharedStoreActive: boolean;
  sharedBucketName: string | null;
  lastSyncError: string | null;
  current: DailyUsageCounts;
  history: DailyUsageCounts[];
} {
  const store = getStore(nowMs);
  return {
    instanceId: store.instanceId,
    startedAt: store.startedAt,
    sharedStoreActive: store.sharedStoreActive,
    sharedBucketName: store.sharedBucketName,
    lastSyncError: store.lastSyncError,
    current: { ...store.current },
    history: Object.values(store.history).sort((a, b) => b.dayKey.localeCompare(a.dayKey)),
  };
}

export function resetAppUsageForTests(): void {
  const g = globalThis as unknown as Record<string, UsageStoreState | undefined>;
  const existing = g[GLOBAL_KEY];
  if (existing?.flushTimer) {
    clearTimeout(existing.flushTimer);
  }
  delete g[GLOBAL_KEY];
}
