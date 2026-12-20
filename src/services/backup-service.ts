import * as Crypto from 'expo-crypto';
import { getDocumentAsync, type DocumentPickerAsset } from 'expo-document-picker';
import { Directory, File, Paths } from 'expo-file-system';
import { readAsStringAsync } from 'expo-file-system/legacy';
import * as SecureStore from 'expo-secure-store';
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
import {
  CSV_LEDGER_HEADERS,
  CsvImportMode,
  escapeCsvCell,
  parseAndValidateLedgerCsv,
  ParsedCsvLedgerPayload,
} from '@/utils/csv-ledger';
import {
  ExternalCsvMeta,
  ExternalCsvSourceId,
  parseExternalCsv,
} from '@/utils/external-csv-parsers';
import { getMonthDateRange, inferIconFromCategory } from '@/utils/dashboard-ledger';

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

export interface ExportedFileArtifact {
  fileName: string;
  shareUri: string;
  mimeType: string;
  dialogTitle: string;
  uti?: string;
  savedLocally: boolean;
  summaryLabel: string;
}

export interface CsvExportSummary {
  rowCount: number;
  fileName: string;
  savedLocally: boolean;
  artifact: ExportedFileArtifact;
}

export interface CsvImportPreview {
  payload: ParsedCsvLedgerPayload;
  duplicateBillsCount: number;
  duplicateExpensesCount: number;
  duplicateCount: number;
  newCount: number;
  fileName: string;
}

export interface ExternalCsvImportPreview extends CsvImportPreview {
  externalMeta: ExternalCsvMeta;
}

export interface CsvImportSummary {
  billsImported: number;
  expensesImported: number;
  duplicatesSkipped: number;
  duplicatesUpdated: number;
  categoriesCreated: number;
  mode: CsvImportMode;
}

export interface BackupExportSummary {
  billsCount: number;
  expensesCount: number;
  fileName: string;
  savedLocally: boolean;
  artifact: ExportedFileArtifact;
}

export interface RestoreSummary {
  billsRestored: number;
  expensesRestored: number;
  categoriesRestored: number;
  mode: BackupRestoreMode;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Reads a user-picked text asset safely across Expo Go, dev builds, standalone APKs, and web.
 * In Expo Go on Android, `FileSystemFile.text()` can reject DocumentPicker cache or `content://`
 * URIs with a missing `READ` permission error; falling back to `legacy.readAsStringAsync` and
 * `fetch(uri)` reads via Android's granted `ContentResolver` stream.
 */
async function readPickedTextAsset(asset: DocumentPickerAsset): Promise<string> {
  if (Platform.OS === 'web' && asset.file) {
    return asset.file.text();
  }

  try {
    return await new File(asset.uri).text();
  } catch (primaryErr) {
    try {
      return await readAsStringAsync(asset.uri);
    } catch {
      try {
        const response = await fetch(asset.uri);
        if (!response.ok) {
          throw new Error(`HTTP ${response.status}`);
        }
        return await response.text();
      } catch {
        throw primaryErr;
      }
    }
  }
}

function asNonEmptyString(value: unknown, fallback = ''): string {
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : fallback;
}

function asFiniteInt(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.round(value)
    : fallback;
}

function getExportDirKey(userId: string): string {
  const safeId = userId.trim().toLowerCase().replace(/[^a-z0-9._-]/g, '_');
  return `pulsespeed_export_dir_${safeId}`;
}

async function writeToRememberedAndroidDirectory(
  userId: string,
  fileName: string,
  content: string,
  mimeType: string
): Promise<boolean> {
  const key = getExportDirKey(userId);
  let savedUri: string | null = null;

  try {
    savedUri = await SecureStore.getItemAsync(key);
  } catch {
    savedUri = null;
  }

  // Attempt writing directly to the remembered SAF directory first.
  if (savedUri) {
    try {
      const dir = new Directory(savedUri);
      const target = dir.createFile(fileName, mimeType);
      await target.write(content);
      return true;
    } catch {
      // Permission revoked or folder deleted — clear stale URI and re-prompt once.
      try {
        await SecureStore.deleteItemAsync(key);
      } catch {
        // Ignore cleanup failure
      }
    }
  }

  // Prompt user once to pick a persistent export folder (e.g. Downloads / Documents).
  try {
    const pickedDir = await Directory.pickDirectoryAsync();
    const target = pickedDir.createFile(fileName, mimeType);
    await target.write(content);
    try {
      await SecureStore.setItemAsync(key, pickedDir.uri);
    } catch {
      // Non-fatal: file was still saved locally this time.
    }
    return true;
  } catch {
    // User canceled folder picker or SAF write failed — continue to share sheet.
    return false;
  }
}

function cleanupPartialFile(uri: string | null): void {
  if (!uri) return;
  try {
    const partial = new File(uri);
    if (partial.exists) {
      partial.delete();
    }
  } catch {
    // Best-effort cleanup of failed temp write
  }
}

async function persistTextExport(
  userId: string,
  fileName: string,
  content: string,
  mimeType: string,
  dialogTitle: string,
  summaryLabel: string,
  uti?: string
): Promise<ExportedFileArtifact> {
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
    return {
      fileName,
      shareUri: '',
      mimeType,
      dialogTitle,
      uti,
      savedLocally: true,
      summaryLabel,
    };
  }

  let savedLocally = false;
  let shareUri = '';
  let pendingTempUri: string | null = null;

  try {
    if (Platform.OS === 'android') {
      savedLocally = await writeToRememberedAndroidDirectory(
        userId,
        fileName,
        content,
        mimeType
      );

      const cacheFile = new File(Paths.cache, fileName);
      pendingTempUri = cacheFile.uri;
      cacheFile.create({ overwrite: true });
      await cacheFile.write(content);
      if (!cacheFile.exists) {
        throw new Error('Failed to verify exported file in app storage.');
      }
      shareUri = cacheFile.uri;
    } else {
      // iOS: persist in app Documents directory so user can access/share via Files.
      const docFile = new File(Paths.document, fileName);
      pendingTempUri = docFile.uri;
      docFile.create({ overwrite: true });
      await docFile.write(content);
      if (!docFile.exists) {
        throw new Error('Failed to verify exported file in app documents.');
      }
      shareUri = docFile.uri;
      savedLocally = true;
    }
  } catch (err) {
    cleanupPartialFile(pendingTempUri);
    throw err;
  }

  return {
    fileName,
    shareUri,
    mimeType,
    dialogTitle,
    uti,
    savedLocally,
    summaryLabel,
  };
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
          userId,
          bill.id,
          dateStr,
          bill.due_date,
          'Bill',
          bill.title,
          bill.category,
          (bill.amount_cents / 100).toFixed(2),
          prefs.currency,
          bill.is_paid === 1 ? 'Paid' : 'Due',
          bill.recurrence,
          '',
        ],
      });
    }

    for (const exp of expenses) {
      rows.push({
        sortDate: exp.spent_at,
        cells: [
          userId,
          exp.id,
          exp.spent_at,
          '',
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

    const header = CSV_LEDGER_HEADERS.join(',');

    const csvBody = rows
      .map((r) => r.cells.map(escapeCsvCell).join(','))
      .join('\r\n');
    const csvWithBom = `\uFEFF${header}${rows.length > 0 ? `\r\n${csvBody}` : ''}`;

    const todayIso = getTodayIsoDate();
    const suffix = range === 'this_month' ? 'month' : range === 'last_3_months' ? '3m' : 'all';
    const fileName = `pulsespend_${suffix}_${todayIso}.csv`;

    const summaryLabel = `${rows.length} ${rows.length === 1 ? 'ledger row' : 'ledger rows'}`;
    const artifact = await persistTextExport(
      userId,
      fileName,
      csvWithBom,
      'text/csv',
      'Export Pulsespeed Ledger CSV',
      summaryLabel,
      'public.comma-separated-values-text'
    );

    return {
      rowCount: rows.length,
      fileName,
      savedLocally: artifact.savedLocally,
      artifact,
    };
  },

  async pickAndParseCsv(expectedUserId: string): Promise<CsvImportPreview | null> {
    const picked = await getDocumentAsync({
      type: ['text/csv', 'text/comma-separated-values', 'text/plain', '*/*'],
      copyToCacheDirectory: true,
      multiple: false,
    });

    if (picked.canceled || !picked.assets || picked.assets.length === 0) {
      return null;
    }

    const asset = picked.assets[0];
    const rawText = await readPickedTextAsset(asset);

    const payload = parseAndValidateLedgerCsv(rawText, expectedUserId);
    const db = await getOfflineDb();

    const [existingBillRows, existingExpenseRows] = await Promise.all([
      db.getAllAsync<{ id: string }>('SELECT id FROM bills WHERE user_id = ?', [
        expectedUserId,
      ]),
      db.getAllAsync<{ id: string }>('SELECT id FROM expenses WHERE user_id = ?', [
        expectedUserId,
      ]),
    ]);

    const seenBillIds = new Set(existingBillRows.map((r) => r.id));
    const seenExpenseIds = new Set(existingExpenseRows.map((r) => r.id));

    let duplicateBillsCount = 0;
    for (const bill of payload.bills) {
      if (bill.id) {
        if (seenBillIds.has(bill.id)) {
          duplicateBillsCount += 1;
        } else {
          seenBillIds.add(bill.id);
        }
      }
    }

    let duplicateExpensesCount = 0;
    for (const exp of payload.expenses) {
      if (exp.id) {
        if (seenExpenseIds.has(exp.id)) {
          duplicateExpensesCount += 1;
        } else {
          seenExpenseIds.add(exp.id);
        }
      }
    }

    const duplicateCount = duplicateBillsCount + duplicateExpensesCount;
    const newCount = payload.totalRows - duplicateCount;

    return {
      payload,
      duplicateBillsCount,
      duplicateExpensesCount,
      duplicateCount,
      newCount,
      fileName: asset.name ?? 'ledger.csv',
    };
  },

  async pickAndParseExternalCsv(
    sourceId: ExternalCsvSourceId,
    activeUserId: string
  ): Promise<ExternalCsvImportPreview | null> {
    const picked = await getDocumentAsync({
      type: ['text/csv', 'text/comma-separated-values', 'text/plain', '*/*'],
      copyToCacheDirectory: true,
      multiple: false,
    });

    if (picked.canceled || !picked.assets || picked.assets.length === 0) {
      return null;
    }

    const asset = picked.assets[0];
    const rawText = await readPickedTextAsset(asset);
    const parsed = parseExternalCsv(sourceId, rawText, activeUserId);
    const db = await getOfflineDb();

    const existingExpenseRows = await db.getAllAsync<{ id: string }>(
      'SELECT id FROM expenses WHERE user_id = ?',
      [activeUserId]
    );
    const seenExpenseIds = new Set(existingExpenseRows.map((r) => r.id));

    let duplicateExpensesCount = 0;
    for (const exp of parsed.payload.expenses) {
      if (exp.id) {
        if (seenExpenseIds.has(exp.id)) {
          duplicateExpensesCount += 1;
        } else {
          seenExpenseIds.add(exp.id);
        }
      }
    }

    const duplicateCount = duplicateExpensesCount;
    const newCount = parsed.payload.totalRows - duplicateCount;
    const { payload, ...externalMeta } = parsed;

    return {
      payload,
      duplicateBillsCount: 0,
      duplicateExpensesCount,
      duplicateCount,
      newCount,
      fileName: asset.name ?? `${sourceId}-statement.csv`,
      externalMeta,
    };
  },

  async importLedgerCsv(
    userId: string,
    preview: CsvImportPreview,
    mode: CsvImportMode
  ): Promise<CsvImportSummary> {
    const normalizedUserId = userId.trim().toLowerCase();
    if (preview.payload.userId !== normalizedUserId) {
      throw new Error(
        `User ID mismatch: expected "@${normalizedUserId}", found "@${preview.payload.userId}". Import blocked.`
      );
    }

    const db = await getOfflineDb();
    const nowIso = new Date().toISOString();

    let billsImported = 0;
    let expensesImported = 0;
    let duplicatesSkipped = 0;
    let duplicatesUpdated = 0;
    let categoriesCreated = 0;

    await db.withTransactionAsync(async () => {
      const existingCats = await db.getAllAsync<{ name: string }>(
        'SELECT name FROM categories WHERE user_id = ?',
        [userId]
      );
      const knownCatSet = new Set(existingCats.map((c) => c.name.toLowerCase()));

      const neededCategories = new Set<string>();
      for (const bill of preview.payload.bills) {
        neededCategories.add(bill.category);
      }
      for (const exp of preview.payload.expenses) {
        if (exp.type === 'expense') {
          neededCategories.add(exp.category);
        }
      }

      for (const catName of neededCategories) {
        const lower = catName.toLowerCase();
        if (lower === 'income' || knownCatSet.has(lower)) continue;
        await db.runAsync(
          `INSERT INTO categories (id, user_id, name, color, icon, created_at)
           VALUES (?, ?, ?, ?, ?, ?)`,
          [
            `cat_${Crypto.randomUUID()}`,
            userId,
            catName,
            '#244CE8',
            inferIconFromCategory(catName, 'expense'),
            nowIso,
          ]
        );
        knownCatSet.add(lower);
        categoriesCreated += 1;
      }

      const [existingBillRows, existingExpenseRows] = await Promise.all([
        db.getAllAsync<{ id: string }>('SELECT id FROM bills WHERE user_id = ?', [userId]),
        db.getAllAsync<{ id: string }>('SELECT id FROM expenses WHERE user_id = ?', [
          userId,
        ]),
      ]);
      const existingBillIds = new Set(existingBillRows.map((r) => r.id));
      const existingExpenseIds = new Set(existingExpenseRows.map((r) => r.id));

      for (const bill of preview.payload.bills) {
        const billId = bill.id ?? `bill_${Crypto.randomUUID()}`;
        const icon = inferIconFromCategory(bill.category, 'expense');
        const isDuplicate = existingBillIds.has(billId);

        if (isDuplicate) {
          if (mode === 'skip_duplicates') {
            duplicatesSkipped += 1;
            continue;
          }
          await db.runAsync(
            `UPDATE bills
             SET title = ?, category = ?, icon = ?, amount_cents = ?,
                 due_date = ?, recurrence = ?, is_paid = ?, paid_at = ?, updated_at = ?
             WHERE id = ? AND user_id = ?`,
            [
              bill.title,
              bill.category,
              icon,
              bill.amountCents,
              bill.dueDate,
              bill.recurrence,
              bill.isPaid,
              bill.paidAt,
              nowIso,
              billId,
              userId,
            ]
          );
          duplicatesUpdated += 1;
        } else {
          const result = await db.runAsync(
            `INSERT OR IGNORE INTO bills (
               id, user_id, title, category, icon, amount_cents, due_date, recurrence,
               is_paid, paid_at, created_at, updated_at
             ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
              billId,
              userId,
              bill.title,
              bill.category,
              icon,
              bill.amountCents,
              bill.dueDate,
              bill.recurrence,
              bill.isPaid,
              bill.paidAt,
              nowIso,
              nowIso,
            ]
          );
          if (result.changes > 0) {
            existingBillIds.add(billId);
            billsImported += 1;
          } else {
            duplicatesSkipped += 1;
          }
        }
      }

      for (const exp of preview.payload.expenses) {
        const expId = exp.id ?? `exp_${Crypto.randomUUID()}`;
        const icon = inferIconFromCategory(exp.category, exp.type);
        const isDuplicate = existingExpenseIds.has(expId);

        if (isDuplicate) {
          if (mode === 'skip_duplicates') {
            duplicatesSkipped += 1;
            continue;
          }
          await db.runAsync(
            `UPDATE expenses
             SET category = ?, icon = ?, title = ?, amount_cents = ?,
                 type = ?, spent_at = ?, notes = ?,
                 created_at = COALESCE(?, created_at)
             WHERE id = ? AND user_id = ?`,
            [
              exp.category,
              icon,
              exp.title,
              exp.amountCents,
              exp.type,
              exp.spentAt,
              exp.notes,
              exp.createdAt ?? null,
              expId,
              userId,
            ]
          );
          duplicatesUpdated += 1;
        } else {
          const result = await db.runAsync(
            `INSERT OR IGNORE INTO expenses (
               id, user_id, category_id, category, icon, title, amount_cents, type,
               spent_at, notes, bill_id, created_at
             ) VALUES (?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, NULL, ?)`,
            [
              expId,
              userId,
              exp.category,
              icon,
              exp.title,
              exp.amountCents,
              exp.type,
              exp.spentAt,
              exp.notes,
              exp.createdAt ?? nowIso,
            ]
          );
          if (result.changes > 0) {
            existingExpenseIds.add(expId);
            expensesImported += 1;
          } else {
            duplicatesSkipped += 1;
          }
        }
      }
    });

    await NotificationService.syncBillReminders(userId).catch(() => {});

    return {
      billsImported,
      expensesImported,
      duplicatesSkipped,
      duplicatesUpdated,
      categoriesCreated,
      mode,
    };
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

    const summaryLabel = `${bills.length} ${bills.length === 1 ? 'bill' : 'bills'} · ${expenses.length} ${expenses.length === 1 ? 'entry' : 'entries'}`;
    const artifact = await persistTextExport(
      userId,
      fileName,
      serialized,
      'application/json',
      'Export Pulsespeed Backup',
      summaryLabel,
      'public.json'
    );

    return {
      billsCount: bills.length,
      expensesCount: expenses.length,
      fileName,
      savedLocally: artifact.savedLocally,
      artifact,
    };
  },

  async shareExportedFile(
    artifact: ExportedFileArtifact
  ): Promise<{ shared: boolean; reason?: 'unavailable' | 'missing' | 'canceled' }> {
    if (Platform.OS === 'web') {
      return { shared: false, reason: 'unavailable' };
    }

    if (!artifact.shareUri) {
      return { shared: false, reason: 'missing' };
    }

    const file = new File(artifact.shareUri);
    if (!file.exists) {
      return { shared: false, reason: 'missing' };
    }

    const canShare = await isAvailableAsync();
    if (!canShare) {
      return { shared: false, reason: 'unavailable' };
    }

    await shareAsync(artifact.shareUri, {
      mimeType: artifact.mimeType,
      dialogTitle: artifact.dialogTitle,
      UTI: artifact.uti,
    });

    return { shared: true };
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
    const rawText = await readPickedTextAsset(asset);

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
