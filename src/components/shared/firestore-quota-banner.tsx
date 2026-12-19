"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, Clock, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formatRemainingDuration, getRemainingUntilQuotaResetMs } from "@/lib/firestore-quota";

export function FirestoreQuotaBanner({
  isQuota,
  onRetry,
}: {
  isQuota: boolean;
  onRetry: () => void;
}) {
  const [remainingMs, setRemainingMs] = useState<number>(() => getRemainingUntilQuotaResetMs());

  useEffect(() => {
    if (!isQuota) return;
    const timer = window.setInterval(() => {
      setRemainingMs(getRemainingUntilQuotaResetMs());
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isQuota]);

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

  const { hours, minutes, seconds } = formatRemainingDuration(remainingMs);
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
              Your Firestore Quota Reached — Please Wait
            </CardTitle>
            <CardDescription className="text-sm text-amber-900/90 dark:text-amber-200/90">
              Daily Firestore read quota has been reached. All pages and navigation remain open.
              Please wait for the daily quota reset (midnight Pacific Time) or upgrade to Blaze in Firebase Console.
            </CardDescription>
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="inline-flex flex-wrap items-center gap-3 rounded-lg border border-amber-500/30 bg-background/80 px-4 py-2.5 text-sm">
          <span className="text-muted-foreground font-medium">Balance time remaining:</span>
          <span className="font-mono text-base font-bold text-amber-700 dark:text-amber-300">
            {hours}h {pad(minutes)}m {pad(seconds)}s
          </span>
        </div>
        <div>
          <Button type="button" variant="outline" size="sm" onClick={onRetry}>
            <RefreshCw className="mr-2 size-4" />
            Retry now
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
