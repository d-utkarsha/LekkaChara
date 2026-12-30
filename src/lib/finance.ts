import type {
  Expense,
  MonthlyBudget,
  SplitExpense,
  SplitGroup,
} from '../types';
import { MONTH_NAMES } from './constants';

export function formatINR(amount: number, hide = false, decimals = 0): string {
  if (hide) return '₹ ••••';
  const abs = Math.abs(amount);
  const formatted = abs.toLocaleString('en-IN', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
  return amount < 0 ? `-₹${formatted}` : `₹${formatted}`;
}

export function getDaysInMonth(year: number, monthIndex0: number): number {
  return new Date(year, monthIndex0 + 1, 0).getDate();
}

export function isValidISODate(dateStr: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return false;
  const [y, m, d] = dateStr.split('-').map(Number);
  if (m < 1 || m > 12 || d < 1) return false;
  return d <= getDaysInMonth(y, m - 1);
}

export function clampDayToMonth(year: number, monthIndex0: number, day: number): number {
  const maxDay = getDaysInMonth(year, monthIndex0);
  return Math.min(maxDay, Math.max(1, day));
}

export function toYearMonth(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

export function toISODate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function parseYearMonth(ym: string): { year: number; monthIndex0: number; label: string } {
  const [yStr, mStr] = ym.split('-');
  const year = Number(yStr) || new Date().getFullYear();
  const monthIndex0 = Math.max(0, Math.min(11, (Number(mStr) || 1) - 1));
  return {
    year,
    monthIndex0,
    label: `${MONTH_NAMES[monthIndex0]} ${year}`,
  };
}

export interface MonthBudgetStats {
  yearMonth: string;
  budgetAmount: number;
  includeExtra: boolean;
  regularSpent: number;
  extraSpent: number;
  grandSpent: number;
  trackedSpent: number;
  amountLeft: number;
  daysInMonth: number;
  daysElapsed: number;
  daysRemaining: number;
  dailyAverage: number;
  maxAllowedPerDay: number;
  initialDailyTarget: number;
  todaySpent: number;
  streakDays: number;
  progressPct: number;
}

export function computeMonthBudgetStats(
  expenses: Expense[],
  yearMonth: string,
  budgetConfig: MonthlyBudget,
  now = new Date()
): MonthBudgetStats {
  const { year, monthIndex0 } = parseYearMonth(yearMonth);
  const daysInMonth = getDaysInMonth(year, monthIndex0);
  const currentYM = toYearMonth(now);
  const todayISO = toISODate(now);

  const monthExpenses = expenses.filter((e) => e.expenseDate.startsWith(yearMonth));
  const regularSpent = monthExpenses
    .filter((e) => !e.isExtra)
    .reduce((sum, e) => sum + e.amount, 0);
  const extraSpent = monthExpenses
    .filter((e) => e.isExtra)
    .reduce((sum, e) => sum + e.amount, 0);
  const grandSpent = regularSpent + extraSpent;
  const trackedSpent = budgetConfig.includeExtra ? grandSpent : regularSpent;

  let daysElapsed = daysInMonth;
  if (yearMonth === currentYM) {
    daysElapsed = now.getDate();
  } else if (yearMonth > currentYM) {
    daysElapsed = 0;
  }

  const daysRemaining =
    yearMonth === currentYM
      ? Math.max(1, daysInMonth - now.getDate() + 1)
      : yearMonth > currentYM
      ? daysInMonth
      : 0;

  const amountLeft = budgetConfig.budgetAmount - trackedSpent;
  const dailyAverage = daysElapsed > 0 ? trackedSpent / daysElapsed : 0;
  const maxAllowedPerDay =
    daysRemaining > 0 ? Math.max(0, amountLeft) / daysRemaining : 0;
  const initialDailyTarget = daysInMonth > 0 ? budgetConfig.budgetAmount / daysInMonth : 0;

  const todaySpent = monthExpenses
    .filter((e) => e.expenseDate === todayISO && (budgetConfig.includeExtra || !e.isExtra))
    .reduce((sum, e) => sum + e.amount, 0);

  const byDay = new Map<number, number>();
  for (const e of monthExpenses) {
    if (!budgetConfig.includeExtra && e.isExtra) continue;
    const day = Number(e.expenseDate.slice(8, 10));
    byDay.set(day, (byDay.get(day) || 0) + e.amount);
  }
  let streakDays = 0;
  for (let d = daysElapsed; d >= 1; d--) {
    const spent = byDay.get(d) || 0;
    if (spent <= initialDailyTarget + 0.01) {
      streakDays += 1;
    } else {
      break;
    }
  }

  const progressPct =
    budgetConfig.budgetAmount > 0
      ? Math.min(100, (trackedSpent / budgetConfig.budgetAmount) * 100)
      : 0;

  return {
    yearMonth,
    budgetAmount: budgetConfig.budgetAmount,
    includeExtra: budgetConfig.includeExtra,
    regularSpent,
    extraSpent,
    grandSpent,
    trackedSpent,
    amountLeft,
    daysInMonth,
    daysElapsed,
    daysRemaining,
    dailyAverage,
    maxAllowedPerDay,
    initialDailyTarget,
    todaySpent,
    streakDays,
    progressPct,
  };
}

export interface GroupSummary {
  memberBalances: Record<string, number>;
  selfNet: number;
  categoryTotals: { category: string; total: number; selfPaid: number; othersPaid: number }[];
  settlements: { fromId: string; fromName: string; toId: string; toName: string; amount: number }[];
  totalGroupSpend: number;
}

export function computeGroupSummary(group: SplitGroup, expenses: SplitExpense[]): GroupSummary {
  const balances: Record<string, number> = {};
  for (const m of group.members) {
    balances[m.id] = 0;
  }

  const catMap = new Map<string, { total: number; selfPaid: number; othersPaid: number }>();
  const selfMember = group.members.find((m) => m.isSelf) || group.members[0];
  let totalGroupSpend = 0;

  for (const exp of expenses) {
    if (exp.groupId !== group.id) continue;

    balances[exp.paidByMemberId] = (balances[exp.paidByMemberId] || 0) + exp.amount;

    for (const [mId, share] of Object.entries(exp.splits)) {
      balances[mId] = (balances[mId] || 0) - share;
    }

    if (!exp.isSettlement) {
      totalGroupSpend += exp.amount;
      const entry = catMap.get(exp.categoryName) || { total: 0, selfPaid: 0, othersPaid: 0 };
      entry.total += exp.amount;
      if (selfMember && exp.paidByMemberId === selfMember.id) {
        entry.selfPaid += exp.amount;
      } else {
        entry.othersPaid += exp.amount;
      }
      catMap.set(exp.categoryName, entry);
    }
  }

  const creditors: { id: string; amt: number }[] = [];
  const debtors: { id: string; amt: number }[] = [];
  const memberName = (id: string) => group.members.find((m) => m.id === id)?.name || id;

  for (const [id, bal] of Object.entries(balances)) {
    const rounded = Math.round(bal * 100) / 100;
    if (rounded > 0.01) creditors.push({ id, amt: rounded });
    else if (rounded < -0.01) debtors.push({ id, amt: -rounded });
  }

  creditors.sort((a, b) => b.amt - a.amt);
  debtors.sort((a, b) => b.amt - a.amt);

  const settlements: GroupSummary['settlements'] = [];
  let i = 0;
  let j = 0;
  while (i < debtors.length && j < creditors.length) {
    const pay = Math.min(debtors[i].amt, creditors[j].amt);
    if (pay > 0.01) {
      settlements.push({
        fromId: debtors[i].id,
        fromName: memberName(debtors[i].id),
        toId: creditors[j].id,
        toName: memberName(creditors[j].id),
        amount: Math.round(pay * 100) / 100,
      });
    }
    debtors[i].amt -= pay;
    creditors[j].amt -= pay;
    if (debtors[i].amt < 0.01) i++;
    if (creditors[j].amt < 0.01) j++;
  }

  const categoryTotals = Array.from(catMap.entries())
    .map(([category, v]) => ({ category, ...v }))
    .sort((a, b) => b.total - a.total);

  return {
    memberBalances: balances,
    selfNet: selfMember ? Math.round((balances[selfMember.id] || 0) * 100) / 100 : 0,
    categoryTotals,
    settlements,
    totalGroupSpend,
  };
}

export function buildWhatsAppSplitSummary(group: SplitGroup, expenses: SplitExpense[]): string {
  const summary = computeGroupSummary(group, expenses);
  const lines: string[] = [];
  lines.push(`${group.avatarEmoji} *${group.name} — Split Summary*`);
  lines.push(`Total Shared Spend: ₹${summary.totalGroupSpend.toLocaleString('en-IN')}`);

  if (summary.categoryTotals.length > 0) {
    lines.push('');
    lines.push('*By Category:*');
    for (const c of summary.categoryTotals) {
      lines.push(`• ${c.category}: ₹${c.total.toLocaleString('en-IN')}`);
    }
  }

  lines.push('');
  if (summary.settlements.length === 0) {
    lines.push('✅ All settled up! Balance is ₹0.');
  } else {
    lines.push('*Net Balance:*');
    for (const s of summary.settlements) {
      lines.push(`→ ${s.fromName} owes ${s.toName} ₹${s.amount.toLocaleString('en-IN')}`);
    }
  }
  return lines.join('\n');
}

export async function sha256Hex(text: string): Promise<string> {
  const data = new TextEncoder().encode(text);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}
