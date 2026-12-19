import { FirestoreQuotaFallback } from "@/components/shared/firestore-quota-fallback";
import { isFirestoreQuotaError } from "@/lib/firestore-quota";
import Link from "next/link";
import { PageHeader } from "@/components/shared/page-header";
import { buttonVariants } from "@/components/ui/button";
import { requireModule } from "@/lib/auth/session";
import { listBrochurePackages, type BrochurePackageSummary } from "@/lib/data/brochure-packages";
import { PackageBuilderList } from "@/components/package-builder/package-builder-list";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Package Builder | ADN Admin Panel",
  description: "Create, manage, and export tour package brochures and PDFs.",
};

export default async function PackageBuilderPage() {
  await requireModule("package-builder");
  let packages: BrochurePackageSummary[] = [];
  let loadError: string | null = null;

  try {
    packages = await listBrochurePackages();
  } catch (err) {
    if (isFirestoreQuotaError(err)) {
      return <FirestoreQuotaFallback />;
    }
    loadError = err instanceof Error ? err.message : "Failed to load saved packages from Firestore.";
  }

  return (
    <>
      <PageHeader
        title="Package Builder"
        description="Create, manage, and export tour package brochures and A4 PDFs."
        actions={
          <Link href="/package-builder/new" className={buttonVariants()}>
            + Create Package
          </Link>
        }
      />
      <PackageBuilderList packages={packages} initialError={loadError} />
    </>
  );
}
