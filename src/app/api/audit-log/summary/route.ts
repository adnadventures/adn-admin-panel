import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { getAuditLogSummary } from "@/lib/audit-log/summary";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user || user.role !== "admin") {
    return NextResponse.json({ error: "Forbidden" }, { status: user ? 403 : 401 });
  }

  const refresh = request.nextUrl.searchParams.get("refresh") === "1";
  const summary = await getAuditLogSummary({ forceOfficialRefresh: refresh });
  return NextResponse.json(summary);
}
