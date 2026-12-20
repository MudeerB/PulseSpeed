import { DashboardTransaction } from '@/types/dashboard';
import {
  formatShortCalendarDate,
  getMonthDateRange,
  getTodayIsoDateLocal,
  getTransactionIsoDate,
  normalizeIsoDateRange,
} from '@/utils/dashboard-ledger';

export type ExpenseDatePreset =
  | '7d'
  | '30d'
  | 'this_month'
  | 'last_month'
  | 'all'
  | 'custom';

export type ExpenseTypeFilter =
  | 'all'
  | 'expense'
  | 'income'
  | 'paid_bills'
  | 'subs_emi';

export type ExpenseSortOption =
  | 'date_desc'
  | 'date_asc'
  | 'amount_desc'
  | 'amount_asc'
  | 'title_asc';

export interface AllExpensesFilterState {
  datePreset: ExpenseDatePreset;
  customStartDate: string | null; // YYYY-MM-DD
  customEndDate: string | null; // YYYY-MM-DD
  typeFilter: ExpenseTypeFilter;
  categoryFilter: string; // 'all' or exact category name
  sortBy: ExpenseSortOption;
  searchQuery: string;
}

export interface AllExpensesKpis {
  totalSpend: number;
  totalIncome: number;
  spendCount: number;
  incomeCount: number;
  netFlow: number;
}

export const ALL_EXPENSES_DATE_PRESETS: { id: ExpenseDatePreset; label: string }[] = [
  { id: '7d', label: '7 Days' },
  { id: '30d', label: '30 Days' },
  { id: 'this_month', label: 'This Month' },
  { id: 'last_month', label: 'Last Month' },
  { id: 'all', label: 'All Time' },
];

export const ALL_EXPENSES_TYPE_OPTIONS: { id: ExpenseTypeFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'expense', label: 'Expenses' },
  { id: 'income', label: 'Income' },
  { id: 'paid_bills', label: 'Paid Bills' },
  { id: 'subs_emi', label: 'Subs & EMI' },
];

export const ALL_EXPENSES_SORT_OPTIONS: {
  id: ExpenseSortOption;
  label: string;
  shortLabel: string;
  description: string;
}[] = [
  {
    id: 'date_desc',
    label: 'Date · Newest First',
    shortLabel: 'Newest',
    description: 'Latest transactions and timestamps appear at the top',
  },
  {
    id: 'date_asc',
    label: 'Date · Oldest First',
    shortLabel: 'Oldest',
    description: 'Earliest transactions appear first',
  },
  {
    id: 'amount_desc',
    label: 'Amount · Highest to Lowest',
    shortLabel: 'Highest',
    description: 'Largest spend or income entries prioritized first',
  },
  {
    id: 'amount_asc',
    label: 'Amount · Lowest to Highest',
    shortLabel: 'Lowest',
    description: 'Smallest entries appear at the top',
  },
  {
    id: 'title_asc',
    label: 'Name · A to Z',
    shortLabel: 'A → Z',
    description: 'Sorted alphabetically by merchant or title',
  },
];

export function createDefaultAllExpensesFilters(): AllExpensesFilterState {
  return {
    datePreset: '30d',
    customStartDate: null,
    customEndDate: null,
    typeFilter: 'all',
    categoryFilter: 'all',
    sortBy: 'date_desc',
    searchQuery: '',
  };
}

function formatLocalIso(dt: Date): string {
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function resolveDatePresetRange(
  preset: ExpenseDatePreset,
  customStart: string | null,
  customEnd: string | null,
  todayIsoOverride?: string
): { startDate: string | null; endDate: string | null; label: string } {
  const todayIso = todayIsoOverride ?? getTodayIsoDateLocal();
  const [ty, tm, td] = todayIso.split('-').map(Number);
  const todayDt = new Date(ty, tm - 1, td);

  switch (preset) {
    case '7d': {
      const startDt = new Date(ty, tm - 1, td - 6);
      return {
        startDate: formatLocalIso(startDt),
        endDate: formatLocalIso(todayDt),
        label: 'Last 7 Days',
      };
    }
    case '30d': {
      const startDt = new Date(ty, tm - 1, td - 29);
      return {
        startDate: formatLocalIso(startDt),
        endDate: formatLocalIso(todayDt),
        label: 'Last 30 Days',
      };
    }
    case 'this_month': {
      const range = getMonthDateRange(ty, tm - 1);
      return {
        startDate: range.startDate,
        endDate: range.endDate,
        label: 'This Month',
      };
    }
    case 'last_month': {
      const prevDt = new Date(ty, tm - 2, 1);
      const range = getMonthDateRange(prevDt.getFullYear(), prevDt.getMonth());
      return {
        startDate: range.startDate,
        endDate: range.endDate,
        label: 'Last Month',
      };
    }
    case 'custom': {
      if (customStart && customEnd) {
        const normalized = normalizeIsoDateRange(customStart, customEnd);
        return {
          startDate: normalized.startDate,
          endDate: normalized.endDate,
          label: `${formatShortCalendarDate(normalized.startDate)} – ${formatShortCalendarDate(normalized.endDate)}`,
        };
      }
      if (customStart) {
        return {
          startDate: customStart,
          endDate: customStart,
          label: formatShortCalendarDate(customStart),
        };
      }
      return { startDate: null, endDate: null, label: 'All Time' };
    }
    case 'all':
    default:
      return { startDate: null, endDate: null, label: 'All Time' };
  }
}

function getTxTimestampMs(tx: DashboardTransaction): number {
  const raw = tx.createdAt ?? tx.paidAt ?? null;
  if (!raw) return 0;
  const parsed = Date.parse(raw);
  return Number.isFinite(parsed) ? parsed : 0;
}

export function filterAndSortExpenses(
  transactions: DashboardTransaction[],
  filters: AllExpensesFilterState,
  todayIsoOverride?: string
): DashboardTransaction[] {
  const range = resolveDatePresetRange(
    filters.datePreset,
    filters.customStartDate,
    filters.customEndDate,
    todayIsoOverride
  );
  const query = filters.searchQuery.trim().toLowerCase();
  const catFilterLower = filters.categoryFilter.trim().toLowerCase();

  const filtered = transactions.filter((tx) => {
    // Only include settled transactions (regular expenses, income, paid bills, paid subs/EMIs)
    if (tx.needAction) return false;

    const txDate = getTransactionIsoDate(tx);
    if (range.startDate && txDate < range.startDate) return false;
    if (range.endDate && txDate > range.endDate) return false;

    switch (filters.typeFilter) {
      case 'expense':
        if (tx.type !== 'expense') return false;
        break;
      case 'income':
        if (tx.type !== 'income') return false;
        break;
      case 'paid_bills':
        if (tx.source !== 'bill' || tx.needAction) return false;
        break;
      case 'subs_emi':
        if (tx.category !== 'Subscriptions' && tx.category !== 'EMI') return false;
        break;
      case 'all':
      default:
        break;
    }

    if (catFilterLower !== 'all' && tx.category.toLowerCase() !== catFilterLower) {
      return false;
    }

    if (query) {
      const hay = `${tx.title} ${tx.category} ${tx.subtitle} ${tx.notes ?? ''}`.toLowerCase();
      if (!hay.includes(query)) return false;
    }

    return true;
  });

  filtered.sort((a, b) => {
    const dateA = getTransactionIsoDate(a);
    const dateB = getTransactionIsoDate(b);
    const tsA = getTxTimestampMs(a);
    const tsB = getTxTimestampMs(b);

    switch (filters.sortBy) {
      case 'date_asc': {
        const cmp = dateA.localeCompare(dateB);
        return cmp !== 0 ? cmp : tsA - tsB;
      }
      case 'amount_desc': {
        if (b.amount !== a.amount) return b.amount - a.amount;
        const cmp = dateB.localeCompare(dateA);
        return cmp !== 0 ? cmp : tsB - tsA;
      }
      case 'amount_asc': {
        if (a.amount !== b.amount) return a.amount - b.amount;
        const cmp = dateB.localeCompare(dateA);
        return cmp !== 0 ? cmp : tsB - tsA;
      }
      case 'title_asc':
        return a.title.localeCompare(b.title);
      case 'date_desc':
      default: {
        const cmp = dateB.localeCompare(dateA);
        return cmp !== 0 ? cmp : tsB - tsA;
      }
    }
  });

  return filtered;
}

export function computeAllExpensesKpis(
  filteredTransactions: DashboardTransaction[]
): AllExpensesKpis {
  let totalSpend = 0;
  let totalIncome = 0;
  let spendCount = 0;
  let incomeCount = 0;

  for (const tx of filteredTransactions) {
    if (tx.type === 'income') {
      totalIncome += tx.amount;
      incomeCount += 1;
    } else {
      totalSpend += tx.amount;
      spendCount += 1;
    }
  }

  return {
    totalSpend,
    totalIncome,
    spendCount,
    incomeCount,
    netFlow: totalIncome - totalSpend,
  };
}

export function hasActiveAllExpensesFilters(filters: AllExpensesFilterState): boolean {
  return (
    filters.datePreset !== '30d' ||
    filters.typeFilter !== 'all' ||
    filters.categoryFilter !== 'all' ||
    filters.sortBy !== 'date_desc' ||
    filters.searchQuery.trim().length > 0
  );
}

