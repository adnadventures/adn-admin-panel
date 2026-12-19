import "server-only";
import { FieldPath, FieldValue, Timestamp } from "firebase-admin/firestore";
import { adminDb } from "@/lib/firebase/admin";
import { COL, serializeDoc } from "@/lib/firestore/helpers";
import { convertMoneyEntryAmount } from "@/lib/finance/fx";
import { getSettings } from "@/lib/settings";
import { todayIST } from "@/lib/format";
import type {
  Booking,
  FinanceExpense,
  Target,
  TargetMetric,
  TargetProgress,
  TravelPackage,
} from "@/types/models";

export type SharedTargetData = {
  bookings?: Booking[];
  packages?: Pick<TravelPackage, "id" | "cost">[];
  expenses?: FinanceExpense[];
  settings?: Awaited<ReturnType<typeof getSettings>> | null;
};

type RangeGroup = {
  startDate: string;
  endDate: string;
  targets: Target[];
};

function istTimestamp(date: string, endOfDay: boolean) {
  return Timestamp.fromDate(
    new Date(`${date}T${endOfDay ? "23:59:59.999" : "00:00:00.000"}+05:30`),
  );
}

function hasMetric(targets: Target[], ...metrics: TargetMetric[]) {
  return targets.some((target) => metrics.includes(target.metric));
}

async function queryRange(group: RangeGroup, sharedData?: SharedTargetData) {
  const needsTravelBookings = hasMetric(group.targets, "revenue", "profit", "travelers");
  const needsCreatedBookings = hasMetric(group.targets, "bookings", "completed_bookings");
  const needsProfit = hasMetric(group.targets, "profit");

  const useSharedTravelBookings = needsTravelBookings && Boolean(sharedData?.bookings);
  const bookingsPromise = needsTravelBookings && !useSharedTravelBookings
    ? adminDb.collection(COL.bookings)
      .where("travelStart", ">=", group.startDate)
      .where("travelStart", "<=", group.endDate)
      .select("isDeleted", "status", "memberCount", "totalAmount", "currency", "packageId", "createdBy")
      .get()
    : Promise.resolve(null);
  const createdBookingsPromise = needsCreatedBookings
    ? adminDb.collection(COL.bookings)
      .where("createdAt", ">=", istTimestamp(group.startDate, false))
      .where("createdAt", "<=", istTimestamp(group.endDate, true))
      .select("isDeleted", "status", "createdBy")
      .get()
    : Promise.resolve(null);
  const customerPromise = hasMetric(group.targets, "customers")
    ? adminDb.collection(COL.customers)
      .where("createdAt", ">=", istTimestamp(group.startDate, false))
      .where("createdAt", "<=", istTimestamp(group.endDate, true))
      .select("isDeleted", "createdBy")
      .get()
    : Promise.resolve(null);
  const useSharedExpenses = needsProfit && Boolean(sharedData?.expenses);
  const companyExpensesPromise = needsProfit && !useSharedExpenses
    ? adminDb.collection(COL.transactions)
      .where("date", ">=", group.startDate)
      .where("date", "<=", group.endDate)
      .select("isDeleted", "type", "bookingId", "money")
      .get()
    : Promise.resolve(null);

  const [bookingsSnapshot, createdBookingsSnapshot, customersSnapshot, expensesSnapshot] = await Promise.all([
    bookingsPromise,
    createdBookingsPromise,
    customerPromise,
    companyExpensesPromise,
  ]);
  const bookings = useSharedTravelBookings
    ? (sharedData!.bookings ?? []).filter(
        (booking) =>
          booking.isDeleted === false &&
          booking.status !== "cancelled" &&
          booking.travelStart >= group.startDate &&
          booking.travelStart <= group.endDate,
      )
    : (bookingsSnapshot?.docs ?? [])
        .map((doc) => serializeDoc<Booking>(doc))
        .filter((booking) => booking.isDeleted === false && booking.status !== "cancelled");
  const createdBookings = (createdBookingsSnapshot?.docs ?? [])
    .map((doc) => serializeDoc<Pick<Booking, "id" | "isDeleted" | "status" | "createdBy">>(doc))
    .filter((booking) => booking.isDeleted === false && booking.status !== "cancelled");
  const bookingExpenses = new Map<string, FinanceExpense[]>();

  if (needsProfit && bookings.length > 0) {
    const bookingIdSet = new Set(bookings.map((booking) => booking.id));
    if (useSharedExpenses) {
      for (const expense of sharedData!.expenses ?? []) {
        if (!expense.bookingId || !bookingIdSet.has(expense.bookingId)) continue;
        const linked = bookingExpenses.get(expense.bookingId) ?? [];
        linked.push(expense);
        bookingExpenses.set(expense.bookingId, linked);
      }
    } else {
      const bookingIds = Array.from(bookingIdSet);
      const expenseSnapshots = await Promise.all(
        Array.from({ length: Math.ceil(bookingIds.length / 30) }, (_, index) =>
          adminDb.collection(COL.transactions)
            .where("bookingId", "in", bookingIds.slice(index * 30, (index + 1) * 30))
            .where("isDeleted", "==", false)
            .where("type", "==", "expense")
            .select("bookingId", "money")
            .get(),
        ),
      );
      for (const snapshot of expenseSnapshots) {
        for (const doc of snapshot.docs) {
          const expense = serializeDoc<FinanceExpense>(doc);
          const linked = bookingExpenses.get(expense.bookingId!) ?? [];
          linked.push(expense);
          bookingExpenses.set(expense.bookingId!, linked);
        }
      }
    }
  }

  const packagesById = new Map<string, { cost?: FinanceExpense["money"] | null; isDeleted: boolean }>();
  const packageIds = Array.from(new Set(bookings.map((booking) => booking.packageId)));
  if (needsProfit && packageIds.length > 0) {
    if (sharedData?.packages) {
      const sharedPkgMap = new Map(sharedData.packages.map((p) => [p.id, p]));
      for (const pkgId of packageIds) {
        const pkg = sharedPkgMap.get(pkgId);
        if (pkg) {
          packagesById.set(pkgId, { cost: pkg.cost ?? null, isDeleted: false });
        }
      }
    } else {
      const packageSnapshots = await Promise.all(
        Array.from({ length: Math.ceil(packageIds.length / 30) }, (_, index) =>
          adminDb.collection(COL.packages)
            .where(FieldPath.documentId(), "in", packageIds.slice(index * 30, (index + 1) * 30))
            .select("cost", "isDeleted")
            .get(),
        ),
      );
      for (const snapshot of packageSnapshots) {
        for (const doc of snapshot.docs) {
          const data = doc.data();
          packagesById.set(doc.id, {
            cost: data.cost ?? null,
            isDeleted: data.isDeleted !== false,
          });
        }
      }
    }
  }

  const settings = needsProfit
    ? (sharedData?.settings !== undefined ? sharedData.settings : await getSettings())
    : null;
  const companyExpenses = useSharedExpenses
    ? (sharedData!.expenses ?? []).filter(
        (expense) =>
          expense.isDeleted === false &&
          !expense.bookingId &&
          expense.date >= group.startDate &&
          expense.date <= group.endDate,
      )
    : (expensesSnapshot?.docs ?? [])
        .filter((doc) => doc.data().isDeleted === false && doc.data().type === "expense" && !doc.data().bookingId)
        .map((doc) => serializeDoc<FinanceExpense>(doc));
  const customerCount = customersSnapshot?.docs.filter((doc) => doc.data().isDeleted === false).length ?? null;
  const customersByCreator = new Map<string, number>();
  for (const doc of customersSnapshot?.docs ?? []) {
    if (doc.data().isDeleted === false) {
      const creator = (doc.data().createdBy as string) || "";
      customersByCreator.set(creator, (customersByCreator.get(creator) ?? 0) + 1);
    }
  }

  return {
    bookings,
    createdBookings,
    bookingExpenses,
    packagesById,
    settings,
    companyExpenses,
    customerCount,
    customersByCreator,
  };
}

function calculateProfit(
  target: Target,
  data: Awaited<ReturnType<typeof queryRange>>,
  bookings: Booking[] = data.bookings,
): number | null {
  const currency = target.currency!;
  const settings = data.settings;
  if (!settings) return null;

  let profit = 0;
  for (const booking of bookings) {
    if (booking.currency !== currency) continue;
    const pkg = data.packagesById.get(booking.packageId);
    const packageCost = pkg?.isDeleted || !pkg?.cost
      ? 0
      : convertMoneyEntryAmount(pkg.cost, booking.currency, settings.fx.rates);
    if (packageCost === undefined) return null;

    let bookingExpenseTotal = 0;
    for (const expense of data.bookingExpenses.get(booking.id) ?? []) {
      const converted = convertMoneyEntryAmount(expense.money, booking.currency, settings.fx.rates);
      if (converted === undefined) return null;
      bookingExpenseTotal += converted;
    }
    profit += booking.totalAmount - packageCost * booking.memberCount - bookingExpenseTotal;
  }

  if (target.assignmentType !== "employee" && (!target.employeeId || target.assignmentType === "admin")) {
    for (const expense of data.companyExpenses) {
      if (expense.money.currency === currency) profit -= expense.money.amount;
    }
  }
  return profit;
}

function actualFor(target: Target, data: Awaited<ReturnType<typeof queryRange>>) {
  const hasAssignee = Boolean(target.employeeId);
  const assigneeId = target.employeeId;

  const relevantBookings = hasAssignee
    ? data.bookings.filter((b) => b.createdBy === assigneeId)
    : data.bookings;

  const relevantCreatedBookings = hasAssignee
    ? data.createdBookings.filter((b) => b.createdBy === assigneeId)
    : data.createdBookings;

  const relevantCustomerCount = hasAssignee
    ? (data.customersByCreator.get(assigneeId!) ?? 0)
    : data.customerCount;

  switch (target.metric) {
    case "bookings":
      return relevantCreatedBookings.length;
    case "completed_bookings":
      return relevantCreatedBookings.filter((booking) => booking.status === "completed").length;
    case "revenue":
      return relevantBookings
        .filter((booking) => booking.currency === target.currency)
        .reduce((total, booking) => total + booking.totalAmount, 0);
    case "profit":
      return calculateProfit(target, data, relevantBookings);
    case "customers":
      return relevantCustomerCount;
    case "travelers":
      return relevantBookings.reduce((total, booking) => total + booking.memberCount, 0);
  }
}

export async function claimTargetCompletion(target: Target): Promise<string | null> {
  const ref = adminDb.collection(COL.targets).doc(target.id);
  const completedAt = Timestamp.now();
  return adminDb.runTransaction(async (transaction) => {
    const snapshot = await transaction.get(ref);
    const current = snapshot.data();
    if (
      !snapshot.exists
      || !current
      || current.isDeleted
      || current.status !== "active"
      || current.targetValue !== target.targetValue
      || current.startDate !== target.startDate
      || current.endDate !== target.endDate
      || current.metric !== target.metric
      || current.currency !== target.currency
    ) {
      return null;
    }
    if (current.completionNotifiedAt) return null;

    transaction.update(ref, { completedAt, completionNotifiedAt: completedAt });
    return completedAt.toDate().toISOString();
  });
}

export async function clearTargetCompletion(target: Target) {
  const ref = adminDb.collection(COL.targets).doc(target.id);
  const expectedNotifiedAt = target.completionNotifiedAt
    ? Date.parse(target.completionNotifiedAt)
    : Number.NaN;
  return adminDb.runTransaction(async (transaction) => {
    const snapshot = await transaction.get(ref);
    const current = snapshot.data();
    if (
      !snapshot.exists
      || !current
      || current.isDeleted
      || current.targetValue !== target.targetValue
      || current.startDate !== target.startDate
      || current.endDate !== target.endDate
      || current.metric !== target.metric
      || current.currency !== target.currency
      || !current.completionNotifiedAt
      || !(current.completionNotifiedAt instanceof Timestamp)
      || current.completionNotifiedAt.toMillis() !== expectedNotifiedAt
    ) {
      return false;
    }

    transaction.update(ref, {
      completedAt: FieldValue.delete(),
      completionNotifiedAt: FieldValue.delete(),
    });
    return true;
  });
}

export async function listTargetsWithProgress(options?: {
  employeeId?: string;
  sharedData?: SharedTargetData;
}): Promise<TargetProgress[]> {
  let query: FirebaseFirestore.Query = adminDb.collection(COL.targets)
    .where("isDeleted", "==", false);
  if (options?.employeeId) {
    query = query.where("employeeId", "==", options.employeeId);
  }
  const snapshot = await query.get();
  const targets = snapshot.docs
    .map((doc) => serializeDoc<Target>(doc))
    .sort((a, b) => a.startDate.localeCompare(b.startDate) || a.name.localeCompare(b.name));

  const groups = new Map<string, RangeGroup>();
  for (const target of targets) {
    const key = `${target.startDate}:${target.endDate}`;
    const group = groups.get(key) ?? {
      startDate: target.startDate,
      endDate: target.endDate,
      targets: [],
    };
    group.targets.push(target);
    groups.set(key, group);
  }

  const results = await Promise.all(
    Array.from(groups.entries()).map(
      async ([key, group]) => [key, await queryRange(group, options?.sharedData)] as const,
    ),
  );
  const dataByRange = new Map(results);
  const today = todayIST();

  return targets.map((target) => {
    const data = dataByRange.get(`${target.startDate}:${target.endDate}`)!;
    const actualValue = actualFor(target, data);
    const progressPercent = actualValue === null
      ? null
      : (actualValue / target.targetValue) * 100;
    const isComplete = progressPercent !== null && progressPercent >= 100;
    const needsClaim = isComplete && target.status === "active" && !target.completionNotifiedAt;
    const displayStatus = target.status === "paused"
      ? "paused"
      : isComplete
        ? "completed"
        : target.endDate < today
          ? "expired"
          : "in_progress";

    return {
      ...target,
      actualValue,
      remainingValue: actualValue === null ? null : Math.max(0, target.targetValue - actualValue),
      progressPercent,
      displayStatus,
      celebration: needsClaim,
    };
  });
}
