import { requireModule } from "@/lib/auth/session";
import { PackageBuilderView } from "@/components/package-builder/package-builder-view";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Edit Package | Package Builder | ADN Admin Panel",
  description: "Edit a saved tour package brochure and export as A4 PDF.",
};

export default async function EditPackageBuilderPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireModule("package-builder");
  const { id } = await params;

  return <PackageBuilderView mode="edit" packageId={id} />;
}
