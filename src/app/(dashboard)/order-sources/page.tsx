import { FirestoreQuotaFallback } from "@/components/shared/firestore-quota-fallback";
import { runWithQuotaFallback } from "@/lib/firestore-quota";
import { PageHeader } from "@/components/shared/page-header";
import { requireModule } from "@/lib/auth/session";
import { canManageAssignedModules } from "@/types/roles";
import { listOrderSources } from "@/lib/data/order-sources";
import { OrderSourcesTable } from "./order-sources-table";

export default async function OrderSourcesPage() {
  const user = await requireModule("order-sources");
  const loaded = await runWithQuotaFallback(() => listOrderSources());
  if (!loaded.ok) return <FirestoreQuotaFallback />;
  const sources = loaded.data;

  return (
    <>
      <PageHeader
        title="Order Sources"
        description="Where your bookings come from. Used in analytics to see which channels work."
      />
      <OrderSourcesTable
        data={sources}
        canManage={canManageAssignedModules(user)}
      />
    </>
  );
}