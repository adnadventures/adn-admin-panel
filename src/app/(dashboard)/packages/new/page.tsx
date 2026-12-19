import { FirestoreQuotaFallback } from "@/components/shared/firestore-quota-fallback";
import { runWithQuotaFallback } from "@/lib/firestore-quota";
import { requireModuleEditor } from "@/lib/auth/session";
import { getSettings } from "@/lib/settings";
import { PackageForm } from "../package-form";

export default async function NewPackagePage() {
  await requireModuleEditor("packages", ["admin", "manager"]);
  const loaded = await runWithQuotaFallback(() => getSettings());
  if (!loaded.ok) return <FirestoreQuotaFallback />;
  const settings = loaded.data;

  return (
    <PackageForm
      pkg={null}
      rates={settings.fx.rates}
      showPageHeader
      headerTitle="New package"
      headerDescription="Create a tour package."
      backHref="/packages"
      backLabel="Back to Packages"
    />
  );
}