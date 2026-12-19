"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, Clock, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formatRemainingDuration, getNextQuotaResetTimestampMs } from "@/lib/firestore-quota";

const RETRY_DELAYS_MS = [15_000, 30_000, 60_000] as const;

export function FirestoreQuotaBanner({
  isQuota,
  onRetry,
}: {
  isQuota: boolean;
  onRetry: () => void;
}) {
  const router = useRouter();
  const [remainingMs, setRemainingMs] = useState<number | null>(null);
  const [reconnecting, setReconnecting] = useState(false);
  const onRetryRef = useRef(onRetry);
  const retryTimerRef = useRef<number | null>(null);
  const attemptRef = useRef(0);
  const probingRef = useRef(false);
  const unmountedRef = useRef(false);
  const probeRef = useRef<() => Promise<void>>(async () => {});

  useEffect(() => {
    onRetryRef.current = onRetry;
  }, [onRetry]);

  const probeAndRecover = useCallback(async () => {
    if (probingRef.current || unmountedRef.current) return;
    probingRef.current = true;
    setReconnecting(true);
    try {
      const res = await fetch("/api/health/firestore", { cache: "no-store" });
      if (unmountedRef.current) return;
      if (res.ok) {
        const body = (await res.json()) as { ok?: boolean };
        if (body.ok) {
          onRetryRef.current();
          return;
        }
      }
      if (res.status === 401) {
        router.push("/login");
        return;
      }
      const delay = RETRY_DELAYS_MS[Math.min(attemptRef.current, RETRY_DELAYS_MS.length - 1)];
      attemptRef.current += 1;
      retryTimerRef.current = window.setTimeout(() => {
        void probeRef.current();
      }, delay);
    } catch {
      if (unmountedRef.current) return;
      const delay = RETRY_DELAYS_MS[Math.min(attemptRef.current, RETRY_DELAYS_MS.length - 1)];
      attemptRef.current += 1;
      retryTimerRef.current = window.setTimeout(() => {
        void probeRef.current();
      }, delay);
    } finally {
      probingRef.current = false;
    }
  }, [router]);

  useEffect(() => {
    probeRef.current = probeAndRecover;
  }, [probeAndRecover]);

  useEffect(() => {
    unmountedRef.current = false;
    if (!isQuota) return;

    const targetResetMs = getNextQuotaResetTimestampMs();
    let triggeredResetProbe = false;

    const tick = () => {
      const now = Date.now();
      const nextRemaining = Math.max(0, targetResetMs - now);
      setRemainingMs(nextRemaining);

      if (nextRemaining === 0 && !triggeredResetProbe) {
        triggeredResetProbe = true;
        void probeAndRecover();
      }
    };

    const raf = window.requestAnimationFrame(tick);
    const timer = window.setInterval(tick, 1000);
    return () => {
      unmountedRef.current = true;
      window.cancelAnimationFrame(raf);
      window.clearInterval(timer);
      if (retryTimerRef.current !== null) {
        window.clearTimeout(retryTimerRef.current);
        retryTimerRef.current = null;
      }
    };
  }, [isQuota, probeAndRecover]);

  if (!isQuota) {
    return (
      <Card className="border-destructive/40 bg-destructive/5">
        <CardHeader>
          <div className="flex items-start gap-3">
            <div className="rounded-lg bg-destructive/15 p-2 text-destructive">
              <AlertTriangle className="size-5" />
            </div>
            <div className="space-y-1">
              <CardTitle className="text-base">Could not load this page</CardTitle>
              <CardDescription className="text-sm text-foreground/80">
                A temporary server error occurred. Please try again.
              </CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <Button type="button" variant="outline" size="sm" onClick={onRetry}>
            <RefreshCw className="mr-2 size-4" />
            Try again
          </Button>
        </CardContent>
      </Card>
    );
  }

  const formatted = remainingMs !== null ? formatRemainingDuration(remainingMs) : null;
  const pad = (n: number) => String(n).padStart(2, "0");

  return (
    <Card className="border-amber-500/40 bg-amber-50/60 dark:bg-amber-950/20">
      <CardHeader>
        <div className="flex items-start gap-3">
          <div className="rounded-lg bg-amber-500/15 p-2 text-amber-700 dark:text-amber-300">
            <Clock className="size-5" />
          </div>
          <div className="space-y-1.5">
            <CardTitle className="text-base text-amber-950 dark:text-amber-100">
              {reconnecting
                ? "Firestore Quota Reset Reached — Reconnecting…"
                : "Your Firestore Quota Reached — Please Wait"}
            </CardTitle>
            <CardDescription className="text-sm text-amber-900/90 dark:text-amber-200/90">
              {reconnecting
                ? "Verifying Firestore availability and automatically restoring your data…"
                : "Daily Firestore read quota has been reached. All pages and navigation remain open. The page will automatically reload when the daily quota resets (00:00 PT)."}
            </CardDescription>
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="inline-flex flex-wrap items-center gap-3 rounded-lg border border-amber-500/30 bg-background/80 px-4 py-2.5 text-sm">
          <span className="text-muted-foreground font-medium">Balance time remaining:</span>
          <span className="font-mono text-base font-bold text-amber-700 dark:text-amber-300">
            {formatted ? `${formatted.hours}h ${pad(formatted.minutes)}m ${pad(formatted.seconds)}s` : "--h --m --s"}
          </span>
        </div>
        <div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={reconnecting}
            onClick={() => {
              if (retryTimerRef.current !== null) {
                window.clearTimeout(retryTimerRef.current);
                retryTimerRef.current = null;
              }
              attemptRef.current = 0;
              void probeAndRecover();
            }}
          >
            <RefreshCw className={`mr-2 size-4 ${reconnecting ? "animate-spin" : ""}`} />
            {reconnecting ? "Checking Firestore…" : "Retry now"}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
