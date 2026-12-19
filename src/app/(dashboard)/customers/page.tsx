import { PageHeader } from "@/components/shared/page-header";
import { requireModule } from "@/lib/auth/session";
import { canEditAssignedModules, canManageAssignedModules } from "@/types/roles";
import { CustomersView } from "./customers-view";

export default async function CustomersPage() {
  const user = await requireModule("customers");

  return (
    <>
      <PageHeader title="Customers" description="Search by name or phone number." />
      <CustomersView
        initial={null}
        canEdit={canEditAssignedModules(user)}
        canManage={canManageAssignedModules(user)}
      />
    </>
  );
}