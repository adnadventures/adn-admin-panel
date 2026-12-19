import { FirestoreQuotaFallback } from "@/components/shared/firestore-quota-fallback";
import { runWithQuotaFallback } from "@/lib/firestore-quota";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth/session";
import { listTargetsWithProgress } from "@/lib/data/targets";
import { listEmployeesForTarget } from "@/actions/targets";
import { canAccessModule } from "@/components/layout/nav-items";
import { todayIST } from "@/lib/format";
import { TargetsPanel } from "./targets-panel";

export default async function TargetsPage() {
  const user = await requireUser(["admin", "manager", "employee"]);
  if (user.role === "employee" && !canAccessModule(user, "targets")) {
    redirect("/");
  }

  const isManagement = user.role === "admin" || user.role === "manager";
  const today = todayIST();
  const loaded = await runWithQuotaFallback(async () => {
    const targetsData = await listTargetsWithProgress(
      user.role === "employee" ? { employeeId: user.uid } : undefined,
    );
    const employeesData = isManagement ? await listEmployeesForTarget() : [];
    return [targetsData, employeesData] as const;
  });
  if (!loaded.ok) return <FirestoreQuotaFallback />;
  const [targets, employees] = loaded.data;

  return (
    <TargetsPanel
      targets={targets}
      today={today}
      management={isManagement}
      employees={employees}
      currentUser={{ uid: user.uid, name: user.name, role: user.role }}
    />
  );
}
