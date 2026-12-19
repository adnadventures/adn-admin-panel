export type OperationCategory = "read" | "write" | "delete";

export type QuotaAlertStatus = "NORMAL" | "WARNING" | "CRITICAL";

export type CategoryBudgetConfig = {
  dailyLimit: number;
  criticalRemaining: number;
  warningRemaining: number;
};

export type QuotaBudgetsConfig = {
  read: CategoryBudgetConfig;
  write: CategoryBudgetConfig;
  delete: CategoryBudgetConfig;
};

export const DEFAULT_QUOTA_BUDGETS: QuotaBudgetsConfig = {
  read: { dailyLimit: 50_000, criticalRemaining: 500, warningRemaining: 2_500 },
  write: { dailyLimit: 20_000, criticalRemaining: 500, warningRemaining: 2_000 },
  delete: { dailyLimit: 20_000, criticalRemaining: 50, warningRemaining: 250 },
};

export type EvaluatedCategoryUsage = {
  category: OperationCategory;
  dailyLimit: number;
  usedToday: number;
  remaining: number;
  usagePercent: number;
  criticalThreshold: number;
  warningThreshold: number;
  status: QuotaAlertStatus;
};

function getPtParts(ms: number) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Los_Angeles",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).formatToParts(new Date(ms));

  const str = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === type)?.value ?? "00";

  return {
    year: Number(str("year")),
    month: Number(str("month")),
    day: Number(str("day")),
    hour: Number(str("hour")) % 24,
    minute: Number(str("minute")),
    second: Number(str("second")),
    yearStr: str("year"),
    monthStr: str("month"),
    dayStr: str("day"),
  };
}

/** Returns YYYY-MM-DD in America/Los_Angeles (resets at 00:00:00 PT, DST-aware). */
export function getPtDayKey(ms = Date.now()): string {
  const p = getPtParts(ms);
  return `${p.yearStr}-${p.monthStr}-${p.dayStr}`;
}

/** Returns exact UTC Date for 00:00:00 America/Los_Angeles of the current PT day. */
export function getCurrentPtDayStartDate(nowMs = Date.now()): Date {
  const cur = getPtParts(nowMs);
  let guess = Date.UTC(cur.year, cur.month - 1, cur.day, 8, 0, 0);
  for (let i = 0; i < 2; i++) {
    const p = getPtParts(guess);
    const desiredAsUtc = Date.UTC(cur.year, cur.month - 1, cur.day, 0, 0, 0);
    const actualAsUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
    const diff = desiredAsUtc - actualAsUtc;
    if (diff === 0) break;
    guess += diff;
  }
  return new Date(guess);
}

export function evaluateCategoryUsage(params: {
  category: OperationCategory;
  usedToday: number;
  dailyLimit: number;
  criticalThreshold: number;
  warningThreshold?: number;
}): EvaluatedCategoryUsage {
  const dailyLimit = Math.max(1, Math.floor(params.dailyLimit));
  const usedToday = Math.max(0, Math.floor(params.usedToday));
  const remaining = Math.max(0, dailyLimit - usedToday);
  const usagePercent = Math.min(100, (usedToday / dailyLimit) * 100);
  const criticalThreshold = Math.max(0, Math.floor(params.criticalThreshold));
  const warningThreshold = Math.max(
    criticalThreshold,
    Math.floor(params.warningThreshold ?? criticalThreshold * 3),
  );

  let status: QuotaAlertStatus = "NORMAL";
  if (remaining <= criticalThreshold) {
    status = "CRITICAL";
  } else if (remaining <= warningThreshold) {
    status = "WARNING";
  }

  return {
    category: params.category,
    dailyLimit,
    usedToday,
    remaining,
    usagePercent,
    criticalThreshold,
    warningThreshold,
    status,
  };
}
