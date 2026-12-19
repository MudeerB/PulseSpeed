import * as Crypto from 'expo-crypto';

import { getOfflineDb, seedDefaultCategories } from '@/services/offline-db';
import { CategoryIconKey, CategoryRecord } from '@/types/dashboard';

export const DEFAULT_CATEGORY_NAMES = [
  'Utilities',
  'Food & Dining',
  'Transport',
  'Subscriptions',
  'EMI',
  'Shopping',
] as const;

export const MAX_CUSTOM_CATEGORIES = 6;

interface CategoryRow {
  id: string;
  user_id: string;
  name: string;
  color: string;
  icon: string;
  created_at: string;
}

const DEFAULT_SET = new Set<string>(
  DEFAULT_CATEGORY_NAMES.map((n) => n.toLowerCase())
);

function mapCategoryRow(row: CategoryRow): CategoryRecord {
  return {
    id: row.id,
    userId: row.user_id,
    name: row.name,
    color: row.color,
    icon: row.icon as CategoryIconKey,
    isDefault: DEFAULT_SET.has(row.name.toLowerCase()),
    createdAt: row.created_at,
  };
}

export const CategoryService = {
  async listCategories(userId: string): Promise<CategoryRecord[]> {
    const db = await getOfflineDb();
    let rows = await db.getAllAsync<CategoryRow>(
      `SELECT id, user_id, name, color, icon, created_at
       FROM categories
       WHERE user_id = ?
       ORDER BY rowid ASC`,
      [userId]
    );

    if (rows.length === 0) {
      await seedDefaultCategories(db, userId, new Date().toISOString());
      rows = await db.getAllAsync<CategoryRow>(
        `SELECT id, user_id, name, color, icon, created_at
         FROM categories
         WHERE user_id = ?
         ORDER BY rowid ASC`,
        [userId]
      );
    }

    return rows.map(mapCategoryRow);
  },

  async createCategory(
    userId: string,
    input: { name: string; icon: CategoryIconKey; color?: string }
  ): Promise<CategoryRecord> {
    const trimmed = input.name.trim();
    if (!trimmed) {
      throw new Error('Category name is required.');
    }
    if (trimmed.length > 24) {
      throw new Error('Category name must be 24 characters or fewer.');
    }
    if (trimmed.toLowerCase() === 'income') {
      throw new Error('Income is reserved for inflow entries.');
    }

    const existing = await this.listCategories(userId);
    const customCount = existing.filter((c) => !c.isDefault).length;
    if (customCount >= MAX_CUSTOM_CATEGORIES) {
      throw new Error(`Maximum of ${MAX_CUSTOM_CATEGORIES} custom categories reached.`);
    }

    const duplicate = existing.some(
      (c) => c.name.toLowerCase() === trimmed.toLowerCase()
    );
    if (duplicate) {
      throw new Error(`"${trimmed}" already exists.`);
    }

    const db = await getOfflineDb();
    const id = `cat_${Crypto.randomUUID()}`;
    const color = input.color ?? '#244CE8';
    const createdAt = new Date().toISOString();

    await db.runAsync(
      `INSERT INTO categories (id, user_id, name, color, icon, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [id, userId, trimmed, color, input.icon, createdAt]
    );

    return {
      id,
      userId,
      name: trimmed,
      color,
      icon: input.icon,
      isDefault: false,
      createdAt,
    };
  },

  async deleteCustomCategory(userId: string, categoryId: string): Promise<void> {
    const db = await getOfflineDb();
    const row = await db.getFirstAsync<CategoryRow>(
      `SELECT id, user_id, name, color, icon, created_at
       FROM categories
       WHERE id = ? AND user_id = ?`,
      [categoryId, userId]
    );
    if (!row) return;
    if (DEFAULT_SET.has(row.name.toLowerCase())) {
      throw new Error('Default categories cannot be deleted.');
    }

    await db.runAsync('DELETE FROM categories WHERE id = ? AND user_id = ?', [
      categoryId,
      userId,
    ]);
  },
};

