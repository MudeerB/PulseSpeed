import * as Crypto from 'expo-crypto';

import { MONTH_NAMES_SHORT, getCurrentMonthKey, inferIconFromCategory } from '@/utils/dashboard-ledger';
import { BillRecord, BudgetEnvelope, CategoryIconKey, CategoryName, CategoryRecord, DashboardTransaction, ExpenseRecord, HourlySpendBucket, HourlySpendSummary, TransactionSource, TransactionType, UnifiedSearchResult, UserPreferences } from '@/types/dashboard';
import { BillService, getTodayIsoDate } from '@/services/bill-service';
import { CategoryService } from '@/services/category-service';
import { getOfflineDb } from '@/services/offline-db';
import { PreferencesService } from '@/services/preferences-service';

interface ExpenseRow {
  id: string;
  user_id: string;
  category: string;
  icon: string;
  title: string;
  amount_cents: number;
  type: string;
  spent_at: string;
  notes: string | null;
  bill_id: string | null;
  created_at: string;
}

interface BudgetLimitRow {
  id: string;
  user_id: string;
  month_key: string;
  category: string;
  icon: string;
  limit_cents: number;
}

interface MonthlyBudgetLimitRow {
  month_key: string;
  limit_cents: number;
}

interface HourlyAggRow {
  hour_of_day: number;
  total_cents: number;
  avg_tx_cents: number;
  tx_count: number;
}

export interface AddExpenseOrIncomeInput {
  title: string;
  amountCents: number;
  type: TransactionType;
  category: CategoryName;
  spentAt?: string;
  notes?: string;
  icon?: CategoryIconKey;
}

export interface UpdateExpenseOrIncomeInput {
  title?: string;
  amountCents?: number;
  type?: TransactionType;
  category?: CategoryName;
  spentAt?: string;
  notes?: string;
  icon?: CategoryIconKey;
}

export interface DashboardSnapshot {
  preferences: UserPreferences;
  transactions: DashboardTransaction[];
  categories: CategoryRecord[];
  budgetEnvelopes: BudgetEnvelope[];
  monthlyLimitsByMonth: Record<string, number>;
  categoryBudgetsByMonth: Record<string, BudgetEnvelope[]>;
}

function parseIsoDateLocal(isoDate: string): Date {
  const [y, m, d] = isoDate.split('-').map(Number);
  return new Date(y || 2026, (m || 1) - 1, d || 1);
}

function formatShortDate(isoDate: string): string {
  const dt = parseIsoDateLocal(isoDate);
  const monthShort = MONTH_NAMES_SHORT[dt.getMonth()] ?? 'Jan';
  return `${monthShort} ${dt.getDate()}`;
}

function diffDaysFromToday(isoDate: string): number {
  const today = parseIsoDateLocal(getTodayIsoDate());
  const target = parseIsoDateLocal(isoDate);
  const msPerDay = 86_400_000;
  return Math.round((target.getTime() - today.getTime()) / msPerDay);
}

export function formatBillSubtitle(bill: BillRecord): string {
  if (bill.isPaid) {
    const paidIso = bill.paidAt ? bill.paidAt.slice(0, 10) : getTodayIsoDate();
    const when = paidIso === getTodayIsoDate() ? 'Paid today' : `Paid ${formatShortDate(paidIso)}`;
    return `${when} · ${bill.category}`;
  }

  const diff = diffDaysFromToday(bill.dueDate);
  const recurrenceTag =
    bill.recurrence === 'monthly'
      ? ' · Monthly'
      : bill.recurrence === 'weekly'
        ? ' · Weekly'
        : '';

  if (diff < 0) {
    const overdueDays = Math.abs(diff);
    return `Overdue by ${overdueDays} ${overdueDays === 1 ? 'day' : 'days'}${recurrenceTag}`;
  }
  if (diff === 0) {
    return `Due today · Action needed${recurrenceTag}`;
  }
  if (diff === 1) {
    return `Due tomorrow · 1 day left${recurrenceTag}`;
  }
  return `Due ${formatShortDate(bill.dueDate)} · ${diff} days left${recurrenceTag}`;
}

export function formatExpenseSubtitle(expense: ExpenseRecord): string {
  const diff = diffDaysFromToday(expense.spentAt);
  const when =
    diff === 0 ? 'Today' : diff === -1 ? 'Yesterday' : formatShortDate(expense.spentAt);
  const detail = expense.notes?.trim() || expense.category;
  return `${when} · ${detail}`;
}

function mapExpenseRow(row: ExpenseRow): ExpenseRecord {
  return {
    id: row.id,
    userId: row.user_id,
    category: row.category as CategoryName,
    icon: row.icon as CategoryIconKey,
    title: row.title,
    amountCents: row.amount_cents,
    type: row.type === 'income' ? 'income' : 'expense',
    spentAt: row.spent_at,
    notes: row.notes,
    billId: row.bill_id,
    createdAt: row.created_at,
  };
}

export function billToTransaction(bill: BillRecord): DashboardTransaction {
  return {
    id: bill.id,
    source: 'bill',
    title: bill.title,
    subtitle: formatBillSubtitle(bill),
    amount: bill.amountCents / 100,
    type: 'expense',
    category: bill.category,
    needAction: !bill.isPaid,
    icon: bill.icon,
    dueDate: bill.dueDate,
    recurrence: bill.recurrence,
    paidAt: bill.paidAt,
    createdAt: bill.paidAt ?? bill.updatedAt ?? bill.createdAt,
  };
}

function expenseToTransaction(expense: ExpenseRecord): DashboardTransaction {
  return {
    id: expense.id,
    source: 'expense',
    title: expense.title,
    subtitle: formatExpenseSubtitle(expense),
    amount: expense.amountCents / 100,
    type: expense.type,
    category: expense.category,
    needAction: false,
    icon: expense.icon,
    spentAt: expense.spentAt,
    createdAt: expense.createdAt,
    notes: expense.notes,
  };
}

export const LedgerService = {
  async getDashboardSnapshot(userId: string): Promise<DashboardSnapshot> {
    const db = await getOfflineDb();
    const currentMonthKey = getCurrentMonthKey();
    const [preferences, bills, categories, expenseRows, budgetRows, monthlyRows] =
      await Promise.all([
        PreferencesService.getPreferences(userId),
        BillService.listBills(userId),
        CategoryService.listCategories(userId),
        db.getAllAsync<ExpenseRow>(
          `SELECT id, user_id, category, icon, title, amount_cents, type, spent_at, notes, bill_id, created_at
           FROM expenses
           WHERE user_id = ?
           ORDER BY spent_at DESC, created_at DESC`,
          [userId]
        ),
        db.getAllAsync<BudgetLimitRow>(
          `SELECT id, user_id, month_key, category, icon, limit_cents
           FROM budget_limits
           WHERE user_id = ?
           ORDER BY month_key ASC, rowid ASC`,
          [userId]
        ),
        db.getAllAsync<MonthlyBudgetLimitRow>(
          `SELECT month_key, limit_cents
           FROM monthly_budget_limits
           WHERE user_id = ?
           ORDER BY month_key ASC`,
          [userId]
        ),
      ]);

    const expenses = expenseRows.map(mapExpenseRow);

    const unpaidBills = bills.filter((b) => !b.isPaid).map(billToTransaction);
    const settledEntries: {
      tx: DashboardTransaction;
      sortDate: string;
      sortTimeMs: number;
    }[] = [
      ...bills
        .filter((b) => b.isPaid)
        .map((b) => {
          const ts = b.paidAt ?? b.updatedAt ?? b.createdAt;
          const ms = ts ? Date.parse(ts) : 0;
          return {
            tx: billToTransaction(b),
            sortDate: b.paidAt ? b.paidAt.slice(0, 10) : b.dueDate,
            sortTimeMs: Number.isFinite(ms) ? ms : 0,
          };
        }),
      ...expenses.map((e) => {
        const ms = e.createdAt ? Date.parse(e.createdAt) : 0;
        return {
          tx: expenseToTransaction(e),
          sortDate: e.spentAt.slice(0, 10),
          sortTimeMs: Number.isFinite(ms) ? ms : 0,
        };
      }),
    ].sort((a, b) => {
      const dateCmp = b.sortDate.localeCompare(a.sortDate);
      if (dateCmp !== 0) return dateCmp;
      return b.sortTimeMs - a.sortTimeMs;
    });

    const transactions: DashboardTransaction[] = [
      ...unpaidBills,
      ...settledEntries.map((item) => item.tx),
    ];

    const monthlyLimitsByMonth: Record<string, number> = {};
    for (const m of monthlyRows) {
      monthlyLimitsByMonth[m.month_key] = m.limit_cents / 100;
    }

    const categoryBudgetsByMonth: Record<string, BudgetEnvelope[]> = {};
    for (const row of budgetRows) {
      const mKey = row.month_key || currentMonthKey;
      if (!categoryBudgetsByMonth[mKey]) {
        categoryBudgetsByMonth[mKey] = [];
      }
      categoryBudgetsByMonth[mKey].push({
        id: row.id,
        userId: row.user_id,
        monthKey: mKey,
        name: row.category as Exclude<CategoryName, 'Income'>,
        icon: row.icon as CategoryIconKey,
        limit: row.limit_cents / 100,
        limitCents: row.limit_cents,
      });
    }

    const budgetEnvelopes = categoryBudgetsByMonth[currentMonthKey] ?? [];

    return {
      preferences,
      transactions,
      categories,
      budgetEnvelopes,
      monthlyLimitsByMonth,
      categoryBudgetsByMonth,
    };
  },

  async searchAll(userId: string, rawQuery: string): Promise<UnifiedSearchResult[]> {
    const query = rawQuery.trim().toLowerCase();
    if (!query) return [];

    const [bills, db] = await Promise.all([
      BillService.listBills(userId),
      getOfflineDb(),
    ]);

    const likePattern = `%${query}%`;
    const expenseRows = await db.getAllAsync<ExpenseRow>(
      `SELECT id, user_id, category, icon, title, amount_cents, type, spent_at, notes, bill_id, created_at
       FROM expenses
       WHERE user_id = ?
         AND (LOWER(title) LIKE ? OR LOWER(category) LIKE ? OR LOWER(COALESCE(notes, '')) LIKE ?)
       ORDER BY spent_at DESC, created_at DESC
       LIMIT 30`,
      [userId, likePattern, likePattern, likePattern]
    );

    const matchingBills = bills
      .filter(
        (b) =>
          b.title.toLowerCase().includes(query) ||
          b.category.toLowerCase().includes(query)
      )
      .slice(0, 20)
      .map((b) => {
        const tx = billToTransaction(b);
        return {
          id: tx.id,
          source: tx.source,
          title: tx.title,
          subtitle: tx.subtitle,
          amount: tx.amount,
          type: tx.type,
          category: tx.category,
          needAction: tx.needAction,
          icon: tx.icon,
          tx,
        } satisfies UnifiedSearchResult;
      });

    const matchingExpenses = expenseRows.map((row) => {
      const tx = expenseToTransaction(mapExpenseRow(row));
      return {
        id: tx.id,
        source: tx.source,
        title: tx.title,
        subtitle: tx.subtitle,
        amount: tx.amount,
        type: tx.type,
        category: tx.category,
        needAction: tx.needAction,
        icon: tx.icon,
        tx,
      } satisfies UnifiedSearchResult;
    });

    return [...matchingBills, ...matchingExpenses].slice(0, 40);
  },

  async addExpenseOrIncome(
    userId: string,
    input: AddExpenseOrIncomeInput
  ): Promise<DashboardTransaction> {
    const title = input.title.trim();
    if (!title) {
      throw new Error('Title is required.');
    }
    if (!Number.isFinite(input.amountCents) || input.amountCents <= 0) {
      throw new Error('Amount must be greater than zero.');
    }

    const db = await getOfflineDb();
    const id = `exp_${Crypto.randomUUID()}`;
    const spentAt = input.spentAt ?? getTodayIsoDate();
    const finalCategory: CategoryName =
      input.type === 'income' ? 'Income' : input.category;
    const icon = input.icon ?? inferIconFromCategory(finalCategory, input.type);
    const notes = input.notes?.trim() || (input.type === 'income' ? 'Deposit' : finalCategory);
    const nowIso = new Date().toISOString();

    await db.runAsync(
      `INSERT INTO expenses (
        id, user_id, category_id, category, icon, title, amount_cents, type, spent_at, notes, bill_id, created_at
      ) VALUES (?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, NULL, ?)`,
      [
        id,
        userId,
        finalCategory,
        icon,
        title,
        Math.round(input.amountCents),
        input.type,
        spentAt,
        notes,
        nowIso,
      ]
    );

    const row = await db.getFirstAsync<ExpenseRow>(
      `SELECT id, user_id, category, icon, title, amount_cents, type, spent_at, notes, bill_id, created_at
       FROM expenses WHERE id = ? AND user_id = ?`,
      [id, userId]
    );
    if (!row) {
      throw new Error('Failed to load created entry.');
    }
    return expenseToTransaction(mapExpenseRow(row));
  },

  async updateExpenseOrIncome(
    userId: string,
    entryId: string,
    patch: UpdateExpenseOrIncomeInput
  ): Promise<DashboardTransaction> {
    const db = await getOfflineDb();
    const existing = await db.getFirstAsync<ExpenseRow>(
      `SELECT id, user_id, category, icon, title, amount_cents, type, spent_at, notes, bill_id, created_at
       FROM expenses WHERE id = ? AND user_id = ?`,
      [entryId, userId]
    );
    if (!existing) {
      throw new Error('Entry not found.');
    }

    const nextType: TransactionType =
      patch.type ?? (existing.type === 'income' ? 'income' : 'expense');
    const nextTitle = patch.title !== undefined ? patch.title.trim() : existing.title;
    if (!nextTitle) {
      throw new Error('Title is required.');
    }

    const nextAmountCents =
      patch.amountCents !== undefined ? Math.round(patch.amountCents) : existing.amount_cents;
    if (!Number.isFinite(nextAmountCents) || nextAmountCents <= 0) {
      throw new Error('Amount must be greater than zero.');
    }

    const fallbackCategory = existing.category as CategoryName;
    const nextCategory: CategoryName =
      nextType === 'income'
        ? 'Income'
        : patch.category === 'Income' || !patch.category
          ? fallbackCategory
          : patch.category;
    const finalCategory: CategoryName =
      nextType === 'expense' && nextCategory === 'Income'
        ? 'Food & Dining'
        : nextCategory;

    const nextIcon =
      patch.icon ?? inferIconFromCategory(finalCategory, nextType);
    const nextSpentAt = patch.spentAt ?? existing.spent_at;

    let nextNotes = existing.notes;
    if (patch.notes !== undefined) {
      nextNotes = patch.notes.trim() || (nextType === 'income' ? 'Deposit' : finalCategory);
    } else if (
      existing.notes === existing.category ||
      existing.notes === 'Deposit' ||
      !existing.notes
    ) {
      nextNotes = nextType === 'income' ? 'Deposit' : finalCategory;
    }

    await db.runAsync(
      `UPDATE expenses
       SET title = ?, amount_cents = ?, type = ?, category = ?, icon = ?, spent_at = ?, notes = ?
       WHERE id = ? AND user_id = ?`,
      [
        nextTitle,
        nextAmountCents,
        nextType,
        finalCategory,
        nextIcon,
        nextSpentAt,
        nextNotes,
        entryId,
        userId,
      ]
    );

    const updated = await db.getFirstAsync<ExpenseRow>(
      `SELECT id, user_id, category, icon, title, amount_cents, type, spent_at, notes, bill_id, created_at
       FROM expenses WHERE id = ? AND user_id = ?`,
      [entryId, userId]
    );
    if (!updated) {
      throw new Error('Failed to load updated entry.');
    }
    return expenseToTransaction(mapExpenseRow(updated));
  },

  async deleteEntry(
    userId: string,
    id: string,
    source: TransactionSource
  ): Promise<void> {
    if (source === 'bill') {
      await BillService.deleteBill(userId, id);
      return;
    }
    const db = await getOfflineDb();
    await db.runAsync('DELETE FROM expenses WHERE id = ? AND user_id = ?', [id, userId]);
  },

  /**
   * Aggregates paid expenses and paid bills by local hour-of-day (0..23)
   * over an inclusive [startDate, endDate] ('YYYY-MM-DD') range in a single SQLite pass.
   */
  async getHourlySpendStats(
    userId: string,
    startDate: string,
    endDate: string
  ): Promise<HourlySpendSummary> {
    const db = await getOfflineDb();

    const startDt = parseIsoDateLocal(startDate);
    const endDt = parseIsoDateLocal(endDate);
    const daysInRange = Math.max(
      1,
      Math.round((endDt.getTime() - startDt.getTime()) / 86_400_000) + 1
    );

    const rows = await db.getAllAsync<HourlyAggRow>(
      `WITH period_outflows AS (
         SELECT
           CAST(strftime('%H', created_at, 'localtime') AS INTEGER) AS hour_of_day,
           amount_cents
         FROM expenses
         WHERE user_id = ?
           AND type = 'expense'
           AND spent_at BETWEEN ? AND ?

         UNION ALL

         SELECT
           CAST(strftime('%H', COALESCE(paid_at, created_at), 'localtime') AS INTEGER) AS hour_of_day,
           amount_cents
         FROM bills
         WHERE user_id = ?
           AND is_paid = 1
           AND date(COALESCE(paid_at, created_at), 'localtime') BETWEEN ? AND ?
       )
       SELECT
         hour_of_day,
         SUM(amount_cents) AS total_cents,
         ROUND(AVG(amount_cents)) AS avg_tx_cents,
         COUNT(*) AS tx_count
       FROM period_outflows
       WHERE hour_of_day BETWEEN 0 AND 23
       GROUP BY hour_of_day
       ORDER BY total_cents DESC, tx_count DESC, hour_of_day ASC`,
      [userId, startDate, endDate, userId, startDate, endDate]
    );

    const totalRangeCents = rows.reduce((sum, r) => sum + r.total_cents, 0);
    const rowByHour = new Map<number, HourlySpendBucket>();

    const rankedBuckets: HourlySpendBucket[] = rows.map((row) => {
      const bucket: HourlySpendBucket = {
        hour: row.hour_of_day,
        totalAmount: row.total_cents / 100,
        avgTxAmount: row.avg_tx_cents / 100,
        dailyAvgAmount: row.total_cents / 100 / daysInRange,
        txCount: row.tx_count,
        sharePct:
          totalRangeCents > 0
            ? Math.round((row.total_cents / totalRangeCents) * 100)
            : 0,
      };
      rowByHour.set(row.hour_of_day, bucket);
      return bucket;
    });

    const allHours: HourlySpendBucket[] = Array.from({ length: 24 }, (_, h) => {
      return (
        rowByHour.get(h) ?? {
          hour: h,
          totalAmount: 0,
          avgTxAmount: 0,
          dailyAvgAmount: 0,
          txCount: 0,
          sharePct: 0,
        }
      );
    });

    return {
      startDate,
      endDate,
      daysInRange,
      totalRangeAmount: totalRangeCents / 100,
      peakHour: rankedBuckets[0] ?? null,
      topHours: rankedBuckets.slice(0, 3),
      allHours,
    };
  },
};

