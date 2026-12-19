import { FirestoreQuotaFallback } from "@/components/shared/firestore-quota-fallback";
import { runWithQuotaFallback } from "@/lib/firestore-quota";
import { requireModule } from "@/lib/auth/session";
import { listCrmLeads } from "@/lib/data/crm";
import { LeadsView } from "./leads-view";

export const metadata = {
  title: "Leads Management | CRM",
};

export default async function LeadsPage() {
  const user = await requireModule("crm");
  const loaded = await runWithQuotaFallback(() =>
    listCrmLeads(user.role === "employee" ? { viewerUid: user.uid } : undefined),
  );
  if (!loaded.ok) return <FirestoreQuotaFallback />;
  const leads = loaded.data;
  return <LeadsView initialLeads={leads} />;
}
