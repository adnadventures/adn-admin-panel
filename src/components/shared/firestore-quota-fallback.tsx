"use client";

import { useRouter } from "next/navigation";
import { FirestoreQuotaBanner } from "./firestore-quota-banner";

export function FirestoreQuotaFallback() {
  const router = useRouter();
  return (
    <div className="py-4">
      <FirestoreQuotaBanner isQuota onRetry={() => router.refresh()} />
    </div>
  );
}
