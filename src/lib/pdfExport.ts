import { jsPDF } from 'jspdf';
import type { Expense, MonthlyBudget, SplitExpense, SplitGroup } from '../types';
import { computeGroupSummary, computeMonthBudgetStats, parseYearMonth } from './finance';

function formatRsPdf(n: number): string {
  const abs = Math.abs(n).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return n < 0 ? `-Rs. ${abs}` : `Rs. ${abs}`;
}

export function exportMonthlyStatementPdf(
  expenses: Expense[],
  yearMonth: string,
  budgetConfig: MonthlyBudget,
  ownerName = 'Personal'
) {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const { label } = parseYearMonth(yearMonth);
  const stats = computeMonthBudgetStats(expenses, yearMonth, budgetConfig);
  const monthExpenses = expenses
    .filter((e) => e.expenseDate.startsWith(yearMonth))
    .sort((a, b) => a.expenseDate.localeCompare(b.expenseDate));

  let y = 48;
  const left = 44;
  const right = 550;

  // Header Banner
  doc.setFillColor(230, 244, 238);
  doc.roundedRect(left, y - 16, right - left, 64, 10, 10, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.setTextColor(23, 28, 38);
  doc.text(`LekkaChara — Monthly Statement`, left + 16, y + 8);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(90, 102, 120);
  doc.text(`${label}  |  Account: ${ownerName}  |  Generated: ${new Date().toLocaleDateString('en-IN')}`, left + 16, y + 28);
  y += 72;

  // Summary Box
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(23, 28, 38);
  doc.text('Monthly Summary', left, y);
  y += 16;

  const summaryRows: [string, string][] = [
    ['Monthly Budget', formatRsPdf(stats.budgetAmount)],
    ['Regular Daily Spend', formatRsPdf(stats.regularSpent)],
    ['Extra Spend', formatRsPdf(stats.extraSpent)],
    ['Grand Total Spend', formatRsPdf(stats.grandSpent)],
    ['Budget Remaining', formatRsPdf(stats.amountLeft)],
    ['Daily Average (Elapsed)', formatRsPdf(stats.dailyAverage)],
    ['Max Allowed / Day Remaining', formatRsPdf(stats.maxAllowedPerDay)],
  ];

  doc.setFontSize(10);
  for (const [k, v] of summaryRows) {
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(90, 102, 120);
    doc.text(k, left + 8, y);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(23, 28, 38);
    doc.text(v, right - 8, y, { align: 'right' });
    y += 16;
  }

  // Category Breakdown
  y += 10;
  const catMap = new Map<string, number>();
  for (const e of monthExpenses) {
    catMap.set(e.categoryName, (catMap.get(e.categoryName) || 0) + e.amount);
  }
  const cats = Array.from(catMap.entries()).sort((a, b) => b[1] - a[1]);
  if (cats.length > 0) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.text('Category Breakdown', left, y);
    y += 16;
    doc.setFontSize(10);
    for (const [cat, amt] of cats) {
      if (y > 760) {
        doc.addPage();
        y = 48;
      }
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(60, 70, 85);
      doc.text(cat, left + 8, y);
      doc.setFont('helvetica', 'bold');
      doc.text(formatRsPdf(amt), right - 8, y, { align: 'right' });
      y += 15;
    }
  }

  // Transactions Table
  y += 14;
  if (y > 730) {
    doc.addPage();
    y = 48;
  }
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(23, 28, 38);
  doc.text(`Itemised Transactions (${monthExpenses.length})`, left, y);
  y += 16;

  doc.setFillColor(242, 245, 250);
  doc.rect(left, y - 11, right - left, 18, 'F');
  doc.setFontSize(9);
  doc.text('Date', left + 6, y);
  doc.text('Category', left + 80, y);
  doc.text('Note / Payment', left + 175, y);
  doc.text('Amount', right - 6, y, { align: 'right' });
  y += 16;

  doc.setFont('helvetica', 'normal');
  for (const e of monthExpenses) {
    if (y > 770) {
      doc.addPage();
      y = 48;
    }
    doc.setTextColor(40, 48, 60);
    doc.text(e.expenseDate, left + 6, y);
    doc.text((e.categoryName + (e.isExtra ? ' (Extra)' : '')).slice(0, 18), left + 80, y);
    doc.text(`${(e.note || '-').slice(0, 34)} [${e.paymentMethod}]`, left + 175, y);
    doc.text(formatRsPdf(e.amount), right - 6, y, { align: 'right' });
    y += 15;
  }

  doc.save(`LekkaChara_Statement_${yearMonth}.pdf`);
}

export function exportSplitReportPdf(group: SplitGroup, expenses: SplitExpense[]) {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const groupExpenses = expenses
    .filter((e) => e.groupId === group.id)
    .sort((a, b) => a.expenseDate.localeCompare(b.expenseDate));
  const summary = computeGroupSummary(group, groupExpenses);

  let y = 48;
  const left = 44;
  const right = 550;

  doc.setFillColor(239, 234, 255);
  doc.roundedRect(left, y - 16, right - left, 60, 10, 10, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.setTextColor(23, 28, 38);
  doc.text(`LekkaChara — ${group.name} Split Report`, left + 16, y + 8);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(90, 102, 120);
  doc.text(
    `Type: ${group.groupType.toUpperCase()}  |  Total Spend: ${formatRsPdf(summary.totalGroupSpend)}  |  Members: ${group.members.map((m) => m.name).join(', ')}`,
    left + 16,
    y + 28
  );
  y += 68;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(23, 28, 38);
  doc.text('Settlement Summary', left, y);
  y += 16;
  doc.setFontSize(10);
  doc.setFont('helvetica', 'normal');
  if (summary.settlements.length === 0) {
    doc.text('All balances are settled (Rs. 0.00).', left + 8, y);
    y += 16;
  } else {
    for (const s of summary.settlements) {
      doc.text(`${s.fromName} owes ${s.toName}: ${formatRsPdf(s.amount)}`, left + 8, y);
      y += 16;
    }
  }

  y += 10;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text('Category Totals', left, y);
  y += 16;
  doc.setFontSize(10);
  for (const c of summary.categoryTotals) {
    doc.setFont('helvetica', 'normal');
    doc.text(c.category, left + 8, y);
    doc.setFont('helvetica', 'bold');
    doc.text(formatRsPdf(c.total), right - 8, y, { align: 'right' });
    y += 15;
  }

  y += 14;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text(`Shared Entries (${groupExpenses.length})`, left, y);
  y += 16;

  doc.setFontSize(9);
  for (const e of groupExpenses) {
    if (y > 770) {
      doc.addPage();
      y = 48;
    }
    const payer = group.members.find((m) => m.id === e.paidByMemberId)?.name ?? 'Member';
    doc.setFont('helvetica', 'normal');
    doc.text(`${e.expenseDate}  ${e.categoryName.slice(0, 14)}  ${e.title.slice(0, 32)} (${payer})`, left + 6, y);
    doc.setFont('helvetica', 'bold');
    doc.text(formatRsPdf(e.amount), right - 6, y, { align: 'right' });
    y += 15;
  }

  doc.save(`LekkaChara_Split_${group.name.replace(/\s+/g, '_')}.pdf`);
}
