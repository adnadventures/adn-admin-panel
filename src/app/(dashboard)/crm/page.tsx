import { FirestoreQuotaFallback } from "@/components/shared/firestore-quota-fallback";
import { runWithQuotaFallback } from "@/lib/firestore-quota";
import { requireModule } from "@/lib/auth/session";
import { listCrmActivities, listCrmEmployees, listCrmStages, listPipelineLeads } from "@/lib/data/crm";
import { listOrderSources } from "@/lib/data/order-sources";
import { CrmKanbanPipeline } from "./crm-kanban-pipeline";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "CRM Pipeline | ADN Admin Panel",
};

export default async function CrmPage() {
  const user = await requireModule("crm");
  const isEmployeeView = user.role === "employee";
  const isAdmin = user.role === "admin";
  const viewerUid = isEmployeeView ? user.uid : undefined;
  const loaded = await runWithQuotaFallback(() =>
    Promise.all([
      listCrmStages(),
      listPipelineLeads(viewerUid),
      isEmployeeView ? Promise.resolve([]) : listCrmEmployees(),
      listCrmActivities(viewerUid ? { viewerUid } : undefined),
      listOrderSources(),
    ]),
  );
  if (!loaded.ok) return <FirestoreQuotaFallback />;
  const [stages, leads, employees, activities, orderSources] = loaded.data;

  return (
    <CrmKanbanPipeline
      initialStages={stages}
      initialLeads={leads}
      initialEmployees={employees}
      initialActivities={activities}
      initialOrderSources={orderSources
        .filter((s) => s.active)
        .map((s) => ({ id: s.id, name: s.name }))}
      isEmployeeView={isEmployeeView}
      isAdmin={isAdmin}
      currentUserUid={user.uid}
    />
  );
}

