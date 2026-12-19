export function isFirestoreQuotaError(error: unknown): boolean {
  if (!error || typeof error !== "object") {
    return typeof error === "string" && /resource_exhausted|quota exceeded/i.test(error);
  }
  const record = error as { code?: unknown; message?: unknown; digest?: unknown };
  const code = record.code;
  const message = typeof record.message === "string" ? record.message : "";
  return (
    code === 8 ||
    code === "8" ||
    code === "RESOURCE_EXHAUSTED" ||
    /resource_exhausted|quota exceeded/i.test(message)
  );
}

function getPtDateTimeParts(ms: number) {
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

  const num = (type: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find((p) => p.type === type)?.value ?? 0);

  return {
    year: num("year"),
    month: num("month"),
    day: num("day"),
    hour: num("hour") % 24,
    minute: num("minute"),
    second: num("second"),
  };
}

/**
 * Firebase Firestore Spark daily quota resets at 00:00:00 America/Los_Angeles (Pacific Time).
 * Computes exact UTC timestamp of the next PT midnight, handling Daylight Saving Time (23h/25h days).
 */
export function getNextQuotaResetTimestampMs(nowMs = Date.now()): number {
  const cur = getPtDateTimeParts(nowMs);
  const nextUtcDate = new Date(Date.UTC(cur.year, cur.month - 1, cur.day + 1));
  const ty = nextUtcDate.getUTCFullYear();
  const tm = nextUtcDate.getUTCMonth() + 1;
  const td = nextUtcDate.getUTCDate();

  // Initial guess: PST (UTC-8), then refine using actual PT wall-clock representation
  let guess = Date.UTC(ty, tm - 1, td, 8, 0, 0);
  for (let i = 0; i < 2; i++) {
    const p = getPtDateTimeParts(guess);
    const desiredAsUtc = Date.UTC(ty, tm - 1, td, 0, 0, 0);
    const actualAsUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
    const diff = desiredAsUtc - actualAsUtc;
    if (diff === 0) break;
    guess += diff;
  }
  return guess;
}

export function getRemainingUntilQuotaResetMs(nowMs = Date.now()): number {
  return Math.max(0, getNextQuotaResetTimestampMs(nowMs) - nowMs);
}

export function formatRemainingDuration(ms: number): {
  hours: number;
  minutes: number;
  seconds: number;
} {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return { hours, minutes, seconds };
}

export async function runWithQuotaFallback<T>(
  fn: () => Promise<T>,
): Promise<{ ok: true; data: T } | { ok: false; isQuota: true }> {
  try {
    return { ok: true, data: await fn() };
  } catch (error) {
    if (isFirestoreQuotaError(error)) {
      return { ok: false, isQuota: true };
    }
    throw error;
  }
}
