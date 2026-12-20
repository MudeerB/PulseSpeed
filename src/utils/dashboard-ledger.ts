import {
  BudgetEnvelope,
  CategoryIconKey,
  CategoryName,
  CategoryRecord,
  ComputedMetrics,
  CurrencySymbol,
  DashboardState,
  DashboardTransaction,
  MonthSeriesItem,
  MonthWeekBucket,
  RecurringPlanRecord,
  TopExpenseItem,
} from '@/types/dashboard';

export const MONTH_NAMES_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

export const MONTH_NAMES_FULL = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;

const WEEKDAY_NAMES_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

export const EXPENSE_CATEGORIES: Exclude<CategoryName, 'Income'>[] = [
  'Utilities',
  'Food & Dining',
  'Transport',
  'Subscriptions',
  'EMI',
  'Shopping',
];

export function getTodayIsoDateLocal(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getWeekDateRange(): { startDate: string; endDate: string; label: string } {
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6);
  const end = new Date(now.getFullYear(), now.getMonth(), now.getDate());

  const formatIso = (dt: Date) =>
    `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(
      dt.getDate()
    ).padStart(2, '0')}`;

  const formatShort = (dt: Date) =>
    `${MONTH_NAMES_SHORT[dt.getMonth()] ?? 'Jan'} ${dt.getDate()}`;

  return {
    startDate: formatIso(start),
    endDate: formatIso(end),
    label: `${formatShort(start)} – ${formatShort(end)}`,
  };
}

export function getMonthDateRange(
  year: number,
  monthIdx: number
): { startDate: string; endDate: string; label: string } {
  const lastDay = new Date(year, monthIdx + 1, 0).getDate();
  const mm = String(monthIdx + 1).padStart(2, '0');
  const monthShort = MONTH_NAMES_SHORT[monthIdx] ?? 'Jan';

  return {
    startDate: `${year}-${mm}-01`,
    endDate: `${year}-${mm}-${String(lastDay).padStart(2, '0')}`,
    label: `${monthShort} 1 – ${monthShort} ${lastDay}`,
  };
}

export function formatHourWindow(hour: number): string {
  const h12 = hour % 12 === 0 ? 12 : hour % 12;
  const period = hour < 12 ? 'AM' : 'PM';
  const nextHour = (hour + 1) % 24;
  const nextH12 = nextHour % 12 === 0 ? 12 : nextHour % 12;
  const nextPeriod = nextHour < 12 ? 'AM' : 'PM';
  return `${h12}:00 ${period} – ${nextH12}:00 ${nextPeriod}`;
}

export function formatHourShort(hour: number): string {
  const h12 = hour % 12 === 0 ? 12 : hour % 12;
  const period = hour < 12 ? 'a' : 'p';
  return `${h12}${period}`;
}

export function getTimeOfDayTag(hour: number): string {
  if (hour >= 5 && hour < 12) return 'Morning';
  if (hour >= 12 && hour < 17) return 'Afternoon';
  if (hour >= 17 && hour < 21) return 'Evening';
  return 'Late Night';
}

export function getCurrentMonthKey(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

export function getCurrentMonthFullLabel(): string {
  const now = new Date();
  return MONTH_NAMES_FULL[now.getMonth()] ?? 'This Month';
}

export function getRemainingDaysInCurrentMonth(): number {
  const now = new Date();
  const lastDay = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  return Math.max(1, lastDay - now.getDate() + 1);
}

export function getTransactionIsoDate(tx: DashboardTransaction): string {
  if (tx.spentAt) return tx.spentAt.slice(0, 10);
  if (tx.paidAt) return tx.paidAt.slice(0, 10);
  if (tx.dueDate) return tx.dueDate.slice(0, 10);
  return getTodayIsoDateLocal();
}

export interface CalendarDayCell {
  isoDate: string;
  day: number;
  inCurrentMonth: boolean;
}

export function formatShortCalendarDate(isoDate: string): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const monthShort = MONTH_NAMES_SHORT[(m || 1) - 1] ?? 'Jan';
  return `${monthShort} ${d || 1}, ${y || 2026}`;
}

export function formatDisplayDate(isoDate: string): string {
  const todayIso = getTodayIsoDateLocal();
  const [ty, tm, td] = todayIso.split('-').map(Number);
  const todayDt = new Date(ty || 2026, (tm || 1) - 1, td || 1);
  const [y, m, d] = isoDate.split('-').map(Number);
  const targetDt = new Date(y || 2026, (m || 1) - 1, d || 1);
  const diffDays = Math.round((targetDt.getTime() - todayDt.getTime()) / 86_400_000);
  const formatted = formatShortCalendarDate(isoDate);

  if (diffDays === 0) return `Today · ${formatted}`;
  if (diffDays === -1) return `Yesterday · ${formatted}`;
  if (diffDays === 1) return `Tomorrow · ${formatted}`;
  return formatted;
}

export function normalizeIsoDateRange(
  a: string,
  b: string
): { startDate: string; endDate: string } {
  return a <= b ? { startDate: a, endDate: b } : { startDate: b, endDate: a };
}

export function buildMonthCalendarGrid(year: number, monthIdx: number): CalendarDayCell[] {
  const firstDayOfMonth = new Date(year, monthIdx, 1);
  const startOffset = firstDayOfMonth.getDay(); // 0 (Sun) .. 6 (Sat)
  const daysInMonth = new Date(year, monthIdx + 1, 0).getDate();
  const totalSlots = Math.ceil((startOffset + daysInMonth) / 7) * 7;

  const formatIso = (dt: Date) =>
    `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(
      dt.getDate()
    ).padStart(2, '0')}`;

  const cells: CalendarDayCell[] = [];
  for (let i = 0; i < totalSlots; i += 1) {
    const dt = new Date(year, monthIdx, i - startOffset + 1);
    cells.push({
      isoDate: formatIso(dt),
      day: dt.getDate(),
      inCurrentMonth: dt.getMonth() === monthIdx,
    });
  }
  return cells;
}

export function computeDashboardMetrics(state: DashboardState): ComputedMetrics {
  const currentMonthKey = getCurrentMonthKey();
  let totalExpenses = 0;
  let totalIncome = 0;
  const categoryTotals: Record<string, number> = {};
  const pendingBills: DashboardTransaction[] = [];

  for (const tx of state.transactions) {
    if (tx.needAction && tx.type !== 'income') {
      // Unpaid upcoming bills are tracked under pending bills until marked paid
      pendingBills.push(tx);
      continue;
    }

    const txMonthKey = getTransactionIsoDate(tx).slice(0, 7);
    if (txMonthKey !== currentMonthKey) {
      continue;
    }

    if (tx.type === 'income') {
      totalIncome += tx.amount;
    } else {
      totalExpenses += tx.amount;
      categoryTotals[tx.category] = (categoryTotals[tx.category] || 0) + tx.amount;
    }
  }

  const balance = state.monthlyLimit + totalIncome - totalExpenses;
  const rawBudgetPercent =
    state.monthlyLimit > 0
      ? Math.round((totalExpenses / state.monthlyLimit) * 100)
      : 0;
  const budgetPercent = Math.min(100, rawBudgetPercent);
  const budgetRemaining = Math.max(0, state.monthlyLimit - totalExpenses);
  const pendingBillsTotal = pendingBills.reduce((sum, tx) => sum + tx.amount, 0);

  return {
    totalExpenses,
    totalIncome,
    balance,
    rawBudgetPercent,
    budgetPercent,
    budgetRemaining,
    categoryTotals,
    pendingBills,
    pendingBillsTotal,
  };
}

export function formatDashboardMoney(
  val: number,
  currency: CurrencySymbol,
  hideBalances: boolean,
  showSign = false,
  type: 'expense' | 'income' = 'expense'
): string {
  if (hideBalances) return '••••••';
  const num = Number(val);
  const isNegative = num < 0;
  const locale = currency === '₹' ? 'en-IN' : 'en-US';
  const formatted = Math.abs(num).toLocaleString(locale, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  if (isNegative) return `-${currency}${formatted}`;
  if (!showSign) return `${currency}${formatted}`;
  return type === 'income' ? `+${currency}${formatted}` : `${currency}${formatted}`;
}

export function formatDashboardMoneyCompact(
  val: number,
  currency: CurrencySymbol,
  hideBalances: boolean
): string {
  if (hideBalances) return '••••';
  const locale = currency === '₹' ? 'en-IN' : 'en-US';
  return `${currency}${Math.round(Number(val)).toLocaleString(locale)}`;
}

export function resolveMonthlyLimitForMonth(
  monthKey: string,
  monthlyLimitsByMonth: Record<string, number>,
  fallbackLimit: number
): number {
  if (monthKey in monthlyLimitsByMonth) {
    return monthlyLimitsByMonth[monthKey];
  }
  const priorKeys = Object.keys(monthlyLimitsByMonth)
    .filter((k) => k <= monthKey)
    .sort();
  if (priorKeys.length > 0) {
    return monthlyLimitsByMonth[priorKeys[priorKeys.length - 1]];
  }
  return fallbackLimit;
}

export function resolveCategoryEnvelopesForMonth(
  monthKey: string,
  categoryBudgetsByMonth: Record<string, BudgetEnvelope[]>,
  categories: CategoryRecord[],
  fallbackEnvelopes: BudgetEnvelope[]
): { name: Exclude<CategoryName, 'Income'>; icon: CategoryIconKey; limit: number }[] {
  let sourceEnvelopes = categoryBudgetsByMonth[monthKey];
  if (!sourceEnvelopes) {
    const priorKeys = Object.keys(categoryBudgetsByMonth)
      .filter((k) => k <= monthKey)
      .sort();
    sourceEnvelopes =
      priorKeys.length > 0
        ? categoryBudgetsByMonth[priorKeys[priorKeys.length - 1]]
        : fallbackEnvelopes;
  }

  const envelopeMap = new Map(sourceEnvelopes.map((e) => [e.name, e]));
  const catList: { name: string; icon: CategoryIconKey }[] =
    categories.length > 0
      ? categories.map((c) => ({ name: c.name, icon: c.icon }))
      : EXPENSE_CATEGORIES.map((name) => ({
          name,
          icon: inferIconFromCategory(name, 'expense'),
        }));

  return catList.map((cat) => {
    const existing = envelopeMap.get(cat.name);
    return {
      name: cat.name as Exclude<CategoryName, 'Income'>,
      icon: existing?.icon ?? cat.icon,
      limit: existing ? existing.limit : 0,
    };
  });
}

export function inferIconFromCategory(
  category: CategoryName,
  type: 'expense' | 'income'
): CategoryIconKey {
  if (type === 'income') return 'income';
  if (category === 'Utilities') return 'bolt';
  if (category === 'Food & Dining') return 'coffee';
  if (category === 'Transport') return 'car';
  if (category === 'Subscriptions') return 'cloud';
  if (category === 'EMI') return 'emi';
  return 'bag';
}

export interface WeekDayBucket {
  isoDate: string;
  dayShort: string;
  amount: number;
}

export function buildCurrentWeekAnalytics(transactions: DashboardTransaction[]): {
  days: WeekDayBucket[];
  totalExpenses: number;
  totalIncome: number;
  expenseCount: number;
  categoryTotals: Record<string, number>;
  topExpenses: TopExpenseItem[];
} {
  const now = new Date();
  const buckets: WeekDayBucket[] = [];
  const dateIndex = new Map<string, number>();

  for (let offset = 6; offset >= 0; offset -= 1) {
    const dt = new Date(now.getFullYear(), now.getMonth(), now.getDate() - offset);
    const y = dt.getFullYear();
    const m = String(dt.getMonth() + 1).padStart(2, '0');
    const d = String(dt.getDate()).padStart(2, '0');
    const isoDate = `${y}-${m}-${d}`;
    dateIndex.set(isoDate, buckets.length);
    buckets.push({
      isoDate,
      dayShort: WEEKDAY_NAMES_SHORT[dt.getDay()] ?? 'Day',
      amount: 0,
    });
  }

  let totalExpenses = 0;
  let totalIncome = 0;
  const categoryTotals: Record<string, number> = {};
  const weekExpenseTxs: DashboardTransaction[] = [];

  for (const tx of transactions) {
    const isoDate = getTransactionIsoDate(tx);
    const bucketIdx = dateIndex.get(isoDate);
    if (bucketIdx === undefined) continue;

    if (tx.type === 'income') {
      totalIncome += tx.amount;
    } else if (!tx.needAction) {
      totalExpenses += tx.amount;
      buckets[bucketIdx].amount += tx.amount;
      categoryTotals[tx.category] = (categoryTotals[tx.category] || 0) + tx.amount;
      weekExpenseTxs.push(tx);
    }
  }

  const topExpenses: TopExpenseItem[] = [...weekExpenseTxs]
    .sort((a, b) => b.amount - a.amount)
    .slice(0, 4)
    .map((tx) => ({
      title: tx.title,
      subtitle: tx.subtitle,
      amount: tx.amount,
      icon: tx.icon,
      category: tx.category,
    }));

  return {
    days: buckets,
    totalExpenses,
    totalIncome,
    expenseCount: weekExpenseTxs.length,
    categoryTotals,
    topExpenses,
  };
}

export function buildAllMonthsSeries(
  transactions: DashboardTransaction[]
): MonthSeriesItem[] {
  const currentMonthKey = getCurrentMonthKey();
  const currentYear = new Date().getFullYear();
  const years = [currentYear - 1, currentYear];

  const grouped = new Map<
    string,
    {
      amount: number;
      income: number;
      txCount: number;
      fixedBills: number;
      categoryTotals: Record<string, number>;
    }
  >();

  for (const tx of transactions) {
    const monthKey = getTransactionIsoDate(tx).slice(0, 7);
    const entry = grouped.get(monthKey) ?? {
      amount: 0,
      income: 0,
      txCount: 0,
      fixedBills: 0,
      categoryTotals: {},
    };

    if (tx.type === 'income') {
      entry.income += tx.amount;
    } else if (!tx.needAction) {
      entry.amount += tx.amount;
      entry.txCount += 1;
      entry.categoryTotals[tx.category] =
        (entry.categoryTotals[tx.category] || 0) + tx.amount;
      if (tx.category === 'Utilities' || tx.category === 'Subscriptions') {
        entry.fixedBills += tx.amount;
      }
    }

    grouped.set(monthKey, entry);
  }

  const series: MonthSeriesItem[] = [];
  for (const year of years) {
    for (let m = 0; m < 12; m += 1) {
      const key = `${year}-${String(m + 1).padStart(2, '0')}`;
      const agg = grouped.get(key);
      series.push({
        key,
        year,
        monthIdx: m,
        short: MONTH_NAMES_SHORT[m],
        full: MONTH_NAMES_FULL[m],
        label: `${MONTH_NAMES_FULL[m]} ${year}`,
        amount: agg?.amount ?? 0,
        income: agg?.income ?? 0,
        txCount: agg?.txCount ?? 0,
        fixedBills: agg?.fixedBills ?? 0,
        categoryTotals: agg?.categoryTotals ?? {},
        isCurrent: key === currentMonthKey,
      });
    }
  }

  return series;
}

export function buildMonthlyTopExpenses(
  transactions: DashboardTransaction[],
  monthKey: string
): TopExpenseItem[] {
  return transactions
    .filter(
      (tx) =>
        tx.type !== 'income' &&
        !tx.needAction &&
        getTransactionIsoDate(tx).slice(0, 7) === monthKey
    )
    .sort((a, b) => b.amount - a.amount)
    .slice(0, 4)
    .map((tx) => ({
      title: tx.title,
      subtitle: tx.subtitle,
      amount: tx.amount,
      icon: tx.icon,
      category: tx.category,
    }));
}

export function buildMonthlyWeeklyBreakdown(
  transactions: DashboardTransaction[],
  monthObj: MonthSeriesItem
): MonthWeekBucket[] {
  const daysInMonth = new Date(monthObj.year, monthObj.monthIdx + 1, 0).getDate();
  const ranges = [
    { start: 1, end: 7 },
    { start: 8, end: 14 },
    { start: 15, end: 21 },
    { start: 22, end: 28 },
  ];
  if (daysInMonth > 28) {
    ranges.push({ start: 29, end: daysInMonth });
  }

  const totals = new Array<number>(ranges.length).fill(0);

  for (const tx of transactions) {
    if (tx.type === 'income' || tx.needAction) continue;
    const iso = getTransactionIsoDate(tx);
    if (iso.slice(0, 7) !== monthObj.key) continue;

    const dayOfMonth = Number(iso.slice(8, 10)) || 1;
    const weekIdx = Math.min(ranges.length - 1, Math.floor((dayOfMonth - 1) / 7));
    totals[weekIdx] += tx.amount;
  }

  const monthTotal = totals.reduce((sum, val) => sum + val, 0);

  return ranges.map((range, idx) => {
    const amount = Number(totals[idx].toFixed(2));
    const share = monthTotal > 0 ? Math.round((amount / monthTotal) * 100) : 0;
    return {
      index: idx,
      short: `Wk ${idx + 1}`,
      dayRange: `${range.start}–${range.end}`,
      rangeLabel: `${monthObj.short} ${range.start}–${range.end}`,
      amount,
      share,
    };
  });
}

export interface UpcomingWeekCommitment {
  id: string;
  title: string;
  kind: 'Bill' | 'EMI' | 'Subscription';
  dueDate: string;
  amount: number;
  icon: CategoryIconKey;
  isOverdue: boolean;
}

/**
 * Collects unpaid bills (due within the next 7 days or overdue) and active
 * recurring Subscriptions/EMIs scheduled in the next 7 days.
 */
export function buildUpcomingWeekCommitments(
  transactions: DashboardTransaction[],
  plans: RecurringPlanRecord[]
): {
  items: UpcomingWeekCommitment[];
  totalAmount: number;
  billsCount: number;
  emiCount: number;
  subCount: number;
} {
  const now = new Date();
  const formatIso = (dt: Date) =>
    `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(
      dt.getDate()
    ).padStart(2, '0')}`;

  const todayIso = formatIso(now);
  const weekEnd = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 6);
  const weekEndIso = formatIso(weekEnd);

  const items: UpcomingWeekCommitment[] = [];
  let billsCount = 0;
  let emiCount = 0;
  let subCount = 0;

  for (const tx of transactions) {
    if (tx.source !== 'bill' || !tx.needAction) continue;
    const due = (tx.dueDate ?? todayIso).slice(0, 10);
    if (due <= weekEndIso) {
      billsCount += 1;
      items.push({
        id: `bill-${tx.id}`,
        title: tx.title,
        kind: 'Bill',
        dueDate: due,
        amount: tx.amount,
        icon: tx.icon,
        isOverdue: due < todayIso,
      });
    }
  }

  for (const plan of plans) {
    if (plan.status !== 'active' || !plan.nextDeductionDate) continue;
    const due = plan.nextDeductionDate.slice(0, 10);
    if (due >= todayIso && due <= weekEndIso) {
      const kind = plan.planType === 'emi' ? 'EMI' : 'Subscription';
      if (kind === 'EMI') emiCount += 1;
      else subCount += 1;

      items.push({
        id: `plan-${plan.id}`,
        title: plan.title,
        kind,
        dueDate: due,
        amount: plan.amountCents / 100,
        icon: plan.icon,
        isOverdue: false,
      });
    }
  }

  items.sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  const totalAmount = items.reduce((sum, item) => sum + item.amount, 0);

  return {
    items,
    totalAmount,
    billsCount,
    emiCount,
    subCount,
  };
}

