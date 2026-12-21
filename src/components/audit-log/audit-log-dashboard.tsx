"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AlertTriangle, CheckCircle2, Clock, RefreshCw, Server, Settings2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { seedAuditAlertSnapshot } from "@/lib/audit-log/client-summary";
import type { AuditLogSummary } from "@/lib/audit-log/summary";
import type { EvaluatedCategoryUsage, OperationCategory } from "@/lib/audit-log/quota-math";
import { cn } from "@/lib/utils";

const CATEGORY_META: Record<
  OperationCategory,
  { title: string; subtitle: string; officialMetric: string }
> = {
  read: {
    title: "READ Operations",
    subtitle: "Document reads, collection queries, and count aggregations",
    officialMetric: "firestore.googleapis.com/document/read_count",
  },
  write: {
    title: "WRITE Operations",
    subtitle: "Document creates, updates, batches, and transaction writes",
    officialMetric: "firestore.googleapis.com/document/write_count",
  },
  delete: {
    title: "DELETE Operations",
    subtitle: "Document deletions across batches, transactions, and single deletes",
    officialMetric: "firestore.googleapis.com/document/delete_count",
  },
};

function formatStatusBadge(status: EvaluatedCategoryUsage["status"]) {
  if (status === "CRITICAL") {
    return (
      <Badge variant="destructive" className="gap-1 font-semibold">
        <AlertTriangle className="size-3" />
        CRITICAL
      </Badge>
    );
  }
  if (status === "WARNING") {
    return (
      <Badge className="gap-1 bg-amber-500 text-white hover:bg-amber-600">
        <AlertTriangle className="size-3" />
        WARNING
      </Badge>
    );
  }
  return (
    <Badge variant="outline" className="gap-1 border-emerald-500/40 text-emerald-700 dark:text-emerald-300">
      <CheckCircle2 className="size-3" />
      NORMAL
    </Badge>
  );
}

export function AuditLogDashboard({ initial }: { initial: AuditLogSummary }) {
  const [summary, setSummary] = useState<AuditLogSummary>(initial);
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    seedAuditAlertSnapshot(initial);
  }, [initial]);

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      const res = await fetch("/api/audit-log/summary?refresh=1", { cache: "no-store" });
      if (res.ok) {
        const next = (await res.json()) as AuditLogSummary;
        setSummary(next);
        seedAuditAlertSnapshot(next);
      }
    } finally {
      setRefreshing(false);
    }
  };

  const orderedCategories: OperationCategory[] = ["read", "write", "delete"];
  const resetLocalStr = new Date(summary.nextResetIso).toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    dateStyle: "medium",
    timeStyle: "short",
  });
  const resetPtStr = new Date(summary.nextResetIso).toLocaleString("en-US", {
    timeZone: "America/Los_Angeles",
    dateStyle: "medium",
    timeStyle: "short",
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <Badge variant="secondary" className="gap-1.5">
            <Clock className="size-3.5" />
            PT Day: {summary.ptDayKey}
          </Badge>
          <span>
            Next Reset: <strong>{resetPtStr} PT</strong> ({resetLocalStr} IST)
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link href="/settings" className={buttonVariants({ variant: "outline", size: "sm" })}>
            <Settings2 className="mr-2 size-4" />
            Configure Thresholds
          </Link>
          <Button type="button" size="sm" onClick={handleRefresh} disabled={refreshing}>
            <RefreshCw className={cn("mr-2 size-4", refreshing && "animate-spin")} />
            {refreshing ? "Refreshing…" : "Refresh Usage"}
          </Button>
        </div>
      </div>

      {summary.hasAnyCritical && (
        <Card className="border-red-500/60 bg-red-50/70 dark:bg-red-950/30">
          <CardHeader className="pb-3">
            <div className="flex items-start gap-3">
              <AlertTriangle className="mt-0.5 size-5 shrink-0 text-red-600 dark:text-red-400" />
              <div className="space-y-1">
                <CardTitle className="text-base text-red-900 dark:text-red-200">
                  Critical Remaining Balance Alert ({summary.criticalCategories.map((c) => c.toUpperCase()).join(", ")})
                </CardTitle>
                <CardDescription className="text-sm text-red-800/90 dark:text-red-200/80">
                  Source:{" "}
                  <strong>
                    {summary.activeSource === "official"
                      ? "Official Google Cloud Monitoring"
                      : "Application-Tracked Estimate (Official metrics unavailable/delayed)"}
                  </strong>
                  . Highlighted categories below have reached their configured critical remaining-balance threshold.
                </CardDescription>
              </div>
            </div>
          </CardHeader>
        </Card>
      )}

      {/* Three Independent Usage Cards */}
      <div className="grid gap-4 lg:grid-cols-3">
        {orderedCategories.map((cat) => {
          const item = summary.categories[cat];
          const meta = CATEGORY_META[cat];
          const isCritical = item.status === "CRITICAL";
          const isWarning = item.status === "WARNING";
          const officialVal = summary.official[cat];
          const appVal = summary.appTracked.current[cat];

          return (
            <Card
              key={cat}
              className={cn(
                "transition-all",
                isCritical && "border-2 border-red-500 bg-red-50/30 shadow-sm dark:bg-red-950/20",
                isWarning && "border-amber-500/60 bg-amber-50/20 dark:bg-amber-950/10",
              )}
            >
              <CardHeader className="pb-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <CardTitle className="text-base">{meta.title}</CardTitle>
                    <CardDescription className="mt-0.5 text-xs">{meta.subtitle}</CardDescription>
                  </div>
                  {formatStatusBadge(item.status)}
                </div>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid grid-cols-3 gap-2 rounded-lg border bg-background/70 p-3 text-center">
                  <div>
                    <p className="text-muted-foreground text-[11px] uppercase">Used Today</p>
                    <p className="font-mono text-base font-bold">{item.usedToday.toLocaleString()}</p>
                  </div>
                  <div>
                    <p className="text-muted-foreground text-[11px] uppercase">Daily Limit</p>
                    <p className="font-mono text-base font-semibold">{item.dailyLimit.toLocaleString()}</p>
                  </div>
                  <div>
                    <p className="text-muted-foreground text-[11px] uppercase">Remaining</p>
                    <p
                      className={cn(
                        "font-mono text-base font-bold",
                        isCritical
                          ? "text-red-600 dark:text-red-400"
                          : isWarning
                            ? "text-amber-600 dark:text-amber-400"
                            : "text-emerald-700 dark:text-emerald-300",
                      )}
                    >
                      {item.remaining.toLocaleString()}
                    </p>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-muted-foreground">
                      Budget usage ({summary.activeSource === "official" ? "Official" : "App Estimate"})
                    </span>
                    <span className="font-mono font-semibold">{item.usagePercent.toFixed(1)}%</span>
                  </div>
                  <div className="h-2.5 w-full overflow-hidden rounded-full bg-muted">
                    <div
                      className={cn(
                        "h-full transition-all",
                        isCritical
                          ? "bg-red-600"
                          : isWarning
                            ? "bg-amber-500"
                            : "bg-emerald-600",
                      )}
                      style={{ width: `${Math.min(100, Math.max(0, item.usagePercent))}%` }}
                    />
                  </div>
                  <p className="text-muted-foreground text-[11px]">
                    Critical alert when remaining &le; <strong>{item.criticalThreshold.toLocaleString()}</strong>
                  </p>
                </div>

                <div className="space-y-1 border-t pt-3 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">Official Cloud Monitoring:</span>
                    <span className="font-mono font-medium">
                      {officialVal !== null ? officialVal.toLocaleString() : "Unavailable"}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">
                      {summary.appTracked.sharedStoreActive
                        ? "App-Tracked (Shared):"
                        : `App-Tracked (Instance ${summary.appTracked.instanceId}):`}
                    </span>
                    <span className="font-mono font-medium">{appVal.toLocaleString()}</span>
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                    <span>Last updated:</span>
                    <span>
                      {new Date(
                        summary.activeSource === "official"
                          ? summary.official.fetchedAt
                          : summary.appTracked.current.lastUpdatedAt,
                      ).toLocaleTimeString("en-IN")}
                    </span>
                  </div>
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* Data Sources & Limitations Disclosure */}
      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Server className="size-4" />
              Official Firestore Usage Metrics (Cloud Monitoring API)
            </CardTitle>
            <CardDescription>
              Project: <code>{summary.official.projectId}</code> · Status:{" "}
              <strong className="uppercase">{summary.official.status.replace("_", " ")}</strong>
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2 text-sm text-muted-foreground">
            <p>{summary.official.note}</p>
            <p className="text-xs">
              Metrics queried: <code>document/read_count</code>, <code>document/write_count</code>,{" "}
              <code>document/delete_count</code> since <code>{summary.official.ptDayStartIso}</code> (cached 60s; 0 Firestore reads/writes used).
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Application-Tracked Operations (Zero Extra Firestore Cost)</CardTitle>
            <CardDescription>
              {summary.appTracked.sharedStoreActive ? (
                <>Mode: <code>Shared Cross-Instance (R2)</code> · Node: <code>{summary.appTracked.instanceId}</code></>
              ) : (
                <>Instance ID: <code>{summary.appTracked.instanceId}</code></>
              )}
              {" "}· Started: {new Date(summary.appTracked.startedAt).toLocaleString("en-IN")}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2 text-sm text-muted-foreground">
            <p>
              Counts are recorded from successful <code>adminDb</code> reads, batch/transaction writes, and deletes
              {summary.appTracked.sharedStoreActive
                ? " and merged across all users and server instances into shared Cloudflare R2 storage without writing counter documents to Firestore."
                : " in server memory without writing counter documents to Firestore."}
              {" "}Failed operations recorded today: <strong>{summary.appTracked.current.failed}</strong>.
            </p>
            <p className="text-xs">
              {summary.appTracked.sharedStoreActive
                ? "Shared across all browsers, users, and serverless instances with 0 extra Firestore operations. Resets daily at 00:00 America/Los_Angeles."
                : "Limitation: Per warm server instance only; enable shared storage or Cloud Billing for cross-instance totals."}
            </p>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
