import * as XLSX from 'xlsx';
import type { Expense, ParsedSmsResult, PaymentMethod } from '../types';
import { MONTH_NAMES } from './constants';
import { formatDateDMY, getDaysInMonth, isValidISODate, toISODate } from './finance';

const CATEGORY_KEYWORDS: [RegExp, string][] = [
  [/swiggy|zomato|chai|coffee|cafe|starbucks|mcd|kfc|domino|pizza|biryani|lunch|dinner|breakfast|food|restaurant|bakery|eat/i, 'Food'],
  [/blinkit|zepto|instamart|bigbasket|dmart|grocery|groceries|milk|veg|fruit|supermarket|kirana/i, 'Groceries'],
  [/amazon|flipkart|myntra|ajio|meesho|nykaa|zara|h&m|mall|cloth|shoe|shop|store/i, 'Shopping'],
  [/uber|ola|rapido|metro|irctc|train|flight|bus|auto|petrol|diesel|fuel|fastag|toll|cab/i, 'Travel'],
  [/airtel|jio|vi|bsnl|wifi|broadband|electricity|bescom|tata power|water|gas|recharge|bill|rent|emi/i, 'Bills'],
  [/apollo|pharma|medplus|1mg|hospital|clinic|doctor|health|lab|gym/i, 'Health'],
  [/netflix|spotify|prime|hotstar|bookmyshow|pvr|inox|movie|game|steam|fun/i, 'Fun'],
];

export function guessCategory(text: string): string {
  for (const [pattern, category] of CATEGORY_KEYWORDS) {
    if (pattern.test(text)) return category;
  }
  return 'Food';
}

export function parseUpiSms(raw: string): ParsedSmsResult {
  const clean = raw.replace(/\s+/g, ' ').trim();
  const today = toISODate(new Date());

  const amtMatch = clean.match(/(?:rs\.?|inr|₹)\s*([0-9,]+(?:\.[0-9]{1,2})?)/i)
    || clean.match(/([0-9,]+(?:\.[0-9]{1,2})?)\s*(?:rs\.?|inr|₹)/i)
    || clean.match(/\b([0-9]+(?:\.[0-9]{1,2})?)\b/);

  const amount = amtMatch ? Number(amtMatch[1].replace(/,/g, '')) : null;

  let expenseDate = today;
  const dateMatch = clean.match(/\b(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})\b/);
  if (dateMatch) {
    const d = dateMatch[1].padStart(2, '0');
    const m = dateMatch[2].padStart(2, '0');
    const yRaw = dateMatch[3];
    const y = yRaw.length === 2 ? `20${yRaw}` : yRaw;
    const candidate = `${y}-${m}-${d}`;
    if (isValidISODate(candidate)) {
      expenseDate = candidate;
    }
  }

  let note = '';
  const merchantMatch =
    clean.match(/(?:paid to|sent to|to|at|info[:\s]*upi\/|vpa\s+)([a-z0-9 &._'-]{2,36}?)(?:\s+(?:via|on|ref|upi|from|for|dated)|[.;,]|$)/i);
  if (merchantMatch) {
    note = merchantMatch[1].trim();
  } else {
    note = clean.slice(0, 48);
  }

  let paymentMethod: PaymentMethod = 'UPI';
  if (/bhim/i.test(clean)) paymentMethod = 'BHIM UPI';
  else if (/card|debit card|credit card/i.test(clean)) paymentMethod = 'Card';
  else if (/cash/i.test(clean)) paymentMethod = 'Cash';

  const categoryName = guessCategory(`${clean} ${note}`);

  return {
    amount: amount && !Number.isNaN(amount) ? amount : null,
    note,
    categoryName,
    expenseDate,
    paymentMethod,
  };
}

export function parseWorkbookArrayBuffer(
  buf: ArrayBuffer,
  fileName = 'workbook.xlsx',
  targetYear = 2026
): { expenses: Omit<Expense, 'id' | 'createdAt'>[]; summary: string } {
  const wb = XLSX.read(buf, { type: 'array', cellDates: true });

  // Case 1: Transaction Log sheet
  if (wb.SheetNames.includes('Transaction Log')) {
    const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets['Transaction Log']);
    const imported: Omit<Expense, 'id' | 'createdAt'>[] = [];
    for (const r of rows) {
      const amt = Number(r['Amount'] ?? r['amount'] ?? 0);
      const rawDate = r['Date'] ?? r['date'];
      let dateIso = '';
      if (rawDate instanceof Date && !Number.isNaN(rawDate.getTime())) {
        dateIso = toISODate(rawDate);
      } else {
        const str = String(rawDate ?? '').trim();
        const dmy = str.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
        if (dmy) {
          dateIso = `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`;
        } else {
          dateIso = str.slice(0, 10);
        }
      }
      if (!amt || amt <= 0 || !isValidISODate(dateIso)) continue;
      imported.push({
        amount: Math.round(amt * 100) / 100,
        expenseDate: dateIso,
        categoryName: String(r['Category'] ?? 'Food'),
        isExtra: String(r['Type'] ?? '').toLowerCase() === 'extra' || Boolean(r['Is Extra']),
        paymentMethod: String(r['Payment'] ?? 'UPI'),
        note: String(r['Note'] ?? ''),
        tags: String(r['Tags'] ?? '')
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean),
      });
    }
    return {
      expenses: imported,
      summary: `Imported ${imported.length} transactions from Transaction Log.`,
    };
  }

  // Case 2: Mobile View / Expenses matrix
  const matrixSheetName =
    wb.SheetNames.find((n) => /mobile view/i.test(n)) ||
    wb.SheetNames.find((n) => /expenses/i.test(n));

  if (matrixSheetName) {
    const sheet = wb.Sheets[matrixSheetName];
    const grid = XLSX.utils.sheet_to_json<(string | number | null)[]>(sheet, { header: 1, raw: true });
    const headerIdx = grid.findIndex((row) =>
      Array.isArray(row) && row.some((cell) => typeof cell === 'string' && /^january$/i.test(cell.trim()))
    );

    if (headerIdx !== -1) {
      const headerRow = grid[headerIdx];
      const monthCols: { colIdx: number; monthNum: number; monthName: string }[] = [];
      headerRow.forEach((cell, idx) => {
        if (typeof cell !== 'string') return;
        const mIdx = MONTH_NAMES.findIndex((m) => m.toLowerCase() === cell.trim().toLowerCase());
        if (mIdx !== -1) {
          monthCols.push({ colIdx: idx, monthNum: mIdx + 1, monthName: MONTH_NAMES[mIdx] });
        }
      });

      const imported: Omit<Expense, 'id' | 'createdAt'>[] = [];
      const yearMatch = matrixSheetName.match(/20\d{2}/) || fileName.match(/20\d{2}/);
      const year = yearMatch ? Number(yearMatch[0]) : targetYear;

      for (let r = headerIdx + 1; r < grid.length; r++) {
        const row = grid[r];
        if (!Array.isArray(row) || row.length === 0) continue;
        const firstCell = String(row[0] ?? '').trim();

        const isExtraRow = /extra\s*expenses/i.test(firstCell);
        const dayNum = Number(firstCell);
        const isDayRow = Number.isInteger(dayNum) && dayNum >= 1 && dayNum <= 31;

        if (!isDayRow && !isExtraRow) continue;

        for (const mc of monthCols) {
          const maxDays = getDaysInMonth(year, mc.monthNum - 1);
          if (isDayRow && dayNum > maxDays) continue; // Skip invalid dates like Feb 30 or Apr 31

          const val = Number(row[mc.colIdx] ?? 0);
          if (!val || Number.isNaN(val) || val <= 0) continue;
          const mm = String(mc.monthNum).padStart(2, '0');
          const dd = isExtraRow ? '01' : String(dayNum).padStart(2, '0');
          imported.push({
            amount: Math.round(val * 100) / 100,
            expenseDate: `${year}-${mm}-${dd}`,
            categoryName: isExtraRow ? 'Extra' : 'Daily Track',
            isExtra: isExtraRow,
            paymentMethod: 'UPI',
            note: isExtraRow ? `${mc.monthName} Extra Expenses` : 'Daily Log',
            tags: ['imported-excel'],
          });
        }
      }

      if (imported.length > 0) {
        return {
          expenses: imported,
          summary: `Imported ${imported.length} daily & extra entries from "${matrixSheetName}" (${year}).`,
        };
      }
    }
  }

  // Case 3: Generic BHIM / Bank Statement CSV or Sheet
  const firstSheet = wb.Sheets[wb.SheetNames[0]];
  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(firstSheet);
  const imported: Omit<Expense, 'id' | 'createdAt'>[] = [];

  for (const row of rows) {
    const keys = Object.keys(row);
    const dateKey = keys.find((k) => /date|time/i.test(k));
    const descKey = keys.find((k) => /desc|narration|remark|merchant|note|particular|payee/i.test(k));
    const debitKey = keys.find((k) => /debit|withdraw|amount|paid|spent/i.test(k));
    if (!dateKey || !debitKey) continue;

    const rawAmt = String(row[debitKey] ?? '').replace(/[₹,\s]/g, '');
    const amt = Number(rawAmt);
    if (!amt || Number.isNaN(amt) || amt <= 0) continue;

    let iso = toISODate(new Date());
    const rawDate = row[dateKey];
    if (rawDate instanceof Date && !Number.isNaN(rawDate.getTime())) {
      iso = toISODate(rawDate);
    } else {
      const str = String(rawDate ?? '').trim();
      if (isValidISODate(str.slice(0, 10))) {
        iso = str.slice(0, 10);
      } else {
        iso = parseUpiSms(str).expenseDate;
      }
    }

    const note = descKey ? String(row[descKey] ?? '').trim() : 'Bank / BHIM Import';
    imported.push({
      amount: Math.round(amt * 100) / 100,
      expenseDate: iso,
      categoryName: guessCategory(note),
      isExtra: false,
      paymentMethod: /bhim/i.test(note) ? 'BHIM UPI' : 'UPI',
      note: note.slice(0, 80),
      tags: ['bhim-import'],
    });
  }

  return {
    expenses: imported,
    summary:
      imported.length > 0
        ? `Imported ${imported.length} BHIM/Bank entries from ${fileName}.`
        : 'No matching expense rows were found in that file.',
  };
}

export async function importWorkbookOrCsv(
  file: File,
  targetYear = 2026
): Promise<{ expenses: Omit<Expense, 'id' | 'createdAt'>[]; summary: string }> {
  const buf = await file.arrayBuffer();
  return parseWorkbookArrayBuffer(buf, file.name, targetYear);
}

const WEEKDAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function buildExcelWorkbook(
  expenses: Expense[],
  year: number,
  monthFilter?: number | null
): XLSX.WorkBook {
  const wb = XLSX.utils.book_new();
  const yearExpenses = expenses.filter((e) => e.expenseDate.startsWith(String(year)));
  const scopedExpenses =
    monthFilter && monthFilter >= 1 && monthFilter <= 12
      ? yearExpenses.filter(
          (e) => e.expenseDate.startsWith(`${year}-${String(monthFilter).padStart(2, '0')}`)
        )
      : yearExpenses;

  const scopeDaily = scopedExpenses.filter((e) => !e.isExtra).reduce((s, e) => s + e.amount, 0);
  const scopeExtra = scopedExpenses.filter((e) => e.isExtra).reduce((s, e) => s + e.amount, 0);
  const scopeTitle =
    monthFilter && monthFilter >= 1 && monthFilter <= 12
      ? `${MONTH_NAMES[monthFilter - 1]} ${year}`
      : `Full Year ${year}`;

  // Sheet 1: Summary & KPIs (Highlighted Daily / Extra / Total right at the top!)
  const summaryRows: (string | number)[][] = [
    [`LekkaChara Expense Statement — ${scopeTitle}`],
    [],
    ['MAIN SUMMARY', 'DAILY SPEND', 'EXTRA SPEND', 'GRAND TOTAL', 'ENTRIES'],
    [
      scopeTitle,
      Math.round(scopeDaily * 100) / 100,
      Math.round(scopeExtra * 100) / 100,
      Math.round((scopeDaily + scopeExtra) * 100) / 100,
      scopedExpenses.length,
    ],
    [],
    ['Month', 'Days', 'Daily Spend', 'Extra Spend', 'Grand Total', 'Daily Avg (Full Month)', 'Entries'],
  ];

  const monthsToShow =
    monthFilter && monthFilter >= 1 && monthFilter <= 12
      ? [monthFilter - 1]
      : Array.from({ length: 12 }, (_, i) => i);

  let annualDaily = 0;
  let annualExtra = 0;
  for (const m of monthsToShow) {
    const ym = `${year}-${String(m + 1).padStart(2, '0')}`;
    const days = getDaysInMonth(year, m);
    const mExpenses = scopedExpenses.filter((e) => e.expenseDate.startsWith(ym));
    const reg = mExpenses.filter((e) => !e.isExtra).reduce((s, e) => s + e.amount, 0);
    const ext = mExpenses.filter((e) => e.isExtra).reduce((s, e) => s + e.amount, 0);
    annualDaily += reg;
    annualExtra += ext;
    summaryRows.push([
      `${MONTH_NAMES[m]} ${year}`,
      days,
      Math.round(reg * 100) / 100,
      Math.round(ext * 100) / 100,
      Math.round((reg + ext) * 100) / 100,
      Math.round((reg / days) * 100) / 100,
      mExpenses.length,
    ]);
  }
  const totalScopeDays =
    monthFilter && monthFilter >= 1 && monthFilter <= 12
      ? getDaysInMonth(year, monthFilter - 1)
      : 365 + (getDaysInMonth(year, 1) === 29 ? 1 : 0);
  summaryRows.push([
    'Total',
    totalScopeDays,
    Math.round(annualDaily * 100) / 100,
    Math.round(annualExtra * 100) / 100,
    Math.round((annualDaily + annualExtra) * 100) / 100,
    Math.round((annualDaily / totalScopeDays) * 100) / 100,
    scopedExpenses.length,
  ]);

  // Category Breakdown on Summary sheet
  summaryRows.push([], ['Category Breakdown', 'Total Amount', 'Share (%)', 'Entries']);
  const catTotals = new Map<string, { total: number; count: number }>();
  for (const e of scopedExpenses) {
    const prev = catTotals.get(e.categoryName) ?? { total: 0, count: 0 };
    catTotals.set(e.categoryName, { total: prev.total + e.amount, count: prev.count + 1 });
  }
  const grandTotal = annualDaily + annualExtra || 1;
  Array.from(catTotals.entries())
    .sort((a, b) => b[1].total - a[1].total)
    .forEach(([cat, info]) => {
      summaryRows.push([
        cat,
        Math.round(info.total * 100) / 100,
        Math.round((info.total / grandTotal) * 1000) / 10,
        info.count,
      ]);
    });

  const summarySheet = XLSX.utils.aoa_to_sheet(summaryRows);
  summarySheet['!cols'] = [
    { wch: 22 },
    { wch: 14 },
    { wch: 14 },
    { wch: 14 },
    { wch: 14 },
    { wch: 20 },
    { wch: 10 },
  ];
  XLSX.utils.book_append_sheet(wb, summarySheet, 'Summary & KPIs');

  // Sheet 2: Transaction Log with Month & Weekday
  const logRows = scopedExpenses
    .slice()
    .sort((a, b) => b.expenseDate.localeCompare(a.expenseDate))
    .map((e) => {
      const [yy, mm, dd] = e.expenseDate.split('-').map(Number);
      const dt = yy && mm && dd ? new Date(yy, mm - 1, dd) : null;
      return {
        Date: formatDateDMY(e.expenseDate),
        Month: mm ? `${MONTH_NAMES[mm - 1] ?? ''} ${yy}` : '',
        Weekday: dt ? WEEKDAY_NAMES[dt.getDay()] : '',
        Category: e.categoryName,
        Type: e.isExtra ? 'Extra' : 'Daily',
        Amount: e.amount,
        Payment: e.paymentMethod,
        Note: e.note,
        Tags: e.tags.join(', '),
      };
    });
  const logSheet = XLSX.utils.json_to_sheet(logRows);
  logSheet['!cols'] = [
    { wch: 12 },
    { wch: 12 },
    { wch: 9 },
    { wch: 14 },
    { wch: 8 },
    { wch: 12 },
    { wch: 12 },
    { wch: 32 },
    { wch: 18 },
  ];
  XLSX.utils.book_append_sheet(wb, logSheet, 'Transaction Log');

  // Sheet 3: Year Daily Matrix
  const matrix: (string | number)[][] = [
    [`MOBILE DAILY TOTAL ENTRY (${year})`],
    ['Day', ...MONTH_NAMES],
  ];

  for (let day = 1; day <= 31; day++) {
    const row: (string | number)[] = [day];
    for (let m = 0; m < 12; m++) {
      const maxDays = getDaysInMonth(year, m);
      if (day > maxDays) {
        row.push('');
        continue;
      }
      const ym = `${year}-${String(m + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      const dayTotal = yearExpenses
        .filter((e) => !e.isExtra && e.expenseDate === ym)
        .reduce((s, e) => s + e.amount, 0);
      row.push(Math.round(dayTotal * 100) / 100);
    }
    matrix.push(row);
  }

  const dailyTotalsRow: (string | number)[] = ['Daily Total'];
  const extraRow: (string | number)[] = ['Extra Expenses:'];
  const grandRow: (string | number)[] = ['Grand Total:'];
  for (let m = 0; m < 12; m++) {
    const ym = `${year}-${String(m + 1).padStart(2, '0')}`;
    const reg = yearExpenses.filter((e) => !e.isExtra && e.expenseDate.startsWith(ym)).reduce((s, e) => s + e.amount, 0);
    const ext = yearExpenses.filter((e) => e.isExtra && e.expenseDate.startsWith(ym)).reduce((s, e) => s + e.amount, 0);
    dailyTotalsRow.push(Math.round(reg * 100) / 100);
    extraRow.push(Math.round(ext * 100) / 100);
    grandRow.push(Math.round((reg + ext) * 100) / 100);
  }
  matrix.push(dailyTotalsRow, extraRow, grandRow);

  const matrixSheet = XLSX.utils.aoa_to_sheet(matrix);
  matrixSheet['!cols'] = [{ wch: 16 }, ...MONTH_NAMES.map(() => ({ wch: 11 }))];
  XLSX.utils.book_append_sheet(wb, matrixSheet, `${year} Matrix`);
  return wb;
}

export function exportToExcelWorkbook(expenses: Expense[], year: number, monthFilter?: number | null) {
  const wb = buildExcelWorkbook(expenses, year, monthFilter);
  const tag =
    monthFilter && monthFilter >= 1 && monthFilter <= 12
      ? `${year}-${String(monthFilter).padStart(2, '0')}`
      : String(year);
  XLSX.writeFile(wb, `LekkaChara_Expenses_${tag}.xlsx`);
}

export function exportToCsvForSheets(expenses: Expense[], scopeLabel = 'Export') {
  const dailyTotal = expenses.filter((e) => !e.isExtra).reduce((s, e) => s + e.amount, 0);
  const extraTotal = expenses.filter((e) => e.isExtra).reduce((s, e) => s + e.amount, 0);
  const grandTotal = dailyTotal + extraTotal;

  const summaryHeader = [
    `"LekkaChara Summary (${scopeLabel})"`,
    `Daily Spend,${Math.round(dailyTotal * 100) / 100},Extra Spend,${Math.round(extraTotal * 100) / 100},Grand Total,${Math.round(grandTotal * 100) / 100}`,
    '',
  ];
  const headers = ['Date', 'Month', 'Weekday', 'Category', 'Type', 'Amount', 'Payment', 'Note', 'Tags'];
  const rows = expenses
    .slice()
    .sort((a, b) => b.expenseDate.localeCompare(a.expenseDate))
    .map((e) => {
      const [yy, mm, dd] = e.expenseDate.split('-').map(Number);
      const dt = yy && mm && dd ? new Date(yy, mm - 1, dd) : null;
      return [
        formatDateDMY(e.expenseDate),
        mm ? `${MONTH_NAMES[mm - 1] ?? ''} ${yy}` : '',
        dt ? WEEKDAY_NAMES[dt.getDay()] : '',
        e.categoryName,
        e.isExtra ? 'Extra' : 'Daily',
        e.amount.toString(),
        e.paymentMethod,
        `"${e.note.replace(/"/g, '""')}"`,
        `"${e.tags.join(', ').replace(/"/g, '""')}"`,
      ];
    });
  const csv = [...summaryHeader, headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `LekkaChara_GoogleSheets_${scopeLabel.replace(/\s+/g, '_')}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

export function exportSplitGroupToExcel(
  groupName: string,
  members: { id: string; name: string }[],
  expenses: {
    expenseDate: string;
    title: string;
    categoryName: string;
    paidByMemberId: string;
    amount: number;
    splits: Record<string, number>;
    isSettlement: boolean;
  }[]
) {
  const wb = XLSX.utils.book_new();
  const rows = expenses
    .slice()
    .sort((a, b) => b.expenseDate.localeCompare(a.expenseDate))
    .map((e) => {
      const payer = members.find((m) => m.id === e.paidByMemberId)?.name ?? e.paidByMemberId;
      const base: Record<string, string | number> = {
        Date: formatDateDMY(e.expenseDate),
        Item: e.title,
        Category: e.categoryName,
        Type: e.isSettlement ? 'Settlement' : 'Expense',
        'Paid By': payer,
        Amount: e.amount,
      };
      for (const m of members) {
        base[`${m.name} Share`] = e.splits[m.id] ?? 0;
      }
      return base;
    });
  const sheet = XLSX.utils.json_to_sheet(rows);
  XLSX.utils.book_append_sheet(wb, sheet, 'Split Ledger');
  XLSX.writeFile(wb, `LekkaChara_${groupName.replace(/\s+/g, '_')}.xlsx`);
}
