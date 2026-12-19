"use client";

import { FirestoreQuotaBanner } from "@/components/shared/firestore-quota-banner";
import { isFirestoreQuotaError } from "@/lib/firestore-quota";

export default function RootError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const isQuota = isFirestoreQuotaError(error);

  return (
    <div className="mx-auto flex min-h-screen max-w-xl items-center justify-center p-6">
      <div className="w-full">
        <FirestoreQuotaBanner isQuota={isQuota} onRetry={() => reset()} />
      </div>
    </div>
  );
}
