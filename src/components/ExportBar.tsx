import { useState } from 'react';
import { Check, Copy, Download, FileSpreadsheet, FileText } from 'lucide-react';
import { exportMonthlyStatementPdf } from '../lib/pdfExport';
import { exportToCsvForSheets, exportToExcelWorkbook } from '../lib/parsers';
import type { Expense, MonthlyBudget } from '../types';

interface ExportBarProps {
  expenses: Expense[];
  yearMonth: string;
  budgetConfig: MonthlyBudget;
  ownerName?: string;
}

export function ExportBar({ expenses, yearMonth, budgetConfig, ownerName }: ExportBarProps) {
  const [copied, setCopied] = useState(false);
  const year = Number(yearMonth.slice(0, 4)) || 2026;
  const yearExpenses = expenses.filter((e) => e.expenseDate.startsWith(String(year)));

  const handleCopySheets = async () => {
    const headers = ['Date', 'Category', 'Type', 'Amount', 'Payment', 'Note'];
    const lines = [
      headers.join('\t'),
      ...yearExpenses
        .slice()
        .sort((a, b) => b.expenseDate.localeCompare(a.expenseDate))
        .map((e) =>
          [
            e.expenseDate,
            e.categoryName,
            e.isExtra ? 'Extra' : 'Daily',
            e.amount,
            e.paymentMethod,
            e.note.replace(/\t/g, ' '),
          ].join('\t')
        ),
    ];
    await navigator.clipboard.writeText(lines.join('\n'));
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
      <button
        type="button"
        onClick={() => exportMonthlyStatementPdf(expenses, yearMonth, budgetConfig, ownerName)}
        className="py-2.5 px-3 rounded-2xl bg-[#FFEAF1] dark:bg-[#3B222C] text-[#B5436B] dark:text-[#FF9EBF] text-xs font-semibold flex items-center justify-center gap-1.5"
      >
        <FileText className="w-3.5 h-3.5" /> Monthly PDF
      </button>

      <button
        type="button"
        onClick={() => exportToExcelWorkbook(expenses, year)}
        className="py-2.5 px-3 rounded-2xl bg-[#E6F4EE] dark:bg-[#1E332B] text-[#2D755C] dark:text-[#84D1B5] text-xs font-semibold flex items-center justify-center gap-1.5"
      >
        <FileSpreadsheet className="w-3.5 h-3.5" /> Excel (.xlsx)
      </button>

      <button
        type="button"
        onClick={() => exportToCsvForSheets(yearExpenses)}
        className="py-2.5 px-3 rounded-2xl bg-[#E8F2FF] dark:bg-[#1E2E45] text-[#2E64AD] dark:text-[#8FC0FF] text-xs font-semibold flex items-center justify-center gap-1.5"
      >
        <Download className="w-3.5 h-3.5" /> Sheets (.csv)
      </button>

      <button
        type="button"
        onClick={handleCopySheets}
        className="py-2.5 px-3 rounded-2xl bg-[#EFEAFF] dark:bg-[#2B2542] text-[#6248B5] dark:text-[#C5B6FF] text-xs font-semibold flex items-center justify-center gap-1.5"
      >
        {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
        {copied ? 'Copied!' : 'Copy Sheets'}
      </button>
    </div>
  );
}
