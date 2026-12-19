import { PageHeader } from "@/components/shared/page-header";
import { requireUser } from "@/lib/auth/session";
import { getAuditLogSummary } from "@/lib/audit-log/summary";
import { AuditLogDashboard } from "@/components/audit-log/audit-log-dashboard";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Audit Log | ADN Admin Panel",
  description: "Monitor daily Firestore READ, WRITE, and DELETE usage budgets and alerts.",
};

export default async function AuditLogPage() {
  await requireUser(["admin"]);
  const summary = await getAuditLogSummary();

  return (
    <>
      <PageHeader
        title="Audit Log — Firestore Usage & Alerts"
        description="Independent daily READ, WRITE, and DELETE monitoring budgets resetting at 00:00 America/Los_Angeles."
      />
      <AuditLogDashboard initial={summary} />
    </>
  );
}
