import { FirestoreQuotaFallback } from "@/components/shared/firestore-quota-fallback";
import { runWithQuotaFallback } from "@/lib/firestore-quota";
import { getSettings } from "@/lib/settings";
import { requireModule } from "@/lib/auth/session";
import { PackageBuilderView } from "@/components/package-builder/package-builder-view";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Create Package | Package Builder | ADN Admin Panel",
  description: "Create a new tour package brochure and export as A4 PDF.",
};

export default async function NewPackageBuilderPage() {
  await requireModule("package-builder");
  const loaded = await runWithQuotaFallback(() => getSettings());
  if (!loaded.ok) return <FirestoreQuotaFallback />;

  return <PackageBuilderView mode="create" />;
}
