import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { adminDb } from "@/lib/firebase/admin";
import { isFirestoreQuotaError } from "@/lib/firestore-quota";
import { COL } from "@/lib/firestore/helpers";

export const dynamic = "force-dynamic";

export async function GET() {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ ok: false, reason: "UNAUTHENTICATED" }, { status: 401 });
  }

  try {
    await adminDb.collection(COL.settings).doc("app").get();
    return NextResponse.json({ ok: true });
  } catch (error) {
    if (isFirestoreQuotaError(error)) {
      return NextResponse.json({ ok: false, reason: "QUOTA_EXCEEDED" }, { status: 503 });
    }
    return NextResponse.json({ ok: false, reason: "UNAVAILABLE" }, { status: 503 });
  }
}
