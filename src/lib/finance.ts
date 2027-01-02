import type {
  Expense,
  MonthlyBudget,
  SplitExpense,
  SplitGroup,
  SplitMember,
  SplitType,
} from '../types';
import { MONTH_NAMES } from './constants';

export function formatINR(
  amount: number,
  hide = false,
  decimals = 0,
  symbol = '₹'
): string {
  if (hide) return `${symbol} ••••`;
  const abs = Math.abs(amount);
  const formatted = abs.toLocaleString('en-IN', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
  return amount < 0 ? `-${symbol}${formatted}` : `${symbol}${formatted}`;
}

export function getDaysInMonth(year: number, monthIndex0: number): number {
  return new Date(year, monthIndex0 + 1, 0).getDate();
}

export function syncBudgetFromDaily(
  dailyTarget: number,
  year: number,
  monthIndex0: number
): number {
  const days = getDaysInMonth(year, monthIndex0);
  return Math.round(Math.max(0, dailyTarget) * days * 100) / 100;
}

export function syncDailyFromBudget(
  budgetAmount: number,
  year: number,
  monthIndex0: number
): number {
  const days = getDaysInMonth(year, monthIndex0);
  return days > 0 ? Math.round((Math.max(0, budgetAmount) / days) * 100) / 100 : 0;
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

export function formatDateDMY(isoDate: string): string {
  if (!isoDate) return '';
  const m = isoDate.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return isoDate;
  return `${m[3]}/${m[2]}/${m[1]}`;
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
  targetDaily: number;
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
  todayDailyAllowance: number;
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
  const todaySpent = monthExpenses
    .filter((e) => e.expenseDate === todayISO && (budgetConfig.includeExtra || !e.isExtra))
    .reduce((sum, e) => sum + e.amount, 0);

  // Start-of-day per-day allowance; spending today reduces today's remaining Max Allowed 1-to-1
  const todayDailyAllowance =
    daysRemaining > 0 ? Math.max(0, amountLeft + todaySpent) / daysRemaining : 0;
  const maxAllowedPerDay =
    daysRemaining > 0 ? Math.max(0, todayDailyAllowance - todaySpent) : 0;
  const initialDailyTarget =
    budgetConfig.targetDaily ??
    (daysInMonth > 0 ? budgetConfig.budgetAmount / daysInMonth : 0);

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
    targetDaily: initialDailyTarget,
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
    todayDailyAllowance,
    initialDailyTarget,
    todaySpent,
    streakDays,
    progressPct,
  };
}

export function computeWeeklyBreakdown(
  expenses: Expense[],
  yearMonth: string,
  includeExtra = false
): { label: string; range: string; total: number; count: number }[] {
  const { year, monthIndex0 } = parseYearMonth(yearMonth);
  const daysInMonth = getDaysInMonth(year, monthIndex0);
  const weeks = [
    { label: 'Week 1', start: 1, end: 7 },
    { label: 'Week 2', start: 8, end: 14 },
    { label: 'Week 3', start: 15, end: 21 },
    { label: 'Week 4', start: 22, end: 28 },
    ...(daysInMonth > 28 ? [{ label: 'Week 5', start: 29, end: daysInMonth }] : []),
  ];

  const monthExpenses = expenses.filter(
    (e) => e.expenseDate.startsWith(yearMonth) && (includeExtra || !e.isExtra)
  );

  return weeks.map((w) => {
    const items = monthExpenses.filter((e) => {
      const d = Number(e.expenseDate.slice(8, 10));
      return d >= w.start && d <= w.end;
    });
    return {
      label: w.label,
      range: `Day ${w.start}–${w.end}`,
      total: Math.round(items.reduce((s, e) => s + e.amount, 0) * 100) / 100,
      count: items.length,
    };
  });
}

export function calculateSplitShares(
  members: SplitMember[],
  includedMemberIds: string[],
  paidByMemberId: string,
  splitType: SplitType,
  totalAmount: number,
  customValues: Record<string, string | number> = {}
): { splits: Record<string, number>; error: string | null } {
  const splits: Record<string, number> = {};
  for (const m of members) {
    splits[m.id] = 0;
  }

  const includedSet = new Set(includedMemberIds);
  const participants = members.filter((m) => includedSet.has(m.id));
  if (participants.length === 0) {
    return { splits, error: 'Tick at least 1 member to include in this split.' };
  }

  if (splitType === 'equal') {
    const share = Math.round((totalAmount / participants.length) * 100) / 100;
    participants.forEach((m, idx) => {
      splits[m.id] =
        idx === 0
          ? Math.round((totalAmount - share * (participants.length - 1)) * 100) / 100
          : share;
    });
    return { splits, error: null };
  }

  if (splitType === 'full_other') {
    const others = participants.filter((m) => m.id !== paidByMemberId);
    if (others.length === 0) {
      return {
        splits,
        error: 'Tick at least 1 other member besides the payer for a 100% split.',
      };
    }
    const share = Math.round((totalAmount / others.length) * 100) / 100;
    others.forEach((m, idx) => {
      splits[m.id] =
        idx === 0
          ? Math.round((totalAmount - share * (others.length - 1)) * 100) / 100
          : share;
    });
    return { splits, error: null };
  }

  if (splitType === 'percent') {
    let pctSum = 0;
    for (const m of participants) {
      const pct = Number(customValues[m.id] ?? 0);
      pctSum += pct;
      splits[m.id] = Math.round(((totalAmount * pct) / 100) * 100) / 100;
    }
    if (Math.abs(pctSum - 100) > 0.5) {
      return { splits, error: `Percentages add up to ${pctSum}% (must equal 100%).` };
    }
    return { splits, error: null };
  }

  let exactSum = 0;
  for (const m of participants) {
    const val = Number(customValues[m.id] ?? 0);
    exactSum += val;
    splits[m.id] = Math.round(val * 100) / 100;
  }
  if (Math.abs(exactSum - totalAmount) > 0.5) {
    return {
      splits,
      error: `Exact shares add up to ₹${exactSum.toFixed(2)} (must equal ₹${totalAmount.toFixed(2)}).`,
    };
  }
  return { splits, error: null };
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

export function buildWhatsAppSplitSummary(
  group: SplitGroup,
  expenses: SplitExpense[],
  currencySymbol = '₹'
): string {
  const groupExpenses = expenses.filter((e) => e.groupId === group.id);
  const nonSettlement = groupExpenses.filter((e) => !e.isSettlement);
  const summary = computeGroupSummary(group, groupExpenses);
  const fmt = (n: number) =>
    `${currencySymbol}${n.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
  const kindLabel =
    group.groupType === 'person' ? '1-on-1 Split' : group.groupType === 'trip' ? 'Trip' : 'Group';

  const lines: string[] = [];
  lines.push(`${group.avatarEmoji} *${group.name} — ${kindLabel} Summary*`);
  lines.push(`🧾 Bills: ${nonSettlement.length}  |  💰 Total Spent: ${fmt(summary.totalGroupSpend)}`);
  if (group.budgetLimit && group.budgetLimit > 0) {
    lines.push(`🎯 Budget Limit: ${fmt(group.budgetLimit)}`);
  }

  lines.push('');
  lines.push('*Member Standing:*');
  for (const m of group.members) {
    const paid = nonSettlement
      .filter((e) => e.paidByMemberId === m.id)
      .reduce((s, e) => s + e.amount, 0);
    const share = nonSettlement.reduce((s, e) => s + (e.splits[m.id] || 0), 0);
    const net = Math.round((summary.memberBalances[m.id] ?? 0) * 100) / 100;
    const status =
      net > 0.01
        ? `will get ${fmt(net)}`
        : net < -0.01
        ? `needs to give ${fmt(Math.abs(net))}`
        : 'Settled';
    lines.push(`• *${m.name}*: Paid ${fmt(paid)} | Share ${fmt(share)} → ${status}`);
  }

  if (summary.categoryTotals.length > 0) {
    const total = summary.totalGroupSpend || 1;
    lines.push('');
    lines.push('*By Category:*');
    for (const c of summary.categoryTotals) {
      const pct = Math.round((c.total / total) * 100);
      lines.push(`• ${c.category}: ${fmt(c.total)} (${pct}%)`);
    }
  }

  lines.push('');
  if (summary.settlements.length === 0) {
    lines.push(`✅ All settled! Pending amount is ${currencySymbol}0.`);
  } else {
    lines.push('*Pending Settlements (To Clear):*');
    for (const s of summary.settlements) {
      lines.push(`→ *${s.fromName}* needs to give *${s.toName}* ${fmt(s.amount)}`);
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

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function hexToBytes(hex: string): Uint8Array {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

export async function hashPinPBKDF2(pin: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(pin),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const bits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: salt.buffer as ArrayBuffer,
      iterations: 100000,
      hash: 'SHA-256',
    },
    keyMaterial,
    256
  );
  return `pbkdf2$${bytesToHex(salt)}$${bytesToHex(new Uint8Array(bits))}`;
}

export async function verifyPinHash(pin: string, storedHash: string): Promise<boolean> {
  if (!storedHash) return false;
  if (storedHash.startsWith('pbkdf2$')) {
    const parts = storedHash.split('$');
    if (parts.length !== 3 || !parts[1] || !parts[2]) return false;
    const salt = hexToBytes(parts[1]);
    const keyMaterial = await crypto.subtle.importKey(
      'raw',
      new TextEncoder().encode(pin),
      'PBKDF2',
      false,
      ['deriveBits']
    );
    const bits = await crypto.subtle.deriveBits(
      {
        name: 'PBKDF2',
        salt: salt.buffer as ArrayBuffer,
        iterations: 100000,
        hash: 'SHA-256',
      },
      keyMaterial,
      256
    );
    const candidate = bytesToHex(new Uint8Array(bits));
    if (candidate.length !== parts[2].length) return false;
    let diff = 0;
    for (let i = 0; i < candidate.length; i++) {
      diff |= candidate.charCodeAt(i) ^ parts[2].charCodeAt(i);
    }
    return diff === 0;
  }
  const legacy = await sha256Hex(pin);
  return legacy === storedHash;
}
