import { useState } from 'react';
import { Check, Copy, Download, FileSpreadsheet, FileText } from 'lucide-react';
import { MONTH_NAMES } from '../lib/constants';
import { exportMonthlyStatementPdf } from '../lib/pdfExport';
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
  const year = Number(yearMonth.slice(0, 4)) || 2026;
  const yearExpenses = expenses.filter((e) => e.expenseDate.startsWith(String(year)));

  const handleCopySheets = async () => {
    playPopTick(soundEnabled);
    const headers = ['Date', 'Month', 'Category', 'Type', 'Amount', 'Payment', 'Note'];
    const lines = [
      headers.join('\t'),
      ...yearExpenses
        .slice()
        .sort((a, b) => b.expenseDate.localeCompare(a.expenseDate))
        .map((e) => {
          const [yy, mm] = e.expenseDate.split('-').map(Number);
          return [
            e.expenseDate,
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
    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
      <button
        type="button"
        onClick={() => {
          playPopTick(soundEnabled);
          exportMonthlyStatementPdf(expenses, yearMonth, budgetConfig, ownerName, currencySymbol);
        }}
        className="py-2.5 px-3 btn-ghost border border-black/8 dark:border-white/10 text-xs flex items-center justify-center gap-1.5 hover:opacity-90 active:scale-[0.98]"
      >
        <FileText className="w-3.5 h-3.5" /> Monthly PDF
      </button>

      <button
        type="button"
        onClick={() => {
          playPopTick(soundEnabled);
          exportToExcelWorkbook(expenses, year);
        }}
        className="py-2.5 px-3 btn-ghost border border-black/8 dark:border-white/10 text-xs flex items-center justify-center gap-1.5 hover:opacity-90 active:scale-[0.98]"
      >
        <FileSpreadsheet className="w-3.5 h-3.5" /> Excel (.xlsx)
      </button>

      <button
        type="button"
        onClick={() => {
          playPopTick(soundEnabled);
          exportToCsvForSheets(yearExpenses);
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
  );
}
