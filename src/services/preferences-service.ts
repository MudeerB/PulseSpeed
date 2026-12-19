import { getOfflineDb, seedDefaultBudgetLimits } from '@/services/offline-db';
import {
  AutoLockSeconds,
  BillReminderMode,
  CategoryIconKey,
  CategoryName,
  CurrencySymbol,
  UserPreferences,
} from '@/types/dashboard';
import { getCurrentMonthKey, inferIconFromCategory } from '@/utils/dashboard-ledger';

interface PreferencesRow {
  user_id: string;
  currency_symbol: string;
  starting_balance_cents: number;
  monthly_limit_cents: number;
  hide_balances: number;
  bill_reminders_enabled: number;
  bill_reminder_mode: string;
  auto_lock_seconds: number;
  updated_at: string;
}

function mapPreferencesRow(row: PreferencesRow): UserPreferences {
  const symbol: CurrencySymbol =
    row.currency_symbol === '₹' ||
    row.currency_symbol === '€' ||
    row.currency_symbol === '£'
      ? row.currency_symbol
      : '$';

  const billReminderMode: BillReminderMode =
    row.bill_reminder_mode === 'day_before' ||
    row.bill_reminder_mode === 'same_day' ||
    row.bill_reminder_mode === 'both'
      ? row.bill_reminder_mode
      : 'both';

  const autoLockSeconds: AutoLockSeconds =
    row.auto_lock_seconds === 0 ||
    row.auto_lock_seconds === 60 ||
    row.auto_lock_seconds === 300 ||
    row.auto_lock_seconds === -1
      ? row.auto_lock_seconds
      : 60;

  return {
    userId: row.user_id,
    currency: symbol,
    startingBalanceCents: row.starting_balance_cents,
    monthlyLimitCents: row.monthly_limit_cents,
    hideBalances: row.hide_balances === 1,
    billRemindersEnabled: row.bill_reminders_enabled === 1,
    billReminderMode,
    autoLockSeconds,
    updatedAt: row.updated_at,
  };
}

export const PreferencesService = {
  async getPreferences(userId: string): Promise<UserPreferences> {
    const db = await getOfflineDb();
    let row = await db.getFirstAsync<PreferencesRow>(
      `SELECT user_id, currency_symbol, starting_balance_cents, monthly_limit_cents,
              hide_balances, bill_reminders_enabled, bill_reminder_mode, auto_lock_seconds, updated_at
       FROM user_preferences WHERE user_id = ?`,
      [userId]
    );

    if (!row) {
      const nowIso = new Date().toISOString();
      await db.runAsync(
        `INSERT OR IGNORE INTO user_preferences (
          user_id, currency_symbol, starting_balance_cents, monthly_limit_cents,
          hide_balances, bill_reminders_enabled, bill_reminder_mode, auto_lock_seconds, updated_at
        ) VALUES (?, '$', 0, 320000, 0, 0, 'both', 60, ?)`,
        [userId, nowIso]
      );
      await seedDefaultBudgetLimits(db, userId);
      row = await db.getFirstAsync<PreferencesRow>(
        `SELECT user_id, currency_symbol, starting_balance_cents, monthly_limit_cents,
                hide_balances, bill_reminders_enabled, bill_reminder_mode, auto_lock_seconds, updated_at
         FROM user_preferences WHERE user_id = ?`,
        [userId]
      );
    }

    if (!row) {
      return {
        userId,
        currency: '$',
        startingBalanceCents: 0,
        monthlyLimitCents: 320000,
        hideBalances: false,
        billRemindersEnabled: false,
        billReminderMode: 'both',
        autoLockSeconds: 60,
        updatedAt: new Date().toISOString(),
      };
    }

    return mapPreferencesRow(row);
  },

  async updateCurrency(userId: string, currency: CurrencySymbol): Promise<void> {
    const db = await getOfflineDb();
    const nowIso = new Date().toISOString();
    await db.runAsync(
      `UPDATE user_preferences SET currency_symbol = ?, updated_at = ? WHERE user_id = ?`,
      [currency, nowIso, userId]
    );
  },

  async updateMonthlyLimit(
    userId: string,
    limitCents: number,
    monthKey = getCurrentMonthKey()
  ): Promise<void> {
    const db = await getOfflineDb();
    const safeCents = Math.max(0, Math.round(limitCents));
    const nowIso = new Date().toISOString();

    await db.withTransactionAsync(async () => {
      await db.runAsync(
        `INSERT INTO monthly_budget_limits (user_id, month_key, limit_cents, updated_at)
         VALUES (?, ?, ?, ?)
         ON CONFLICT(user_id, month_key) DO UPDATE SET
           limit_cents = excluded.limit_cents,
           updated_at = excluded.updated_at`,
        [userId, monthKey, safeCents, nowIso]
      );

      if (monthKey === getCurrentMonthKey()) {
        await db.runAsync(
          `UPDATE user_preferences SET monthly_limit_cents = ?, updated_at = ? WHERE user_id = ?`,
          [safeCents, nowIso, userId]
        );
      }
    });
  },

  async updateCategoryBudgetLimit(
    userId: string,
    category: Exclude<CategoryName, 'Income'>,
    limitCents: number,
    monthKey = getCurrentMonthKey(),
    iconOverride?: CategoryIconKey
  ): Promise<void> {
    const db = await getOfflineDb();
    const safeCents = Math.max(0, Math.round(limitCents));
    const icon = iconOverride ?? inferIconFromCategory(category, 'expense');
    const slug = category.toLowerCase().replace(/[^a-z0-9]/g, '_');
    const rowId = `${userId}_${monthKey}_b_${slug}`;

    await db.runAsync(
      `INSERT INTO budget_limits (id, user_id, month_key, category, icon, limit_cents)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(user_id, month_key, category) DO UPDATE SET
         icon = excluded.icon,
         limit_cents = excluded.limit_cents`,
      [rowId, userId, monthKey, category, icon, safeCents]
    );
  },

  async updateStartingBalance(userId: string, balanceCents: number): Promise<void> {
    const db = await getOfflineDb();
    const nowIso = new Date().toISOString();
    await db.runAsync(
      `UPDATE user_preferences SET starting_balance_cents = ?, updated_at = ? WHERE user_id = ?`,
      [Math.round(balanceCents), nowIso, userId]
    );
  },

  async updateHideBalances(userId: string, hideBalances: boolean): Promise<void> {
    const db = await getOfflineDb();
    const nowIso = new Date().toISOString();
    await db.runAsync(
      `UPDATE user_preferences SET hide_balances = ?, updated_at = ? WHERE user_id = ?`,
      [hideBalances ? 1 : 0, nowIso, userId]
    );
  },

  async updateBillReminders(
    userId: string,
    enabled: boolean,
    mode: BillReminderMode
  ): Promise<void> {
    const db = await getOfflineDb();
    const nowIso = new Date().toISOString();
    await db.runAsync(
      `UPDATE user_preferences
       SET bill_reminders_enabled = ?, bill_reminder_mode = ?, updated_at = ?
       WHERE user_id = ?`,
      [enabled ? 1 : 0, mode, nowIso, userId]
    );
  },

  async updateAutoLockSeconds(
    userId: string,
    seconds: AutoLockSeconds
  ): Promise<void> {
    const db = await getOfflineDb();
    const nowIso = new Date().toISOString();
    await db.runAsync(
      `UPDATE user_preferences
       SET auto_lock_seconds = ?, updated_at = ?
       WHERE user_id = ?`,
      [seconds, nowIso, userId]
    );
  },

  async clearAllLedgerData(userId: string): Promise<void> {
    const db = await getOfflineDb();
    const nowIso = new Date().toISOString();
    await db.withTransactionAsync(async () => {
      await db.runAsync('DELETE FROM recurring_plan_runs WHERE user_id = ?', [userId]);
      await db.runAsync('DELETE FROM recurring_plans WHERE user_id = ?', [userId]);
      await db.runAsync('DELETE FROM bills WHERE user_id = ?', [userId]);
      await db.runAsync('DELETE FROM expenses WHERE user_id = ?', [userId]);
      await db.runAsync(
        `UPDATE user_preferences SET starting_balance_cents = 0, updated_at = ? WHERE user_id = ?`,
        [nowIso, userId]
      );
    });
  },
};
