import Link from "next/link";
import { PageHeader } from "@/components/shared/page-header";
import { buttonVariants } from "@/components/ui/button";
import { requireModule } from "@/lib/auth/session";
import { PackageBuilderList } from "@/components/package-builder/package-builder-list";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Package Builder | ADN Admin Panel",
  description: "Create, manage, and export tour package brochures and PDFs.",
};

export default async function PackageBuilderPage() {
  await requireModule("package-builder");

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
      <PackageBuilderList />
    </>
  );
}
