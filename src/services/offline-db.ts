import * as SQLite from 'expo-sqlite';

const DB_NAME = 'pulsespend.db';
const TARGET_SCHEMA_VERSION = 10;

function getCurrentMonthKeySql(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

let dbPromise: Promise<SQLite.SQLiteDatabase> | null = null;
let initPromise: Promise<SQLite.SQLiteDatabase> | null = null;

const BASE_SCHEMA_SQL = `
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY NOT NULL,
    display_name TEXT NOT NULL,
    currency_code TEXT NOT NULL DEFAULT 'USD',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS auth_security (
    user_id TEXT PRIMARY KEY NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    biometrics_enabled INTEGER NOT NULL DEFAULT 0,
    biometric_unlock_count INTEGER NOT NULL DEFAULT 0,
    max_biometric_uses INTEGER NOT NULL DEFAULT 3,
    biometric_failed_attempts INTEGER NOT NULL DEFAULT 0,
    pin_locked_reason TEXT,
    failed_pin_attempts INTEGER NOT NULL DEFAULT 0,
    pin_cooldown_until INTEGER NOT NULL DEFAULT 0,
    last_pin_verified_at TEXT,
    last_unlocked_at TEXT
  );

  CREATE TABLE IF NOT EXISTS categories (
    id TEXT PRIMARY KEY NOT NULL,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    color TEXT NOT NULL,
    icon TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS expenses (
    id TEXT PRIMARY KEY NOT NULL,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    category_id TEXT REFERENCES categories(id) ON DELETE SET NULL,
    category TEXT NOT NULL DEFAULT 'Food & Dining',
    icon TEXT NOT NULL DEFAULT 'bag',
    title TEXT NOT NULL,
    amount_cents INTEGER NOT NULL,
    type TEXT NOT NULL CHECK(type IN ('expense', 'income')),
    spent_at TEXT NOT NULL,
    notes TEXT,
    bill_id TEXT,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS bills (
    id TEXT PRIMARY KEY NOT NULL,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    category TEXT NOT NULL DEFAULT 'Utilities',
    icon TEXT NOT NULL DEFAULT 'bolt',
    amount_cents INTEGER NOT NULL,
    due_date TEXT NOT NULL,
    recurrence TEXT NOT NULL DEFAULT 'none',
    is_paid INTEGER NOT NULL DEFAULT 0,
    paid_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL DEFAULT ''
  );

  CREATE TABLE IF NOT EXISTS user_preferences (
    user_id TEXT PRIMARY KEY NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    currency_symbol TEXT NOT NULL DEFAULT '$',
    starting_balance_cents INTEGER NOT NULL DEFAULT 0,
    monthly_limit_cents INTEGER NOT NULL DEFAULT 320000,
    hide_balances INTEGER NOT NULL DEFAULT 0,
    bill_reminders_enabled INTEGER NOT NULL DEFAULT 0,
    bill_reminder_mode TEXT NOT NULL DEFAULT 'both',
    auto_lock_seconds INTEGER NOT NULL DEFAULT 60,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS budget_limits (
    id TEXT PRIMARY KEY NOT NULL,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    month_key TEXT NOT NULL DEFAULT '',
    category TEXT NOT NULL,
    icon TEXT NOT NULL,
    limit_cents INTEGER NOT NULL,
    UNIQUE(user_id, month_key, category)
  );

  CREATE TABLE IF NOT EXISTS monthly_budget_limits (
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    month_key TEXT NOT NULL,
    limit_cents INTEGER NOT NULL,
    updated_at TEXT NOT NULL,
    PRIMARY KEY (user_id, month_key)
  );

  CREATE TABLE IF NOT EXISTS recurring_plans (
    id TEXT PRIMARY KEY NOT NULL,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    plan_type TEXT NOT NULL CHECK(plan_type IN ('subscription', 'emi')),
    title TEXT NOT NULL,
    category TEXT NOT NULL DEFAULT 'Subscriptions',
    icon TEXT NOT NULL DEFAULT 'cloud',
    amount_cents INTEGER NOT NULL,
    billing_day INTEGER NOT NULL CHECK(billing_day BETWEEN 1 AND 31),
    start_date TEXT NOT NULL,
    end_date TEXT,
    status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'paused', 'completed', 'cancelled')),
    reminders_enabled INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS recurring_plan_runs (
    plan_id TEXT NOT NULL REFERENCES recurring_plans(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    cycle_month TEXT NOT NULL,
    scheduled_date TEXT NOT NULL,
    expense_id TEXT,
    deducted_at TEXT NOT NULL,
    PRIMARY KEY (plan_id, cycle_month)
  );
`;

interface TableColumnInfo {
  name: string;
}

async function ensureColumn(
  db: SQLite.SQLiteDatabase,
  table: string,
  column: string,
  definitionSql: string
): Promise<void> {
  const cols = await db.getAllAsync<TableColumnInfo>(`PRAGMA table_info(${table})`);
  const exists = cols.some((col) => col.name === column);
  if (!exists) {
    await db.execAsync(`ALTER TABLE ${table} ADD COLUMN ${column} ${definitionSql};`);
  }
}

async function runMigrations(db: SQLite.SQLiteDatabase): Promise<void> {
  await db.execAsync(BASE_SCHEMA_SQL);

  const versionRow = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  const currentVersion = versionRow?.user_version ?? 0;

  if (currentVersion < 2) {
    await ensureColumn(db, 'bills', 'category', "TEXT NOT NULL DEFAULT 'Utilities'");
    await ensureColumn(db, 'bills', 'icon', "TEXT NOT NULL DEFAULT 'bolt'");
    await ensureColumn(db, 'bills', 'recurrence', "TEXT NOT NULL DEFAULT 'none'");
    await ensureColumn(db, 'bills', 'paid_at', 'TEXT');
    await ensureColumn(db, 'bills', 'updated_at', "TEXT NOT NULL DEFAULT ''");

    await ensureColumn(db, 'expenses', 'category', "TEXT NOT NULL DEFAULT 'Food & Dining'");
    await ensureColumn(db, 'expenses', 'icon', "TEXT NOT NULL DEFAULT 'bag'");
    await ensureColumn(db, 'expenses', 'bill_id', 'TEXT');

    const existingUser = await db.getFirstAsync<{ id: string }>(
      'SELECT id FROM users ORDER BY created_at ASC LIMIT 1'
    );
    if (existingUser) {
      await initializeEmptyUserLedger(db, existingUser.id);
    }
  }

  if (currentVersion < 3) {
    // Remove any previously seeded sample rows while preserving user-created records
    await db.execAsync(`
      DELETE FROM bills
      WHERE id LIKE '%\\_bill\\_1' ESCAPE '\\'
         OR id LIKE '%\\_bill\\_2' ESCAPE '\\'
         OR id LIKE '%\\_bill\\_3' ESCAPE '\\';

      DELETE FROM expenses
      WHERE id LIKE '%\\_exp\\_4' ESCAPE '\\'
         OR id LIKE '%\\_exp\\_5' ESCAPE '\\'
         OR id LIKE '%\\_exp\\_6' ESCAPE '\\'
         OR id LIKE '%\\_exp\\_7' ESCAPE '\\'
         OR id LIKE '%\\_exp\\_8' ESCAPE '\\';

      UPDATE user_preferences
      SET starting_balance_cents = 0
      WHERE starting_balance_cents = 1384462;
    `);
  }

  if (currentVersion < 4) {
    await db.execAsync(`
      CREATE INDEX IF NOT EXISTS idx_expenses_user_type_spent
        ON expenses(user_id, type, spent_at, created_at, amount_cents);

      CREATE INDEX IF NOT EXISTS idx_bills_user_paid_date
        ON bills(user_id, is_paid, paid_at, created_at, amount_cents);
    `);
  }

  if (currentVersion < 5) {
    await db.execAsync(`
      CREATE INDEX IF NOT EXISTS idx_bills_user_due_filter
        ON bills(user_id, is_paid, due_date, category, amount_cents);
    `);
  }

  if (currentVersion < 6) {
    await ensureColumn(
      db,
      'user_preferences',
      'bill_reminders_enabled',
      'INTEGER NOT NULL DEFAULT 0'
    );
    await ensureColumn(
      db,
      'user_preferences',
      'bill_reminder_mode',
      "TEXT NOT NULL DEFAULT 'both'"
    );
  }

  if (currentVersion < 7) {
    const existingUsers = await db.getAllAsync<{ id: string }>('SELECT id FROM users');
    for (const u of existingUsers) {
      await db.runAsync(
        `INSERT OR IGNORE INTO budget_limits (id, user_id, category, icon, limit_cents)
         VALUES (?, ?, 'Shopping', 'bag', 0)`,
        [`${u.id}_b_shopping`, u.id]
      );
    }
  }

  if (currentVersion < 8) {
    await db.execAsync(`
      CREATE INDEX IF NOT EXISTS idx_recurring_plans_user_status
        ON recurring_plans(user_id, status, billing_day);
    `);

    const existingUsers = await db.getAllAsync<{ id: string }>('SELECT id FROM users');
    for (const u of existingUsers) {
      await db.runAsync(
        `INSERT OR IGNORE INTO budget_limits (id, user_id, category, icon, limit_cents)
         VALUES (?, ?, 'EMI', 'emi', 0)`,
        [`${u.id}_b_emi`, u.id]
      );
    }
  }

  if (currentVersion < 9) {
    await ensureColumn(
      db,
      'user_preferences',
      'auto_lock_seconds',
      'INTEGER NOT NULL DEFAULT 60'
    );
  }

  if (currentVersion < 10) {
    const currentMonthKey = getCurrentMonthKeySql();
    const nowIso = new Date().toISOString();

    await db.execAsync(`
      CREATE TABLE IF NOT EXISTS monthly_budget_limits (
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        month_key TEXT NOT NULL,
        limit_cents INTEGER NOT NULL,
        updated_at TEXT NOT NULL,
        PRIMARY KEY (user_id, month_key)
      );
    `);

    const budgetCols = await db.getAllAsync<{ name: string }>(
      'PRAGMA table_info(budget_limits)'
    );
    const hasMonthKey = budgetCols.some((c) => c.name === 'month_key');

    if (!hasMonthKey) {
      await db.execAsync(`
        CREATE TABLE IF NOT EXISTS budget_limits_v10 (
          id TEXT PRIMARY KEY NOT NULL,
          user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          month_key TEXT NOT NULL DEFAULT '',
          category TEXT NOT NULL,
          icon TEXT NOT NULL,
          limit_cents INTEGER NOT NULL,
          UNIQUE(user_id, month_key, category)
        );
      `);

      const oldRows = await db.getAllAsync<{
        id: string;
        user_id: string;
        category: string;
        icon: string;
        limit_cents: number;
      }>('SELECT id, user_id, category, icon, limit_cents FROM budget_limits');

      for (const row of oldRows) {
        await db.runAsync(
          `INSERT OR IGNORE INTO budget_limits_v10 (id, user_id, month_key, category, icon, limit_cents)
           VALUES (?, ?, ?, ?, ?, ?)`,
          [
            `${row.user_id}_${currentMonthKey}_${row.category.toLowerCase().replace(/[^a-z0-9]/g, '_')}`,
            row.user_id,
            currentMonthKey,
            row.category,
            row.icon,
            row.limit_cents,
          ]
        );
      }

      await db.execAsync(`
        DROP TABLE budget_limits;
        ALTER TABLE budget_limits_v10 RENAME TO budget_limits;
      `);
    }

    const prefRows = await db.getAllAsync<{
      user_id: string;
      monthly_limit_cents: number;
    }>('SELECT user_id, monthly_limit_cents FROM user_preferences');

    for (const pref of prefRows) {
      await db.runAsync(
        `INSERT OR IGNORE INTO monthly_budget_limits (user_id, month_key, limit_cents, updated_at)
         VALUES (?, ?, ?, ?)`,
        [pref.user_id, currentMonthKey, pref.monthly_limit_cents, nowIso]
      );
      await seedDefaultCategories(db, pref.user_id, nowIso);
    }
  }

  if (currentVersion < TARGET_SCHEMA_VERSION) {
    await db.execAsync(`PRAGMA user_version = ${TARGET_SCHEMA_VERSION};`);
  }
}

export async function getOfflineDb(): Promise<SQLite.SQLiteDatabase> {
  if (!initPromise) {
    initPromise = (async () => {
      if (!dbPromise) {
        dbPromise = SQLite.openDatabaseAsync(DB_NAME);
      }
      const db = await dbPromise;
      await runMigrations(db);
      return db;
    })();
  }
  return initPromise;
}

export async function seedDefaultCategories(
  db: SQLite.SQLiteDatabase,
  userId: string,
  nowIso: string
): Promise<void> {
  const defaults = [
    { id: `${userId}_utilities`, name: 'Utilities', color: '#244CE8', icon: 'bolt' },
    { id: `${userId}_food`, name: 'Food & Dining', color: '#356AF4', icon: 'coffee' },
    { id: `${userId}_transport`, name: 'Transport', color: '#10B981', icon: 'car' },
    { id: `${userId}_subscriptions`, name: 'Subscriptions', color: '#5C98FA', icon: 'cloud' },
    { id: `${userId}_emi`, name: 'EMI', color: '#7C3AED', icon: 'emi' },
    { id: `${userId}_shopping`, name: 'Shopping', color: '#8B5CF6', icon: 'bag' },
  ];

  for (const cat of defaults) {
    await db.runAsync(
      `INSERT OR IGNORE INTO categories (id, user_id, name, color, icon, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [cat.id, userId, cat.name, cat.color, cat.icon, nowIso]
    );
  }
}

export async function seedDefaultBudgetLimits(
  db: SQLite.SQLiteDatabase,
  userId: string,
  monthKey = getCurrentMonthKeySql()
): Promise<void> {
  const budgets = [
    { id: `${userId}_${monthKey}_b_utilities`, category: 'Utilities', icon: 'bolt', limitCents: 45000 },
    { id: `${userId}_${monthKey}_b_food`, category: 'Food & Dining', icon: 'coffee', limitCents: 60000 },
    { id: `${userId}_${monthKey}_b_transport`, category: 'Transport', icon: 'car', limitCents: 25000 },
    {
      id: `${userId}_${monthKey}_b_subscriptions`,
      category: 'Subscriptions',
      icon: 'cloud',
      limitCents: 12000,
    },
    { id: `${userId}_${monthKey}_b_shopping`, category: 'Shopping', icon: 'bag', limitCents: 0 },
    { id: `${userId}_${monthKey}_b_emi`, category: 'EMI', icon: 'emi', limitCents: 0 },
  ];

  for (const b of budgets) {
    await db.runAsync(
      `INSERT OR IGNORE INTO budget_limits (id, user_id, month_key, category, icon, limit_cents)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [b.id, userId, monthKey, b.category, b.icon, b.limitCents]
    );
  }
}

export async function initializeEmptyUserLedger(
  db: SQLite.SQLiteDatabase,
  userId: string
): Promise<void> {
  const nowIso = new Date().toISOString();

  await db.runAsync(
    `INSERT OR IGNORE INTO user_preferences (
      user_id, currency_symbol, starting_balance_cents, monthly_limit_cents, hide_balances, updated_at
    ) VALUES (?, '$', 0, 320000, 0, ?)`,
    [userId, nowIso]
  );

  await db.runAsync(
    `INSERT OR IGNORE INTO monthly_budget_limits (user_id, month_key, limit_cents, updated_at)
     VALUES (?, ?, 320000, ?)`,
    [userId, getCurrentMonthKeySql(), nowIso]
  );

  await seedDefaultCategories(db, userId, nowIso);
  await seedDefaultBudgetLimits(db, userId);
}
