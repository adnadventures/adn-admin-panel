import { FirestoreQuotaFallback } from "@/components/shared/firestore-quota-fallback";
import { runWithQuotaFallback } from "@/lib/firestore-quota";
import { notFound } from "next/navigation";
import { requireModule } from "@/lib/auth/session";
import { getLeadDetailWithChatter, listCrmStages } from "@/lib/data/crm";
import { listOrderSources } from "@/lib/data/order-sources";
import { LeadDetailView } from "./lead-detail-view";

interface PageProps {
  params: Promise<{ id: string }>;
}

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Lead Details | ADN Admin Panel",
};

export default async function LeadDetailPage({ params }: PageProps) {
  const user = await requireModule("crm");
  const { id } = await params;

  const loaded = await runWithQuotaFallback(() =>
    Promise.all([
      getLeadDetailWithChatter(id, user.role === "employee" ? user.uid : undefined),
      listCrmStages(),
      listOrderSources(),
    ]),
  );
  if (!loaded.ok) return <FirestoreQuotaFallback />;
  const [{ lead, chatter, activities }, stages, orderSources] = loaded.data;

  if (!lead) {
    notFound();
  }

  return (
    <LeadDetailView
      initialLead={lead}
      stages={stages}
      initialChatter={chatter}
      initialActivities={activities}
      orderSources={orderSources
        .filter((s) => s.active)
        .map((s) => ({ id: s.id, name: s.name }))}
    />
  );
}
