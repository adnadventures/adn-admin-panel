import { FirestoreQuotaFallback } from "@/components/shared/firestore-quota-fallback";
import { runWithQuotaFallback } from "@/lib/firestore-quota";
import { PageHeader } from "@/components/shared/page-header";
import { requireModule } from "@/lib/auth/session";
import { canManageAssignedModules } from "@/types/roles";
import { listPackages } from "@/lib/data/packages";
import { getSettings } from "@/lib/settings";
import { PackagesTable } from "./packages-table";

export default async function PackagesPage() {
  const user = await requireModule("packages");
  const loaded = await runWithQuotaFallback(() => Promise.all([listPackages(), getSettings()]));
  if (!loaded.ok) return <FirestoreQuotaFallback />;
  const [packages, settings] = loaded.data;

  return (
    <>
      <PageHeader
        title="Packages"
        description="Tour packages you sell. Only Active packages can be booked."
      />
      <PackagesTable
        data={packages}
        rates={settings.fx.rates}
        canManage={canManageAssignedModules(user)}
      />
    </>
  );
}