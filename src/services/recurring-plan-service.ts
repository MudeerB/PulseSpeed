import * as Crypto from 'expo-crypto';

import { getTodayIsoDate } from '@/services/bill-service';
import { getOfflineDb } from '@/services/offline-db';
import {
  CategoryIconKey,
  CategoryName,
  RecurringPlanRecord,
  RecurringPlanStatus,
  RecurringPlanType,
} from '@/types/dashboard';
import { inferIconFromCategory } from '@/utils/dashboard-ledger';

export interface RecurringPlanRow {
  id: string;
  user_id: string;
  plan_type: string;
  title: string;
  category: string;
  icon: string;
  amount_cents: number;
  billing_day: number;
  start_date: string;
  end_date: string | null;
  status: string;
  reminders_enabled: number;
  created_at: string;
  updated_at: string;
}

export interface RecurringPlanRunRow {
  plan_id: string;
  user_id: string;
  cycle_month: string;
  scheduled_date: string;
  expense_id: string | null;
  deducted_at: string;
}

export interface CreateRecurringPlanInput {
  planType: RecurringPlanType;
  title: string;
  amountCents: number;
  billingDay: number; // 1..31
  startDate: string; // YYYY-MM-DD
  endDate: string | null; // YYYY-MM-DD or null for ongoing
  remindersEnabled?: boolean;
}

export interface UpdateRecurringPlanInput {
  planType?: RecurringPlanType;
  title?: string;
  amountCents?: number;
  billingDay?: number;
  startDate?: string;
  endDate?: string | null;
  remindersEnabled?: boolean;
}

export function getEffectiveBillingIsoDate(
  year: number,
  monthIdx: number,
  billingDay: number
): string {
  const lastDay = new Date(year, monthIdx + 1, 0).getDate();
  const clampedDay = Math.min(Math.max(1, Math.floor(billingDay)), lastDay);
  return `${year}-${String(monthIdx + 1).padStart(2, '0')}-${String(clampedDay).padStart(2, '0')}`;
}

export function buildLocal9AmIsoUtc(isoDate: string): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  return new Date(y || 2026, (m || 1) - 1, d || 1, 9, 0, 0, 0).toISOString();
}

function parseYearMonth(isoDate: string): { year: number; monthIdx: number } {
  const [y, m] = isoDate.slice(0, 7).split('-').map(Number);
  return {
    year: y || 2026,
    monthIdx: Math.max(0, Math.min(11, (m || 1) - 1)),
  };
}

function formatYearMonth(year: number, monthIdx: number): string {
  return `${year}-${String(monthIdx + 1).padStart(2, '0')}`;
}

function enumerateMonthIndices(
  startIso: string,
  endIso: string,
  maxMonths = 240
): { year: number; monthIdx: number; cycleMonth: string }[] {
  const start = parseYearMonth(startIso);
  const end = parseYearMonth(endIso);
  const results: { year: number; monthIdx: number; cycleMonth: string }[] = [];

  let y = start.year;
  let m = start.monthIdx;
  while (
    (y < end.year || (y === end.year && m <= end.monthIdx)) &&
    results.length < maxMonths
  ) {
    results.push({ year: y, monthIdx: m, cycleMonth: formatYearMonth(y, m) });
    m += 1;
    if (m >= 12) {
      m = 0;
      y += 1;
    }
  }
  return results;
}

export function computeTotalInstallments(
  startDate: string,
  endDate: string | null,
  billingDay: number
): number | null {
  if (!endDate || endDate < startDate) return null;
  const months = enumerateMonthIndices(startDate, endDate, 240);
  let count = 0;
  for (const mo of months) {
    const dt = getEffectiveBillingIsoDate(mo.year, mo.monthIdx, billingDay);
    if (dt >= startDate && dt <= endDate) {
      count += 1;
    }
  }
  return count;
}

function computeNextDeductionDate(
  row: RecurringPlanRow,
  postedCycles: Set<string>,
  todayIso: string
): string | null {
  if (row.status !== 'active') return null;

  const anchor = parseYearMonth(todayIso > row.start_date ? todayIso : row.start_date);
  let y = anchor.year;
  let m = anchor.monthIdx;

  for (let i = 0; i < 36; i += 1) {
    const cycleMonth = formatYearMonth(y, m);
    const effectiveDate = getEffectiveBillingIsoDate(y, m, row.billing_day);

    if (row.end_date && effectiveDate > row.end_date) {
      return null;
    }
    if (
      effectiveDate >= row.start_date &&
      effectiveDate >= todayIso &&
      !postedCycles.has(cycleMonth)
    ) {
      return effectiveDate;
    }

    m += 1;
    if (m >= 12) {
      m = 0;
      y += 1;
    }
  }

  return null;
}

function hasAnyRemainingScheduledCycle(
  row: RecurringPlanRow,
  postedCycles: Set<string>,
  todayIso: string
): boolean {
  if (!row.end_date) return true;
  if (todayIso > row.end_date) return false;
  return computeNextDeductionDate(row, postedCycles, todayIso) !== null;
}

function mapPlanRow(
  row: RecurringPlanRow,
  runsForPlan: RecurringPlanRunRow[],
  todayIso: string
): RecurringPlanRecord {
  const planType: RecurringPlanType = row.plan_type === 'emi' ? 'emi' : 'subscription';
  const status: RecurringPlanStatus =
    row.status === 'paused' ||
    row.status === 'completed' ||
    row.status === 'cancelled'
      ? row.status
      : 'active';

  const postedCycles = new Set(runsForPlan.map((r) => r.cycle_month));
  const sortedCycles = [...postedCycles].sort();

  return {
    id: row.id,
    userId: row.user_id,
    planType,
    title: row.title,
    category: row.category as Exclude<CategoryName, 'Income'>,
    icon: row.icon as CategoryIconKey,
    amountCents: row.amount_cents,
    billingDay: row.billing_day,
    startDate: row.start_date,
    endDate: row.end_date,
    status,
    remindersEnabled: row.reminders_enabled === 1,
    postedCount: runsForPlan.length,
    totalInstallments: computeTotalInstallments(
      row.start_date,
      row.end_date,
      row.billing_day
    ),
    nextDeductionDate: computeNextDeductionDate(row, postedCycles, todayIso),
    lastPostedCycle:
      sortedCycles.length > 0 ? sortedCycles[sortedCycles.length - 1] : null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function defaultCategoryForType(
  planType: RecurringPlanType
): Exclude<CategoryName, 'Income'> {
  return planType === 'emi' ? 'EMI' : 'Subscriptions';
}

export const RecurringPlanService = {
  async listPlans(userId: string): Promise<RecurringPlanRecord[]> {
    const db = await getOfflineDb();
    const todayIso = getTodayIsoDate();

    const [planRows, runRows] = await Promise.all([
      db.getAllAsync<RecurringPlanRow>(
        `SELECT id, user_id, plan_type, title, category, icon, amount_cents, billing_day,
                start_date, end_date, status, reminders_enabled, created_at, updated_at
         FROM recurring_plans
         WHERE user_id = ?
         ORDER BY CASE status WHEN 'active' THEN 0 WHEN 'paused' THEN 1 WHEN 'completed' THEN 2 ELSE 3 END,
                  billing_day ASC,
                  created_at DESC`,
        [userId]
      ),
      db.getAllAsync<RecurringPlanRunRow>(
        `SELECT plan_id, user_id, cycle_month, scheduled_date, expense_id, deducted_at
         FROM recurring_plan_runs
         WHERE user_id = ?`,
        [userId]
      ),
    ]);

    const runsByPlan = new Map<string, RecurringPlanRunRow[]>();
    for (const run of runRows) {
      const list = runsByPlan.get(run.plan_id) ?? [];
      list.push(run);
      runsByPlan.set(run.plan_id, list);
    }

    return planRows.map((row) =>
      mapPlanRow(row, runsByPlan.get(row.id) ?? [], todayIso)
    );
  },

  /**
   * Idempotently auto-deducts all due cycles up through today for active plans.
   * Uses 9:00 AM local timestamps for auto-added expense entries and marks
   * fixed-term plans completed once their timeline ends.
   */
  async processDueRecurringPlans(
    userId: string
  ): Promise<{ postedCount: number; postedTitles: string[] }> {
    const db = await getOfflineDb();
    const todayIso = getTodayIsoDate();
    const nowIso = new Date().toISOString();

    const [activePlans, existingRuns] = await Promise.all([
      db.getAllAsync<RecurringPlanRow>(
        `SELECT id, user_id, plan_type, title, category, icon, amount_cents, billing_day,
                start_date, end_date, status, reminders_enabled, created_at, updated_at
         FROM recurring_plans
         WHERE user_id = ? AND status = 'active'`,
        [userId]
      ),
      db.getAllAsync<RecurringPlanRunRow>(
        `SELECT plan_id, user_id, cycle_month, scheduled_date, expense_id, deducted_at
         FROM recurring_plan_runs
         WHERE user_id = ?`,
        [userId]
      ),
    ]);

    if (activePlans.length === 0) {
      return { postedCount: 0, postedTitles: [] };
    }

    const runsByPlan = new Map<string, Set<string>>();
    for (const run of existingRuns) {
      const set = runsByPlan.get(run.plan_id) ?? new Set<string>();
      set.add(run.cycle_month);
      runsByPlan.set(run.plan_id, set);
    }

    let postedCount = 0;
    const postedTitles: string[] = [];

    await db.withTransactionAsync(async () => {
      for (const plan of activePlans) {
        const postedCycles = runsByPlan.get(plan.id) ?? new Set<string>();
        const upperBound =
          plan.end_date && plan.end_date < todayIso ? plan.end_date : todayIso;

        if (plan.start_date <= upperBound) {
          const months = enumerateMonthIndices(plan.start_date, upperBound, 60);
          for (const mo of months) {
            if (postedCycles.has(mo.cycleMonth)) continue;

            const scheduledDate = getEffectiveBillingIsoDate(
              mo.year,
              mo.monthIdx,
              plan.billing_day
            );
            if (scheduledDate < plan.start_date || scheduledDate > upperBound) {
              continue;
            }

            const expenseId = `exp_${Crypto.randomUUID()}`;
            const scheduled9AmIso = buildLocal9AmIsoUtc(scheduledDate);
            const autoNote =
              plan.plan_type === 'emi' ? 'Auto EMI' : 'Auto Subscription';

            await db.runAsync(
              `INSERT INTO expenses (
                 id, user_id, category_id, category, icon, title, amount_cents, type,
                 spent_at, notes, bill_id, created_at
               ) VALUES (?, ?, NULL, ?, ?, ?, ?, 'expense', ?, ?, NULL, ?)`,
              [
                expenseId,
                userId,
                plan.category,
                plan.icon,
                plan.title,
                plan.amount_cents,
                scheduledDate,
                autoNote,
                scheduled9AmIso,
              ]
            );

            await db.runAsync(
              `INSERT INTO recurring_plan_runs (
                 plan_id, user_id, cycle_month, scheduled_date, expense_id, deducted_at
               ) VALUES (?, ?, ?, ?, ?, ?)`,
              [plan.id, userId, mo.cycleMonth, scheduledDate, expenseId, nowIso]
            );

            postedCycles.add(mo.cycleMonth);
            postedCount += 1;
            postedTitles.push(plan.title);
          }
        }

        if (!hasAnyRemainingScheduledCycle(plan, postedCycles, todayIso)) {
          await db.runAsync(
            `UPDATE recurring_plans SET status = 'completed', updated_at = ?
             WHERE id = ? AND user_id = ?`,
            [nowIso, plan.id, userId]
          );
        }
      }
    });

    return { postedCount, postedTitles };
  },

  async createPlan(
    userId: string,
    input: CreateRecurringPlanInput
  ): Promise<{ plan: RecurringPlanRecord; postedNow: number }> {
    const title = input.title.trim();
    if (!title) {
      throw new Error('Plan name is required.');
    }
    if (!Number.isFinite(input.amountCents) || input.amountCents <= 0) {
      throw new Error('Monthly amount must be greater than zero.');
    }
    const billingDay = Math.min(31, Math.max(1, Math.round(input.billingDay)));
    if (input.endDate && input.endDate < input.startDate) {
      throw new Error('End date must be on or after the start date.');
    }
    if (input.planType === 'emi' && !input.endDate) {
      throw new Error('End date is required for EMI plans.');
    }

    const db = await getOfflineDb();
    const id = `plan_${Crypto.randomUUID()}`;
    const category = defaultCategoryForType(input.planType);
    const icon = inferIconFromCategory(category, 'expense');
    const nowIso = new Date().toISOString();

    await db.runAsync(
      `INSERT INTO recurring_plans (
         id, user_id, plan_type, title, category, icon, amount_cents, billing_day,
         start_date, end_date, status, reminders_enabled, created_at, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?, ?)`,
      [
        id,
        userId,
        input.planType,
        title,
        category,
        icon,
        Math.round(input.amountCents),
        billingDay,
        input.startDate,
        input.endDate,
        input.remindersEnabled === false ? 0 : 1,
        nowIso,
        nowIso,
      ]
    );

    const { postedCount } = await this.processDueRecurringPlans(userId);
    const all = await this.listPlans(userId);
    const created = all.find((p) => p.id === id);
    if (!created) {
      throw new Error('Failed to load created plan.');
    }
    return { plan: created, postedNow: postedCount };
  },

  async updatePlan(
    userId: string,
    planId: string,
    patch: UpdateRecurringPlanInput
  ): Promise<{ plan: RecurringPlanRecord; postedNow: number }> {
    const db = await getOfflineDb();
    const existing = await db.getFirstAsync<RecurringPlanRow>(
      `SELECT id, user_id, plan_type, title, category, icon, amount_cents, billing_day,
              start_date, end_date, status, reminders_enabled, created_at, updated_at
       FROM recurring_plans WHERE id = ? AND user_id = ?`,
      [planId, userId]
    );
    if (!existing) {
      throw new Error('Plan not found.');
    }

    const nextType: RecurringPlanType =
      patch.planType ?? (existing.plan_type === 'emi' ? 'emi' : 'subscription');
    const nextTitle = patch.title !== undefined ? patch.title.trim() : existing.title;
    if (!nextTitle) {
      throw new Error('Plan name is required.');
    }
    const nextAmountCents =
      patch.amountCents !== undefined
        ? Math.round(patch.amountCents)
        : existing.amount_cents;
    if (!Number.isFinite(nextAmountCents) || nextAmountCents <= 0) {
      throw new Error('Monthly amount must be greater than zero.');
    }

    const nextBillingDay =
      patch.billingDay !== undefined
        ? Math.min(31, Math.max(1, Math.round(patch.billingDay)))
        : existing.billing_day;
    const nextStart = patch.startDate ?? existing.start_date;
    const nextEnd = patch.endDate !== undefined ? patch.endDate : existing.end_date;
    if (nextEnd && nextEnd < nextStart) {
      throw new Error('End date must be on or after the start date.');
    }
    if (nextType === 'emi' && !nextEnd) {
      throw new Error('End date is required for EMI plans.');
    }

    const nextCategory = defaultCategoryForType(nextType);
    const nextIcon = inferIconFromCategory(nextCategory, 'expense');
    const nextReminders =
      patch.remindersEnabled !== undefined
        ? patch.remindersEnabled
          ? 1
          : 0
        : existing.reminders_enabled;
    const nowIso = new Date().toISOString();

    await db.runAsync(
      `UPDATE recurring_plans
       SET plan_type = ?, title = ?, category = ?, icon = ?, amount_cents = ?,
           billing_day = ?, start_date = ?, end_date = ?, reminders_enabled = ?,
           status = CASE
             WHEN status = 'completed' AND (? IS NULL OR ? >= ?) THEN 'active'
             ELSE status
           END,
           updated_at = ?
       WHERE id = ? AND user_id = ?`,
      [
        nextType,
        nextTitle,
        nextCategory,
        nextIcon,
        nextAmountCents,
        nextBillingDay,
        nextStart,
        nextEnd,
        nextReminders,
        nextEnd,
        nextEnd,
        getTodayIsoDate(),
        nowIso,
        planId,
        userId,
      ]
    );

    const { postedCount } = await this.processDueRecurringPlans(userId);
    const all = await this.listPlans(userId);
    const updated = all.find((p) => p.id === planId);
    if (!updated) {
      throw new Error('Failed to load updated plan.');
    }
    return { plan: updated, postedNow: postedCount };
  },

  async setPlanStatus(
    userId: string,
    planId: string,
    status: RecurringPlanStatus
  ): Promise<void> {
    const db = await getOfflineDb();
    const nowIso = new Date().toISOString();
    await db.runAsync(
      `UPDATE recurring_plans SET status = ?, updated_at = ? WHERE id = ? AND user_id = ?`,
      [status, nowIso, planId, userId]
    );
    if (status === 'active') {
      await this.processDueRecurringPlans(userId);
    }
  },

  async deletePlan(userId: string, planId: string): Promise<void> {
    const db = await getOfflineDb();
    await db.runAsync('DELETE FROM recurring_plans WHERE id = ? AND user_id = ?', [
      planId,
      userId,
    ]);
  },
};

