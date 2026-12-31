import { useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { FileSpreadsheet, Upload } from 'lucide-react';
import { MONTH_NAMES, PASTEL_STYLES } from '../lib/constants';
import { formatINR, getDaysInMonth, parseYearMonth } from '../lib/finance';
import { importWorkbookOrCsv } from '../lib/parsers';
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
  onBulkImport: (items: Omit<Expense, 'id' | 'createdAt'>[]) => Promise<number>;
}

export function AnalyticsSection({
  expenses,
  categories,
  selectedYM,
  onChangeYM,
  budgetConfig,
  settings,
  onBulkImport,
}: AnalyticsSectionProps) {
  const { year: activeYear, monthIndex0, label } = parseYearMonth(selectedYM);
  const [importStatus, setImportStatus] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);

  const decimals = settings.showDecimals ? 2 : 0;
  const hideAmounts = settings.hideAmounts;
  const curSymbol = settings.currencySymbol ?? '₹';

  const availableYears = useMemo(() => {
    const set = new Set<number>([2026, 2027, activeYear]);
    for (const e of expenses) {
      const y = Number(e.expenseDate.slice(0, 4));
      if (y) set.add(y);
    }
    return Array.from(set).sort((a, b) => b - a);
  }, [expenses, activeYear]);

  const yearExpenses = useMemo(
    () => expenses.filter((e) => e.expenseDate.startsWith(String(activeYear))),
    [expenses, activeYear]
  );

  const yearSummary = useMemo(() => {
    const monthlyTotals = MONTH_NAMES.map((name, idx) => {
      const ym = `${activeYear}-${String(idx + 1).padStart(2, '0')}`;
      const mExp = yearExpenses.filter((e) => e.expenseDate.startsWith(ym));
      const daily = mExp.filter((e) => !e.isExtra).reduce((s, e) => s + e.amount, 0);
      const extra = mExp.filter((e) => e.isExtra).reduce((s, e) => s + e.amount, 0);
      return {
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

    return { monthlyTotals, totalYear, avgActiveMonth, highest, lowest };
  }, [yearExpenses, activeYear]);

  const selectedMonthDailyData = useMemo(() => {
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
  }, [yearExpenses, activeYear, monthIndex0, selectedYM, budgetConfig.includeExtra]);

  const dailyTarget = Math.round(
    (budgetConfig.targetDaily ??
      budgetConfig.budgetAmount / Math.max(1, getDaysInMonth(activeYear, monthIndex0))) *
      100
  ) / 100;

  const fullYearDailyData = useMemo(() => {
    const byDate = new Map<string, number>();
    for (const e of yearExpenses) {
      if (e.isExtra) continue;
      byDate.set(e.expenseDate, (byDate.get(e.expenseDate) || 0) + e.amount);
    }
    const points: { label: string; amount: number }[] = [];
    for (let m = 0; m < 12; m++) {
      const days = getDaysInMonth(activeYear, m);
      for (let d = 1; d <= days; d++) {
        const key = `${activeYear}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
        points.push({
          label: `${MONTH_NAMES[m].slice(0, 3)} ${d}`,
          amount: Math.round((byDate.get(key) || 0) * 100) / 100,
        });
      }
    }
    return points;
  }, [yearExpenses, activeYear]);

  const categoryData = useMemo(() => {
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
  }, [yearExpenses, selectedYM, categories]);

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImporting(true);
    setImportStatus(null);
    try {
      const res = await importWorkbookOrCsv(file, activeYear);
      if (res.expenses.length > 0) {
        await onBulkImport(res.expenses);
      }
      setImportStatus(res.summary);
    } catch (err) {
      setImportStatus(err instanceof Error ? err.message : 'Failed to parse file.');
    } finally {
      setImporting(false);
      e.target.value = '';
    }
  };

  return (
    <div className="space-y-5">
      {/* Top Year & Month Picker + Summary */}
      <div className="rounded-3xl pastel-hero-light p-5 sm:p-6 shadow-xs border border-black/[0.06] dark:border-white/[0.08]">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-5">
          <div>
            <p className="type-eyebrow text-[#6248B5] dark:text-[#C5B6FF]">Analytics & Year Archive</p>
            <h2 className="type-hero text-2xl sm:text-3xl font-bold text-[#141923] dark:text-white mt-0.5">
              {activeYear} Overview
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <MonthYearPicker value={selectedYM} onChange={onChangeYM} expenses={expenses} />
            <div className="flex items-center gap-1 bg-white/90 dark:bg-[#1F2636] p-1 rounded-2xl border border-black/5 dark:border-white/10">
              {availableYears.map((y) => (
                <button
                  key={y}
                  type="button"
                  onClick={() => {
                    playPopTick(settings.soundEffects);
                    onChangeYM(`${y}-${selectedYM.slice(5, 7)}`);
                  }}
                  className={`px-2.5 py-1 rounded-xl text-xs font-semibold tactile-press ${
                    y === activeYear
                      ? 'accent-btn shadow-xs'
                      : 'text-[#647084] dark:text-[#9AA5B8]'
                  }`}
                >
                  {y}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="rounded-2xl bg-[#E8F2FF]/85 dark:bg-[#1A263A] p-3.5 flex flex-col justify-between min-w-0">
            <span className="type-eyebrow text-[#25589E] dark:text-[#8FC0FF] whitespace-nowrap truncate block">
              Year Total
            </span>
            <p className="font-num text-[clamp(1rem,3.6vw,1.2rem)] font-bold tabular-nums leading-none whitespace-nowrap text-[#141923] dark:text-white mt-2">
              {formatINR(yearSummary.totalYear, hideAmounts, decimals, curSymbol)}
            </p>
          </div>
          <div className="rounded-2xl bg-[#EFEAFF]/85 dark:bg-[#241E38] p-3.5 flex flex-col justify-between min-w-0">
            <span className="type-eyebrow text-[#563DA8] dark:text-[#C5B6FF] whitespace-nowrap truncate block">
              Active Mo Avg
            </span>
            <p className="font-num text-[clamp(1rem,3.6vw,1.2rem)] font-bold tabular-nums leading-none whitespace-nowrap text-[#141923] dark:text-white mt-2">
              {formatINR(yearSummary.avgActiveMonth, hideAmounts, decimals, curSymbol)}
            </p>
          </div>
          <div className="rounded-2xl bg-[#FFEAF1]/85 dark:bg-[#3B222C]/75 p-3.5 flex flex-col justify-between min-w-0">
            <span className="type-eyebrow text-[#A8385E] dark:text-[#FF9EBF] whitespace-nowrap truncate block">
              Highest ({yearSummary.totalYear > 0 ? yearSummary.highest.fullName.slice(0, 3) : '—'})
            </span>
            <p className="font-num text-[clamp(1rem,3.6vw,1.2rem)] font-bold tabular-nums leading-none whitespace-nowrap text-[#141923] dark:text-white mt-2">
              {formatINR(yearSummary.highest.total, hideAmounts, decimals, curSymbol)}
            </p>
          </div>
          <div className="rounded-2xl bg-[#E6F4EE]/85 dark:bg-[#1E332B]/75 p-3.5 flex flex-col justify-between min-w-0">
            <span className="type-eyebrow text-[#256750] dark:text-[#84D1B5] whitespace-nowrap truncate block">
              Lowest ({yearSummary.totalYear > 0 ? yearSummary.lowest.fullName.slice(0, 3) : '—'})
            </span>
            <p className="font-num text-[clamp(1rem,3.6vw,1.2rem)] font-bold tabular-nums leading-none whitespace-nowrap text-[#141923] dark:text-white mt-2">
              {formatINR(yearSummary.lowest.total, hideAmounts, decimals, curSymbol)}
            </p>
          </div>
        </div>
      </div>

      {/* Export & Import Hub */}
      <div className="rounded-3xl bg-white dark:bg-[#161B26] p-5 shadow-xs border border-black/5 dark:border-white/5 space-y-3">
        <div className="flex items-center gap-2">
          <FileSpreadsheet className="w-4 h-4 text-[#5EA38C]" />
          <h2 className="font-heading text-sm font-bold text-[#141923] dark:text-white">
            PDF Statement, Excel, Google Sheets & BHIM Import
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

        <label className="flex items-center justify-between gap-3 px-4 py-3 rounded-2xl border border-dashed border-[#5EA38C]/50 bg-[#F5F7FC] dark:bg-[#1F2636] cursor-pointer hover:border-[#5EA38C] transition">
          <div className="flex items-center gap-2.5">
            <Upload className="w-4 h-4 text-[#5EA38C] shrink-0" />
            <div>
              <p className="text-xs font-semibold text-[#171C26] dark:text-white">
                {importing ? 'Importing file...' : 'Import 2026 Excel or BHIM / Bank CSV'}
              </p>
              <p className="text-xs text-[#647084] dark:text-[#9AA5B8]">
                Supports Expense_Tracker_Final 2026.xlsx & BHIM/Bank statements
              </p>
            </div>
          </div>
          <span className="px-3 py-1 rounded-xl bg-white dark:bg-[#161B26] text-xs font-semibold text-[#5EA38C] shadow-xs">
            Choose File
          </span>
          <input
            type="file"
            accept=".xlsx,.xls,.csv"
            onChange={handleFileUpload}
            className="hidden"
          />
        </label>

        {importStatus && (
          <p className="text-xs text-[#2D755C] dark:text-[#84D1B5] bg-[#E6F4EE] dark:bg-[#1E332B] px-3 py-2 rounded-xl">
            {importStatus}
          </p>
        )}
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
          <h2 className="font-heading text-sm font-bold text-[#141923] dark:text-white">
            Monthly Comparison ({activeYear}: Daily + Extra)
          </h2>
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
            <BarChart data={yearSummary.monthlyTotals}>
              <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.12} />
              <XAxis dataKey="month" tick={{ fontSize: 10 }} />
              <YAxis tick={{ fontSize: 10 }} width={46} />
              <Tooltip formatter={(val) => `${curSymbol}${Number(val).toLocaleString('en-IN')}`} />
              <Legend wrapperStyle={{ fontSize: '12px' }} />
              <Bar dataKey="daily" stackId="a" name="Daily" fill="#6E9FE0" radius={[0, 0, 6, 6]} />
              <Bar dataKey="extra" stackId="a" name="Extra" fill="#9B89D9" radius={[6, 6, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Charts 3 & 4 */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-3xl bg-white dark:bg-[#161B26] p-5 shadow-xs border border-black/5 dark:border-white/5">
          <h2 className="font-heading text-sm font-bold text-[#141923] dark:text-white mb-3">
            Category Breakdown ({label})
          </h2>
          {categoryData.length === 0 ? (
            <p className="text-xs text-[#647084] py-12 text-center">No categorised expenses yet.</p>
          ) : (
            <div className="flex flex-col sm:flex-row items-center gap-4">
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
                        <Cell key={entry.name} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip formatter={(val) => `${curSymbol}${Number(val).toLocaleString('en-IN')}`} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="flex-1 w-full space-y-2">
                {categoryData.slice(0, 6).map((c) => (
                  <div key={c.name} className="space-y-1">
                    <div className="flex justify-between text-xs">
                      <span className="font-medium text-[#171C26] dark:text-white">
                        {c.icon} {c.name}
                      </span>
                      <span className="tabular-nums text-[#647084] dark:text-[#9AA5B8]">
                        {formatINR(c.value, hideAmounts, decimals, curSymbol)} ({c.pct}%)
                      </span>
                    </div>
                    <div className="h-1.5 rounded-full bg-[#F0F2F7] dark:bg-[#1F2636] overflow-hidden">
                      <div
                        className="h-full rounded-full"
                        style={{ width: `${c.pct}%`, backgroundColor: c.color }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="rounded-3xl bg-white dark:bg-[#161B26] p-5 shadow-xs border border-black/5 dark:border-white/5">
          <h2 className="font-heading text-sm font-bold text-[#141923] dark:text-white mb-3">
            Full-Year Daily Overview ({fullYearDailyData.length} days)
          </h2>
          <div className="h-48 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={fullYearDailyData}>
                <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.12} />
                <XAxis dataKey="label" tick={{ fontSize: 9 }} interval={29} />
                <YAxis tick={{ fontSize: 10 }} width={40} />
                <Tooltip formatter={(val) => [`${curSymbol}${Number(val).toLocaleString('en-IN')}`, 'Daily']} />
                <Area
                  type="monotone"
                  dataKey="amount"
                  stroke="#9B89D9"
                  strokeWidth={1.75}
                  fill="#9B89D9"
                  fillOpacity={0.18}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </div>
  );
}
