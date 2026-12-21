import "server-only";
import { DEFAULT_SETTINGS, type AppSettings } from "@/lib/validators/settings";
import { getSettings } from "@/lib/settings";
import { getNextQuotaResetTimestampMs } from "@/lib/firestore-quota";
import { getOfficialFirestoreMetrics, type OfficialFirestoreMetrics } from "./cloud-monitoring";
import {
  DEFAULT_QUOTA_BUDGETS,
  evaluateCategoryUsage,
  getPtDayKey,
  type EvaluatedCategoryUsage,
  type QuotaBudgetsConfig,
} from "./quota-math";
import { flushAndSyncSharedUsage, getAppUsageSnapshot, type DailyUsageCounts } from "./usage-tracker";

export type AuditLogSummary = {
  ptDayKey: string;
  nextResetIso: string;
  activeSource: "official" | "application_estimate";
  official: OfficialFirestoreMetrics;
  appTracked: {
    instanceId: string;
    startedAt: string;
    sharedStoreActive: boolean;
    sharedBucketName: string | null;
    lastSyncError: string | null;
    current: DailyUsageCounts;
    history: DailyUsageCounts[];
  };
  categories: {
    read: EvaluatedCategoryUsage;
    write: EvaluatedCategoryUsage;
    delete: EvaluatedCategoryUsage;
  };
  hasAnyCritical: boolean;
  criticalCategories: Array<"read" | "write" | "delete">;
};

type CachedBudgets = { expiresAt: number; budgets: QuotaBudgetsConfig };
const BUDGET_CACHE_KEY = "__adnQuotaBudgetsCache";

function settingsToBudgets(quotaAlerts?: AppSettings["quotaAlerts"]): QuotaBudgetsConfig {
  const q = { ...DEFAULT_SETTINGS.quotaAlerts!, ...quotaAlerts };
  return {
    read: {
      dailyLimit: q.readDailyLimit,
      criticalRemaining: q.readCriticalRemaining,
      warningRemaining: Math.max(q.readCriticalRemaining * 3, Math.round(q.readDailyLimit * 0.05)),
    },
    write: {
      dailyLimit: q.writeDailyLimit,
      criticalRemaining: q.writeCriticalRemaining,
      warningRemaining: Math.max(q.writeCriticalRemaining * 3, Math.round(q.writeDailyLimit * 0.1)),
    },
    delete: {
      dailyLimit: q.deleteDailyLimit,
      criticalRemaining: q.deleteCriticalRemaining,
      warningRemaining: Math.max(q.deleteCriticalRemaining * 3, 250),
    },
  };
}

/** Reads quota alert thresholds at most once per 60s; never fails if Firestore is exhausted. */
async function getCachedBudgets(): Promise<QuotaBudgetsConfig> {
  const g = globalThis as unknown as Record<string, CachedBudgets | undefined>;
  const now = Date.now();
  const cached = g[BUDGET_CACHE_KEY];
  if (cached && cached.expiresAt > now) {
    return cached.budgets;
  }

  try {
    const settings = await getSettings();
    const budgets = settingsToBudgets(settings.quotaAlerts);
    g[BUDGET_CACHE_KEY] = { expiresAt: now + 60_000, budgets };
    return budgets;
  } catch {
    return cached?.budgets ?? DEFAULT_QUOTA_BUDGETS;
  }
}

export async function getAuditLogSummary(options?: {
  forceOfficialRefresh?: boolean;
  budgetsOverride?: QuotaBudgetsConfig;
}): Promise<AuditLogSummary> {
  const now = Date.now();
  const [official, budgets] = await Promise.all([
    getOfficialFirestoreMetrics(Boolean(options?.forceOfficialRefresh)),
    options?.budgetsOverride ? Promise.resolve(options.budgetsOverride) : getCachedBudgets(),
    flushAndSyncSharedUsage(now).catch(() => {}),
  ]);
  const appTracked = getAppUsageSnapshot(now);
  const useOfficial = official.status === "ok" && official.read !== null;

  const readUsed = useOfficial ? (official.read ?? 0) : appTracked.current.read;
  const writeUsed = useOfficial ? (official.write ?? 0) : appTracked.current.write;
  const deleteUsed = useOfficial ? (official.delete ?? 0) : appTracked.current.delete;

  const read = evaluateCategoryUsage({
    category: "read",
    usedToday: readUsed,
    dailyLimit: budgets.read.dailyLimit,
    criticalThreshold: budgets.read.criticalRemaining,
    warningThreshold: budgets.read.warningRemaining,
  });
  const write = evaluateCategoryUsage({
    category: "write",
    usedToday: writeUsed,
    dailyLimit: budgets.write.dailyLimit,
    criticalThreshold: budgets.write.criticalRemaining,
    warningThreshold: budgets.write.warningRemaining,
  });
  const del = evaluateCategoryUsage({
    category: "delete",
    usedToday: deleteUsed,
    dailyLimit: budgets.delete.dailyLimit,
    criticalThreshold: budgets.delete.criticalRemaining,
    warningThreshold: budgets.delete.warningRemaining,
  });

  const criticalCategories = ([read, write, del] as const)
    .filter((c) => c.status === "CRITICAL")
    .map((c) => c.category);

  return {
    ptDayKey: getPtDayKey(now),
    nextResetIso: new Date(getNextQuotaResetTimestampMs(now)).toISOString(),
    activeSource: useOfficial ? "official" : "application_estimate",
    official,
    appTracked,
    categories: { read, write, delete: del },
    hasAnyCritical: criticalCategories.length > 0,
    criticalCategories,
  };
}
