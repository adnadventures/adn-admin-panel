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

/**
 * Firebase Firestore Spark daily quota resets at 00:00 America/Los_Angeles (Pacific Time).
 * Computes milliseconds remaining until the next Pacific Time midnight.
 */
export function getRemainingUntilQuotaResetMs(nowMs = Date.now()): number {
  const now = new Date(nowMs);
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Los_Angeles",
    hour12: false,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(now);

  const hour = Number(parts.find((p) => p.type === "hour")?.value ?? 0) % 24;
  const minute = Number(parts.find((p) => p.type === "minute")?.value ?? 0);
  const second = Number(parts.find((p) => p.type === "second")?.value ?? 0);

  const elapsedTodayMs = ((hour * 60 + minute) * 60 + second) * 1000;
  const dayMs = 24 * 60 * 60 * 1000;
  const remaining = dayMs - elapsedTodayMs;
  return remaining > 0 ? remaining : dayMs;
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
