import { FirestoreQuotaFallback } from "@/components/shared/firestore-quota-fallback";
import { runWithQuotaFallback } from "@/lib/firestore-quota";
import { notFound } from "next/navigation";
import { requireModuleEditor } from "@/lib/auth/session";
import { getBooking } from "@/lib/data/bookings";
import { listVendors } from "@/lib/data/vendors";
import { BookingForm } from "../../booking-form";

export default async function EditBookingPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ from?: string | string[] }>;
}) {
  await requireModuleEditor("bookings", ["admin", "manager"]);
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const origin = query.from === "details" || query.from === "list" ? query.from : null;
  const loaded = await runWithQuotaFallback(() =>
    Promise.all([
      getBooking(id),
      listVendors({ status: "active" }),
    ]),
  );
  if (!loaded.ok) return <FirestoreQuotaFallback />;
  const [booking, vendors] = loaded.data;
  if (!booking) notFound();

  return (
    <BookingForm
      packages={[]}
      booking={booking}
      vendors={vendors}
      showPageHeader
      headerTitle={`Edit ${booking.title}`}
      headerDescription={booking.bookingNo}
      backHref={origin === "details" ? `/bookings/${id}` : "/bookings"}
      backLabel={origin === "details" ? "Back to Booking Details" : "Back to Bookings"}
      backUseHistory={Boolean(origin)}
    />
  );
}