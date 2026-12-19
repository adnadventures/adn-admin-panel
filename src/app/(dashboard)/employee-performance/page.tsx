import { FirestoreQuotaFallback } from "@/components/shared/firestore-quota-fallback";
import { runWithQuotaFallback } from "@/lib/firestore-quota";
import { redirect } from "next/navigation";
import { PageHeader } from "@/components/shared/page-header";
import { requireModule } from "@/lib/auth/session";
import { listPerformanceEmployees } from "@/lib/data/employee-performance";
import { EmployeeDirectoryView } from "@/components/employee-performance/employee-directory-view";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Employee Performance | ADN Admin Panel",
  description: "A–Z Employee directory, targets, leads, bookings, revenue, and payslips.",
};

export default async function EmployeePerformancePage() {
  const user = await requireModule("employee-performance", ["admin", "manager", "employee"]);

  // Employees can only view their own performance profile
  if (user.role === "employee") {
    redirect(`/employee-performance/${user.uid}`);
  }

  const loaded = await runWithQuotaFallback(() => listPerformanceEmployees());
  if (!loaded.ok) return <FirestoreQuotaFallback />;
  const employees = loaded.data;

  return (
    <>
      <PageHeader
        title="Employee Performance"
        description="A–Z directory of employees created in Settings → Employees with targets, leads, bookings, and payslips."
      />
      <EmployeeDirectoryView employees={employees} />
    </>
  );
}
