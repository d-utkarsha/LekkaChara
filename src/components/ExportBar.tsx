import { useMemo, useState } from 'react';
import { Check, Copy, Download, FileSpreadsheet, FileText } from 'lucide-react';
import { MONTH_NAMES } from '../lib/constants';
import { formatDateDMY } from '../lib/finance';
import { exportMonthlyStatementPdf, exportYearlyStatementPdf } from '../lib/pdfExport';
import { exportToCsvForSheets, exportToExcelWorkbook } from '../lib/parsers';
import { playPopTick } from '../lib/sound';
import type { CurrencySymbol, Expense, MonthlyBudget } from '../types';

interface ExportBarProps {
  expenses: Expense[];
  yearMonth: string;
  budgetConfig: MonthlyBudget;
  ownerName?: string;
  currencySymbol?: CurrencySymbol;
  soundEnabled?: boolean;
}

export function ExportBar({
  expenses,
  yearMonth,
  budgetConfig,
  ownerName,
  currencySymbol = '₹',
  soundEnabled = true,
}: ExportBarProps) {
  const [copied, setCopied] = useState(false);
  const defaultYear = Number(yearMonth.slice(0, 4)) || 2026;
  const defaultMonth = Number(yearMonth.slice(5, 7)) || 1;
  const [exportYear, setExportYear] = useState<number>(defaultYear);
  const [exportMonth, setExportMonth] = useState<number | 'all'>(defaultMonth);

  const availableYears = useMemo(() => {
    const ys = new Set<number>([2025, 2026, 2027, defaultYear]);
    for (const e of expenses) {
      const y = Number(e.expenseDate.slice(0, 4));
      if (y) ys.add(y);
    }
    return Array.from(ys).sort((a, b) => b - a);
  }, [expenses, defaultYear]);

  const targetYearMonth =
    exportMonth === 'all'
      ? `${exportYear}-${String(defaultMonth).padStart(2, '0')}`
      : `${exportYear}-${String(exportMonth).padStart(2, '0')}`;

  const scopedExpenses = useMemo(() => {
    if (exportMonth === 'all') {
      return expenses.filter((e) => e.expenseDate.startsWith(String(exportYear)));
    }
    return expenses.filter((e) => e.expenseDate.startsWith(targetYearMonth));
  }, [expenses, exportYear, exportMonth, targetYearMonth]);

  const scopeLabel =
    exportMonth === 'all'
      ? `Full Year ${exportYear}`
      : `${MONTH_NAMES[exportMonth - 1]} ${exportYear}`;

  const dailyTotal = scopedExpenses.filter((e) => !e.isExtra).reduce((s, e) => s + e.amount, 0);
  const extraTotal = scopedExpenses.filter((e) => e.isExtra).reduce((s, e) => s + e.amount, 0);
  const grandTotal = dailyTotal + extraTotal;

  const handleCopySheets = async () => {
    playPopTick(soundEnabled);
    const summaryBlock = [
      `LekkaChara Summary (${scopeLabel})\tDaily\t${Math.round(dailyTotal * 100) / 100}\tExtra\t${Math.round(extraTotal * 100) / 100}\tGrand Total\t${Math.round(grandTotal * 100) / 100}`,
      '',
    ];
    const headers = ['Date', 'Month', 'Category', 'Type', 'Amount', 'Payment', 'Note'];
    const lines = [
      ...summaryBlock,
      headers.join('\t'),
      ...scopedExpenses
        .slice()
        .sort((a, b) => b.expenseDate.localeCompare(a.expenseDate))
        .map((e) => {
          const [yy, mm] = e.expenseDate.split('-').map(Number);
          return [
            formatDateDMY(e.expenseDate),
            mm ? `${MONTH_NAMES[mm - 1] ?? ''} ${yy}` : '',
            e.categoryName,
            e.isExtra ? 'Extra' : 'Daily',
            e.amount,
            e.paymentMethod,
            e.note.replace(/\t/g, ' '),
          ].join('\t');
        }),
    ];
    await navigator.clipboard.writeText(lines.join('\n'));
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="space-y-3">
      {/* Month / Year Export Scope Selector */}
      <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-2xl bg-[#F5F7FC] dark:bg-[#1F2636]">
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Export Year"
            value={exportYear}
            onChange={(e) => {
              playPopTick(soundEnabled);
              setExportYear(Number(e.target.value));
            }}
            className="px-3 py-1.5 rounded-xl bg-white dark:bg-[#161B26] text-xs font-semibold outline-none"
          >
            {availableYears.map((y) => (
              <option key={y} value={y}>
                Year: {y}
              </option>
            ))}
          </select>

          <select
            aria-label="Export Month"
            value={exportMonth}
            onChange={(e) => {
              playPopTick(soundEnabled);
              const val = e.target.value;
              setExportMonth(val === 'all' ? 'all' : Number(val));
            }}
            className="px-3 py-1.5 rounded-xl bg-white dark:bg-[#161B26] text-xs font-semibold outline-none"
          >
            <option value="all">All Months (Full Year)</option>
            {MONTH_NAMES.map((mName, idx) => (
              <option key={mName} value={idx + 1}>
                {mName}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs font-num">
          <span className="px-2 py-0.5 rounded-lg bg-[#E6F4EE] dark:bg-[#1E332B] text-[#256750] dark:text-[#84D1B5] font-semibold">
            Daily {currencySymbol}
            {Math.round(dailyTotal).toLocaleString('en-IN')}
          </span>
          <span className="px-2 py-0.5 rounded-lg bg-[#EFEAFF] dark:bg-[#2B2542] text-[#563DA8] dark:text-[#C5B6FF] font-semibold">
            Extra {currencySymbol}
            {Math.round(extraTotal).toLocaleString('en-IN')}
          </span>
          <span className="px-2 py-0.5 rounded-lg bg-[#E8F2FF] dark:bg-[#1E2E45] text-[#25589E] dark:text-[#8FC0FF] font-bold">
            Total {currencySymbol}
            {Math.round(grandTotal).toLocaleString('en-IN')}
          </span>
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        <button
          type="button"
          onClick={() => {
            playPopTick(soundEnabled);
            if (exportMonth === 'all') {
              exportYearlyStatementPdf(expenses, exportYear, ownerName, currencySymbol);
            } else {
              exportMonthlyStatementPdf(
                expenses,
                targetYearMonth,
                budgetConfig,
                ownerName,
                currencySymbol
              );
            }
          }}
          className="py-2.5 px-3 btn-ghost border border-black/8 dark:border-white/10 text-xs flex items-center justify-center gap-1.5 hover:opacity-90 active:scale-[0.98]"
        >
          <FileText className="w-3.5 h-3.5" /> {exportMonth === 'all' ? 'Yearly PDF' : 'Monthly PDF'}
        </button>

        <button
          type="button"
          onClick={() => {
            playPopTick(soundEnabled);
            exportToExcelWorkbook(
              expenses,
              exportYear,
              exportMonth === 'all' ? null : exportMonth
            );
          }}
          className="py-2.5 px-3 btn-ghost border border-black/8 dark:border-white/10 text-xs flex items-center justify-center gap-1.5 hover:opacity-90 active:scale-[0.98]"
        >
          <FileSpreadsheet className="w-3.5 h-3.5" /> Excel (.xlsx)
        </button>

        <button
          type="button"
          onClick={() => {
            playPopTick(soundEnabled);
            exportToCsvForSheets(scopedExpenses, scopeLabel);
          }}
          className="py-2.5 px-3 btn-ghost border border-black/8 dark:border-white/10 text-xs flex items-center justify-center gap-1.5 hover:opacity-90 active:scale-[0.98]"
        >
          <Download className="w-3.5 h-3.5" /> Sheets (.csv)
        </button>

        <button
          type="button"
          onClick={handleCopySheets}
          className="py-2.5 px-3 btn-ghost border border-black/8 dark:border-white/10 text-xs flex items-center justify-center gap-1.5 hover:opacity-90 active:scale-[0.98]"
        >
          {copied ? <Check className="w-3.5 h-3.5 text-[#5EA38C]" /> : <Copy className="w-3.5 h-3.5" />}
          {copied ? 'Copied!' : 'Copy Sheets'}
        </button>
      </div>
    </div>
  );
}
