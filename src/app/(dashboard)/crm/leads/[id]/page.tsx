import { notFound } from "next/navigation";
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
  const { id } = await params;

  const [{ lead, chatter, activities }, stages, orderSources] = await Promise.all([
    getLeadDetailWithChatter(id),
    listCrmStages(),
    listOrderSources(),
  ]);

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
