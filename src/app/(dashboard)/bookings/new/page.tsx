import { FirestoreQuotaFallback } from "@/components/shared/firestore-quota-fallback";
import { runWithQuotaFallback } from "@/lib/firestore-quota";
import { requireModuleEditor } from "@/lib/auth/session";
import { listActivePackages } from "@/lib/data/packages";
import { listVendors } from "@/lib/data/vendors";
import { BookingForm } from "../booking-form";

export default async function NewBookingPage() {
  await requireModuleEditor("bookings", ["admin", "manager"]);
  const loaded = await runWithQuotaFallback(() =>
    Promise.all([
      listActivePackages(),
      listVendors({ status: "active" }),
    ]),
  );
  if (!loaded.ok) return <FirestoreQuotaFallback />;
  const [packages, vendors] = loaded.data;

  return (
    <BookingForm
      packages={packages}
      booking={null}
      vendors={vendors}
      showPageHeader
      headerTitle="New booking"
      headerDescription="Set up the trip. You add members on the next screen."
      backHref="/bookings"
      backLabel="Back to Bookings"
    />
  );
}