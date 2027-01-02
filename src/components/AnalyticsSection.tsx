import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowUpRight, FileSpreadsheet } from 'lucide-react';
import { MONTH_NAMES, PASTEL_STYLES } from '../lib/constants';
import { formatINR, getDaysInMonth, parseYearMonth } from '../lib/finance';
import { playPopTick } from '../lib/sound';
import type { AppSettings, Category, Expense, MonthlyBudget } from '../types';
import { ExportBar } from './ExportBar';
import { MonthYearPicker } from './MonthYearPicker';

interface AnalyticsSectionProps {
  expenses: Expense[];
  categories: Category[];
  selectedYM: string;
  onChangeYM: (ym: string) => void;
  budgetConfig: MonthlyBudget;
  settings: AppSettings;
  onInspectCategory?: (categoryName: string) => void;
  onInspectMonth?: (ym: string) => void;
}

export function AnalyticsSection({
  expenses,
  categories,
  selectedYM,
  onChangeYM,
  budgetConfig,
  settings,
  onInspectCategory,
  onInspectMonth,
}: AnalyticsSectionProps) {
  const { year: activeYear, monthIndex0, label } = parseYearMonth(selectedYM);

  const decimals = settings.showDecimals ? 2 : 0;
  const hideAmounts = settings.hideAmounts;
  const curSymbol = settings.currencySymbol ?? '₹';

  const yearExpenses = expenses.filter((e) => e.expenseDate.startsWith(String(activeYear)));

  const monthlyTotals = MONTH_NAMES.map((name, idx) => {
    const ym = `${activeYear}-${String(idx + 1).padStart(2, '0')}`;
    const mExp = yearExpenses.filter((e) => e.expenseDate.startsWith(ym));
    const daily = mExp.filter((e) => !e.isExtra).reduce((s, e) => s + e.amount, 0);
    const extra = mExp.filter((e) => e.isExtra).reduce((s, e) => s + e.amount, 0);
    return {
      ym,
      month: name.slice(0, 3),
      fullName: name,
      daily: Math.round(daily * 100) / 100,
      extra: Math.round(extra * 100) / 100,
      total: Math.round((daily + extra) * 100) / 100,
    };
  });

  const totalYear = monthlyTotals.reduce((s, m) => s + m.total, 0);
  const nonZeroMonths = monthlyTotals.filter((m) => m.total > 0);
  const avgActiveMonth = nonZeroMonths.length > 0 ? totalYear / nonZeroMonths.length : 0;

  let highest = monthlyTotals[0];
  let lowest = nonZeroMonths[0] ?? monthlyTotals[0];
  for (const m of monthlyTotals) {
    if (m.total > highest.total) highest = m;
    if (m.total > 0 && m.total < lowest.total) lowest = m;
  }
  const yearSummary = { monthlyTotals, totalYear, avgActiveMonth, highest, lowest };

  const selectedMonthDailyData = (() => {
    const days = getDaysInMonth(activeYear, monthIndex0);
    const byDay = new Map<number, number>();
    for (const e of yearExpenses) {
      if (!e.expenseDate.startsWith(selectedYM)) continue;
      if (e.isExtra && !budgetConfig.includeExtra) continue;
      const d = Number(e.expenseDate.slice(8, 10));
      byDay.set(d, (byDay.get(d) || 0) + e.amount);
    }
    return Array.from({ length: days }, (_, i) => ({
      day: i + 1,
      amount: Math.round((byDay.get(i + 1) || 0) * 100) / 100,
    }));
  })();

  const dailyTarget = Math.round(
    (budgetConfig.targetDaily ??
      budgetConfig.budgetAmount / Math.max(1, getDaysInMonth(activeYear, monthIndex0))) *
      100
  ) / 100;

  const categoryData = (() => {
    const monthSlice = yearExpenses.filter((e) => e.expenseDate.startsWith(selectedYM));
    const source = monthSlice.length > 0 ? monthSlice : yearExpenses;
    const map = new Map<string, number>();
    for (const e of source) {
      map.set(e.categoryName, (map.get(e.categoryName) || 0) + e.amount);
    }
    const total = Array.from(map.values()).reduce((s, v) => s + v, 0) || 1;
    return Array.from(map.entries())
      .map(([name, value]) => {
        const cat = categories.find((c) => c.name === name);
        const style = PASTEL_STYLES[cat?.color ?? 'slate'] ?? PASTEL_STYLES.slate;
        return {
          name,
          icon: cat?.icon ?? '💳',
          value: Math.round(value * 100) / 100,
          pct: Math.round((value / total) * 100),
          color: style.hex,
        };
      })
      .sort((a, b) => b.value - a.value);
  })();

  const monthDelta = (() => {
    const prevYear = monthIndex0 === 0 ? activeYear - 1 : activeYear;
    const prevM0 = monthIndex0 === 0 ? 11 : monthIndex0 - 1;
    const prevYM = `${prevYear}-${String(prevM0 + 1).padStart(2, '0')}`;
    const prevLabel = MONTH_NAMES[prevM0]?.slice(0, 3) ?? '';
    const currTotal = expenses
      .filter((e) => e.expenseDate.startsWith(selectedYM))
      .reduce((s, e) => s + e.amount, 0);
    const prevTotal = expenses
      .filter((e) => e.expenseDate.startsWith(prevYM))
      .reduce((s, e) => s + e.amount, 0);
    const diff = Math.round((currTotal - prevTotal) * 100) / 100;
    const pct = prevTotal > 0 ? Math.round((diff / prevTotal) * 100) : null;
    return { prevLabel, currTotal, prevTotal, diff, pct };
  })();

  return (
    <div className="space-y-4">
      {/* Top Year & Month Picker + Summary */}
      <div className="rounded-3xl pastel-hero-light p-5 sm:p-6 shadow-xs border border-black/[0.06] dark:border-white/[0.08]">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <div>
            <p className="type-eyebrow text-[#6248B5] dark:text-[#C5B6FF]">Analytics & Year Archive</p>
            <h2 className="type-hero text-2xl sm:text-3xl font-bold text-[#141923] dark:text-white mt-0.5">
              {activeYear} Overview
            </h2>
          </div>

          <MonthYearPicker value={selectedYM} onChange={onChangeYM} expenses={expenses} />
        </div>

        {/* Month vs Previous Month Delta Pill */}
        {monthDelta.prevTotal > 0 && (
          <div className="mb-4">
            <span
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold ${
                monthDelta.diff <= 0
                  ? 'bg-[#E6F4EE] text-[#256750] dark:bg-[#1E332B] dark:text-[#84D1B5]'
                  : 'bg-[#FFEAF1] text-[#A8385E] dark:bg-[#3B222C] dark:text-[#FF9EBF]'
              }`}
            >
              <span>
                {label.split(' ')[0]} vs {monthDelta.prevLabel}:
              </span>
              <span className="font-num font-bold">
                {monthDelta.diff > 0 ? '+' : ''}
                {formatINR(monthDelta.diff, hideAmounts, 0, curSymbol)}
                {monthDelta.pct !== null ? ` (${monthDelta.pct > 0 ? '+' : ''}${monthDelta.pct}%)` : ''}
              </span>
            </span>
          </div>
        )}

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3">
          <div className="rounded-2xl bg-[#E8F2FF]/85 dark:bg-[#1A263A] p-3.5 flex flex-col justify-between min-w-0">
            <span className="font-label text-[11px] sm:text-xs font-bold text-[#25589E] dark:text-[#8FC0FF] block">
              Year Total
            </span>
            <p className="font-num text-[clamp(1rem,3.6vw,1.2rem)] font-bold tabular-nums leading-none whitespace-nowrap text-[#141923] dark:text-white mt-2">
              {formatINR(yearSummary.totalYear, hideAmounts, decimals, curSymbol)}
            </p>
          </div>
          <div className="rounded-2xl bg-[#EFEAFF]/85 dark:bg-[#241E38] p-3.5 flex flex-col justify-between min-w-0">
            <span className="font-label text-[11px] sm:text-xs font-bold text-[#563DA8] dark:text-[#C5B6FF] block">
              Active Mo Avg
            </span>
            <p className="font-num text-[clamp(1rem,3.6vw,1.2rem)] font-bold tabular-nums leading-none whitespace-nowrap text-[#141923] dark:text-white mt-2">
              {formatINR(yearSummary.avgActiveMonth, hideAmounts, decimals, curSymbol)}
            </p>
          </div>
          <div className="rounded-2xl bg-[#FFEAF1]/85 dark:bg-[#3B222C]/75 p-3.5 flex flex-col justify-between min-w-0">
            <span className="font-label text-[11px] sm:text-xs font-bold text-[#A8385E] dark:text-[#FF9EBF] block">
              Highest ({yearSummary.totalYear > 0 ? yearSummary.highest.fullName.slice(0, 3) : '—'})
            </span>
            <p className="font-num text-[clamp(1rem,3.6vw,1.2rem)] font-bold tabular-nums leading-none whitespace-nowrap text-[#141923] dark:text-white mt-2">
              {formatINR(yearSummary.highest.total, hideAmounts, decimals, curSymbol)}
            </p>
          </div>
          <div className="rounded-2xl bg-[#E6F4EE]/85 dark:bg-[#1E332B]/75 p-3.5 flex flex-col justify-between min-w-0">
            <span className="font-label text-[11px] sm:text-xs font-bold text-[#256750] dark:text-[#84D1B5] block">
              Lowest ({yearSummary.totalYear > 0 ? yearSummary.lowest.fullName.slice(0, 3) : '—'})
            </span>
            <p className="font-num text-[clamp(1rem,3.6vw,1.2rem)] font-bold tabular-nums leading-none whitespace-nowrap text-[#141923] dark:text-white mt-2">
              {formatINR(yearSummary.lowest.total, hideAmounts, decimals, curSymbol)}
            </p>
          </div>
        </div>
      </div>

      {/* Export Hub */}
      <div
        data-tour="analytics-export"
        className="rounded-3xl bg-white dark:bg-[#161B26] p-5 shadow-xs border border-black/5 dark:border-white/5 space-y-3"
      >
        <div className="flex items-center gap-2">
          <FileSpreadsheet className="w-4 h-4 text-[#5EA38C]" />
          <h2 className="font-heading text-sm font-bold text-[#141923] dark:text-white">
            Export PDF, Excel &amp; Google Sheets
          </h2>
        </div>

        <ExportBar
          expenses={expenses}
          yearMonth={selectedYM}
          budgetConfig={budgetConfig}
          ownerName={settings.displayName}
          currencySymbol={curSymbol}
          soundEnabled={settings.soundEffects}
        />
      </div>

      {/* Chart 1: Daily Spend Trend */}
      <div className="rounded-3xl bg-white dark:bg-[#161B26] p-5 shadow-xs border border-black/5 dark:border-white/5">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <h2 className="font-heading text-sm font-bold text-[#141923] dark:text-white">
            Daily Trend — {label} ({selectedMonthDailyData.length} days)
          </h2>
          <span className="text-xs text-[#647084] dark:text-[#9AA5B8]">
            Dashed line: {formatINR(dailyTarget, hideAmounts, 0, curSymbol)}/day target
          </span>
        </div>
        <div className="h-56 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={selectedMonthDailyData}>
              <defs>
                <linearGradient id="sageGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#5EA38C" stopOpacity={0.35} />
                  <stop offset="95%" stopColor="#5EA38C" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.12} />
              <XAxis dataKey="day" tick={{ fontSize: 10 }} />
              <YAxis tick={{ fontSize: 10 }} width={42} />
              <Tooltip
                formatter={(val) => [`${curSymbol}${Number(val).toLocaleString('en-IN')}`, 'Spent']}
                labelFormatter={(d) => `Day ${d}`}
              />
              <ReferenceLine y={dailyTarget} stroke="#E5A93C" strokeDasharray="4 4" />
              <Area
                type="monotone"
                dataKey="amount"
                stroke="#5EA38C"
                strokeWidth={2.5}
                fill="url(#sageGrad)"
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Chart 2: Monthly Comparison */}
      <div className="rounded-3xl bg-white dark:bg-[#161B26] p-5 shadow-xs border border-black/5 dark:border-white/5">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div>
            <h2 className="font-heading text-sm font-bold text-[#141923] dark:text-white">
              Monthly Comparison ({activeYear}: Daily + Extra)
            </h2>
            {onInspectMonth && (
              <p className="text-[11px] text-[#586377] dark:text-[#A6B1C4]">
                Tap any month bar to open its ledger
              </p>
            )}
          </div>
          <div className="flex items-center gap-3 text-xs text-[#586377] dark:text-[#A6B1C4]">
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-[#6E9FE0]" /> Daily
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-[#9B89D9]" /> Extra
            </span>
          </div>
        </div>
        <div className="h-60 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={yearSummary.monthlyTotals}
              onClick={(state) => {
                if (!onInspectMonth || !state || state.activeTooltipIndex == null) return;
                const idx = Number(state.activeTooltipIndex);
                if (!Number.isFinite(idx) || idx < 0 || idx > 11) return;
                playPopTick(settings.soundEffects);
                onInspectMonth(`${activeYear}-${String(idx + 1).padStart(2, '0')}`);
              }}
            >
              <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.12} />
              <XAxis dataKey="month" tick={{ fontSize: 10 }} />
              <YAxis tick={{ fontSize: 10 }} width={46} />
              <Tooltip formatter={(val) => `${curSymbol}${Number(val).toLocaleString('en-IN')}`} />
              <Bar dataKey="daily" stackId="a" name="Daily" fill="#6E9FE0" radius={[0, 0, 6, 6]} cursor={onInspectMonth ? 'pointer' : undefined} />
              <Bar dataKey="extra" stackId="a" name="Extra" fill="#9B89D9" radius={[6, 6, 0, 0]} cursor={onInspectMonth ? 'pointer' : undefined} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Chart 3: Category Breakdown */}
      <div className="rounded-3xl bg-white dark:bg-[#161B26] p-5 shadow-xs border border-black/5 dark:border-white/5">
        <div className="flex items-center justify-between gap-2 mb-3">
          <h2 className="font-heading text-sm font-bold text-[#141923] dark:text-white">
            Category Breakdown ({label})
          </h2>
          {onInspectCategory && categoryData.length > 0 && (
            <span className="text-[11px] text-[#586377] dark:text-[#A6B1C4]">
              Tap category to filter
            </span>
          )}
        </div>
        {categoryData.length === 0 ? (
          <p className="text-xs text-[#647084] py-12 text-center">No categorised expenses yet.</p>
        ) : (
          <div className="flex flex-col sm:flex-row items-center gap-5">
            <div className="w-44 h-44 shrink-0">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={categoryData}
                    dataKey="value"
                    nameKey="name"
                    innerRadius={42}
                    outerRadius={70}
                    paddingAngle={3}
                  >
                    {categoryData.map((entry) => (
                      <Cell
                        key={entry.name}
                        fill={entry.color}
                        cursor={onInspectCategory ? 'pointer' : undefined}
                        onClick={() => {
                          if (!onInspectCategory) return;
                          playPopTick(settings.soundEffects);
                          onInspectCategory(entry.name);
                        }}
                      />
                    ))}
                  </Pie>
                  <Tooltip formatter={(val) => `${curSymbol}${Number(val).toLocaleString('en-IN')}`} />
                </PieChart>
              </ResponsiveContainer>
            </div>
            <div className="flex-1 w-full space-y-1.5">
              {categoryData.slice(0, 6).map((c) => (
                <button
                  key={c.name}
                  type="button"
                  onClick={() => {
                    if (!onInspectCategory) return;
                    playPopTick(settings.soundEffects);
                    onInspectCategory(c.name);
                  }}
                  className={`w-full text-left space-y-1 rounded-xl px-2 py-1.5 transition ${
                    onInspectCategory
                      ? 'hover:bg-[#F5F7FC] dark:hover:bg-[#1F2636] cursor-pointer tactile-press'
                      : 'cursor-default'
                  }`}
                >
                  <div className="flex justify-between items-center text-xs gap-2">
                    <span className="font-medium text-[#171C26] dark:text-white flex items-center gap-1">
                      <span>{c.icon}</span>
                      <span>{c.name}</span>
                      {onInspectCategory && <ArrowUpRight className="w-3 h-3 opacity-50" />}
                    </span>
                    <span className="font-num tabular-nums text-[#647084] dark:text-[#9AA5B8] whitespace-nowrap">
                      {formatINR(c.value, hideAmounts, decimals, curSymbol)} ({c.pct}%)
                    </span>
                  </div>
                  <div className="h-1.5 rounded-full bg-[#F0F2F7] dark:bg-[#1F2636] overflow-hidden">
                    <div
                      className="h-full rounded-full"
                      style={{ width: `${c.pct}%`, backgroundColor: c.color }}
                    />
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
