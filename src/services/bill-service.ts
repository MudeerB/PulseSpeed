import * as Crypto from 'expo-crypto';

import { inferIconFromCategory } from '@/utils/dashboard-ledger';
import { getOfflineDb } from '@/services/offline-db';
import {
  BillQueryOptions,
  BillRecurrence,
  BillRecord,
  BillSortOption,
  CategoryIconKey,
  CategoryName,
  PaginatedBillsResult,
} from '@/types/dashboard';

export interface BillRow {
  id: string;
  user_id: string;
  title: string;
  category: string;
  icon: string;
  amount_cents: number;
  due_date: string;
  recurrence: string;
  is_paid: number;
  paid_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface CreateBillInput {
  title: string;
  amountCents: number;
  category: Exclude<CategoryName, 'Income'>;
  dueDate: string; // YYYY-MM-DD
  recurrence?: BillRecurrence;
  icon?: CategoryIconKey;
}

export interface UpdateBillInput {
  title?: string;
  amountCents?: number;
  category?: Exclude<CategoryName, 'Income'>;
  dueDate?: string;
  recurrence?: BillRecurrence;
  icon?: CategoryIconKey;
}

interface BillAggregateSummaryRow {
  total_count: number;
  due_count: number | null;
  due_amount_cents: number | null;
  total_amount_cents: number | null;
}

const BILL_ORDER_CLAUSE: Record<BillSortOption, string> = {
  due_asc: 'ORDER BY is_paid ASC, due_date ASC, created_at DESC',
  due_desc: 'ORDER BY due_date DESC, is_paid ASC, created_at DESC',
  amount_desc: 'ORDER BY amount_cents DESC, due_date ASC',
  amount_asc: 'ORDER BY amount_cents ASC, due_date ASC',
  title_asc: 'ORDER BY LOWER(title) ASC, due_date ASC',
};
function mapBillRow(row: BillRow): BillRecord {
  const recurrence: BillRecurrence =
    row.recurrence === 'weekly' || row.recurrence === 'monthly' ? row.recurrence : 'none';

  return {
    id: row.id,
    userId: row.user_id,
    title: row.title,
    category: row.category as Exclude<CategoryName, 'Income'>,
    icon: row.icon as CategoryIconKey,
    amountCents: row.amount_cents,
    dueDate: row.due_date,
    recurrence,
    isPaid: row.is_paid === 1,
    paidAt: row.paid_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function getTodayIsoDate(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function addDaysToIsoDate(baseIsoDate: string, daysToAdd: number): string {
  const [y, m, d] = baseIsoDate.split('-').map(Number);
  const date = new Date(y, (m || 1) - 1, (d || 1) + daysToAdd);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function computeNextDueDate(dueDate: string, recurrence: BillRecurrence): string {
  if (recurrence === 'weekly') {
    return addDaysToIsoDate(dueDate, 7);
  }
  if (recurrence === 'monthly') {
    const [y, m, d] = dueDate.split('-').map(Number);
    const targetMonthIndex = (m || 1) - 1 + 1;
    const candidate = new Date(y, targetMonthIndex, 1);
    const maxDaysInTarget = new Date(
      candidate.getFullYear(),
      candidate.getMonth() + 1,
      0
    ).getDate();
    const clampedDay = Math.min(d || 1, maxDaysInTarget);
    const nextDate = new Date(candidate.getFullYear(), candidate.getMonth(), clampedDay);
    const year = nextDate.getFullYear();
    const month = String(nextDate.getMonth() + 1).padStart(2, '0');
    const day = String(nextDate.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }
  return dueDate;
}

export const BillService = {
  async listBills(userId: string): Promise<BillRecord[]> {
    const db = await getOfflineDb();
    const rows = await db.getAllAsync<BillRow>(
      `SELECT id, user_id, title, category, icon, amount_cents, due_date, recurrence,
              is_paid, paid_at, created_at, updated_at
       FROM bills
       WHERE user_id = ?
       ORDER BY is_paid ASC, due_date ASC, created_at DESC`,
      [userId]
    );
    return rows.map(mapBillRow);
  },

  /**
   * Queries user bills with SQLite-side filtering, date range bounds, sorting,
   * aggregate totals, and strict pagination (capped at 7 bills per page).
   */
  async queryBillsPaginated(
    userId: string,
    options: BillQueryOptions = {}
  ): Promise<PaginatedBillsResult> {
    const db = await getOfflineDb();
    const pageSize = Math.min(7, Math.max(1, Math.floor(options.pageSize ?? 7)));
    const requestedPage = Math.max(1, Math.floor(options.page ?? 1));
    const todayIso = getTodayIsoDate();

    const conditions: string[] = ['user_id = ?'];
    const params: (string | number)[] = [userId];

    if (options.status === 'due') {
      conditions.push('is_paid = 0');
    } else if (options.status === 'paid') {
      conditions.push('is_paid = 1');
    } else if (options.status === 'overdue') {
      conditions.push('is_paid = 0 AND due_date < ?');
      params.push(todayIso);
    }

    if (options.category && options.category !== 'all') {
      conditions.push('category = ?');
      params.push(options.category);
    }

    const startDate = options.startDate?.trim() || null;
    const endDate = options.endDate?.trim() || null;
    if (startDate && endDate) {
      const low = startDate <= endDate ? startDate : endDate;
      const high = startDate <= endDate ? endDate : startDate;
      conditions.push('due_date BETWEEN ? AND ?');
      params.push(low, high);
    } else if (startDate) {
      conditions.push('due_date >= ?');
      params.push(startDate);
    } else if (endDate) {
      conditions.push('due_date <= ?');
      params.push(endDate);
    }

    const query = options.searchQuery?.trim();
    if (query) {
      const likePattern = `%${query.toLowerCase()}%`;
      conditions.push('(LOWER(title) LIKE ? OR LOWER(category) LIKE ?)');
      params.push(likePattern, likePattern);
    }

    const whereClause = conditions.join(' AND ');
    const orderClause = BILL_ORDER_CLAUSE[options.sortBy ?? 'due_asc'] ?? BILL_ORDER_CLAUSE.due_asc;

    const summaryRow = await db.getFirstAsync<BillAggregateSummaryRow>(
      `SELECT
         COUNT(*) AS total_count,
         SUM(CASE WHEN is_paid = 0 THEN 1 ELSE 0 END) AS due_count,
         SUM(CASE WHEN is_paid = 0 THEN amount_cents ELSE 0 END) AS due_amount_cents,
         SUM(amount_cents) AS total_amount_cents
       FROM bills
       WHERE ${whereClause}`,
      params
    );

    const totalCount = summaryRow?.total_count ?? 0;
    const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
    const safePage = Math.min(requestedPage, totalPages);
    const offset = (safePage - 1) * pageSize;

    const rows = await db.getAllAsync<BillRow>(
      `SELECT id, user_id, title, category, icon, amount_cents, due_date, recurrence,
              is_paid, paid_at, created_at, updated_at
       FROM bills
       WHERE ${whereClause}
       ${orderClause}
       LIMIT ? OFFSET ?`,
      [...params, pageSize, offset]
    );

    return {
      items: rows.map(mapBillRow),
      page: safePage,
      pageSize,
      totalCount,
      totalPages,
      dueCount: summaryRow?.due_count ?? 0,
      dueAmountCents: summaryRow?.due_amount_cents ?? 0,
      totalAmountCents: summaryRow?.total_amount_cents ?? 0,
    };
  },

  async createBill(userId: string, input: CreateBillInput): Promise<BillRecord> {
    const title = input.title.trim();
    if (!title) {
      throw new Error('Bill title is required.');
    }
    if (!Number.isFinite(input.amountCents) || input.amountCents <= 0) {
      throw new Error('Bill amount must be greater than zero.');
    }

    const db = await getOfflineDb();
    const nowIso = new Date().toISOString();
    const id = `bill_${Crypto.randomUUID()}`;
    const icon = input.icon ?? inferIconFromCategory(input.category, 'expense');
    const recurrence: BillRecurrence = input.recurrence ?? 'none';

    await db.runAsync(
      `INSERT INTO bills (
        id, user_id, title, category, icon, amount_cents, due_date, recurrence,
        is_paid, paid_at, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, NULL, ?, ?)`,
      [
        id,
        userId,
        title,
        input.category,
        icon,
        Math.round(input.amountCents),
        input.dueDate,
        recurrence,
        nowIso,
        nowIso,
      ]
    );

    const row = await db.getFirstAsync<BillRow>(
      `SELECT id, user_id, title, category, icon, amount_cents, due_date, recurrence,
              is_paid, paid_at, created_at, updated_at
       FROM bills WHERE id = ? AND user_id = ?`,
      [id, userId]
    );
    if (!row) {
      throw new Error('Failed to load created bill.');
    }
    return mapBillRow(row);
  },

  async updateBill(
    userId: string,
    billId: string,
    patch: UpdateBillInput
  ): Promise<BillRecord> {
    const db = await getOfflineDb();
    const existing = await db.getFirstAsync<BillRow>(
      `SELECT id, user_id, title, category, icon, amount_cents, due_date, recurrence,
              is_paid, paid_at, created_at, updated_at
       FROM bills WHERE id = ? AND user_id = ?`,
      [billId, userId]
    );
    if (!existing) {
      throw new Error('Bill not found.');
    }

    const nextCategory = patch.category ?? (existing.category as Exclude<CategoryName, 'Income'>);
    const nextTitle = patch.title !== undefined ? patch.title.trim() : existing.title;
    const nextAmountCents =
      patch.amountCents !== undefined ? Math.round(patch.amountCents) : existing.amount_cents;
    const nextDueDate = patch.dueDate ?? existing.due_date;
    const nextRecurrence = patch.recurrence ?? (existing.recurrence as BillRecurrence);
    const nextIcon =
      patch.icon ??
      (patch.category ? inferIconFromCategory(nextCategory, 'expense') : (existing.icon as CategoryIconKey));
    const nowIso = new Date().toISOString();

    await db.runAsync(
      `UPDATE bills
       SET title = ?, category = ?, icon = ?, amount_cents = ?, due_date = ?, recurrence = ?, updated_at = ?
       WHERE id = ? AND user_id = ?`,
      [
        nextTitle,
        nextCategory,
        nextIcon,
        nextAmountCents,
        nextDueDate,
        nextRecurrence,
        nowIso,
        billId,
        userId,
      ]
    );

    const updated = await db.getFirstAsync<BillRow>(
      `SELECT id, user_id, title, category, icon, amount_cents, due_date, recurrence,
              is_paid, paid_at, created_at, updated_at
       FROM bills WHERE id = ? AND user_id = ?`,
      [billId, userId]
    );
    if (!updated) {
      throw new Error('Failed to reload updated bill.');
    }
    return mapBillRow(updated);
  },

  async markBillPaid(
    userId: string,
    billId: string
  ): Promise<{ paidBill: BillRecord; nextRecurringBill?: BillRecord }> {
    const db = await getOfflineDb();
    const existing = await db.getFirstAsync<BillRow>(
      `SELECT id, user_id, title, category, icon, amount_cents, due_date, recurrence,
              is_paid, paid_at, created_at, updated_at
       FROM bills WHERE id = ? AND user_id = ?`,
      [billId, userId]
    );
    if (!existing) {
      throw new Error('Bill not found.');
    }

    const nowIso = new Date().toISOString();
    let nextRecurringId: string | null = null;
    const recurrence =
      existing.recurrence === 'weekly' || existing.recurrence === 'monthly'
        ? existing.recurrence
        : 'none';

    await db.withTransactionAsync(async () => {
      await db.runAsync(
        `UPDATE bills
         SET is_paid = 1, paid_at = ?, updated_at = ?
         WHERE id = ? AND user_id = ?`,
        [nowIso, nowIso, billId, userId]
      );

      if (recurrence !== 'none' && existing.is_paid === 0) {
        nextRecurringId = `bill_${Crypto.randomUUID()}`;
        const nextDueDate = computeNextDueDate(existing.due_date, recurrence);
        await db.runAsync(
          `INSERT INTO bills (
            id, user_id, title, category, icon, amount_cents, due_date, recurrence,
            is_paid, paid_at, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, NULL, ?, ?)`,
          [
            nextRecurringId,
            userId,
            existing.title,
            existing.category,
            existing.icon,
            existing.amount_cents,
            nextDueDate,
            recurrence,
            nowIso,
            nowIso,
          ]
        );
      }
    });

    const paidRow = await db.getFirstAsync<BillRow>(
      `SELECT id, user_id, title, category, icon, amount_cents, due_date, recurrence,
              is_paid, paid_at, created_at, updated_at
       FROM bills WHERE id = ? AND user_id = ?`,
      [billId, userId]
    );
    if (!paidRow) {
      throw new Error('Failed to load paid bill.');
    }

    let nextRecurringBill: BillRecord | undefined;
    if (nextRecurringId) {
      const nextRow = await db.getFirstAsync<BillRow>(
        `SELECT id, user_id, title, category, icon, amount_cents, due_date, recurrence,
                is_paid, paid_at, created_at, updated_at
         FROM bills WHERE id = ? AND user_id = ?`,
        [nextRecurringId, userId]
      );
      if (nextRow) {
        nextRecurringBill = mapBillRow(nextRow);
      }
    }

    return {
      paidBill: mapBillRow(paidRow),
      nextRecurringBill,
    };
  },

  async markBillUnpaid(userId: string, billId: string): Promise<BillRecord> {
    const db = await getOfflineDb();
    const nowIso = new Date().toISOString();
    await db.runAsync(
      `UPDATE bills
       SET is_paid = 0, paid_at = NULL, updated_at = ?
       WHERE id = ? AND user_id = ?`,
      [nowIso, billId, userId]
    );

    const row = await db.getFirstAsync<BillRow>(
      `SELECT id, user_id, title, category, icon, amount_cents, due_date, recurrence,
              is_paid, paid_at, created_at, updated_at
       FROM bills WHERE id = ? AND user_id = ?`,
      [billId, userId]
    );
    if (!row) {
      throw new Error('Bill not found.');
    }
    return mapBillRow(row);
  },

  async deleteBill(userId: string, billId: string): Promise<void> {
    const db = await getOfflineDb();
    await db.runAsync('DELETE FROM bills WHERE id = ? AND user_id = ?', [billId, userId]);
  },
};

