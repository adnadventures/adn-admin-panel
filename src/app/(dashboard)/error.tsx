"use client";

import { useRouter } from "next/navigation";
import { FirestoreQuotaBanner } from "@/components/shared/firestore-quota-banner";
import { isFirestoreQuotaError } from "@/lib/firestore-quota";

export default function DashboardError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const router = useRouter();
  const isQuota = isFirestoreQuotaError(error);

  return (
    <div className="py-4">
      <FirestoreQuotaBanner
        isQuota={isQuota}
        onRetry={() => {
          reset();
          router.refresh();
        }}
      />
    </div>
  );
}
