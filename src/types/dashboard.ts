export type DashboardTab = 'home' | 'bills' | 'insights' | 'budgets' | 'settings';

export type BillsSubTab = 'bills' | 'plans';

export type BillStatusFilter = 'all' | 'due' | 'paid' | 'overdue';

export type BillSortOption = 'due_asc' | 'due_desc' | 'amount_desc' | 'amount_asc' | 'title_asc';

export type BillDatePreset = 'all' | 'this_week' | 'this_month' | 'next_30' | 'custom';

export type TransactionFilter = 'all' | 'need-action' | 'daily' | 'income';

export type TransactionType = 'expense' | 'income';

export type TransactionSource = 'bill' | 'expense';

export type BillRecurrence = 'none' | 'weekly' | 'monthly';

export type DefaultCategoryName =
  | 'Utilities'
  | 'Food & Dining'
  | 'Transport'
  | 'Subscriptions'
  | 'Shopping'
  | 'EMI'
  | 'Income';

export type CategoryName = DefaultCategoryName | (string & {});

export interface CategoryRecord {
  id: string;
  userId: string;
  name: string;
  color: string;
  icon: CategoryIconKey;
  isDefault: boolean;
  createdAt: string;
}

export interface UnifiedSearchResult {
  id: string;
  source: TransactionSource;
  title: string;
  subtitle: string;
  amount: number;
  type: TransactionType;
  category: CategoryName;
  needAction: boolean;
  icon: CategoryIconKey;
  tx: DashboardTransaction;
}

export type CategoryIconKey =
  | 'wifi'
  | 'bolt'
  | 'droplet'
  | 'bag'
  | 'coffee'
  | 'car'
  | 'cloud'
  | 'emi'
  | 'income';

export type CurrencySymbol = '$' | '₹' | '€' | '£';

export type AnalyticsPeriod = 'week' | 'month';

export type BillReminderMode = 'both' | 'day_before' | 'same_day';

export type AutoLockSeconds = 0 | 60 | 300 | -1;

export interface BillRecord {
  id: string;
  userId: string;
  title: string;
  category: Exclude<CategoryName, 'Income'>;
  icon: CategoryIconKey;
  amountCents: number;
  dueDate: string; // YYYY-MM-DD
  recurrence: BillRecurrence;
  isPaid: boolean;
  paidAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ExpenseRecord {
  id: string;
  userId: string;
  category: CategoryName;
  icon: CategoryIconKey;
  title: string;
  amountCents: number;
  type: TransactionType;
  spentAt: string; // YYYY-MM-DD
  notes: string | null;
  billId: string | null;
  createdAt: string;
}

export interface UserPreferences {
  userId: string;
  currency: CurrencySymbol;
  startingBalanceCents: number;
  monthlyLimitCents: number;
  hideBalances: boolean;
  billRemindersEnabled: boolean;
  billReminderMode: BillReminderMode;
  autoLockSeconds: AutoLockSeconds;
  updatedAt: string;
}

export interface BudgetEnvelope {
  id: string;
  userId: string;
  monthKey: string;
  name: Exclude<CategoryName, 'Income'>;
  icon: CategoryIconKey;
  limit: number;
  limitCents: number;
}

export interface DashboardTransaction {
  id: string;
  source: TransactionSource;
  title: string;
  subtitle: string;
  amount: number;
  type: TransactionType;
  category: CategoryName;
  needAction: boolean;
  icon: CategoryIconKey;
  dueDate?: string;
  spentAt?: string;
  recurrence?: BillRecurrence;
  paidAt?: string | null;
  createdAt?: string;
  notes?: string | null;
}

export interface DashboardState {
  baseStartingBalance: number;
  monthlyLimit: number;
  currency: CurrencySymbol;
  hideBalances: boolean;
  billRemindersEnabled: boolean;
  billReminderMode: BillReminderMode;
  autoLockSeconds: AutoLockSeconds;
  activeFilter: TransactionFilter;
  activeView: DashboardTab;
  analyticsPeriod: AnalyticsPeriod;
  selectedMonthKey: string;
  searchQuery: string;
  transactions: DashboardTransaction[];
  categories: CategoryRecord[];
  budgetEnvelopes: BudgetEnvelope[];
  monthlyLimitsByMonth: Record<string, number>;
  categoryBudgetsByMonth: Record<string, BudgetEnvelope[]>;
}

export interface ComputedMetrics {
  totalExpenses: number;
  totalIncome: number;
  balance: number;
  rawBudgetPercent: number;
  budgetPercent: number;
  budgetRemaining: number;
  categoryTotals: Record<string, number>;
  pendingBills: DashboardTransaction[];
  pendingBillsTotal: number;
}

export interface MonthSeriesItem {
  key: string;
  year: number;
  monthIdx: number;
  short: string;
  full: string;
  label: string;
  amount: number;
  income: number;
  txCount: number;
  fixedBills: number;
  categoryTotals: Record<string, number>;
  isCurrent: boolean;
}

export interface MonthWeekBucket {
  index: number;
  short: string;
  dayRange: string;
  rangeLabel: string;
  amount: number;
  share: number;
}

export interface TopExpenseItem {
  title: string;
  subtitle: string;
  amount: number;
  icon: CategoryIconKey;
  category: string;
}

export interface HourlySpendBucket {
  hour: number; // 0..23 local hour
  totalAmount: number;
  avgTxAmount: number;
  dailyAvgAmount: number;
  txCount: number;
  sharePct: number;
}

export interface HourlySpendSummary {
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  daysInRange: number;
  totalRangeAmount: number;
  peakHour: HourlySpendBucket | null;
  topHours: HourlySpendBucket[];
  allHours: HourlySpendBucket[]; // 24-hour array (0..23) for visual distribution
}

export interface BillQueryOptions {
  status?: BillStatusFilter;
  category?: 'all' | Exclude<CategoryName, 'Income'>;
  searchQuery?: string;
  startDate?: string | null; // inclusive YYYY-MM-DD on due_date
  endDate?: string | null; // inclusive YYYY-MM-DD on due_date
  sortBy?: BillSortOption;
  page?: number; // 1-based
  pageSize?: number; // clamped to max 7
}

export interface PaginatedBillsResult {
  items: BillRecord[];
  page: number;
  pageSize: number;
  totalCount: number;
  totalPages: number;
  dueCount: number;
  dueAmountCents: number;
  totalAmountCents: number;
}

export type RecurringPlanType = 'subscription' | 'emi';

export type RecurringPlanStatus = 'active' | 'paused' | 'completed' | 'cancelled';

export interface RecurringPlanRecord {
  id: string;
  userId: string;
  planType: RecurringPlanType;
  title: string;
  category: Exclude<CategoryName, 'Income'>;
  icon: CategoryIconKey;
  amountCents: number;
  billingDay: number; // 1..31
  startDate: string; // YYYY-MM-DD
  endDate: string | null; // YYYY-MM-DD or null for ongoing subscription
  status: RecurringPlanStatus;
  remindersEnabled: boolean;
  postedCount: number;
  totalInstallments: number | null;
  nextDeductionDate: string | null;
  lastPostedCycle: string | null;
  createdAt: string;
  updatedAt: string;
}
