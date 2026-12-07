import { PageHeader } from "@/components/shared/page-header";
import { requireModule } from "@/lib/auth/session";
import { listPayslipEmployees, listPayslips, listSalaryConfigs } from "@/lib/data/payslips";
import { todayIST } from "@/lib/format";
import { PayslipsView } from "./payslips-view";

export const metadata = {
  title: "Payslips | ADN Admin Panel",
};

export default async function PayslipsPage() {
  const user = await requireModule("payslips", ["admin", "manager", "employee"]);
  const isManager = user.role === "admin" || user.role === "manager";

  const [payslips, employees, salaryConfigs] = await Promise.all([
    listPayslips(isManager ? undefined : user.uid),
    isManager ? listPayslipEmployees() : Promise.resolve([]),
    isManager ? listSalaryConfigs() : Promise.resolve([]),
  ]);

  return (
    <>
      <PageHeader
        title="Payslips"
        description={
          isManager
            ? "Configure employee salary components, generate monthly payslips, and download PDF statements."
            : "View and download your monthly salary payslips."
        }
      />
      <PayslipsView
        payslips={payslips}
        employees={employees}
        salaryConfigs={salaryConfigs}
        isManager={isManager}
        today={todayIST()}
      />
    </>
  );
}
