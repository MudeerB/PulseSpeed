import { getDocumentAsync } from 'expo-document-picker';
import { File, Paths } from 'expo-file-system';
import { isAvailableAsync, shareAsync } from 'expo-sharing';
import { Platform } from 'react-native';

import { addDaysToIsoDate, BillRow, getTodayIsoDate } from '@/services/bill-service';
import { NotificationService } from '@/services/notification-service';
import {
  getOfflineDb,
  seedDefaultBudgetLimits,
  seedDefaultCategories,
} from '@/services/offline-db';
import { PreferencesService } from '@/services/preferences-service';
import {
  RecurringPlanRow,
  RecurringPlanRunRow,
} from '@/services/recurring-plan-service';
import {
  AutoLockSeconds,
  BillReminderMode,
  CurrencySymbol,
} from '@/types/dashboard';
import { getMonthDateRange } from '@/utils/dashboard-ledger';

export type CsvExportRange = 'this_month' | 'last_3_months' | 'all';
export type BackupRestoreMode = 'replace' | 'merge';

interface BackupCategoryRow {
  id: string;
  name: string;
  color: string;
  icon: string;
  created_at: string;
}

interface BackupBudgetLimitRow {
  id: string;
  month_key?: string;
  category: string;
  icon: string;
  limit_cents: number;
}

interface BackupExpenseRow {
  id: string;
  category: string;
  icon: string;
  title: string;
  amount_cents: number;
  type: 'expense' | 'income';
  spent_at: string;
  notes: string | null;
  bill_id: string | null;
  created_at: string;
}

interface BackupBillRow {
  id: string;
  title: string;
  category: string;
  icon: string;
  amount_cents: number;
  due_date: string;
  recurrence: 'none' | 'weekly' | 'monthly';
  is_paid: number;
  paid_at: string | null;
  created_at: string;
  updated_at: string;
}

interface BackupPreferencesSnapshot {
  currency: CurrencySymbol;
  startingBalanceCents: number;
  monthlyLimitCents: number;
  hideBalances: boolean;
  billRemindersEnabled: boolean;
  billReminderMode: BillReminderMode;
  autoLockSeconds: AutoLockSeconds;
}

export interface ParsedBackupPayload {
  app: 'pulsespend';
  formatVersion: 1;
  schemaVersion: number;
  exportedAt: string;
  preferences: BackupPreferencesSnapshot;
  categories: BackupCategoryRow[];
  budgetLimits: BackupBudgetLimitRow[];
  bills: BackupBillRow[];
  expenses: BackupExpenseRow[];
  recurringPlans: Omit<RecurringPlanRow, 'user_id'>[];
  recurringPlanRuns: Omit<RecurringPlanRunRow, 'user_id'>[];
}

export interface CsvExportSummary {
  rowCount: number;
  fileName: string;
}

export interface BackupExportSummary {
  billsCount: number;
  expensesCount: number;
  fileName: string;
}

export interface RestoreSummary {
  billsRestored: number;
  expensesRestored: number;
  categoriesRestored: number;
  mode: BackupRestoreMode;
}

function escapeCsvCell(raw: string | number | null | undefined): string {
  const str = String(raw ?? '');
  const neutralized = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  if (/[",\r\n]/.test(neutralized)) {
    return `"${neutralized.replace(/"/g, '""')}"`;
  }
  return neutralized;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function asNonEmptyString(value: unknown, fallback = ''): string {
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : fallback;
}

function asFiniteInt(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.round(value)
    : fallback;
}

async function saveAndShareTextFile(
  fileName: string,
  content: string,
  mimeType: string,
  dialogTitle: string,
  uti?: string
): Promise<void> {
  if (Platform.OS === 'web') {
    if (typeof document !== 'undefined') {
      const blob = new Blob([content], { type: `${mimeType};charset=utf-8` });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = fileName;
      anchor.click();
      URL.revokeObjectURL(url);
    }
    return;
  }

  const file = new File(Paths.cache, fileName);
  file.create({ overwrite: true });
  await file.write(content);

  const canShare = await isAvailableAsync();
  if (!canShare) {
    throw new Error('System sharing is unavailable on this device.');
  }

  await shareAsync(file.uri, {
    mimeType,
    dialogTitle,
    UTI: uti,
  });
}

function getCsvDateBounds(range: CsvExportRange): {
  startDate: string | null;
  endDate: string | null;
} {
  if (range === 'all') {
    return { startDate: null, endDate: null };
  }
  const now = new Date();
  if (range === 'this_month') {
    const month = getMonthDateRange(now.getFullYear(), now.getMonth());
    return { startDate: month.startDate, endDate: month.endDate };
  }
  const todayIso = getTodayIsoDate();
  return {
    startDate: addDaysToIsoDate(todayIso, -90),
    endDate: todayIso,
  };
}

export function validateBackupPayload(rawJson: string): ParsedBackupPayload {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    throw new Error('Selected file is not valid JSON.');
  }

  if (!isRecord(parsed) || parsed.app !== 'pulsespend') {
    throw new Error('This file is not a recognized Pulsespeed backup.');
  }

  if (parsed.formatVersion !== 1) {
    throw new Error('Unsupported backup format version.');
  }

  if (!Array.isArray(parsed.bills) || !Array.isArray(parsed.expenses)) {
    throw new Error('Backup file is missing bills or expenses data.');
  }

  const rawPrefs = isRecord(parsed.preferences) ? parsed.preferences : {};
  const rawCurrency = rawPrefs.currency;
  const currency: CurrencySymbol =
    rawCurrency === '₹' || rawCurrency === '€' || rawCurrency === '£'
      ? rawCurrency
      : '$';
  const rawReminderMode = rawPrefs.billReminderMode;
  const billReminderMode: BillReminderMode =
    rawReminderMode === 'day_before' ||
    rawReminderMode === 'same_day' ||
    rawReminderMode === 'both'
      ? rawReminderMode
      : 'both';

  const nowIso = new Date().toISOString();
  const todayIso = getTodayIsoDate();

  const categories: BackupCategoryRow[] = Array.isArray(parsed.categories)
    ? parsed.categories
        .filter(isRecord)
        .map((c, idx) => ({
          id: asNonEmptyString(c.id, `cat_restored_${idx}`),
          name: asNonEmptyString(c.name, 'Shopping'),
          color: asNonEmptyString(c.color, '#356AF4'),
          icon: asNonEmptyString(c.icon, 'bag'),
          created_at: asNonEmptyString(c.created_at, nowIso),
        }))
    : [];

  const budgetLimits: BackupBudgetLimitRow[] = Array.isArray(parsed.budgetLimits)
    ? parsed.budgetLimits
        .filter(isRecord)
        .map((b, idx) => ({
          id: asNonEmptyString(b.id, `bl_restored_${idx}`),
          category: asNonEmptyString(b.category, 'Utilities'),
          icon: asNonEmptyString(b.icon, 'bolt'),
          limit_cents: Math.max(0, asFiniteInt(b.limit_cents, 0)),
        }))
    : [];

  const bills: BackupBillRow[] = [];
  for (let idx = 0; idx < parsed.bills.length; idx += 1) {
    const b = parsed.bills[idx];
    if (!isRecord(b)) continue;
    const title = asNonEmptyString(b.title);
    const amountCents = asFiniteInt(b.amount_cents, -1);
    if (!title || amountCents <= 0) {
      throw new Error(`Invalid bill record at index ${idx}.`);
    }
    const rec = b.recurrence;
    const recurrence: 'none' | 'weekly' | 'monthly' =
      rec === 'weekly' || rec === 'monthly' ? rec : 'none';
    bills.push({
      id: asNonEmptyString(b.id, `bill_restored_${idx}`),
      title,
      category: asNonEmptyString(b.category, 'Utilities'),
      icon: asNonEmptyString(b.icon, 'bolt'),
      amount_cents: amountCents,
      due_date: asNonEmptyString(b.due_date, todayIso),
      recurrence,
      is_paid: b.is_paid === 1 || b.is_paid === true ? 1 : 0,
      paid_at: typeof b.paid_at === 'string' ? b.paid_at : null,
      created_at: asNonEmptyString(b.created_at, nowIso),
      updated_at: asNonEmptyString(b.updated_at, nowIso),
    });
  }

  const expenses: BackupExpenseRow[] = [];
  for (let idx = 0; idx < parsed.expenses.length; idx += 1) {
    const e = parsed.expenses[idx];
    if (!isRecord(e)) continue;
    const title = asNonEmptyString(e.title);
    const amountCents = asFiniteInt(e.amount_cents, -1);
    if (!title || amountCents <= 0) {
      throw new Error(`Invalid expense record at index ${idx}.`);
    }
    const entryType: 'expense' | 'income' = e.type === 'income' ? 'income' : 'expense';
    expenses.push({
      id: asNonEmptyString(e.id, `exp_restored_${idx}`),
      category: asNonEmptyString(
        e.category,
        entryType === 'income' ? 'Income' : 'Food & Dining'
      ),
      icon: asNonEmptyString(e.icon, entryType === 'income' ? 'income' : 'bag'),
      title,
      amount_cents: amountCents,
      type: entryType,
      spent_at: asNonEmptyString(e.spent_at, todayIso),
      notes: typeof e.notes === 'string' ? e.notes : null,
      bill_id: typeof e.bill_id === 'string' ? e.bill_id : null,
      created_at: asNonEmptyString(e.created_at, nowIso),
    });
  }

  const recurringPlans: Omit<RecurringPlanRow, 'user_id'>[] = Array.isArray(
    parsed.recurringPlans
  )
    ? parsed.recurringPlans
        .filter(isRecord)
        .map((p, idx) => ({
          id: asNonEmptyString(p.id, `plan_restored_${idx}`),
          plan_type: p.plan_type === 'emi' ? 'emi' : 'subscription',
          title: asNonEmptyString(p.title, 'Recurring Plan'),
          category: asNonEmptyString(
            p.category,
            p.plan_type === 'emi' ? 'EMI' : 'Subscriptions'
          ),
          icon: asNonEmptyString(p.icon, p.plan_type === 'emi' ? 'emi' : 'cloud'),
          amount_cents: Math.max(1, asFiniteInt(p.amount_cents, 100)),
          billing_day: Math.min(31, Math.max(1, asFiniteInt(p.billing_day, 1))),
          start_date: asNonEmptyString(p.start_date, todayIso),
          end_date: typeof p.end_date === 'string' ? p.end_date : null,
          status:
            p.status === 'paused' ||
            p.status === 'completed' ||
            p.status === 'cancelled'
              ? p.status
              : 'active',
          reminders_enabled:
            p.reminders_enabled === 0 || p.reminders_enabled === false ? 0 : 1,
          created_at: asNonEmptyString(p.created_at, nowIso),
          updated_at: asNonEmptyString(p.updated_at, nowIso),
        }))
    : [];

  const recurringPlanRuns: Omit<RecurringPlanRunRow, 'user_id'>[] = Array.isArray(
    parsed.recurringPlanRuns
  )
    ? parsed.recurringPlanRuns
        .filter(isRecord)
        .map((r) => ({
          plan_id: asNonEmptyString(r.plan_id),
          cycle_month: asNonEmptyString(r.cycle_month),
          scheduled_date: asNonEmptyString(r.scheduled_date, todayIso),
          expense_id: typeof r.expense_id === 'string' ? r.expense_id : null,
          deducted_at: asNonEmptyString(r.deducted_at, nowIso),
        }))
        .filter((r) => r.plan_id.length > 0 && r.cycle_month.length > 0)
    : [];

  const rawAutoLock = rawPrefs.autoLockSeconds;
  const autoLockSeconds: AutoLockSeconds =
    rawAutoLock === 0 || rawAutoLock === 60 || rawAutoLock === 300 || rawAutoLock === -1
      ? rawAutoLock
      : 60;

  return {
    app: 'pulsespend',
    formatVersion: 1,
    schemaVersion: asFiniteInt(parsed.schemaVersion, 9),
    exportedAt: asNonEmptyString(parsed.exportedAt, nowIso),
    preferences: {
      currency,
      startingBalanceCents: asFiniteInt(rawPrefs.startingBalanceCents, 0),
      monthlyLimitCents: Math.max(0, asFiniteInt(rawPrefs.monthlyLimitCents, 320000)),
      hideBalances: Boolean(rawPrefs.hideBalances),
      billRemindersEnabled: Boolean(rawPrefs.billRemindersEnabled),
      billReminderMode,
      autoLockSeconds,
    },
    categories,
    budgetLimits,
    bills,
    expenses,
    recurringPlans,
    recurringPlanRuns,
  };
}

export const BackupService = {
  async exportLedgerCsv(
    userId: string,
    range: CsvExportRange = 'all'
  ): Promise<CsvExportSummary> {
    const db = await getOfflineDb();
    const prefs = await PreferencesService.getPreferences(userId);
    const { startDate, endDate } = getCsvDateBounds(range);

    const billWhere =
      startDate && endDate
        ? 'WHERE user_id = ? AND due_date BETWEEN ? AND ?'
        : 'WHERE user_id = ?';
    const billParams =
      startDate && endDate ? [userId, startDate, endDate] : [userId];

    const expenseWhere =
      startDate && endDate
        ? 'WHERE user_id = ? AND spent_at BETWEEN ? AND ?'
        : 'WHERE user_id = ?';
    const expenseParams =
      startDate && endDate ? [userId, startDate, endDate] : [userId];

    const [bills, expenses] = await Promise.all([
      db.getAllAsync<BillRow>(
        `SELECT id, user_id, title, category, icon, amount_cents, due_date, recurrence,
                is_paid, paid_at, created_at, updated_at
         FROM bills ${billWhere}`,
        billParams
      ),
      db.getAllAsync<BackupExpenseRow>(
        `SELECT id, category, icon, title, amount_cents, type, spent_at, notes, bill_id, created_at
         FROM expenses ${expenseWhere}`,
        expenseParams
      ),
    ]);

    const rows: {
      sortDate: string;
      cells: (string | number | null | undefined)[];
    }[] = [];

    for (const bill of bills) {
      const dateStr =
        bill.is_paid === 1 && bill.paid_at ? bill.paid_at.slice(0, 10) : bill.due_date;
      rows.push({
        sortDate: dateStr,
        cells: [
          dateStr,
          'Bill',
          bill.title,
          bill.category,
          (bill.amount_cents / 100).toFixed(2),
          prefs.currency,
          bill.is_paid === 1 ? 'Paid' : 'Due',
          bill.recurrence,
          `Due ${bill.due_date}`,
        ],
      });
    }

    for (const exp of expenses) {
      rows.push({
        sortDate: exp.spent_at,
        cells: [
          exp.spent_at,
          exp.type === 'income' ? 'Income' : 'Expense',
          exp.title,
          exp.category,
          (exp.amount_cents / 100).toFixed(2),
          prefs.currency,
          'Settled',
          'none',
          exp.notes ?? '',
        ],
      });
    }

    rows.sort((a, b) => b.sortDate.localeCompare(a.sortDate));

    const header = [
      'Date',
      'Kind',
      'Title',
      'Category',
      'Amount',
      'Currency',
      'Status',
      'Recurrence',
      'Notes',
    ].join(',');

    const csvBody = rows
      .map((r) => r.cells.map(escapeCsvCell).join(','))
      .join('\r\n');
    const csvWithBom = `\uFEFF${header}${rows.length > 0 ? `\r\n${csvBody}` : ''}`;

    const todayIso = getTodayIsoDate();
    const suffix = range === 'this_month' ? 'month' : range === 'last_3_months' ? '3m' : 'all';
    const fileName = `pulsespend_${suffix}_${todayIso}.csv`;

    await saveAndShareTextFile(
      fileName,
      csvWithBom,
      'text/csv',
      'Export Pulsespeed Ledger CSV',
      'public.comma-separated-values-text'
    );

    return { rowCount: rows.length, fileName };
  },

  async exportJsonBackup(userId: string): Promise<BackupExportSummary> {
    const db = await getOfflineDb();
    const [
      preferences,
      categories,
      budgetLimits,
      bills,
      expenses,
      recurringPlans,
      recurringPlanRuns,
    ] = await Promise.all([
      PreferencesService.getPreferences(userId),
      db.getAllAsync<BackupCategoryRow>(
        `SELECT id, name, color, icon, created_at FROM categories WHERE user_id = ?`,
        [userId]
      ),
      db.getAllAsync<BackupBudgetLimitRow>(
        `SELECT id, month_key, category, icon, limit_cents FROM budget_limits WHERE user_id = ?`,
        [userId]
      ),
      db.getAllAsync<BackupBillRow>(
        `SELECT id, title, category, icon, amount_cents, due_date, recurrence,
                is_paid, paid_at, created_at, updated_at
         FROM bills WHERE user_id = ?`,
        [userId]
      ),
      db.getAllAsync<BackupExpenseRow>(
        `SELECT id, category, icon, title, amount_cents, type, spent_at, notes, bill_id, created_at
         FROM expenses WHERE user_id = ?`,
        [userId]
      ),
      db.getAllAsync<Omit<RecurringPlanRow, 'user_id'>>(
        `SELECT id, plan_type, title, category, icon, amount_cents, billing_day,
                start_date, end_date, status, reminders_enabled, created_at, updated_at
         FROM recurring_plans WHERE user_id = ?`,
        [userId]
      ),
      db.getAllAsync<Omit<RecurringPlanRunRow, 'user_id'>>(
        `SELECT plan_id, cycle_month, scheduled_date, expense_id, deducted_at
         FROM recurring_plan_runs WHERE user_id = ?`,
        [userId]
      ),
    ]);

    const payload: ParsedBackupPayload = {
      app: 'pulsespend',
      formatVersion: 1,
      schemaVersion: 9,
      exportedAt: new Date().toISOString(),
      preferences: {
        currency: preferences.currency,
        startingBalanceCents: preferences.startingBalanceCents,
        monthlyLimitCents: preferences.monthlyLimitCents,
        hideBalances: preferences.hideBalances,
        billRemindersEnabled: preferences.billRemindersEnabled,
        billReminderMode: preferences.billReminderMode,
        autoLockSeconds: preferences.autoLockSeconds,
      },
      categories,
      budgetLimits,
      bills,
      expenses,
      recurringPlans,
      recurringPlanRuns,
    };

    const todayIso = getTodayIsoDate();
    const fileName = `pulsespend_backup_${todayIso}.json`;
    const serialized = JSON.stringify(payload, null, 2);

    await saveAndShareTextFile(
      fileName,
      serialized,
      'application/json',
      'Export Pulsespeed Backup',
      'public.json'
    );

    return {
      billsCount: bills.length,
      expensesCount: expenses.length,
      fileName,
    };
  },

  async pickAndParseBackup(): Promise<ParsedBackupPayload | null> {
    const picked = await getDocumentAsync({
      type: ['application/json', 'text/plain', '*/*'],
      copyToCacheDirectory: true,
      multiple: false,
    });

    if (picked.canceled || !picked.assets || picked.assets.length === 0) {
      return null;
    }

    const asset = picked.assets[0];
    let rawText = '';
    if (Platform.OS === 'web' && asset.file) {
      rawText = await asset.file.text();
    } else {
      rawText = await new File(asset.uri).text();
    }

    return validateBackupPayload(rawText);
  },

  async restoreJsonBackup(
    userId: string,
    payload: ParsedBackupPayload,
    mode: BackupRestoreMode
  ): Promise<RestoreSummary> {
    const db = await getOfflineDb();
    const nowIso = new Date().toISOString();

    await db.withTransactionAsync(async () => {
      if (mode === 'replace') {
        await db.runAsync('DELETE FROM recurring_plan_runs WHERE user_id = ?', [userId]);
        await db.runAsync('DELETE FROM recurring_plans WHERE user_id = ?', [userId]);
        await db.runAsync('DELETE FROM bills WHERE user_id = ?', [userId]);
        await db.runAsync('DELETE FROM expenses WHERE user_id = ?', [userId]);
        await db.runAsync('DELETE FROM budget_limits WHERE user_id = ?', [userId]);
        await db.runAsync('DELETE FROM categories WHERE user_id = ?', [userId]);

        await db.runAsync(
          `INSERT INTO user_preferences (
             user_id, currency_symbol, starting_balance_cents, monthly_limit_cents,
             hide_balances, bill_reminders_enabled, bill_reminder_mode, auto_lock_seconds, updated_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(user_id) DO UPDATE SET
             currency_symbol = excluded.currency_symbol,
             starting_balance_cents = excluded.starting_balance_cents,
             monthly_limit_cents = excluded.monthly_limit_cents,
             hide_balances = excluded.hide_balances,
             bill_reminders_enabled = excluded.bill_reminders_enabled,
             bill_reminder_mode = excluded.bill_reminder_mode,
             auto_lock_seconds = excluded.auto_lock_seconds,
             updated_at = excluded.updated_at`,
          [
            userId,
            payload.preferences.currency,
            payload.preferences.startingBalanceCents,
            payload.preferences.monthlyLimitCents,
            payload.preferences.hideBalances ? 1 : 0,
            payload.preferences.billRemindersEnabled ? 1 : 0,
            payload.preferences.billReminderMode,
            payload.preferences.autoLockSeconds,
            nowIso,
          ]
        );
      }

      const categoryInsertVerb = mode === 'replace' ? 'INSERT OR REPLACE' : 'INSERT OR IGNORE';
      for (const cat of payload.categories) {
        await db.runAsync(
          `${categoryInsertVerb} INTO categories (id, user_id, name, color, icon, created_at)
           VALUES (?, ?, ?, ?, ?, ?)`,
          [cat.id, userId, cat.name, cat.color, cat.icon, cat.created_at]
        );
      }

      const fallbackMonthKey = getTodayIsoDate().slice(0, 7);
      for (const bl of payload.budgetLimits) {
        const monthKey = bl.month_key || fallbackMonthKey;
        await db.runAsync(
          `${categoryInsertVerb} INTO budget_limits (id, user_id, month_key, category, icon, limit_cents)
           VALUES (?, ?, ?, ?, ?, ?)`,
          [bl.id, userId, monthKey, bl.category, bl.icon, bl.limit_cents]
        );
      }

      const rowInsertVerb = mode === 'replace' ? 'INSERT OR REPLACE' : 'INSERT OR IGNORE';
      for (const bill of payload.bills) {
        await db.runAsync(
          `${rowInsertVerb} INTO bills (
             id, user_id, title, category, icon, amount_cents, due_date, recurrence,
             is_paid, paid_at, created_at, updated_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            bill.id,
            userId,
            bill.title,
            bill.category,
            bill.icon,
            bill.amount_cents,
            bill.due_date,
            bill.recurrence,
            bill.is_paid,
            bill.paid_at,
            bill.created_at,
            bill.updated_at,
          ]
        );
      }

      for (const exp of payload.expenses) {
        await db.runAsync(
          `${rowInsertVerb} INTO expenses (
             id, user_id, category_id, category, icon, title, amount_cents, type,
             spent_at, notes, bill_id, created_at
           ) VALUES (?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            exp.id,
            userId,
            exp.category,
            exp.icon,
            exp.title,
            exp.amount_cents,
            exp.type,
            exp.spent_at,
            exp.notes,
            exp.bill_id,
            exp.created_at,
          ]
        );
      }

      for (const plan of payload.recurringPlans) {
        await db.runAsync(
          `${rowInsertVerb} INTO recurring_plans (
             id, user_id, plan_type, title, category, icon, amount_cents, billing_day,
             start_date, end_date, status, reminders_enabled, created_at, updated_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            plan.id,
            userId,
            plan.plan_type,
            plan.title,
            plan.category,
            plan.icon,
            plan.amount_cents,
            plan.billing_day,
            plan.start_date,
            plan.end_date,
            plan.status,
            plan.reminders_enabled,
            plan.created_at,
            plan.updated_at,
          ]
        );
      }

      for (const run of payload.recurringPlanRuns) {
        await db.runAsync(
          `${rowInsertVerb} INTO recurring_plan_runs (
             plan_id, user_id, cycle_month, scheduled_date, expense_id, deducted_at
           ) VALUES (?, ?, ?, ?, ?, ?)`,
          [
            run.plan_id,
            userId,
            run.cycle_month,
            run.scheduled_date,
            run.expense_id,
            run.deducted_at,
          ]
        );
      }

      if (payload.categories.length === 0) {
        await seedDefaultCategories(db, userId, nowIso);
      }
      if (payload.budgetLimits.length === 0) {
        await seedDefaultBudgetLimits(db, userId);
      }
    });

    await Promise.all([
      NotificationService.syncBillReminders(userId).catch(() => {}),
      NotificationService.syncRecurringPlanReminders(userId).catch(() => {}),
    ]);

    return {
      billsRestored: payload.bills.length,
      expensesRestored: payload.expenses.length,
      categoriesRestored: payload.categories.length,
      mode,
    };
  },
};
