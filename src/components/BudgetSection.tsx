import { useMemo, useState } from 'react';
import { Edit3, Flame, Plus, Repeat, ShieldAlert, Trash2 } from 'lucide-react';
import { PAYMENT_METHODS } from '../lib/constants';
import { computeMonthBudgetStats, formatINR, parseYearMonth } from '../lib/finance';
import type {
  AppSettings,
  Category,
  Expense,
  MonthlyBudget,
  PaymentMethod,
  RecurringExpense,
} from '../types';
import { ExportBar } from './ExportBar';
import { MonthYearPicker } from './MonthYearPicker';

interface BudgetSectionProps {
  expenses: Expense[];
  categories: Category[];
  selectedYM: string;
  onChangeYM: (ym: string) => void;
  budgetConfig: MonthlyBudget;
  onSaveBudget: (b: MonthlyBudget) => Promise<void>;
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
  const [editingBudget, setEditingBudget] = useState(false);
  const [budgetDraft, setBudgetDraft] = useState(String(budgetConfig.budgetAmount));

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

  const stats = useMemo(
    () => computeMonthBudgetStats(expenses, selectedYM, budgetConfig),
    [expenses, selectedYM, budgetConfig]
  );
  const { label } = parseYearMonth(selectedYM);

  const ringRadius = 46;
  const ringCirc = 2 * Math.PI * ringRadius;
  const ringOffset = ringCirc - (stats.progressPct / 100) * ringCirc;
  const ringColor =
    stats.amountLeft < 0
      ? '#E27D9E'
      : stats.progressPct >= settings.warningThresholdPct
      ? '#E5A93C'
      : '#5EA38C';

  const handleSaveBudget = async (e: React.FormEvent) => {
    e.preventDefault();
    const num = Number(budgetDraft);
    if (Number.isNaN(num) || num < 0) return;
    await onSaveBudget({
      ...budgetConfig,
      yearMonth: selectedYM,
      budgetAmount: num,
    });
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
    <div className="space-y-4">
      {/* Header & Budget Ring Card */}
      <div className="rounded-3xl pastel-hero-light p-5 shadow-xs border border-black/5 dark:border-white/8">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <div>
            <p className="text-xs font-semibold text-[#6E9FE0]">Budget & Daily Allowance</p>
            <h2 className="font-display text-2xl font-bold text-[#171C26] dark:text-white">{label}</h2>
          </div>
          <MonthYearPicker value={selectedYM} onChange={onChangeYM} expenses={expenses} />
        </div>

        <div className="flex flex-col sm:flex-row items-center gap-5">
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
                className="transition-all duration-500"
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
              <span className="font-display text-lg font-bold tabular-nums text-[#171C26] dark:text-white">
                {Math.round(stats.progressPct)}%
              </span>
              <span className="text-[10px] text-[#647084] dark:text-[#9AA5B8]">used</span>
            </div>
          </div>

          <div className="flex-1 w-full space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <span className="text-xs text-[#647084] dark:text-[#9AA5B8]">Amount Left</span>
                <p
                  className={`font-display text-2xl font-bold tabular-nums ${
                    stats.amountLeft < 0 ? 'text-rose-500' : 'text-[#171C26] dark:text-white'
                  }`}
                >
                  {formatINR(stats.amountLeft, hideAmounts, decimals)}
                </p>
              </div>

              <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-2xl bg-[#FFF5DF] dark:bg-[#382F1B] text-[#A66E12] dark:text-[#F5CC7A] text-xs font-semibold">
                <Flame className="w-3.5 h-3.5" />
                <span>{stats.streakDays}d streak</span>
              </div>
            </div>

            {editingBudget ? (
              <form onSubmit={handleSaveBudget} className="flex items-center gap-2">
                <input
                  type="number"
                  value={budgetDraft}
                  onChange={(e) => setBudgetDraft(e.target.value)}
                  className="w-32 px-3 py-1.5 rounded-xl bg-white dark:bg-[#1F2636] text-sm font-semibold outline-none border border-black/10 dark:border-white/10"
                />
                <button
                  type="submit"
                  className="px-3 py-1.5 rounded-xl bg-[#5EA38C] text-white text-xs font-semibold"
                >
                  Save
                </button>
                <button
                  type="button"
                  onClick={() => setEditingBudget(false)}
                  className="px-2.5 py-1.5 text-xs text-[#647084]"
                >
                  Cancel
                </button>
              </form>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="text-[#647084] dark:text-[#9AA5B8]">
                  Budget ({stats.daysInMonth} days):{' '}
                  <strong className="text-[#171C26] dark:text-white">
                    {formatINR(stats.budgetAmount, hideAmounts, decimals)}
                  </strong>
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setBudgetDraft(String(budgetConfig.budgetAmount));
                    setEditingBudget(true);
                  }}
                  className="text-[#5EA38C] font-semibold hover:underline"
                >
                  Edit Budget
                </button>
              </div>
            )}

            <label className="flex items-center justify-between gap-2 px-3 py-2 rounded-2xl bg-white/80 dark:bg-[#1F2636] cursor-pointer">
              <span className="text-xs text-[#647084] dark:text-[#9AA5B8]">
                Include Extra Expenses ({formatINR(stats.extraSpent, hideAmounts, decimals)}) in budget
              </span>
              <input
                type="checkbox"
                checked={budgetConfig.includeExtra}
                onChange={(e) =>
                  onSaveBudget({ ...budgetConfig, yearMonth: selectedYM, includeExtra: e.target.checked })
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
                ? `Over monthly budget by ${formatINR(Math.abs(stats.amountLeft), hideAmounts, decimals)}.`
                : `Heads up — you've used ${Math.round(stats.progressPct)}% of this month's budget.`}
            </span>
          </div>
        )}
      </div>

      {/* Export Bar right in Section 2 */}
      <div className="rounded-3xl bg-white dark:bg-[#161B26] p-4 shadow-xs border border-black/5 dark:border-white/5">
        <p className="text-xs font-semibold text-[#647084] dark:text-[#9AA5B8] mb-2.5">
          Export {label} Budget Statement
        </p>
        <ExportBar
          expenses={expenses}
          yearMonth={selectedYM}
          budgetConfig={budgetConfig}
          ownerName={settings.displayName}
        />
      </div>

      {/* 4 Colorful Bento Metric Cards */}
      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-3xl bg-[#E6F4EE]/75 dark:bg-[#182B25] p-4 shadow-xs border border-[#BCE2D2]/50 dark:border-white/5">
          <span className="text-xs font-semibold text-[#2D755C] dark:text-[#84D1B5]">
            Max Allowed / Day
          </span>
          <p className="font-display text-2xl font-bold tabular-nums text-[#171C26] dark:text-white mt-1">
            {formatINR(stats.maxAllowedPerDay, hideAmounts, decimals)}
          </p>
          <p className="text-[11px] text-[#2D755C]/80 dark:text-[#84D1B5]/80 mt-1">
            Across {stats.daysRemaining} remaining day{stats.daysRemaining === 1 ? '' : 's'}
          </p>
        </div>

        <div className="rounded-3xl bg-[#E8F2FF]/80 dark:bg-[#1A263A] p-4 shadow-xs border border-[#C3DCFC]/50 dark:border-white/5">
          <span className="text-xs font-semibold text-[#2E64AD] dark:text-[#8FC0FF]">
            Daily Average
          </span>
          <p className="font-display text-2xl font-bold tabular-nums text-[#171C26] dark:text-white mt-1">
            {formatINR(stats.dailyAverage, hideAmounts, decimals)}
          </p>
          <p className="text-[11px] text-[#2E64AD]/80 dark:text-[#8FC0FF]/80 mt-1">
            Over {stats.daysElapsed} elapsed day{stats.daysElapsed === 1 ? '' : 's'}
          </p>
        </div>

        <div className="rounded-3xl bg-[#EFEAFF]/75 dark:bg-[#241E38] p-4 shadow-xs border border-[#D4C8FA]/50 dark:border-white/5">
          <span className="text-xs font-semibold text-[#6248B5] dark:text-[#C5B6FF]">
            Spent This Month
          </span>
          <p className="font-display text-xl font-bold tabular-nums text-[#171C26] dark:text-white mt-1">
            {formatINR(stats.trackedSpent, hideAmounts, decimals)}
          </p>
          <p className="text-[11px] text-[#6248B5]/80 dark:text-[#C5B6FF]/80 mt-1">
            Ideal pace: {formatINR(stats.initialDailyTarget, hideAmounts, decimals)}/day
          </p>
        </div>

        <div className="rounded-3xl bg-[#FFEFE6]/80 dark:bg-[#2F211B] p-4 shadow-xs border border-[#F7CBB2]/50 dark:border-white/5">
          <span className="text-xs font-semibold text-[#B8572A] dark:text-[#FFB08A]">
            Today’s Spend
          </span>
          <p className="font-display text-xl font-bold tabular-nums text-[#171C26] dark:text-white mt-1">
            {formatINR(stats.todaySpent, hideAmounts, decimals)}
          </p>
          <p className="text-[11px] text-[#B8572A]/85 dark:text-[#FFB08A]/85 font-medium mt-1">
            {stats.todaySpent <= stats.maxAllowedPerDay
              ? 'Within safe limit'
              : 'Above today’s allowance'}
          </p>
        </div>
      </div>

      {/* Recurring Expenses */}
      <div className="rounded-3xl bg-white dark:bg-[#161B26] p-5 shadow-xs border border-black/5 dark:border-white/5">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-[#EFEAFF] dark:bg-[#2B2542] text-[#6248B5] dark:text-[#C5B6FF] flex items-center justify-center">
              <Repeat className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-display text-sm font-bold text-[#171C26] dark:text-white">
                Recurring Bills & Subscriptions
              </h3>
              <p className="text-[11px] text-[#647084] dark:text-[#9AA5B8]">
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
                className="px-3 py-1.5 rounded-xl bg-[#F5F7FC] dark:bg-[#1F2636] text-xs font-medium text-[#647084] dark:text-[#9AA5B8]"
              >
                Check Now
              </button>
            )}
            <button
              type="button"
              onClick={() => (recOpen ? setRecOpen(false) : openAddRecurring())}
              className="px-3 py-1.5 rounded-xl bg-[#5EA38C] text-white text-xs font-semibold flex items-center gap-1"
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
          <form onSubmit={handleSaveRec} className="p-3.5 rounded-2xl bg-[#F5F7FC] dark:bg-[#1F2636] space-y-2.5 mb-3">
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
                placeholder="Amount ₹"
                className="px-3 py-2 rounded-xl bg-white dark:bg-[#161B26] text-xs outline-none"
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
                className="px-2.5 py-2 rounded-xl bg-white dark:bg-[#161B26] text-xs outline-none"
              />
            </div>
            <button
              type="submit"
              className="w-full py-2 rounded-xl bg-[#5EA38C] text-white text-xs font-semibold"
            >
              {editingRecId ? 'Update Recurring Rule' : 'Save Recurring Rule'}
            </button>
          </form>
        )}

        {recurring.length === 0 ? (
          <p className="text-xs text-[#647084] dark:text-[#9AA5B8]">
            No recurring expenses yet. Add monthly items like Wi-Fi, mobile recharge, or rent.
          </p>
        ) : (
          <div className="divide-y divide-black/5 dark:divide-white/5">
            {recurring.map((r) => (
              <div key={r.id} className="py-2.5 flex items-center justify-between gap-2">
                <div>
                  <p className="text-sm font-semibold text-[#171C26] dark:text-white">{r.title}</p>
                  <p className="text-[11px] text-[#647084] dark:text-[#9AA5B8]">
                    Day {r.dayOfMonth} • {r.categoryName} • {r.paymentMethod}
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="text-sm font-bold tabular-nums text-[#171C26] dark:text-white mr-1">
                    {formatINR(r.amount, hideAmounts, decimals)}
                  </span>
                  <button
                    type="button"
                    onClick={() => onToggleRecurring(r.id)}
                    className={`px-2.5 py-1 rounded-full text-[11px] font-semibold ${
                      r.isActive
                        ? 'bg-[#E6F4EE] text-[#2D755C] dark:bg-[#1E332B] dark:text-[#84D1B5]'
                        : 'bg-[#EEF1F6] text-[#647084]'
                    }`}
                  >
                    {r.isActive ? 'Active' : 'Paused'}
                  </button>
                  <button
                    type="button"
                    onClick={() => openEditRecurring(r)}
                    className="p-1.5 rounded-xl text-[#647084] hover:bg-black/5 dark:hover:bg-white/10"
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
