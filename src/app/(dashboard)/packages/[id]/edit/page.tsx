import { FirestoreQuotaFallback } from "@/components/shared/firestore-quota-fallback";
import { runWithQuotaFallback } from "@/lib/firestore-quota";
import { notFound } from "next/navigation";
import { requireModuleEditor } from "@/lib/auth/session";
import { getPackage } from "@/lib/data/packages";
import { getSettings } from "@/lib/settings";
import { PackageForm } from "../../package-form";

export default async function EditPackagePage({ params }: { params: Promise<{ id: string }> }) {
  await requireModuleEditor("packages", ["admin", "manager"]);
  const { id } = await params;
  const loaded = await runWithQuotaFallback(() => Promise.all([getPackage(id), getSettings()]));
  if (!loaded.ok) return <FirestoreQuotaFallback />;
  const [pkg, settings] = loaded.data;
  if (!pkg) notFound();

  return (
    <PackageForm
      pkg={pkg}
      rates={settings.fx.rates}
      showPageHeader
      headerTitle={`Edit ${pkg.name}`}
      backHref={`/packages/${pkg.id}`}
      backLabel="Back to Package"
    />
  );
}