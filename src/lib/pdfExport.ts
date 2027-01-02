import { jsPDF } from 'jspdf';
import type { CurrencySymbol, Expense, MonthlyBudget, SplitExpense, SplitGroup } from '../types';
import { MONTH_NAMES } from './constants';
import {
  computeGroupSummary,
  computeMonthBudgetStats,
  computeWeeklyBreakdown,
  formatDateDMY,
  getDaysInMonth,
  parseYearMonth,
} from './finance';

function pdfCurrencyPrefix(symbol: CurrencySymbol = '₹'): string {
  if (symbol === '$') return '$';
  if (symbol === '€') return 'EUR ';
  if (symbol === '£') return 'GBP ';
  return 'Rs. ';
}

function formatMoneyPdf(n: number, symbol: CurrencySymbol = '₹'): string {
  const prefix = pdfCurrencyPrefix(symbol);
  const abs = Math.abs(n).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return n < 0 ? `-${prefix}${abs}` : `${prefix}${abs}`;
}

function addPageFooters(doc: jsPDF, title: string) {
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setDrawColor(225, 232, 240);
    doc.line(44, 804, 550, 804);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(130, 140, 155);
    doc.text(`LekkaChara  |  ${title}`, 44, 818);
    doc.text(`Page ${p} of ${totalPages}`, 550, 818, { align: 'right' });
  }
}

export function exportMonthlyStatementPdf(
  expenses: Expense[],
  yearMonth: string,
  budgetConfig: MonthlyBudget,
  ownerName = 'Personal',
  currencySymbol: CurrencySymbol = '₹'
) {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const { label } = parseYearMonth(yearMonth);
  const stats = computeMonthBudgetStats(expenses, yearMonth, budgetConfig);
  const weekly = computeWeeklyBreakdown(expenses, yearMonth, budgetConfig.includeExtra);
  const monthExpenses = expenses
    .filter((e) => e.expenseDate.startsWith(yearMonth))
    .sort((a, b) => a.expenseDate.localeCompare(b.expenseDate));

  let y = 44;
  const left = 44;
  const right = 550;
  const width = right - left;

  const ensureSpace = (needed: number) => {
    if (y + needed > 780) {
      doc.addPage();
      y = 48;
    }
  };

  // Header Banner
  doc.setFillColor(230, 244, 238);
  doc.roundedRect(left, y - 12, width, 66, 10, 10, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.setTextColor(23, 28, 38);
  doc.text('LekkaChara — Monthly Statement', left + 16, y + 12);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(80, 95, 112);
  doc.text(
    `${label} (${stats.daysInMonth} days)  |  Account: ${ownerName}  |  Generated: ${new Date().toLocaleDateString('en-GB')}`,
    left + 16,
    y + 32
  );
  y += 74;

  // MAIN HIGHLIGHTED CARDS: Daily Spend | Extra Spend | Grand Total
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(23, 28, 38);
  doc.text('Main Expense Summary (Daily, Extra & Grand Total)', left, y);
  y += 12;

  const mainCards: {
    label: string;
    value: string;
    fill: [number, number, number];
    ink: [number, number, number];
  }[] = [
    {
      label: 'DAILY SPEND',
      value: formatMoneyPdf(stats.regularSpent, currencySymbol),
      fill: [230, 244, 238],
      ink: [37, 103, 80],
    },
    {
      label: 'EXTRA SPEND',
      value: formatMoneyPdf(stats.extraSpent, currencySymbol),
      fill: [239, 234, 255],
      ink: [86, 61, 168],
    },
    {
      label: 'GRAND TOTAL',
      value: formatMoneyPdf(stats.grandSpent, currencySymbol),
      fill: [232, 242, 255],
      ink: [37, 88, 158],
    },
  ];

  const mainW = (width - 16) / 3;
  for (let i = 0; i < mainCards.length; i++) {
    const mc = mainCards[i];
    const mx = left + i * (mainW + 8);
    doc.setFillColor(mc.fill[0], mc.fill[1], mc.fill[2]);
    doc.roundedRect(mx, y, mainW, 48, 8, 8, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(mc.ink[0], mc.ink[1], mc.ink[2]);
    doc.text(mc.label, mx + 10, y + 16);
    doc.setFontSize(13);
    doc.text(mc.value, mx + 10, y + 36);
  }
  y += 62;

  // 2-Column Budget & Pace KPI Card Grid
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(23, 28, 38);
  doc.text('Budget & Daily Pace Overview', left, y);
  y += 12;

  const kpiCards: { label: string; value: string; accent: [number, number, number] }[] = [
    { label: 'MONTHLY BUDGET', value: formatMoneyPdf(stats.budgetAmount, currencySymbol), accent: [45, 117, 92] },
    {
      label: 'DAILY TARGET -> MAX ALLOWED / DAY',
      value: `${formatMoneyPdf(stats.targetDaily, currencySymbol)} -> ${formatMoneyPdf(stats.maxAllowedPerDay, currencySymbol)}`,
      accent: [46, 100, 173],
    },
    { label: 'ACTUAL DAILY AVERAGE (ELAPSED)', value: formatMoneyPdf(stats.dailyAverage, currencySymbol), accent: [23, 28, 38] },
    {
      label: 'BUDGET REMAINING',
      value: formatMoneyPdf(stats.amountLeft, currencySymbol),
      accent: stats.amountLeft < 0 ? [204, 68, 92] : [45, 117, 92],
    },
  ];

  const colW = (width - 12) / 2;
  const cardH = 42;
  for (let i = 0; i < kpiCards.length; i++) {
    const card = kpiCards[i];
    const col = i % 2;
    const row = Math.floor(i / 2);
    const cx = left + col * (colW + 12);
    const cy = y + row * (cardH + 8);
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(230, 236, 244);
    doc.roundedRect(cx, cy, colW, cardH, 8, 8, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(120, 132, 148);
    doc.text(card.label, cx + 10, cy + 15);
    doc.setFontSize(11);
    doc.setTextColor(card.accent[0], card.accent[1], card.accent[2]);
    doc.text(card.value, cx + 10, cy + 31);
  }
  y += Math.ceil(kpiCards.length / 2) * (cardH + 8) + 12;

  // Category Breakdown with % and progress bars
  const catMap = new Map<string, number>();
  for (const e of monthExpenses) {
    catMap.set(e.categoryName, (catMap.get(e.categoryName) || 0) + e.amount);
  }
  const cats = Array.from(catMap.entries()).sort((a, b) => b[1] - a[1]);
  const totalCatSpend = cats.reduce((s, c) => s + c[1], 0) || 1;

  if (cats.length > 0) {
    ensureSpace(44 + cats.length * 22);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.setTextColor(23, 28, 38);
    doc.text('Category Breakdown', left, y);
    y += 16;

    for (const [cat, amt] of cats) {
      ensureSpace(24);
      const pct = (amt / totalCatSpend) * 100;
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.5);
      doc.setTextColor(40, 48, 60);
      doc.text(cat, left + 4, y);
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(95, 108, 125);
      doc.text(`${pct.toFixed(1)}%  |  ${formatMoneyPdf(amt, currencySymbol)}`, right - 4, y, { align: 'right' });

      // Visual bar
      doc.setFillColor(236, 241, 248);
      doc.roundedRect(left + 4, y + 4, width - 8, 5, 2.5, 2.5, 'F');
      const barW = Math.max(4, ((width - 8) * Math.min(100, pct)) / 100);
      doc.setFillColor(53, 150, 118);
      doc.roundedRect(left + 4, y + 4, barW, 5, 2.5, 2.5, 'F');
      y += 20;
    }
    y += 8;
  }

  // Weekly Totals (Weeks 1-5)
  ensureSpace(90);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(23, 28, 38);
  doc.text('Weekly Spend Breakdown', left, y);
  y += 14;

  const wkW = (width - 24) / weekly.length;
  for (let i = 0; i < weekly.length; i++) {
    const w = weekly[i];
    const wx = left + i * (wkW + 6);
    doc.setFillColor(245, 248, 252);
    doc.roundedRect(wx, y, wkW, 40, 6, 6, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(100, 112, 128);
    doc.text(w.label, wx + 8, y + 14);
    doc.setFontSize(9.5);
    doc.setTextColor(23, 28, 38);
    doc.text(formatMoneyPdf(w.total, currencySymbol), wx + 8, y + 30);
  }
  y += 56;

  // Top 5 Biggest Expenses
  const top5 = monthExpenses.slice().sort((a, b) => b.amount - a.amount).slice(0, 5);
  if (top5.length > 0) {
    ensureSpace(36 + top5.length * 16);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.setTextColor(23, 28, 38);
    doc.text('Top 5 Largest Expenses', left, y);
    y += 15;
    doc.setFontSize(9.5);
    top5.forEach((e, idx) => {
      ensureSpace(18);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(98, 72, 181);
      doc.text(`#${idx + 1}`, left + 6, y);
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(40, 48, 60);
      doc.text(
        `${formatDateDMY(e.expenseDate)}  |  ${e.categoryName}${e.isExtra ? ' (Extra)' : ''}  |  ${(e.note || 'No note').slice(0, 38)}`,
        left + 28,
        y
      );
      doc.setFont('helvetica', 'bold');
      doc.text(formatMoneyPdf(e.amount, currencySymbol), right - 6, y, { align: 'right' });
      y += 16;
    });
    y += 10;
  }

  // Zebra-striped Transactions Table
  ensureSpace(46);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(23, 28, 38);
  doc.text(`Itemised Transactions (${monthExpenses.length})`, left, y);
  y += 14;

  const drawTableHeader = () => {
    doc.setFillColor(233, 240, 248);
    doc.rect(left, y - 11, width, 18, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(40, 48, 60);
    doc.text('Date', left + 6, y);
    doc.text('Category', left + 76, y);
    doc.text('Type', left + 150, y);
    doc.text('Note & Payment', left + 195, y);
    doc.text('Amount', right - 6, y, { align: 'right' });
    y += 16;
  };

  drawTableHeader();

  monthExpenses.forEach((e, idx) => {
    if (y > 772) {
      doc.addPage();
      y = 48;
      drawTableHeader();
    }
    if (idx % 2 === 1) {
      doc.setFillColor(249, 250, 253);
      doc.rect(left, y - 11, width, 15, 'F');
    }
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.8);
    doc.setTextColor(40, 48, 60);
    doc.text(formatDateDMY(e.expenseDate), left + 6, y);
    doc.text(e.categoryName.slice(0, 14), left + 76, y);
    doc.text(e.isExtra ? 'Extra' : 'Daily', left + 150, y);
    doc.text(`${(e.note || '-').slice(0, 34)} [${e.paymentMethod}]`, left + 195, y);
    doc.setFont('helvetica', 'bold');
    doc.text(formatMoneyPdf(e.amount, currencySymbol), right - 6, y, { align: 'right' });
    y += 15;
  });

  addPageFooters(doc, `Statement ${yearMonth}`);
  doc.save(`LekkaChara_Statement_${yearMonth}.pdf`);
}

export function exportYearlyStatementPdf(
  expenses: Expense[],
  year: number,
  ownerName = 'Personal',
  currencySymbol: CurrencySymbol = '₹'
) {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const yearExpenses = expenses
    .filter((e) => e.expenseDate.startsWith(String(year)))
    .sort((a, b) => a.expenseDate.localeCompare(b.expenseDate));

  const dailyTotal = yearExpenses.filter((e) => !e.isExtra).reduce((s, e) => s + e.amount, 0);
  const extraTotal = yearExpenses.filter((e) => e.isExtra).reduce((s, e) => s + e.amount, 0);
  const grandTotal = dailyTotal + extraTotal;

  let y = 44;
  const left = 44;
  const right = 550;
  const width = right - left;

  const ensureSpace = (needed: number) => {
    if (y + needed > 780) {
      doc.addPage();
      y = 48;
    }
  };

  doc.setFillColor(230, 244, 238);
  doc.roundedRect(left, y - 12, width, 66, 10, 10, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.setTextColor(23, 28, 38);
  doc.text(`LekkaChara — Full Year Statement (${year})`, left + 16, y + 12);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(80, 95, 112);
  doc.text(
    `Full Year ${year} (${yearExpenses.length} entries)  |  Account: ${ownerName}  |  Generated: ${new Date().toLocaleDateString('en-GB')}`,
    left + 16,
    y + 32
  );
  y += 74;

  // MAIN HIGHLIGHTED CARDS: Daily Spend | Extra Spend | Grand Total
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(23, 28, 38);
  doc.text('Main Expense Summary (Daily, Extra & Grand Total)', left, y);
  y += 12;

  const mainCards: {
    label: string;
    value: string;
    fill: [number, number, number];
    ink: [number, number, number];
  }[] = [
    {
      label: 'DAILY SPEND',
      value: formatMoneyPdf(dailyTotal, currencySymbol),
      fill: [230, 244, 238],
      ink: [37, 103, 80],
    },
    {
      label: 'EXTRA SPEND',
      value: formatMoneyPdf(extraTotal, currencySymbol),
      fill: [239, 234, 255],
      ink: [86, 61, 168],
    },
    {
      label: 'GRAND TOTAL',
      value: formatMoneyPdf(grandTotal, currencySymbol),
      fill: [232, 242, 255],
      ink: [37, 88, 158],
    },
  ];

  const mainW = (width - 16) / 3;
  for (let i = 0; i < mainCards.length; i++) {
    const mc = mainCards[i];
    const mx = left + i * (mainW + 8);
    doc.setFillColor(mc.fill[0], mc.fill[1], mc.fill[2]);
    doc.roundedRect(mx, y, mainW, 48, 8, 8, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(mc.ink[0], mc.ink[1], mc.ink[2]);
    doc.text(mc.label, mx + 10, y + 16);
    doc.setFontSize(13);
    doc.text(mc.value, mx + 10, y + 36);
  }
  y += 64;

  // Month-by-Month Breakdown Table
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(23, 28, 38);
  doc.text(`Month-by-Month Totals (${year})`, left, y);
  y += 14;

  doc.setFillColor(233, 240, 248);
  doc.rect(left, y - 11, width, 18, 'F');
  doc.setFontSize(8.5);
  doc.setTextColor(40, 48, 60);
  doc.text('Month', left + 8, y);
  doc.text('Days', left + 120, y, { align: 'right' });
  doc.text('Daily Spend', left + 235, y, { align: 'right' });
  doc.text('Extra Spend', left + 365, y, { align: 'right' });
  doc.text('Grand Total', right - 8, y, { align: 'right' });
  y += 16;

  doc.setFont('helvetica', 'normal');
  for (let m = 0; m < 12; m++) {
    ensureSpace(16);
    if (m % 2 === 1) {
      doc.setFillColor(249, 250, 253);
      doc.rect(left, y - 11, width, 15, 'F');
    }
    const ym = `${year}-${String(m + 1).padStart(2, '0')}`;
    const mExps = yearExpenses.filter((e) => e.expenseDate.startsWith(ym));
    const reg = mExps.filter((e) => !e.isExtra).reduce((s, e) => s + e.amount, 0);
    const ext = mExps.filter((e) => e.isExtra).reduce((s, e) => s + e.amount, 0);
    const days = getDaysInMonth(year, m);

    doc.text(MONTH_NAMES[m], left + 8, y);
    doc.text(String(days), left + 120, y, { align: 'right' });
    doc.text(formatMoneyPdf(reg, currencySymbol), left + 235, y, { align: 'right' });
    doc.text(formatMoneyPdf(ext, currencySymbol), left + 365, y, { align: 'right' });
    doc.setFont('helvetica', 'bold');
    doc.text(formatMoneyPdf(reg + ext, currencySymbol), right - 8, y, { align: 'right' });
    doc.setFont('helvetica', 'normal');
    y += 15;
  }

  y += 10;
  // Category Breakdown
  const catMap = new Map<string, number>();
  for (const e of yearExpenses) {
    catMap.set(e.categoryName, (catMap.get(e.categoryName) || 0) + e.amount);
  }
  const cats = Array.from(catMap.entries()).sort((a, b) => b[1] - a[1]);
  const totalCatSpend = cats.reduce((s, c) => s + c[1], 0) || 1;
  if (cats.length > 0) {
    ensureSpace(44 + cats.length * 20);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.setTextColor(23, 28, 38);
    doc.text('Category Breakdown', left, y);
    y += 16;

    for (const [cat, amt] of cats) {
      ensureSpace(22);
      const pct = (amt / totalCatSpend) * 100;
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.5);
      doc.setTextColor(40, 48, 60);
      doc.text(cat, left + 4, y);
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(95, 108, 125);
      doc.text(`${pct.toFixed(1)}%  |  ${formatMoneyPdf(amt, currencySymbol)}`, right - 4, y, { align: 'right' });
      doc.setFillColor(236, 241, 248);
      doc.roundedRect(left + 4, y + 4, width - 8, 5, 2.5, 2.5, 'F');
      doc.setFillColor(53, 150, 118);
      doc.roundedRect(left + 4, y + 4, Math.max(4, ((width - 8) * Math.min(100, pct)) / 100), 5, 2.5, 2.5, 'F');
      y += 20;
    }
  }

  addPageFooters(doc, `Annual Statement ${year}`);
  doc.save(`LekkaChara_Statement_${year}.pdf`);
}

export function exportSplitReportPdf(
  group: SplitGroup,
  expenses: SplitExpense[],
  currencySymbol: CurrencySymbol = '₹'
) {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const groupExpenses = expenses
    .filter((e) => e.groupId === group.id)
    .sort((a, b) => a.expenseDate.localeCompare(b.expenseDate));
  const summary = computeGroupSummary(group, groupExpenses);

  let y = 44;
  const left = 44;
  const right = 550;
  const width = right - left;

  const ensureSpace = (needed: number) => {
    if (y + needed > 780) {
      doc.addPage();
      y = 48;
    }
  };

  doc.setFillColor(239, 234, 255);
  doc.roundedRect(left, y - 12, width, 62, 10, 10, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.setTextColor(23, 28, 38);
  doc.text(`LekkaChara — ${group.name} Split Report`, left + 16, y + 10);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(90, 102, 120);
  doc.text(
    `Type: ${group.groupType.toUpperCase()}  |  Total Spend: ${formatMoneyPdf(summary.totalGroupSpend, currencySymbol)}  |  Members: ${group.members.map((m) => m.name).join(', ')}`,
    left + 16,
    y + 30
  );
  y += 72;

  // Member Balances Table
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(23, 28, 38);
  doc.text('Member Balances', left, y);
  y += 14;
  doc.setFillColor(242, 245, 250);
  doc.rect(left, y - 11, width, 18, 'F');
  doc.setFontSize(9);
  doc.text('Member', left + 8, y);
  doc.text('Paid', left + 220, y, { align: 'right' });
  doc.text('Share Amount', left + 350, y, { align: 'right' });
  doc.text('Net Balance', right - 8, y, { align: 'right' });
  y += 16;
  doc.setFont('helvetica', 'normal');
  const nonSettlement = groupExpenses.filter((e) => !e.isSettlement);
  for (const m of group.members) {
    ensureSpace(16);
    const paid = nonSettlement
      .filter((e) => e.paidByMemberId === m.id)
      .reduce((s, e) => s + e.amount, 0);
    const owed = nonSettlement.reduce((s, e) => s + (e.splits[m.id] || 0), 0);
    const net = summary.memberBalances[m.id] ?? 0;
    doc.text(m.name, left + 8, y);
    doc.text(formatMoneyPdf(paid, currencySymbol), left + 220, y, { align: 'right' });
    doc.text(formatMoneyPdf(owed, currencySymbol), left + 350, y, { align: 'right' });
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(net >= 0 ? 45 : 204, net >= 0 ? 117 : 68, net >= 0 ? 92 : 92);
    doc.text(formatMoneyPdf(net, currencySymbol), right - 8, y, { align: 'right' });
    doc.setTextColor(40, 48, 60);
    doc.setFont('helvetica', 'normal');
    y += 15;
  }

  y += 10;
  ensureSpace(40);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(23, 28, 38);
  doc.text('Settlement Summary', left, y);
  y += 16;
  doc.setFontSize(10);
  doc.setFont('helvetica', 'normal');
  if (summary.settlements.length === 0) {
    doc.text(`All settled (${formatMoneyPdf(0, currencySymbol)} pending).`, left + 8, y);
    y += 16;
  } else {
    for (const s of summary.settlements) {
      ensureSpace(16);
      doc.text(`${s.fromName} needs to give ${s.toName}: ${formatMoneyPdf(s.amount, currencySymbol)}`, left + 8, y);
      y += 16;
    }
  }

  y += 10;
  ensureSpace(40);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text('Category Totals', left, y);
  y += 16;
  doc.setFontSize(10);
  const splitCatTotal = summary.categoryTotals.reduce((s, c) => s + c.total, 0) || 1;
  for (const c of summary.categoryTotals) {
    ensureSpace(22);
    const pct = (c.total / splitCatTotal) * 100;
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(40, 48, 60);
    doc.text(c.category, left + 8, y);
    doc.setFont('helvetica', 'normal');
    doc.text(`${pct.toFixed(1)}%  |  ${formatMoneyPdf(c.total, currencySymbol)}`, right - 8, y, { align: 'right' });
    doc.setFillColor(236, 241, 248);
    doc.roundedRect(left + 8, y + 4, width - 16, 4.5, 2, 2, 'F');
    doc.setFillColor(98, 72, 181);
    doc.roundedRect(left + 8, y + 4, Math.max(4, ((width - 16) * Math.min(100, pct)) / 100), 4.5, 2, 2, 'F');
    y += 19;
  }

  y += 12;
  ensureSpace(36);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(23, 28, 38);
  doc.text(`Shared Entries (${groupExpenses.length})`, left, y);
  y += 16;

  doc.setFontSize(9);
  groupExpenses.forEach((e, idx) => {
    if (y > 770) {
      doc.addPage();
      y = 48;
    }
    if (idx % 2 === 1) {
      doc.setFillColor(249, 250, 253);
      doc.rect(left, y - 10, width, 15, 'F');
    }
    const payer = group.members.find((m) => m.id === e.paidByMemberId)?.name ?? 'Member';
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(40, 48, 60);
    doc.text(
      `${formatDateDMY(e.expenseDate)}  ${e.categoryName.slice(0, 14)}  ${e.title.slice(0, 32)} (${payer})`,
      left + 6,
      y
    );
    doc.setFont('helvetica', 'bold');
    doc.text(formatMoneyPdf(e.amount, currencySymbol), right - 6, y, { align: 'right' });
    y += 15;
  });

  addPageFooters(doc, `Split Group: ${group.name}`);
  doc.save(`LekkaChara_Split_${group.name.replace(/\s+/g, '_')}.pdf`);
}

export function exportYearlyReportPdf(
  expenses: Expense[],
  year: number,
  ownerName = 'Personal',
  currencySymbol: CurrencySymbol = '₹'
) {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const left = 44;
  const right = 550;
  const width = right - left;
  let y = 44;

  const yearPrefix = `${year}-`;
  const yearExps = expenses.filter((e) => e.expenseDate.startsWith(yearPrefix));
  let yrRegular = 0;
  let yrExtra = 0;
  const catMap = new Map<string, number>();
  for (const e of yearExps) {
    if (e.isExtra) yrExtra += e.amount;
    else yrRegular += e.amount;
    catMap.set(e.categoryName, (catMap.get(e.categoryName) ?? 0) + e.amount);
  }
  const yrGrand = yrRegular + yrExtra;

  doc.setFillColor(230, 244, 238);
  doc.roundedRect(left, y - 12, width, 64, 10, 10, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.setTextColor(23, 28, 38);
  doc.text(`LekkaChara — ${year} Yearly Financial Report`, left + 16, y + 12);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(80, 95, 112);
  doc.text(
    `Year: ${year} (12 Months)  |  Account: ${ownerName}  |  Generated: ${new Date().toLocaleDateString('en-GB')}`,
    left + 16,
    y + 32
  );
  y += 72;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(23, 28, 38);
  doc.text('3 Key Annual Highlights (Daily, Extra & Grand Total)', left, y);
  y += 12;

  const cards: Array<{
    label: string;
    value: string;
    fill: [number, number, number];
    ink: [number, number, number];
  }> = [
    { label: 'YEAR DAILY', value: formatMoneyPdf(yrRegular, currencySymbol), fill: [230, 244, 238], ink: [37, 103, 80] },
    { label: 'YEAR EXTRA', value: formatMoneyPdf(yrExtra, currencySymbol), fill: [239, 234, 255], ink: [86, 61, 168] },
    { label: 'YEAR TOTAL', value: formatMoneyPdf(yrGrand, currencySymbol), fill: [232, 242, 255], ink: [37, 88, 158] },
  ];
  const cw = (width - 16) / 3;
  cards.forEach((c, i) => {
    const cx = left + i * (cw + 8);
    doc.setFillColor(...c.fill);
    doc.roundedRect(cx, y, cw, 56, 8, 8, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(...c.ink);
    doc.text(c.label, cx + 10, y + 18);
    doc.setFontSize(13.5);
    doc.text(c.value, cx + 10, y + 40);
  });
  y += 76;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(23, 28, 38);
  doc.text('Month-by-Month Breakdown', left, y);
  y += 16;

  doc.setFontSize(9.5);
  MONTH_NAMES.forEach((mName, mIdx) => {
    const ym = `${year}-${String(mIdx + 1).padStart(2, '0')}`;
    let d = 0;
    let x = 0;
    for (const e of yearExps) {
      if (!e.expenseDate.startsWith(ym)) continue;
      if (e.isExtra) x += e.amount;
      else d += e.amount;
    }
    if (mIdx % 2 === 1) {
      doc.setFillColor(248, 250, 253);
      doc.rect(left, y - 11, width, 16, 'F');
    }
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(23, 28, 38);
    doc.text(mName, left + 8, y);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(65, 76, 94);
    doc.text(
      `Daily: ${formatMoneyPdf(d, currencySymbol)}   |   Extra: ${formatMoneyPdf(x, currencySymbol)}   |   Total: ${formatMoneyPdf(d + x, currencySymbol)}`,
      right - 8,
      y,
      { align: 'right' }
    );
    y += 17;
  });

  y += 14;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(23, 28, 38);
  doc.text('Top Categories of the Year', left, y);
  y += 16;
  doc.setFontSize(9.5);
  const sortedCats = Array.from(catMap.entries()).sort((a, b) => b[1] - a[1]).slice(0, 10);
  for (const [cat, total] of sortedCats) {
    if (y > 770) {
      doc.addPage();
      y = 48;
    }
    const pct = yrGrand > 0 ? Math.round((total / yrGrand) * 100) : 0;
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(35, 44, 58);
    doc.text(cat, left + 8, y);
    doc.setFont('helvetica', 'normal');
    doc.text(`${pct}%  |  ${formatMoneyPdf(total, currencySymbol)}`, right - 8, y, { align: 'right' });
    y += 16;
  }

  addPageFooters(doc, `Yearly Report ${year}`);
  doc.save(`LekkaChara_Annual_${year}.pdf`);
}
