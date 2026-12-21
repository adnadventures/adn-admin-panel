import { getCurrentPtDayStartDate } from "./quota-math";

export type OfficialMetricsStatus = "ok" | "permission_denied" | "billing_required" | "delayed" | "unavailable";

export type OfficialFirestoreMetrics = {
  status: OfficialMetricsStatus;
  projectId: string;
  read: number | null;
  write: number | null;
  delete: number | null;
  note: string;
  fetchedAt: string;
  ptDayStartIso: string;
};

type CachedMetrics = {
  expiresAt: number;
  data: OfficialFirestoreMetrics;
};

const CACHE_TTL_MS = 60_000;
const GLOBAL_CACHE_KEY = "__adnOfficialFirestoreMetricsCache";

async function fetchMetricSum(
  client: import("google-auth-library").AuthClient,
  projectId: string,
  metricType: string,
  startIso: string,
  endIso: string,
): Promise<{ sum: number | null; hasPoints: boolean }> {
  const url =
    `https://monitoring.googleapis.com/v3/projects/${projectId}/timeSeries` +
    `?filter=metric.type%3D%22${encodeURIComponent(metricType)}%22` +
    `&interval.startTime=${encodeURIComponent(startIso)}` +
    `&interval.endTime=${encodeURIComponent(endIso)}` +
    `&aggregation.alignmentPeriod=3600s` +
    `&aggregation.perSeriesAligner=ALIGN_SUM`;

  const response = await client.request({ url });
  const body = response.data as {
    timeSeries?: Array<{
      points?: Array<{ value?: { int64Value?: string; doubleValue?: number } }>;
    }>;
  };

  const seriesList = body?.timeSeries ?? [];
  if (seriesList.length === 0) {
    return { sum: null, hasPoints: false };
  }

  let total = 0;
  let pointsFound = false;
  for (const series of seriesList) {
    for (const point of series.points ?? []) {
      pointsFound = true;
      const val =
        point.value?.int64Value != null
          ? Number.parseInt(point.value.int64Value, 10)
          : (point.value?.doubleValue ?? 0);
      if (Number.isFinite(val)) total += val;
    }
  }

  return { sum: pointsFound ? total : null, hasPoints: pointsFound };
}

export async function getOfficialFirestoreMetrics(forceRefresh = false): Promise<OfficialFirestoreMetrics> {
  const g = globalThis as unknown as Record<string, CachedMetrics | undefined>;
  const now = Date.now();
  const cached = g[GLOBAL_CACHE_KEY];
  if (!forceRefresh && cached && cached.expiresAt > now) {
    return cached.data;
  }

  const projectId =
    process.env.FIREBASE_PROJECT_ID || process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || "unknown";
  const ptDayStartIso = getCurrentPtDayStartDate(now).toISOString();
  const endIso = new Date(now).toISOString();

  try {
    const { GoogleAuth } = await import("google-auth-library");
    const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
    const privateKey = process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, "\n");
    const auth = new GoogleAuth({
      ...(clientEmail && privateKey
        ? { credentials: { client_email: clientEmail, private_key: privateKey } }
        : {}),
      scopes: ["https://www.googleapis.com/auth/monitoring.read"],
    });
    const client = (await auth.getClient()) as import("google-auth-library").AuthClient;

    const [readRes, writeRes, deleteRes] = await Promise.all([
      fetchMetricSum(client, projectId, "firestore.googleapis.com/document/read_count", ptDayStartIso, endIso),
      fetchMetricSum(client, projectId, "firestore.googleapis.com/document/write_count", ptDayStartIso, endIso),
      fetchMetricSum(client, projectId, "firestore.googleapis.com/document/delete_count", ptDayStartIso, endIso),
    ]);

    const anyPoints = readRes.hasPoints || writeRes.hasPoints || deleteRes.hasPoints;
    const data: OfficialFirestoreMetrics = {
      status: anyPoints ? "ok" : "delayed",
      projectId,
      read: anyPoints ? (readRes.sum ?? 0) : null,
      write: anyPoints ? (writeRes.sum ?? 0) : null,
      delete: anyPoints ? (deleteRes.sum ?? 0) : null,
      note: anyPoints
        ? "Official Google Cloud Monitoring counts (may trail real-time by several minutes)."
        : "Cloud Monitoring API connected, but official Firestore metric points are delayed or not yet ingested for this PT day.",
      fetchedAt: endIso,
      ptDayStartIso,
    };
    g[GLOBAL_CACHE_KEY] = { expiresAt: now + CACHE_TTL_MS, data };
    return data;
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    const statusCode = (err as { response?: { status?: number }; code?: number })?.response?.status
      ?? (err as { code?: number })?.code;
    const isBillingRequired = /billing/i.test(msg);
    const isPermissionDenied =
      !isBillingRequired &&
      (statusCode === 403 || msg.includes("403") || msg.includes("PERMISSION_DENIED") || msg.includes("IAM"));

    const data: OfficialFirestoreMetrics = {
      status: isBillingRequired
        ? "billing_required"
        : isPermissionDenied
          ? "permission_denied"
          : "unavailable",
      projectId,
      read: null,
      write: null,
      delete: null,
      note: isBillingRequired
        ? `Cloud Monitoring API requires Google Cloud Billing on project ${projectId} (Spark plan projects cannot query monitoring.googleapis.com without billing enabled).`
        : isPermissionDenied
          ? `Cloud Monitoring API returned 403 Permission Denied. Grant 'roles/monitoring.viewer' to firebase-adminsdk-fbsvc@${projectId}.iam.gserviceaccount.com in GCP IAM to enable official counts.`
          : `Cloud Monitoring API unavailable (${msg}).`,
      fetchedAt: endIso,
      ptDayStartIso,
    };
    g[GLOBAL_CACHE_KEY] = { expiresAt: now + CACHE_TTL_MS, data };
    return data;
  }
}
