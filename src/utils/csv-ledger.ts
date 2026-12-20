export const CSV_LEDGER_HEADERS = [
  'UserID',
  'RecordID',
  'Date',
  'DueDate',
  'Kind',
  'Title',
  'Category',
  'Amount',
  'Currency',
  'Status',
  'Recurrence',
  'Notes',
] as const;

export type CsvImportMode = 'skip_duplicates' | 'merge';

export interface ParsedCsvBillRow {
  rowNumber: number;
  id: string | null;
  title: string;
  category: string;
  amountCents: number;
  dueDate: string;
  recurrence: 'none' | 'weekly' | 'monthly';
  isPaid: 0 | 1;
  paidAt: string | null;
}

export interface ParsedCsvExpenseRow {
  rowNumber: number;
  id: string | null;
  title: string;
  category: string;
  amountCents: number;
  type: 'expense' | 'income';
  spentAt: string;
  notes: string | null;
  createdAt?: string | null;
}

export interface ParsedCsvLedgerPayload {
  userId: string;
  totalRows: number;
  bills: ParsedCsvBillRow[];
  expenses: ParsedCsvExpenseRow[];
}

const REQUIRED_HEADERS = [
  'UserID',
  'RecordID',
  'Date',
  'Kind',
  'Title',
  'Category',
  'Amount',
  'Status',
  'Recurrence',
  'Notes',
] as const;

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const FORMULA_PREFIX_RE = /^[=+\-@\t\r]/;

export function escapeCsvCell(raw: string | number | null | undefined): string {
  const str = String(raw ?? '');
  const neutralized = FORMULA_PREFIX_RE.test(str) ? `'${str}` : str;
  if (/[",\r\n]/.test(neutralized)) {
    return `"${neutralized.replace(/"/g, '""')}"`;
  }
  return neutralized;
}

export function unescapeCsvCell(raw: string): string {
  if (raw.length >= 2 && raw[0] === "'" && FORMULA_PREFIX_RE.test(raw.slice(1))) {
    return raw.slice(1);
  }
  return raw;
}

export function isValidIsoDate(value: string): boolean {
  if (!ISO_DATE_RE.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  if (!y || !m || !d || m < 1 || m > 12 || d < 1 || d > 31) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

/**
 * RFC-4180 CSV parser supporting quoted fields, embedded commas/newlines,
 * escaped double quotes (""), CRLF/LF endings, and UTF-8 BOM stripping.
 */
export function parseCsvMatrix(rawText: string): string[][] {
  const input = rawText.startsWith('\uFEFF') ? rawText.slice(1) : rawText;
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < input.length; i += 1) {
    const ch = input[i];

    if (inQuotes) {
      if (ch === '"') {
        if (input[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
      continue;
    }

    if (ch === '"') {
      if (cell.length > 0) {
        throw new Error('Malformed CSV: unexpected quote inside an unquoted field.');
      }
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\r') {
      if (input[i + 1] === '\n') {
        i += 1;
      }
      row.push(cell);
      cell = '';
      if (row.some((c) => c.trim().length > 0)) {
        rows.push(row);
      }
      row = [];
    } else if (ch === '\n') {
      row.push(cell);
      cell = '';
      if (row.some((c) => c.trim().length > 0)) {
        rows.push(row);
      }
      row = [];
    } else {
      cell += ch;
    }
  }

  if (inQuotes) {
    throw new Error('Malformed CSV: unclosed quoted field.');
  }

  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    if (row.some((c) => c.trim().length > 0)) {
      rows.push(row);
    }
  }

  return rows;
}

function parsePositiveAmountToCents(raw: string, rowNumber: number): number {
  const cleaned = raw.replace(/[,$₹€£\s]/g, '').trim();
  if (!cleaned) {
    throw new Error(`Row ${rowNumber}: Amount is missing.`);
  }
  const num = Number(cleaned);
  if (!Number.isFinite(num) || num <= 0) {
    throw new Error(`Row ${rowNumber}: Amount "${raw}" must be a positive number.`);
  }
  const cents = Math.round(num * 100);
  if (cents <= 0) {
    throw new Error(`Row ${rowNumber}: Amount "${raw}" is too small.`);
  }
  return cents;
}

export function parseAndValidateLedgerCsv(
  rawText: string,
  expectedUserId: string
): ParsedCsvLedgerPayload {
  const normalizedExpected = expectedUserId.trim().toLowerCase();
  if (!normalizedExpected) {
    throw new Error('No active user ID available for CSV import.');
  }

  const matrix = parseCsvMatrix(rawText);
  if (matrix.length === 0) {
    throw new Error('The selected CSV file is empty.');
  }

  const headerRow = matrix[0].map((h) => unescapeCsvCell(h).trim());
  const headerIndex = new Map<string, number>();
  headerRow.forEach((col, idx) => {
    headerIndex.set(col.toLowerCase(), idx);
  });

  const missingHeaders = REQUIRED_HEADERS.filter(
    (col) => !headerIndex.has(col.toLowerCase())
  );
  if (missingHeaders.length > 0) {
    throw new Error(
      `Invalid CSV format: missing required column(s) ${missingHeaders.join(', ')}.`
    );
  }

  const getCell = (cols: string[], name: string): string => {
    const idx = headerIndex.get(name.toLowerCase());
    if (idx === undefined || idx >= cols.length) return '';
    return unescapeCsvCell(cols[idx]);
  };

  const dataRows = matrix.slice(1);
  if (dataRows.length === 0) {
    throw new Error('The selected CSV file contains headers only and no records.');
  }

  const bills: ParsedCsvBillRow[] = [];
  const expenses: ParsedCsvExpenseRow[] = [];

  for (let i = 0; i < dataRows.length; i += 1) {
    const rowNumber = i + 2; // 1-indexed including header row
    const cols = dataRows[i];

    const rawUserId = getCell(cols, 'UserID').trim();
    const rowUserId = rawUserId.toLowerCase();
    if (!rowUserId || rowUserId !== normalizedExpected) {
      throw new Error(
        `User ID mismatch at row ${rowNumber}: expected "@${normalizedExpected}", found "${rawUserId || 'empty'}". Import blocked.`
      );
    }

    const recordIdRaw = getCell(cols, 'RecordID').trim();
    const recordId = recordIdRaw.length > 0 ? recordIdRaw : null;

    const dateStr = getCell(cols, 'Date').trim();
    if (!isValidIsoDate(dateStr)) {
      throw new Error(
        `Row ${rowNumber}: Invalid Date "${dateStr}". Expected YYYY-MM-DD.`
      );
    }

    const dueDateRaw = getCell(cols, 'DueDate').trim();
    if (dueDateRaw && !isValidIsoDate(dueDateRaw)) {
      throw new Error(
        `Row ${rowNumber}: Invalid DueDate "${dueDateRaw}". Expected YYYY-MM-DD.`
      );
    }

    const kindRaw = getCell(cols, 'Kind').trim().toLowerCase();
    if (kindRaw !== 'bill' && kindRaw !== 'expense' && kindRaw !== 'income') {
      throw new Error(
        `Row ${rowNumber}: Invalid Kind "${getCell(cols, 'Kind').trim()}". Expected Bill, Expense, or Income.`
      );
    }

    const title = getCell(cols, 'Title').trim();
    if (!title) {
      throw new Error(`Row ${rowNumber}: Title is required.`);
    }

    const categoryRaw = getCell(cols, 'Category').trim();
    const category =
      categoryRaw ||
      (kindRaw === 'income'
        ? 'Income'
        : kindRaw === 'bill'
          ? 'Utilities'
          : 'Food & Dining');

    const amountCents = parsePositiveAmountToCents(getCell(cols, 'Amount'), rowNumber);

    const statusRaw = getCell(cols, 'Status').trim().toLowerCase();
    const recurrenceRaw = getCell(cols, 'Recurrence').trim().toLowerCase();
    const notesRaw = getCell(cols, 'Notes').trim();

    if (kindRaw === 'bill') {
      if (statusRaw !== 'paid' && statusRaw !== 'due') {
        throw new Error(
          `Row ${rowNumber}: Invalid bill Status "${getCell(cols, 'Status').trim()}". Expected Paid or Due.`
        );
      }
      if (
        recurrenceRaw !== '' &&
        recurrenceRaw !== 'none' &&
        recurrenceRaw !== 'weekly' &&
        recurrenceRaw !== 'monthly'
      ) {
        throw new Error(
          `Row ${rowNumber}: Invalid Recurrence "${getCell(cols, 'Recurrence').trim()}". Expected none, weekly, or monthly.`
        );
      }

      const recurrence: 'none' | 'weekly' | 'monthly' =
        recurrenceRaw === 'weekly' || recurrenceRaw === 'monthly'
          ? recurrenceRaw
          : 'none';
      const isPaid: 0 | 1 = statusRaw === 'paid' ? 1 : 0;
      const dueDate = dueDateRaw || dateStr;
      const paidAt = isPaid === 1 ? `${dateStr}T12:00:00.000Z` : null;

      bills.push({
        rowNumber,
        id: recordId,
        title,
        category,
        amountCents,
        dueDate,
        recurrence,
        isPaid,
        paidAt,
      });
    } else {
      const type: 'expense' | 'income' = kindRaw === 'income' ? 'income' : 'expense';
      expenses.push({
        rowNumber,
        id: recordId,
        title,
        category,
        amountCents,
        type,
        spentAt: dateStr,
        notes: notesRaw.length > 0 ? notesRaw : null,
      });
    }
  }

  return {
    userId: normalizedExpected,
    totalRows: bills.length + expenses.length,
    bills,
    expenses,
  };
}

