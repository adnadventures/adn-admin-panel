import Link from "next/link";
import { PageHeader } from "@/components/shared/page-header";
import { buttonVariants } from "@/components/ui/button";
import { requireModule } from "@/lib/auth/session";
import { getInvoiceActivationState, listInvoices } from "@/lib/data/invoices";
import { todayIST } from "@/lib/format";
import { canDownloadReports, canManageAssignedModules } from "@/types/roles";
import { InvoiceSearch } from "./invoice-search";

export default async function InvoicesPage() {
  const user = await requireModule("invoices");
  const [invoices, activation] = await Promise.all([
    listInvoices(),
    getInvoiceActivationState(),
  ]);
  const canManage = canManageAssignedModules(user);

  return (
    <>
      <PageHeader
        title="Invoices"
        description="Create and manage travel invoices, payments, and supporting documents."
        actions={
          canManage ? (
            <Link href="/invoices/new" className={buttonVariants()}>
              + Create Invoice
            </Link>
          ) : undefined
        }
      />
      <InvoiceSearch
        invoices={invoices}
        canManage={canManage}
        canDownload={canDownloadReports(user)}
        initialActivation={activation}
        today={todayIST()}
      />
    </>
  );
}
