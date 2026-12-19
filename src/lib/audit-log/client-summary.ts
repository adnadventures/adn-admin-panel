"use client";

export type AuditAlertSnapshot = {
  hasAnyCritical: boolean;
  criticalCategories: string[];
  fetchedAt: number;
};

const CACHE_TTL_MS = 60_000;

let cachedSnapshot: AuditAlertSnapshot | null = null;
let inFlightFetch: Promise<AuditAlertSnapshot | null> | null = null;
const listeners = new Set<(snapshot: AuditAlertSnapshot) => void>();

function notify(snapshot: AuditAlertSnapshot) {
  for (const listener of listeners) {
    listener(snapshot);
  }
}

export function seedAuditAlertSnapshot(data: {
  hasAnyCritical?: boolean;
  criticalCategories?: string[];
}) {
  const snapshot: AuditAlertSnapshot = {
    hasAnyCritical: Boolean(data.hasAnyCritical),
    criticalCategories: data.hasAnyCritical ? (data.criticalCategories ?? ["quota"]) : [],
    fetchedAt: Date.now(),
  };
  cachedSnapshot = snapshot;
  notify(snapshot);
}

export function subscribeAuditAlert(listener: (snapshot: AuditAlertSnapshot) => void): () => void {
  listeners.add(listener);
  if (cachedSnapshot) {
    listener(cachedSnapshot);
  }
  return () => {
    listeners.delete(listener);
  };
}

export async function fetchSharedAuditAlert(force = false): Promise<AuditAlertSnapshot | null> {
  const now = Date.now();
  if (!force && cachedSnapshot && now - cachedSnapshot.fetchedAt < CACHE_TTL_MS) {
    return cachedSnapshot;
  }
  if (inFlightFetch) {
    return inFlightFetch;
  }

  inFlightFetch = (async () => {
    try {
      const res = await fetch("/api/audit-log/summary", { cache: "no-store" });
      if (!res.ok) return cachedSnapshot;
      const data = (await res.json()) as {
        hasAnyCritical?: boolean;
        criticalCategories?: string[];
      };
      const snapshot: AuditAlertSnapshot = {
        hasAnyCritical: Boolean(data.hasAnyCritical),
        criticalCategories: data.hasAnyCritical ? (data.criticalCategories ?? ["quota"]) : [],
        fetchedAt: Date.now(),
      };
      cachedSnapshot = snapshot;
      notify(snapshot);
      return snapshot;
    } catch {
      return cachedSnapshot;
    } finally {
      inFlightFetch = null;
    }
  })();

  return inFlightFetch;
}
