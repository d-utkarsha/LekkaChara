import { useMemo, useState } from 'react';
import { Edit3, FileSpreadsheet, FileText, Flame, Plus, Repeat, ShieldAlert, Sparkles, Trash2 } from 'lucide-react';
import { PASTEL_STYLES, PAYMENT_METHODS } from '../lib/constants';
import {
  computeMonthBudgetStats,
  formatINR,
  parseYearMonth,
  syncBudgetFromDaily,
  syncDailyFromBudget,
} from '../lib/finance';
import { exportToExcelWorkbook } from '../lib/parsers';
import { exportMonthlyStatementPdf } from '../lib/pdfExport';
import { playPopTick } from '../lib/sound';
import type {
  AppSettings,
  Category,
  Expense,
  MonthlyBudget,
  PaymentMethod,
  RecurringExpense,
} from '../types';
import { MonthYearPicker } from './MonthYearPicker';

interface BudgetSectionProps {
  expenses: Expense[];
  categories: Category[];
  selectedYM: string;
  onChangeYM: (ym: string) => void;
  budgetConfig: MonthlyBudget;
  onSaveBudget: (b: MonthlyBudget, alsoSetDefaultDaily?: boolean) => Promise<void>;
  recurring: RecurringExpense[];
  onAddRecurring: (r: Omit<RecurringExpense, 'id'>) => Promise<void>;
  onUpdateRecurring: (id: string, patch: Partial<RecurringExpense>) => Promise<void>;
  onToggleRecurring: (id: string) => Promise<void>;
  onDeleteRecurring: (id: string) => Promise<void>;
  onRunRecurringNow: () => Promise<number>;
  settings: AppSettings;
}

export function BudgetSection({
  expenses,
  categories,
  selectedYM,
  onChangeYM,
  budgetConfig,
  onSaveBudget,
  recurring,
  onAddRecurring,
  onUpdateRecurring,
  onToggleRecurring,
  onDeleteRecurring,
  onRunRecurringNow,
  settings,
}: BudgetSectionProps) {
  const { year, monthIndex0, label } = parseYearMonth(selectedYM);

  const [editingBudget, setEditingBudget] = useState(false);
  const [monthlyDraft, setMonthlyDraft] = useState(String(budgetConfig.budgetAmount));
  const [dailyDraft, setDailyDraft] = useState(
    String(
      budgetConfig.targetDaily ??
        syncDailyFromBudget(budgetConfig.budgetAmount, year, monthIndex0)
    )
  );
  const [applyDefaultDaily, setApplyDefaultDaily] = useState(false);

  const [recOpen, setRecOpen] = useState(false);
  const [editingRecId, setEditingRecId] = useState<string | null>(null);
  const [recTitle, setRecTitle] = useState('');
  const [recAmount, setRecAmount] = useState('');
  const [recCategory, setRecCategory] = useState(categories[0]?.name ?? 'Bills');
  const [recDay, setRecDay] = useState('1');
  const [recMethod, setRecMethod] = useState<PaymentMethod | string>(settings.defaultPaymentMethod);
  const [recMsg, setRecMsg] = useState<string | null>(null);

  const decimals = settings.showDecimals ? 2 : 0;
  const hideAmounts = settings.hideAmounts;
  const sym = settings.currencySymbol;

  const stats = useMemo(
    () => computeMonthBudgetStats(expenses, selectedYM, budgetConfig),
    [expenses, selectedYM, budgetConfig]
  );

  // Per-Category Monthly Caps tracking
  const categoryCapStats = useMemo(() => {
    const capped = categories.filter((c) => c.monthlyCap && c.monthlyCap > 0);
    if (capped.length === 0) return [];
    const monthExp = expenses.filter((e) => e.expenseDate.startsWith(selectedYM));
    return capped.map((cat) => {
      const spent = monthExp
        .filter((e) => e.categoryName === cat.name)
        .reduce((s, e) => s + e.amount, 0);
      const cap = cat.monthlyCap ?? 1;
      return {
        cat,
        spent,
        cap,
        pct: Math.min(100, Math.round((spent / cap) * 100)),
        over: spent > cap,
      };
    });
  }, [categories, expenses, selectedYM]);

  const ringRadius = 46;
  const ringCirc = 2 * Math.PI * ringRadius;
  const ringOffset = ringCirc - (stats.progressPct / 100) * ringCirc;
  const ringColor =
    stats.amountLeft < 0
      ? '#E27D9E'
      : stats.progressPct >= settings.warningThresholdPct
      ? '#E5A93C'
      : 'var(--accent-primary)';

  const openMutualEditor = () => {
    const curDaily =
      budgetConfig.targetDaily ?? syncDailyFromBudget(budgetConfig.budgetAmount, year, monthIndex0);
    setMonthlyDraft(String(Math.round(budgetConfig.budgetAmount * 100) / 100));
    setDailyDraft(String(curDaily));
    setApplyDefaultDaily(false);
    setEditingBudget(true);
  };

  const handleDailyDraftChange = (val: string) => {
    setDailyDraft(val);
    const num = Number(val);
    if (!Number.isNaN(num) && num >= 0) {
      setMonthlyDraft(String(syncBudgetFromDaily(num, year, monthIndex0)));
    }
  };

  const handleMonthlyDraftChange = (val: string) => {
    setMonthlyDraft(val);
    const num = Number(val);
    if (!Number.isNaN(num) && num >= 0) {
      setDailyDraft(String(syncDailyFromBudget(num, year, monthIndex0)));
    }
  };

  const handleSaveMutualBudget = async (e: React.FormEvent) => {
    e.preventDefault();
    const monthly = Number(monthlyDraft);
    const daily = Number(dailyDraft);
    if (Number.isNaN(monthly) || monthly < 0 || Number.isNaN(daily) || daily < 0) return;

    await onSaveBudget(
      {
        ...budgetConfig,
        yearMonth: selectedYM,
        budgetAmount: Math.round(monthly * 100) / 100,
        targetDaily: Math.round(daily * 100) / 100,
      },
      applyDefaultDaily
    );
    setEditingBudget(false);
  };

  const openAddRecurring = () => {
    setEditingRecId(null);
    setRecTitle('');
    setRecAmount('');
    setRecCategory(categories[0]?.name ?? 'Bills');
    setRecDay('1');
    setRecMethod(settings.defaultPaymentMethod);
    setRecOpen(true);
  };

  const openEditRecurring = (r: RecurringExpense) => {
    setEditingRecId(r.id);
    setRecTitle(r.title);
    setRecAmount(String(r.amount));
    setRecCategory(r.categoryName);
    setRecDay(String(r.dayOfMonth));
    setRecMethod(r.paymentMethod);
    setRecOpen(true);
  };

  const handleSaveRec = async (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Number(recAmount);
    const day = Math.min(31, Math.max(1, Number(recDay) || 1));
    if (!recTitle.trim() || !amt || amt <= 0) return;

    if (editingRecId) {
      await onUpdateRecurring(editingRecId, {
        title: recTitle.trim(),
        amount: amt,
        categoryName: recCategory,
        isExtra: recCategory === 'Extra',
        paymentMethod: recMethod,
        dayOfMonth: day,
      });
    } else {
      await onAddRecurring({
        title: recTitle.trim(),
        amount: amt,
        categoryName: recCategory,
        isExtra: recCategory === 'Extra',
        paymentMethod: recMethod,
        dayOfMonth: day,
        isActive: true,
      });
    }

    setEditingRecId(null);
    setRecTitle('');
    setRecAmount('');
    setRecOpen(false);
  };

  return (
    <div className="space-y-4 animate-card-in">
      {/* Unified Monthly Spend (Moved from Expenses) + Mutual Budget Card (Zero Duplication) */}
      <div
        data-tour="budget-hero"
        className="rounded-3xl pastel-hero-light p-5 sm:p-6 shadow-xs border border-black/[0.06] dark:border-white/[0.08] space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="type-eyebrow" style={{ color: 'var(--accent-primary)' }}>
              Monthly Spend &amp; Budget
            </p>
            <h2 className="type-hero text-2xl sm:text-3xl font-bold text-[#141923] dark:text-white mt-0.5">
              {label}
            </h2>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <MonthYearPicker value={selectedYM} onChange={onChangeYM} expenses={expenses} />
            <button
              type="button"
              onClick={() => {
                playPopTick(settings.soundEffects);
                exportMonthlyStatementPdf(expenses, selectedYM, budgetConfig, settings.displayName, sym);
              }}
              className="px-2.5 py-2 rounded-2xl btn-soft text-xs font-semibold flex items-center gap-1 tactile-press"
              title="Download Monthly PDF"
            >
              <FileText className="w-3.5 h-3.5" /> PDF
            </button>
            <button
              type="button"
              onClick={() => {
                playPopTick(settings.soundEffects);
                exportToExcelWorkbook(expenses, year, monthIndex0 + 1);
              }}
              className="px-2.5 py-2 rounded-2xl btn-soft text-xs font-semibold flex items-center gap-1 tactile-press"
              title="Download Excel Statement"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" /> Excel
            </button>
          </div>
        </div>

        {/* Moved from Expenses: Daily | Extra | Grand Total */}
        <div className="grid grid-cols-3 gap-2 sm:gap-2.5">
          <div className="rounded-2xl bg-[#E6F4EE]/95 dark:bg-[#1E332B]/85 px-2.5 py-3 sm:p-3.5 border border-[#BCE2D2]/60 dark:border-transparent flex flex-col justify-between min-w-0">
            <span className="font-label text-[11px] sm:text-xs font-bold text-[#256750] dark:text-[#84D1B5] whitespace-nowrap block">
              Daily
            </span>
            <p className="font-num text-[clamp(0.95rem,3.6vw,1.25rem)] font-bold tabular-nums tracking-tight whitespace-nowrap leading-none text-[#141923] dark:text-white mt-2">
              {formatINR(stats.regularSpent, hideAmounts, decimals, sym)}
            </p>
          </div>
          <div className="rounded-2xl bg-[#EFEAFF]/95 dark:bg-[#2B2542]/85 px-2.5 py-3 sm:p-3.5 border border-[#D4C8FA]/60 dark:border-transparent flex flex-col justify-between min-w-0">
            <span className="font-label text-[11px] sm:text-xs font-bold text-[#563DA8] dark:text-[#C5B6FF] whitespace-nowrap block">
              Extra
            </span>
            <p className="font-num text-[clamp(0.95rem,3.6vw,1.25rem)] font-bold tabular-nums tracking-tight whitespace-nowrap leading-none text-[#141923] dark:text-white mt-2">
              {formatINR(stats.extraSpent, hideAmounts, decimals, sym)}
            </p>
          </div>
          <div className="rounded-2xl bg-[#E8F2FF]/95 dark:bg-[#1E2E45]/85 px-2.5 py-3 sm:p-3.5 border border-[#C3DCFC]/60 dark:border-transparent flex flex-col justify-between min-w-0">
            <span className="font-label text-[11px] sm:text-xs font-bold text-[#25589E] dark:text-[#8FC0FF] whitespace-nowrap block">
              Total
            </span>
            <p className="font-num text-[clamp(0.95rem,3.6vw,1.25rem)] font-bold tabular-nums tracking-tight whitespace-nowrap leading-none text-[#141923] dark:text-white mt-2">
              {formatINR(stats.grandSpent, hideAmounts, decimals, sym)}
            </p>
          </div>
        </div>

        {/* Today's Spend Card (directly above Max Allowed / Day) */}
        <div className="rounded-2xl bg-gradient-to-r from-[#FFEFE6] via-[#FFF6F0] to-[#FFEAF1] dark:from-[#2F211B] dark:via-[#2A1F24] dark:to-[#332028] p-4 border border-[#F7CBB2]/60 dark:border-[#FFB08A]/20 flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <span className="font-label text-xs font-bold uppercase tracking-wider text-[#A84D24] dark:text-[#FFB08A] block">
              Today’s Spend
            </span>
            <p className="font-num text-[clamp(1.35rem,4.5vw,1.8rem)] font-bold tabular-nums leading-none whitespace-nowrap text-[#141923] dark:text-white mt-1.5">
              {formatINR(stats.todaySpent, hideAmounts, decimals, sym)}
            </p>
          </div>
          <div className="text-left sm:text-right">
            <span
              className={`inline-flex items-center px-2.5 py-1 rounded-full font-label text-xs font-bold ${
                stats.todaySpent <= stats.todayDailyAllowance + 0.01
                  ? 'bg-[#E6F4EE] text-[#256750] dark:bg-[#1E332B] dark:text-[#84D1B5]'
                  : 'bg-[#FFEAF1] text-[#A8385E] dark:bg-[#3B222C] dark:text-[#FF9EBF]'
              }`}
            >
              {stats.todaySpent <= stats.todayDailyAllowance + 0.01
                ? 'Within daily safe limit'
                : 'Above today’s limit'}
            </span>
            <p className="text-xs font-medium text-[#A84D24]/90 dark:text-[#FFB08A]/90 mt-1">
              Remaining today:{' '}
              <strong className="font-num">
                {formatINR(stats.maxAllowedPerDay, hideAmounts, decimals, sym)}
              </strong>
            </p>
          </div>
        </div>

        {/* Highlighted Max Allowed / Day & Actual Daily Average */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="rounded-2xl bg-gradient-to-br from-[#E6F4EE] via-[#EFF9F5] to-[#E8F2FF] dark:from-[#182E26] dark:via-[#192829] dark:to-[#1A2538] p-4 border border-[#5EA38C]/35 dark:border-[#84D1B5]/25 flex flex-col justify-between min-w-0">
            <div className="flex items-center justify-between gap-2">
              <span className="font-label text-xs font-bold uppercase tracking-wider text-[#256750] dark:text-[#84D1B5]">
                Max Allowed / Day
              </span>
              <Sparkles className="w-4 h-4 text-[#5EA38C] shrink-0" />
            </div>
            <p className="font-num text-[clamp(1.45rem,4.5vw,1.9rem)] font-bold tabular-nums leading-none whitespace-nowrap text-[#141923] dark:text-white mt-2">
              {formatINR(stats.maxAllowedPerDay, hideAmounts, decimals, sym)}
            </p>
            <p className="text-xs font-medium text-[#256750]/90 dark:text-[#84D1B5]/90 mt-1.5">
              Start-of-day: <strong className="font-num">{formatINR(stats.todayDailyAllowance, hideAmounts, decimals, sym)}</strong> • {stats.daysRemaining}d left
            </p>
          </div>

          <div className="rounded-2xl bg-gradient-to-br from-[#E8F2FF] via-[#F2F6FF] to-[#EFEAFF] dark:from-[#1A263A] dark:via-[#1D243A] dark:to-[#241E38] p-4 border border-[#6E9FE0]/35 dark:border-[#8FC0FF]/25 flex flex-col justify-between min-w-0">
            <div className="flex items-center justify-between gap-2">
              <span className="font-label text-xs font-bold uppercase tracking-wider text-[#25589E] dark:text-[#8FC0FF]">
                Actual Daily Average
              </span>
              <span
                className={`px-2 py-0.5 rounded-full font-label text-xs font-bold shrink-0 ${
                  stats.dailyAverage <= stats.targetDaily + 0.01
                    ? 'bg-[#E6F4EE] text-[#256750] dark:bg-[#1E332B] dark:text-[#84D1B5]'
                    : 'bg-[#FFEAF1] text-[#A8385E] dark:bg-[#3B222C] dark:text-[#FF9EBF]'
                }`}
              >
                {stats.dailyAverage <= stats.targetDaily + 0.01 ? 'On Target' : 'Above Pace'}
              </span>
            </div>
            <p className="font-num text-[clamp(1.45rem,4.5vw,1.9rem)] font-bold tabular-nums leading-none whitespace-nowrap text-[#141923] dark:text-white mt-2">
              {formatINR(stats.dailyAverage, hideAmounts, decimals, sym)}
            </p>
            <p className="text-xs font-medium text-[#25589E]/90 dark:text-[#8FC0FF]/90 mt-1.5">
              Goal: <strong className="font-num">{formatINR(stats.targetDaily, hideAmounts, decimals, sym)}/d</strong> • {stats.daysElapsed}d elapsed
            </p>
          </div>
        </div>

        {/* Budget Progress Ring + Left / Tracked / Today */}
        <div className="flex flex-col sm:flex-row items-center gap-5 pt-1">
          <div className="relative w-32 h-32 shrink-0 flex items-center justify-center">
            <svg className="w-32 h-32 -rotate-90" viewBox="0 0 112 112">
              <circle
                cx="56"
                cy="56"
                r={ringRadius}
                stroke="currentColor"
                strokeWidth="10"
                fill="none"
                className="text-black/5 dark:text-white/10"
              />
              <circle
                cx="56"
                cy="56"
                r={ringRadius}
                stroke={ringColor}
                strokeWidth="10"
                strokeLinecap="round"
                fill="none"
                strokeDasharray={ringCirc}
                strokeDashoffset={ringOffset}
                className="transition-all duration-700 ease-out"
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
              <span className="font-num text-lg font-bold tabular-nums text-[#141923] dark:text-white">
                {Math.round(stats.progressPct)}%
              </span>
              <span className="text-xs text-[#586377] dark:text-[#A6B1C4]">used</span>
            </div>
          </div>

          <div className="flex-1 w-full space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div className="grid grid-cols-3 gap-2.5 flex-1">
                <div>
                  <span className="type-eyebrow text-[#586377] dark:text-[#A6B1C4] block">Left</span>
                  <p
                    className={`font-num text-lg sm:text-xl font-bold tabular-nums mt-0.5 ${
                      stats.amountLeft < 0 ? 'text-rose-500' : 'text-[#141923] dark:text-white'
                    }`}
                  >
                    {formatINR(stats.amountLeft, hideAmounts, decimals, sym)}
                  </p>
                </div>
                <div>
                  <span className="type-eyebrow text-[#563DA8] dark:text-[#C5B6FF] block">Spent</span>
                  <p className="font-num text-lg sm:text-xl font-bold tabular-nums text-[#141923] dark:text-white mt-0.5">
                    {formatINR(stats.trackedSpent, hideAmounts, decimals, sym)}
                  </p>
                </div>
                <div>
                  <span className="type-eyebrow text-[#A84D24] dark:text-[#FFB08A] block">Today</span>
                  <p className="font-num text-lg sm:text-xl font-bold tabular-nums text-[#141923] dark:text-white mt-0.5">
                    {formatINR(stats.todaySpent, hideAmounts, decimals, sym)}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1 px-2.5 py-1 rounded-2xl bg-[#FFF5DF] dark:bg-[#382F1B] text-[#A66E12] dark:text-[#F5CC7A] text-xs font-semibold shrink-0">
                <Flame className="w-3.5 h-3.5" />
                <span className="font-num">{stats.streakDays}d</span>
              </div>
            </div>

            {editingBudget ? (
              <form
                onSubmit={handleSaveMutualBudget}
                className="p-3.5 rounded-2xl bg-white/95 dark:bg-[#1F2636] border border-black/10 dark:border-white/10 space-y-3 animate-sheet-up"
              >
                <p className="text-xs font-semibold text-[#586377] dark:text-[#A6B1C4]">
                  Mutually linked for {stats.daysInMonth} days — edit either field:
                </p>
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-xs font-semibold text-[#586377] mb-1">
                      Target Daily ({sym}/day)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={dailyDraft}
                      onChange={(e) => handleDailyDraftChange(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-[#F5F7FC] dark:bg-[#161B26] font-num text-sm font-bold outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#586377] mb-1">
                      Monthly Budget ({sym})
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={monthlyDraft}
                      onChange={(e) => handleMonthlyDraftChange(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-[#F5F7FC] dark:bg-[#161B26] font-num text-sm font-bold outline-none"
                    />
                  </div>
                </div>

                <label className="flex items-center gap-2 text-xs text-[#586377] dark:text-[#A6B1C4] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={applyDefaultDaily}
                    onChange={(e) => setApplyDefaultDaily(e.target.checked)}
                    className="accent-[#5EA38C]"
                  />
                  <span>
                    Also set <strong className="font-num">{sym}{dailyDraft || 0}/day</strong> as default for future months
                  </span>
                </label>

                <div className="flex items-center gap-2">
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-xl accent-btn text-xs font-semibold"
                  >
                    Save for {label}
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingBudget(false)}
                    className="px-3 py-2 text-xs text-[#586377]"
                  >
                    Cancel
                  </button>
                </div>
              </form>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="text-[#586377] dark:text-[#A6B1C4]">
                  Monthly Budget ({stats.daysInMonth}d):{' '}
                  <strong className="font-num text-[#141923] dark:text-white">
                    {formatINR(stats.budgetAmount, hideAmounts, decimals, sym)}
                  </strong>{' '}
                  <span className="font-num opacity-80">
                    ({formatINR(stats.targetDaily, hideAmounts, decimals, sym)}/day)
                  </span>
                </span>
                <button
                  type="button"
                  onClick={() => {
                    playPopTick(settings.soundEffects);
                    openMutualEditor();
                  }}
                  className="font-semibold hover:underline tactile-press"
                  style={{ color: 'var(--accent-primary)' }}
                >
                  Edit Budget / Daily Target
                </button>
              </div>
            )}

            <label className="flex items-center justify-between gap-2 px-3 py-2 rounded-2xl bg-white/80 dark:bg-[#1F2636] cursor-pointer">
              <span className="text-xs text-[#586377] dark:text-[#A6B1C4]">
                Include Extra Expenses ({formatINR(stats.extraSpent, hideAmounts, decimals, sym)}) in budget
              </span>
              <input
                type="checkbox"
                checked={budgetConfig.includeExtra}
                onChange={(e) =>
                  onSaveBudget({
                    ...budgetConfig,
                    yearMonth: selectedYM,
                    includeExtra: e.target.checked,
                  })
                }
                className="accent-[#5EA38C] w-4 h-4"
              />
            </label>
          </div>
        </div>

        {stats.progressPct >= settings.warningThresholdPct && (
          <div
            className={`mt-4 px-3.5 py-2.5 rounded-2xl flex items-center gap-2 text-xs font-medium ${
              stats.amountLeft < 0
                ? 'bg-[#FFEAF1] dark:bg-[#3B222C] text-[#B5436B] dark:text-[#FF9EBF]'
                : 'bg-[#FFF5DF] dark:bg-[#382F1B] text-[#A66E12] dark:text-[#F5CC7A]'
            }`}
          >
            <ShieldAlert className="w-4 h-4 shrink-0" />
            <span>
              {stats.amountLeft < 0
                ? `Over monthly budget by ${formatINR(Math.abs(stats.amountLeft), hideAmounts, decimals, sym)}.`
                : `Heads up — you've used ${Math.round(stats.progressPct)}% of this month's budget.`}
            </span>
          </div>
        )}
      </div>

      {/* Per-Category Monthly Caps (when configured in Settings) */}
      {categoryCapStats.length > 0 && (
        <div className="rounded-3xl bg-white dark:bg-[#161B26] p-5 shadow-xs border border-black/[0.06] dark:border-white/[0.08] space-y-3">
          <h2 className="font-heading text-sm font-bold text-[#141923] dark:text-white">
            Category Monthly Caps
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {categoryCapStats.map(({ cat, spent, cap, pct, over }) => {
              const style = PASTEL_STYLES[cat.color] ?? PASTEL_STYLES.slate;
              return (
                <div key={cat.id} className="p-3 rounded-2xl bg-[#F5F7FC] dark:bg-[#1F2636] space-y-1.5">
                  <div className="flex items-center justify-between text-xs font-semibold">
                    <span>
                      {cat.icon} {cat.name}
                    </span>
                    <span className={`font-num ${over ? 'text-rose-500' : ''}`}>
                      {formatINR(spent, hideAmounts, decimals, sym)} /{' '}
                      {formatINR(cap, hideAmounts, decimals, sym)}
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-black/5 dark:bg-white/10 overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all duration-500"
                      style={{
                        width: `${pct}%`,
                        backgroundColor: over ? '#E27D9E' : style.hex,
                      }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Recurring Expenses */}
      <div className="rounded-3xl bg-white dark:bg-[#161B26] p-5 shadow-xs border border-black/[0.06] dark:border-white/[0.08]">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-[#EFEAFF] dark:bg-[#2B2542] text-[#6248B5] dark:text-[#C5B6FF] flex items-center justify-center">
              <Repeat className="w-4 h-4" />
            </div>
            <div>
              <h2 className="font-heading text-sm font-bold text-[#141923] dark:text-white">
                Recurring Bills & Subscriptions
              </h2>
              <p className="text-xs text-[#586377] dark:text-[#A6B1C4]">
                Auto-logs monthly (clamps day 31 safely on shorter months)
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {recurring.length > 0 && (
              <button
                type="button"
                onClick={async () => {
                  const count = await onRunRecurringNow();
                  setRecMsg(
                    count > 0
                      ? `Added ${count} due recurring expense(s)!`
                      : 'All active items already logged for this month.'
                  );
                }}
                className="px-3 py-1.5 rounded-xl bg-[#F5F7FC] dark:bg-[#1F2636] text-xs font-medium text-[#586377] dark:text-[#A6B1C4]"
              >
                Check Now
              </button>
            )}
            <button
              type="button"
              onClick={() => (recOpen ? setRecOpen(false) : openAddRecurring())}
              className="px-3 py-1.5 rounded-xl accent-btn text-xs font-semibold flex items-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" /> {recOpen ? 'Close' : 'Add'}
            </button>
          </div>
        </div>

        {recMsg && (
          <p className="text-xs text-[#2D755C] dark:text-[#84D1B5] bg-[#E6F4EE] dark:bg-[#1E332B] px-3 py-2 rounded-xl mb-3">
            {recMsg}
          </p>
        )}

        {recOpen && (
          <form onSubmit={handleSaveRec} className="p-3.5 rounded-2xl bg-[#F5F7FC] dark:bg-[#1F2636] space-y-2.5 mb-3 animate-sheet-up">
            <div className="grid grid-cols-2 gap-2.5">
              <input
                type="text"
                required
                value={recTitle}
                onChange={(e) => setRecTitle(e.target.value)}
                placeholder="Title (e.g. Wi-Fi, Rent)"
                className="px-3 py-2 rounded-xl bg-white dark:bg-[#161B26] text-xs outline-none"
              />
              <input
                type="number"
                required
                min="1"
                value={recAmount}
                onChange={(e) => setRecAmount(e.target.value)}
                placeholder={`Amount ${sym}`}
                className="px-3 py-2 rounded-xl bg-white dark:bg-[#161B26] font-num text-xs outline-none"
              />
            </div>
            <div className="grid grid-cols-3 gap-2">
              <select
                value={recCategory}
                onChange={(e) => setRecCategory(e.target.value)}
                className="px-2.5 py-2 rounded-xl bg-white dark:bg-[#161B26] text-xs outline-none"
              >
                {categories.map((c) => (
                  <option key={c.id} value={c.name}>
                    {c.icon} {c.name}
                  </option>
                ))}
              </select>
              <select
                value={recMethod}
                onChange={(e) => setRecMethod(e.target.value)}
                className="px-2.5 py-2 rounded-xl bg-white dark:bg-[#161B26] text-xs outline-none"
              >
                {PAYMENT_METHODS.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
              <input
                type="number"
                min="1"
                max="31"
                value={recDay}
                onChange={(e) => setRecDay(e.target.value)}
                placeholder="Day (1-31)"
                className="px-2.5 py-2 rounded-xl bg-white dark:bg-[#161B26] font-num text-xs outline-none"
              />
            </div>
            <button
              type="submit"
              className="w-full py-2 rounded-xl accent-btn text-xs font-semibold"
            >
              {editingRecId ? 'Update Recurring Rule' : 'Save Recurring Rule'}
            </button>
          </form>
        )}

        {recurring.length === 0 ? (
          <p className="text-xs text-[#586377] dark:text-[#A6B1C4]">
            No recurring expenses yet. Add monthly items like Wi-Fi, mobile recharge, or rent.
          </p>
        ) : (
          <div className="divide-y divide-black/5 dark:divide-white/5">
            {recurring.map((r) => (
              <div key={r.id} className="py-2.5 flex items-center justify-between gap-2">
                <div>
                  <p className="text-sm font-semibold text-[#141923] dark:text-white">{r.title}</p>
                  <p className="text-[11px] text-[#586377] dark:text-[#A6B1C4]">
                    Day <span className="font-num">{r.dayOfMonth}</span> • {r.categoryName} • {r.paymentMethod}
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="font-num text-sm font-bold tabular-nums text-[#141923] dark:text-white mr-1">
                    {formatINR(r.amount, hideAmounts, decimals, sym)}
                  </span>
                  <button
                    type="button"
                    onClick={() => onToggleRecurring(r.id)}
                    className={`px-2.5 py-1 rounded-full text-[11px] font-semibold ${
                      r.isActive
                        ? 'bg-[#E6F4EE] text-[#2D755C] dark:bg-[#1E332B] dark:text-[#84D1B5]'
                        : 'bg-[#EEF1F6] text-[#586377]'
                    }`}
                  >
                    {r.isActive ? 'Active' : 'Paused'}
                  </button>
                  <button
                    type="button"
                    onClick={() => openEditRecurring(r)}
                    className="p-1.5 rounded-xl text-[#586377] hover:bg-black/5 dark:hover:bg-white/10"
                    title="Edit"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteRecurring(r.id)}
                    className="p-1.5 rounded-xl text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                    title="Delete"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
