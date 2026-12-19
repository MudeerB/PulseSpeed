# Pulsespeed — Core Feature Roadmap (6 High-Utility Additions)

This specification covers the **6 everyday features** selected to complete Pulsespeed's offline-first personal finance workflow without adding UI bloat.  
*(Note: Editable Category Budget Limits was intentionally excluded per request.)*

---

## Architecture Baseline

- **Platform & Runtime:** Expo SDK 58 (`~58.1.3`), React `19.3.0`, React Native `0.88.2`, Expo Router (`src/app/`), `reactCompiler: true` (`app.json`).
- **Storage & Auth:** Local SQLite (`pulsespend.db`, schema v5 in [offline-db.ts](src/services/offline-db.ts)) + PIN / biometrics via `expo-secure-store` & `expo-local-authentication`.
- **Current Tabs:** `Home`, `Bills`, `Analytics`, `Budgets`, `Settings` ([bottom-nav.tsx](src/screens/dashboard/components/bottom-nav.tsx)).

---

## Feature 1 — Edit Existing Bills & Expenses

### Why Users Need It Regularly
Typos happen often (wrong amount, wrong category, shifted due date, or a bill entered as a daily expense). Right now, users must delete and re-create an entry from scratch.

### Current Codebase Gap
- `DetailModal` ([detail-modal.tsx](src/screens/dashboard/components/detail-modal.tsx)) currently offers **Mark Paid**, **Mark Unpaid**, and **Delete**, with no edit action.
- `BillService.updateBill` already exists in [bill-service.ts](src/services/bill-service.ts#L160-L214).
- `LedgerService` in [ledger-service.ts](src/services/ledger-service.ts) does not yet expose `updateExpenseOrIncome`.

### UX & Flow
1. User taps any item in **Home** (`Expenses & Bills`) or **Bills** (`All Bills`) to open `DetailModal`.
2. Add an **Edit** button alongside **Delete** in `DetailModal`.
3. Tapping **Edit** closes `DetailModal` and opens `TransactionModal` ([transaction-modal.tsx](src/screens/dashboard/components/transaction-modal.tsx)) prefilled with the item's `title`, `amount`, `category`, `type`, `spentAt`/`dueDate`, `recurrence`, and `notes`.
4. Saving calls the update service, reloads the dashboard ledger snapshot, triggers arrival highlight + toast (`"Entry updated"` / `"Bill updated"`), and refreshes paginated `BillsView` via `refreshTrigger`.

### Technical Plan
- **`src/services/ledger-service.ts`**:
  - Add `UpdateExpenseOrIncomeInput` (`title`, `amountCents`, `type`, `category`, `spentAt`, `notes`, `icon`) and `LedgerService.updateExpenseOrIncome(userId, id, patch)`.
  - Ensure `ExpenseRecord` fields (`notes`, `spentAt`, `createdAt`) are preserved when `DashboardTransaction` maps back into `TransactionPrefill`.
- **`src/screens/dashboard/components/transaction-modal.tsx`**:
  - Extend `TransactionPrefill` with optional `editingId?: string`, `source?: TransactionSource`, `spentAt?: string`, `dueDate?: string`, `recurrence?: BillRecurrence`, `notes?: string`.
  - Switch header title from `Add Entry` to `Edit Entry` and save CTA text to `Save Changes` when `editingId` is present.
- **`src/screens/dashboard/components/detail-modal.tsx` & `src/screens/dashboard/index.tsx`**:
  - Add `onEdit: (tx: DashboardTransaction) => void` prop on `DetailModal` and route to `openTransactionModal(...)`.

### Acceptance Criteria
- Editing an expense updates balance, monthly total, analytics charts, and hourly spend stats cleanly.
- Editing an unpaid or paid bill updates `BillsView` without duplicating records or breaking recurrence.
- Changing bill -> expense (or blocking source switches cleanly) behaves deterministically.

---

## Feature 2 — Local Bill Due Reminders

### Why Users Need It Regularly
Offline expense apps only prevent late fees if they proactively remind users before a bill is overdue, without requiring the user to open the **Bills** tab daily.

### Current Codebase Gap
- Tapping the top-right bell in [index.tsx](src/screens/dashboard/index.tsx#L217-L225) only shows a toast (`"X upcoming bills need your attention"`).
- No local notification scheduling library is installed yet.

### UX & Flow
1. **Settings → Notifications & Reminders**:
   - Single toggle: **Bill Due Reminders** (`On` / `Off`, default `Off` until permission granted).
   - Optional timing selector pill: **1 Day Before (9:00 AM)**, **Morning Of (9:00 AM)**, or **Both**.
2. Automatic sync (fully offline):
   - Whenever a bill is **created**, **edited**, **marked paid** (which spawns the next recurring bill), **reopened**, or **deleted**, Pulsespeed reconciles scheduled local notifications for upcoming unpaid bills (`is_paid = 0` and `due_date >= today`).
3. Tapping a notification deep-links into the dashboard (or **Bills** tab).

### Technical Plan
- Install compatible Expo package via `npx expo install expo-notifications` and add `"expo-notifications"` plugin config in `app.json` if custom icon/sound is used. *(Note: Local scheduled notifications work offline; Android SDK 58 behavior should be tested per `docs.expo.dev` notifications guide, using a development build if remote push warnings appear.)*
- **Database (`src/services/offline-db.ts` & `src/services/preferences-service.ts`)**:
  - Add columns to `user_preferences`: `bill_reminders_enabled INTEGER NOT NULL DEFAULT 0`, `reminder_hour INTEGER NOT NULL DEFAULT 9`, `reminder_lead_days INTEGER NOT NULL DEFAULT 1`.
  - Optionally store `notification_id TEXT` on `bills` (or cancel-and-reschedule all upcoming bill notifications deterministically by tag/identifier map in `NotificationService` to avoid stale alerts — recommended max 30 upcoming unpaid bills to stay well within OS local trigger limits).
- **New `src/services/notification-service.ts`**:
  - `requestReminderPermission(): Promise<boolean>`
  - `syncBillReminders(userId: string): Promise<void>` — cancels existing `bill-reminder-*` scheduled notifications and schedules fresh ones for unpaid future bills.

### Acceptance Criteria
- Marking a bill **Paid** immediately cancels its pending due reminder; if recurring (`weekly`/`monthly`), schedules the reminder for the next generated cycle.
- Deleting a bill cancels its scheduled reminder.
- Disabling reminders in **Settings** cancels all scheduled local notifications cleanly.

---

## Feature 3 — One-Tap Repeat ("Log Again") & Notes Field

### Why Users Need It Regularly
Everyday expenses (morning coffee, metro/bus fare, groceries, lunch) repeat constantly. Typing titles, categories, and amounts from scratch slows down logging—while a single-line note lets users record context (e.g., `"with team"`, `"invoice #42"`) without cluttering titles.

### Current Codebase Gap
- `expenses.notes` already exists in the SQLite schema ([offline-db.ts](src/services/offline-db.ts#L53)) and subtitle formatter ([ledger-service.ts](src/services/ledger-service.ts#L116)), and `AddExpenseOrIncomeInput` already accepts `notes?: string`, **but `TransactionModal` has no Notes input UI**.
- No quick repeat ("Log Again") action exists in `DetailModal`.

### UX & Flow
1. **Notes Input (`TransactionModal`)**:
   - Single compact optional input below Category: `Note (optional)` (max ~80 chars, subtle helper: `"Shown in transaction subtitle"`).
   - Stored in `expenses.notes` (and displayed in `DetailModal` when present).
2. **One-Tap Repeat (`DetailModal` &/or Quick Fill)**:
   - Inside `DetailModal`, add a clean secondary button: **Log Again Today**.
   - **Option A (Instant):** Immediately logs a duplicate expense for today's date (`spentAt = today`) with the same title, category, amount, and note, triggers arrival highlight + undo/toast (`"Logged again for today"`).
   - **Option B (Pre-filled Edit):** Opens `TransactionModal` prefilled with title/category/amount/note so users can adjust ₹/\$ if the price changed slightly, then tap Save.
   - *(Recommended: Option A with a small `"Prefill & Edit"` fallback or simply opening `TransactionModal` prefilled with `spentAt = today` focused on the Amount field—still 1 tap if price unchanged, 2 seconds if adjusted.)*

### Technical Plan
- **`src/types/dashboard.ts` & `src/services/ledger-service.ts`**:
  - Expose `notes?: string | null` on `DashboardTransaction` in `expenseToTransaction`.
- **`src/screens/dashboard/components/transaction-modal.tsx`**:
  - Pass `notes` into `TransactionSavePayload` and save it via `LedgerService.addExpenseOrIncome` in `handlePersistEntry` ([index.tsx](src/screens/dashboard/index.tsx#L246-L251)).
- **`src/screens/dashboard/components/detail-modal.tsx`**:
  - Show `transaction.notes` row if non-empty.
  - Add **Log Again** pill action button for non-bill expenses (and/or all entries).

### Acceptance Criteria
- Entering a note displays cleanly in both the Home feed subtitle and `DetailModal`.
- Tapping **Log Again** logs/prefills with today's local date and current timestamp so hourly spend analytics (`created_at` localtime) reflects the actual time logged.

---

## Feature 4 — Shared Date Picker (Replacing Manual `YYYY-MM-DD` Typing)

### Why Users Need It Regularly
Users frequently backdate an expense from yesterday, set exact bill due dates (1st, 5th, 15th), or inspect custom date ranges in **Bills**. Typing `YYYY-MM-DD` strings by hand on mobile keyboards is slow and error-prone.

### Current Codebase Gap
- `TransactionModal` ([transaction-modal.tsx](src/screens/dashboard/components/transaction-modal.tsx#L94-L99)) only offers 4 quick presets (`Today`, `In 2 days`, `In 6 days`, `Next month`) for bills and no date selector at all for daily expenses/income.
- `BillsView` ([bills-view.tsx](src/screens/dashboard/components/bills-view.tsx#L425-L445)) uses two raw `TextInput` boxes (`From (YYYY-MM-DD)` / `To (YYYY-MM-DD)`) under **Custom Range**.

### UX & Flow
1. Build one reusable, pure-React-Native **`CalendarSheetModal`** (`src/screens/dashboard/components/calendar-sheet-modal.tsx`):
   - Monthly calendar grid (`Sun–Sat`) with `‹ Prev Month` / `Next Month ›` header, highlighted `Today` ring, selected date cobalt fill, and optional range highlight (start → end).
   - Quick jump strip (`Today`, `Yesterday`, `+7 Days`, `+1 Month`).
   - Works identically on Android, iOS, and Expo Go with zero native-module rebuild needed.
2. Integrate in two places:
   - **`TransactionModal`**: Date row right below Category/Due Date presets (`spentAt` for expenses/income, `dueDate` for bills) — shows readable label like `Today · Dec 14, 2026` and opens `CalendarSheetModal` on tap.
   - **`BillsView` (Custom Range)**: Replace raw `YYYY-MM-DD` typing with tappable `From` and `To` date pills that open `CalendarSheetModal` (with a quick `Clear` action).

### Technical Plan
- New reusable component: `src/screens/dashboard/components/calendar-sheet-modal.tsx`.
- Update `TransactionSavePayload` in `transaction-modal.tsx` to include `spentAt: string` (`YYYY-MM-DD`) and pass it to `LedgerService.addExpenseOrIncome` in [index.tsx](src/screens/dashboard/index.tsx#L246-L251).
- Update `customStart` / `customEnd` controls in `bills-view.tsx` to use tappable date pills backed by `CalendarSheetModal`.

### Acceptance Criteria
- Users never need to type `YYYY-MM-DD` anywhere in the app.
- Backdating an expense updates **Analytics** (Week/Month buckets) accurately.
- Selecting `From` > `To` either swaps dates automatically or highlights clear range boundaries.

---

## Feature 5 — CSV Export & Offline Backup / Restore

### Why Users Need It Regularly
Because Pulsespeed is strictly **100% offline**, users need peace of mind that changing phones or reinstalling won't wipe months/years of expense and bill history—and power users regularly export monthly summaries to Excel/Google Sheets.

### Current Codebase Gap
- `SettingsView` ([settings-view.tsx](src/screens/dashboard/components/settings-view.tsx)) only has **Clear Ledger Entries** and **Reset Offline Profile & Vault** (destructive resets, no export or backup).

### UX & Flow
Add a compact **Data & Backup** card in **Settings** with two clean actions:
1. **Export CSV (Spreadsheet)**:
   - Optional quick range picker (`This Month`, `Last 3 Months`, `All Time`).
   - Generates a properly escaped `.csv` file (`Date, Type, Source, Title, Category, Amount, Currency, Status, Recurrence, Notes`) and opens the system share/save sheet.
2. **Export / Import Full Backup (`.json`)**:
   - **Export Backup:** Serializes `user_preferences`, `categories`, `budget_limits`, `bills`, and `expenses` into a versioned JSON backup (`{ app: "pulsespend", schemaVersion: 5, exportedAt, ... }`) and shares/saves it locally (Google Drive / Files / local Downloads).
   - **Restore Backup:** Opens file picker, validates JSON schema & counts, previews `"Restore X bills and Y expenses? Current ledger will be replaced/merged"`, asks user to confirm PIN before applying inside a single SQLite `withTransactionAsync`.

### Technical Plan
- Install SDK-compatible Expo modules via `npx expo install expo-file-system expo-sharing expo-document-picker` (verify Expo SDK 58 FileSystem `File`/`Paths` API in `docs.expo.dev` before coding).
- New `src/services/backup-service.ts`:
  - `exportLedgerCsv(userId: string, options?: { startDate?: string; endDate?: string }): Promise<string>` (with proper RFC-4180 CSV escaping + formula-injection sanitization for leading `=`, `+`, `-`, `@`).
  - `exportJsonBackup(userId: string): Promise<string>`
  - `validateBackupPayload(rawJson: string): ParsedBackupSummary`
  - `restoreJsonBackup(userId: string, payload: ParsedBackupSummary, mode: 'replace' | 'merge'): Promise<void>`

### Acceptance Criteria
- CSV opens cleanly in Excel / Google Sheets without shifted columns on titles containing commas or quotes.
- Restoring a backup on a fresh install reproduces exact balances, paid/unpaid bills, recurrence schedules, and preferences.
- Invalid or corrupted JSON files fail safely without modifying `pulsespend.db` (transactional rollback).

---

## Feature 6 — Auto-Lock Timeout on Background & Custom Categories

### Why Users Need It Regularly
- **Auto-Lock:** Users expect a financial vault app locked by PIN/biometrics to re-lock automatically if they leave the phone unattended or switch apps for a few minutes.
- **Custom Categories:** Default categories (`Utilities`, `Food & Dining`, `Transport`, `Subscriptions`, `Shopping`) cover basics, but people routinely want 2–3 personal buckets like `Health`, `Rent`, `Education`, or `Family`.

### Current Codebase Gap
- Once unlocked via `src/screens/auth`, the dashboard remains unlocked even across long background pauses until the user manually taps **Lock Vault** in Settings.
- `EXPENSE_CATEGORIES` is currently a static readonly array in [dashboard-ledger.ts](src/utils/dashboard-ledger.ts), while the SQLite `categories` table ([offline-db.ts](src/services/offline-db.ts#L34-L41)) already exists unused!

### UX & Flow
1. **Auto-Lock Timeout (`Settings` + App Lifecycle):**
   - Setting in **Settings → Security**: `Auto-lock after` pills: `Immediate`, `1 min`, `5 min`, `Never` (default `1 min`).
   - Uses React Native `AppState` listener in `src/app/_layout.tsx` (or `DashboardScreen`): records `backgroundedAt = Date.now()` when transitioning to `'background'`, and checks `Date.now() - backgroundedAt >= timeoutMs` on returning to `'active'` → navigates to lock screen (`router.replace('/')`) without flashing sensitive balances.
   - *(Note: Skip locking while OS biometric prompt or `expo-sharing` / `expo-document-picker` modal is open so the picker doesn't trigger a false lock!)*
2. **Custom Categories (`Settings` / `TransactionModal`):**
   - Reuse the existing `categories` table in SQLite (`id, user_id, name, color, icon, created_at`) seeded with the 5 defaults + allowing up to ~5 user-added categories (keeping category chips clean and uncrowded).
   - Add a small `+ Custom` chip at the end of Category chips in `TransactionModal` (or **Manage Categories** drawer in **Settings**) letting users pick a name + icon from existing `CategoryIconKey` icons (`bag`, `coffee`, `car`, `bolt`, `wifi`, `droplet`, `cloud`).

### Technical Plan
- **Auto-Lock:**
  - Add `auto_lock_seconds INTEGER NOT NULL DEFAULT 60` (`0` = immediate, `-1` = never) to `user_preferences` and `PreferencesService`.
  - Track `AppState` transitions + `ignoreNextBackgroundLockRef` (for share sheet / biometric prompt).
- **Custom Categories:**
  - Relax rigid string union checks in TypeScript (`CategoryName` accepting defaults + `string & {}` or `CategoryRecord[]` loaded in `DashboardSnapshot`).
  - New `src/services/category-service.ts` reading/writing SQLite `categories` table and mapping `inferIconFromCategory` with fallback to user-chosen `icon`.

### Acceptance Criteria
- Switching apps longer than the selected timeout returns straight to the PIN / Fingerprint lock gate cleanly.
- Opening system share sheet or biometric prompt does **not** trigger false auto-lock.
- Custom categories appear across `TransactionModal`, `Home` filter/feed icons, `Bills` category filters, and `Analytics` category breakdowns.

---

## Suggested Implementation Order

1. **Phase 1 — Quick Everyday Wins (Zero new native modules, works immediately in Expo Go):**
   - **Feature 1:** Edit Existing Bills & Expenses
   - **Feature 3:** Notes Field & One-Tap Repeat (`Log Again`)
   - **Feature 4:** Shared `CalendarSheetModal` Date Picker
2. **Phase 2 — Data Safety & Vault Polish:**
   - **Feature 5:** CSV Export & JSON Backup / Restore
   - **Feature 6:** Auto-Lock on Background & Custom Categories
3. **Phase 3 — Proactive Alerts:**
   - **Feature 2:** Local Bill Due Reminders (`expo-notifications` + Settings toggle)
