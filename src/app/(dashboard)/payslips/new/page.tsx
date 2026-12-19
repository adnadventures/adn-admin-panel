import { FirestoreQuotaFallback } from "@/components/shared/firestore-quota-fallback";
import { runWithQuotaFallback } from "@/lib/firestore-quota";
import { requireModule } from "@/lib/auth/session";
import { listPayslipEmployees, listSalaryConfigs } from "@/lib/data/payslips";
import { todayIST } from "@/lib/format";
import { PayslipEditorView } from "@/components/payslips/payslip-editor-view";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Generate Payslip | ADN Admin Panel",
};

export default async function NewPayslipPage() {
  await requireModule("payslips", ["admin", "manager"]);
  const loaded = await runWithQuotaFallback(() =>
    Promise.all([
      listPayslipEmployees(),
      listSalaryConfigs(),
    ]),
  );
  if (!loaded.ok) return <FirestoreQuotaFallback />;
  const [employees, salaryConfigs] = loaded.data;

  return (
    <PayslipEditorView
      mode="create"
      employees={employees}
      salaryConfigs={salaryConfigs}
      today={todayIST()}
    />
  );
}

