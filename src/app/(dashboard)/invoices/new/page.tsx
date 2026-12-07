import { requireModuleEditor } from "@/lib/auth/session";
import { listBookings } from "@/lib/data/bookings";
import { getSettings } from "@/lib/settings";
import { todayIST } from "@/lib/format";
import { getInvoiceActivationState, suggestInvoiceNumber } from "@/lib/data/invoices";
import { listPackages } from "@/lib/data/packages";
import { convertMoneyEntryAmount } from "@/lib/finance/fx";
import type { InvoiceBookingOption } from "@/types/models";
import { InvoiceForm } from "../invoice-form";

export default async function NewInvoicePage() {
  await requireModuleEditor("invoices", ["admin", "manager"]);
  const today = todayIST();
  const [bookings, packages, settings, invoiceNo, activation] = await Promise.all([
    listBookings(),
    listPackages(),
    getSettings(),
    suggestInvoiceNumber(today),
    getInvoiceActivationState(),
  ]);
  const packageById = new Map(packages.map((pkg) => [pkg.id, pkg]));
  const options: InvoiceBookingOption[] = bookings.map((booking) => {
    const packageCost = packageById.get(booking.packageId)?.cost;
    const defaultPackageCost = packageCost
      ? convertMoneyEntryAmount(packageCost, booking.currency, settings.fx.rates)
      : undefined;
    return {
      id: booking.id,
      bookingNo: booking.bookingNo,
      title: booking.title,
      contactName: booking.contactName,
      destination: booking.destination,
      packageName: packageById.get(booking.packageId)?.name,
      travelStart: booking.travelStart,
      travelEnd: booking.travelEnd,
      memberCount: booking.memberCount,
      totalAmount: booking.totalAmount,
      currency: booking.currency,
      defaultPackageCost,
      packageCostConversionMissing: Boolean(packageCost && defaultPackageCost === undefined),
      status: booking.status,
    };
  });

  return (
    <InvoiceForm
      bookings={options}
      business={settings.business}
      defaultTax={settings.gst}
      fxRates={settings.fx.rates}
      today={today}
      suggestedInvoiceNo={invoiceNo}
      showPageHeader
      headerTitle="Create Invoice"
      headerDescription="Create an invoice manually or prefill it from a booking."
      backHref="/invoices"
      backLabel="Back to Invoices"
      activationBanner={
        activation.enabled && activation.activeInvoiceNo ? (
          <div className="mb-4 rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-2.5 text-sm text-amber-900 dark:text-amber-200">
            <strong>Invoice Number Activation is ON:</strong> This invoice will be saved with active number{" "}
            <span className="font-mono font-semibold">{activation.activeInvoiceNo}</span>.
          </div>
        ) : undefined
      }
    />
  );
}
