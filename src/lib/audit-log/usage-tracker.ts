import { randomUUID } from "node:crypto";
import { getPtDayKey, type OperationCategory } from "./quota-math";

export type DailyUsageCounts = {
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
  current: DailyUsageCounts;
  history: Record<string, DailyUsageCounts>;
};

const GLOBAL_KEY = "__adnFirestoreAppUsageStore";

function getStore(nowMs = Date.now()): UsageStoreState {
  const g = globalThis as unknown as Record<string, UsageStoreState | undefined>;
  const dayKey = getPtDayKey(nowMs);
  const existing = g[GLOBAL_KEY];

  if (!existing) {
    const initial: DailyUsageCounts = {
      dayKey,
      read: 0,
      write: 0,
      delete: 0,
      failed: 0,
      lastUpdatedAt: new Date(nowMs).toISOString(),
    };
    const created: UsageStoreState = {
      instanceId: randomUUID().slice(0, 8),
      startedAt: new Date(nowMs).toISOString(),
      current: initial,
      history: { [dayKey]: { ...initial } },
    };
    g[GLOBAL_KEY] = created;
    return created;
  }

  if (existing.current.dayKey !== dayKey) {
    // Preserve previous PT day in history and reset current day at 00:00 America/Los_Angeles
    existing.history[existing.current.dayKey] = { ...existing.current };
    const next: DailyUsageCounts = {
      dayKey,
      read: 0,
      write: 0,
      delete: 0,
      failed: 0,
      lastUpdatedAt: new Date(nowMs).toISOString(),
    };
    existing.current = next;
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

  store.current.read += r;
  store.current.write += w;
  store.current.delete += d;
  store.current.failed += f;
  store.current.lastUpdatedAt = new Date(nowMs).toISOString();
  store.history[store.current.dayKey] = { ...store.current };
}

export function getAppUsageSnapshot(nowMs = Date.now()): {
  instanceId: string;
  startedAt: string;
  current: DailyUsageCounts;
  history: DailyUsageCounts[];
} {
  const store = getStore(nowMs);
  return {
    instanceId: store.instanceId,
    startedAt: store.startedAt,
    current: { ...store.current },
    history: Object.values(store.history).sort((a, b) => b.dayKey.localeCompare(a.dayKey)),
  };
}

export function resetAppUsageForTests(): void {
  const g = globalThis as unknown as Record<string, UsageStoreState | undefined>;
  delete g[GLOBAL_KEY];
}
