import { CurrencySymbol } from '@/types/dashboard';
import {
  isValidIsoDate,
  parseCsvMatrix,
  ParsedCsvExpenseRow,
  ParsedCsvLedgerPayload,
  unescapeCsvCell,
} from '@/utils/csv-ledger';

export type ExternalCsvSourceId = 'phonepe';

export interface ExternalCsvPresetMeta {
  id: ExternalCsvSourceId;
  name: string;
  subtitle: string;
  currency: CurrencySymbol;
  badgeText: string;
}

export const EXTERNAL_CSV_PRESETS: ExternalCsvPresetMeta[] = [
  {
    id: 'phonepe',
    name: 'PhonePe Statement',
    subtitle: 'UPI history CSV · Auto-skips self-transfers',
    currency: '₹',
    badgeText: 'INR ₹',
  },
];

export interface ExternalCsvMeta {
  sourceId: ExternalCsvSourceId;
  sourceLabel: string;
  currency: CurrencySymbol;
  durationLabel: string | null;
  selfTransfersSkipped: number;
  refundsCount: number;
  creditsCount: number;
  debitsCount: number;
  skippedMalformedCount: number;
}

export interface ParsedExternalCsvResult extends ExternalCsvMeta {
  payload: ParsedCsvLedgerPayload;
}

const MONTH_INDEX: Record<string, string> = {
  jan: '01',
  feb: '02',
  mar: '03',
  apr: '04',
  may: '05',
  jun: '06',
  jul: '07',
  aug: '08',
  sep: '09',
  oct: '10',
  nov: '11',
  dec: '12',
};

const PHONEPE_REQUIRED_HEADERS = [
  'date',
  'time',
  'transaction details',
  'transaction id',
  'utr',
  'transaction type',
  'amount',
] as const;

const SELF_TRANSFER_RE = /^transfer\s+to\s+/i;
const REFUND_PREFIX_RE = /^refund\s+from\s+/i;
const MOBILE_RECHARGE_RE = /^mobile\s+recharged\b/i;
const DETAIL_PREFIX_RE = /^(paid\s+to|payment\s+to|received\s+from|refund\s+from)\s+/i;
const SHORT_MONTH_DATE_RE = /^([A-Za-z]{3})\s+(\d{1,2}),?\s+(\d{4})$/;
const TIME_12H_RE = /^(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(am|pm)$/i;
const TIME_24H_RE = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/;

/**
 * Combines a validated YYYY-MM-DD date and local time string (e.g. "12:35 pm" or "14:30")
 * into an ISO UTC timestamp preserving the exact local hour/minute/second.
 */
export function parseLocalDateTimeIso(
  isoDate: string,
  rawTime: string
): string | null {
  if (!isValidIsoDate(isoDate)) return null;
  const trimmed = rawTime.trim();
  if (!trimmed) return null;

  const [y, m, d] = isoDate.split('-').map(Number);
  let hour = 0;
  let minute = 0;
  let second = 0;

  const m12 = TIME_12H_RE.exec(trimmed);
  if (m12) {
    hour = Number(m12[1]);
    minute = Number(m12[2]);
    second = Number(m12[3] ?? '0');
    const period = m12[4].toLowerCase();
    if (hour < 1 || hour > 12 || minute > 59 || second > 59) return null;
    if (period === 'am') {
      hour = hour === 12 ? 0 : hour;
    } else {
      hour = hour === 12 ? 12 : hour + 12;
    }
  } else {
    const m24 = TIME_24H_RE.exec(trimmed);
    if (!m24) return null;
    hour = Number(m24[1]);
    minute = Number(m24[2]);
    second = Number(m24[3] ?? '0');
    if (hour > 23 || minute > 59 || second > 59) return null;
  }

  const dt = new Date(y, m - 1, d, hour, minute, second, 0);
  if (!Number.isFinite(dt.getTime())) return null;
  return dt.toISOString();
}

/**
 * Parses dates like "Dec 19, 2026" or "Dec 04, 2026" into strict YYYY-MM-DD.
 * Also accepts already-normalized YYYY-MM-DD strings.
 */
export function parseShortMonthDate(raw: string): string | null {
  const trimmed = raw.trim();
  if (isValidIsoDate(trimmed)) return trimmed;

  const match = SHORT_MONTH_DATE_RE.exec(trimmed);
  if (!match) return null;

  const mm = MONTH_INDEX[match[1].toLowerCase()];
  if (!mm) return null;
  const dd = match[2].padStart(2, '0');
  const yyyy = match[3];
  const iso = `${yyyy}-${mm}-${dd}`;
  return isValidIsoDate(iso) ? iso : null;
}

function normalizeWhitespace(value: string): string {
  return value.replace(/\s+/g, ' ').trim();
}

function simpleDeterministicHash(input: string): string {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

function cleanPhonePeTitle(rawDetails: string, isRefund: boolean): string {
  const collapsed = normalizeWhitespace(rawDetails);
  if (MOBILE_RECHARGE_RE.test(collapsed)) {
    return 'Mobile Recharge';
  }
  const stripped = collapsed.replace(DETAIL_PREFIX_RE, '').trim();
  const baseTitle = stripped || collapsed || 'PhonePe Transaction';
  return isRefund ? `Refund · ${baseTitle}` : baseTitle;
}

const CATEGORY_RULES: { category: string; pattern: RegExp }[] = [
  {
    category: 'Transport',
    pattern: /\b(irctc|metro|rail|uber|ola|rapido|redbus|bmrc|bmtc|bus|cab|auto|petrol|fuel)\b/i,
  },
  {
    category: 'Food & Dining',
    pattern:
      /\b(zomato|swiggy|zepto|blinkit|chai|tea|cafe|coffee|restaurant|thindi|bhavan|rooftop|kathi|chat|fresh\s+point|provision|bakery|hotel|biryani|chicken|kitchen|food|fruits|vegetables|skipq)\b/i,
  },
  {
    category: 'Utilities',
    pattern:
      /\b(airtel|jio|bsnl|mobile\s+recharged?|electric|bescom|water\s+bill|gas\s+bill|broadband|wifi|fibernet)\b/i,
  },
  {
    category: 'Subscriptions',
    pattern: /\b(payment\s+to\s+google|google\s+play|netflix|spotify|youtube|prime|hotstar|icloud)\b/i,
  },
  {
    category: 'Shopping',
    pattern: /\b(amazon|flipkart|myntra|ajio|meesho|nykaa|decathlon|address\s+for\s+men|mall|mart)\b/i,
  },
];

export function inferPhonePeCategory(
  rawDetails: string,
  txType: 'expense' | 'income'
): string {
  if (txType === 'income') {
    return 'Income';
  }
  const normalized = normalizeWhitespace(rawDetails);
  for (const rule of CATEGORY_RULES) {
    if (rule.pattern.test(normalized)) {
      return rule.category;
    }
  }
  // Paid-to-person and any unmatched merchant debits go directly to General.
  return 'General';
}

export function parsePhonePeStatementCsv(
  rawText: string,
  activeUserId: string
): ParsedExternalCsvResult {
  const normalizedUserId = activeUserId.trim().toLowerCase();
  if (!normalizedUserId) {
    throw new Error('No active user ID available for import.');
  }

  const matrix = parseCsvMatrix(rawText);
  if (matrix.length === 0) {
    throw new Error('The selected CSV file is empty.');
  }

  let durationLabel: string | null = null;
  let headerRowIdx = -1;
  const headerIndex = new Map<string, number>();

  for (let r = 0; r < Math.min(matrix.length, 20); r += 1) {
    const row = matrix[r].map((c) => unescapeCsvCell(c).trim());
    if (row[0]?.toLowerCase() === 'duration' && row[1]) {
      durationLabel = normalizeWhitespace(row[1]);
      continue;
    }
    const lowerCols = row.map((c) => c.toLowerCase());
    const hasAllRequired = PHONEPE_REQUIRED_HEADERS.every((req) =>
      lowerCols.includes(req)
    );
    if (hasAllRequired) {
      headerRowIdx = r;
      lowerCols.forEach((col, idx) => {
        if (col) headerIndex.set(col, idx);
      });
      break;
    }
  }

  if (headerRowIdx === -1) {
    throw new Error(
      'This file does not match a PhonePe statement CSV. Check that you selected the right file.'
    );
  }

  const getCell = (cols: string[], name: string): string => {
    const idx = headerIndex.get(name);
    if (idx === undefined || idx >= cols.length) return '';
    return unescapeCsvCell(cols[idx]).trim();
  };

  const expenses: ParsedCsvExpenseRow[] = [];
  let selfTransfersSkipped = 0;
  let refundsCount = 0;
  let creditsCount = 0;
  let debitsCount = 0;
  let skippedMalformedCount = 0;

  for (let r = headerRowIdx + 1; r < matrix.length; r += 1) {
    const cols = matrix[r];
    const rawDate = getCell(cols, 'date');
    const lowerFirst = rawDate.toLowerCase();

    // Stop cleanly when reaching PhonePe's bottom disclaimer block.
    if (
      lowerFirst.startsWith('this is an automatically generated') ||
      lowerFirst.startsWith('disclaimer')
    ) {
      break;
    }

    const spentAt = parseShortMonthDate(rawDate);
    if (!spentAt) {
      skippedMalformedCount += 1;
      continue;
    }

    const rawType = getCell(cols, 'transaction type').toUpperCase();
    if (rawType !== 'DEBIT' && rawType !== 'CREDIT') {
      skippedMalformedCount += 1;
      continue;
    }

    const rawAmount = getCell(cols, 'amount').replace(/[,$₹€£\s]/g, '');
    const amountNum = Number(rawAmount);
    const amountCents = Number.isFinite(amountNum) ? Math.round(amountNum * 100) : 0;
    if (amountCents <= 0) {
      skippedMalformedCount += 1;
      continue;
    }

    const rawDetails = getCell(cols, 'transaction details');
    const normalizedDetails = normalizeWhitespace(rawDetails);

    // Skip self-transfers automatically (e.g., "Transfer to XXXXXXXXXX33").
    if (SELF_TRANSFER_RE.test(normalizedDetails)) {
      selfTransfersSkipped += 1;
      continue;
    }

    const timeStr = normalizeWhitespace(getCell(cols, 'time'));
    const createdAt = parseLocalDateTimeIso(spentAt, timeStr);
    const txId = getCell(cols, 'transaction id').replace(/\s+/g, '');
    const utr = getCell(cols, 'utr').replace(/\s+/g, '');
    const instrument = normalizeWhitespace(getCell(cols, 'credit/debit instrument'));

    const isCredit = rawType === 'CREDIT';
    const type: 'expense' | 'income' = isCredit ? 'income' : 'expense';
    const isRefund = REFUND_PREFIX_RE.test(normalizedDetails);

    if (isCredit) {
      creditsCount += 1;
      if (isRefund) refundsCount += 1;
    } else {
      debitsCount += 1;
    }

    const title = cleanPhonePeTitle(normalizedDetails, isRefund);
    const category = inferPhonePeCategory(normalizedDetails, type);

    const recordId = txId
      ? `phonepe_${txId}`
      : `phonepe_${simpleDeterministicHash(`${spentAt}|${timeStr}|${amountCents}|${type}|${title}`)}`;

    const noteParts = ['PhonePe'];
    if (timeStr) noteParts.push(timeStr);
    if (utr) noteParts.push(`UTR ${utr}`);
    if (instrument) noteParts.push(instrument);

    expenses.push({
      rowNumber: r + 1,
      id: recordId,
      title,
      category,
      amountCents,
      type,
      spentAt,
      notes: noteParts.join(' · '),
      createdAt,
    });
  }

  if (expenses.length === 0 && selfTransfersSkipped === 0) {
    throw new Error('No valid PhonePe transactions were found in this file.');
  }

  return {
    sourceId: 'phonepe',
    sourceLabel: 'PhonePe',
    currency: '₹',
    durationLabel,
    selfTransfersSkipped,
    refundsCount,
    creditsCount,
    debitsCount,
    skippedMalformedCount,
    payload: {
      userId: normalizedUserId,
      totalRows: expenses.length,
      bills: [],
      expenses,
    },
  };
}

export function parseExternalCsv(
  sourceId: ExternalCsvSourceId,
  rawText: string,
  activeUserId: string
): ParsedExternalCsvResult {
  switch (sourceId) {
    case 'phonepe':
      return parsePhonePeStatementCsv(rawText, activeUserId);
  }
}
