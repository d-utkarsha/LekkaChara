import { useMemo, useState } from 'react';
import {
  Calendar,
  ClipboardPaste,
  Edit3,
  Gauge,
  Image as ImageIcon,
  LayoutGrid,
  Plus,
  Receipt,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { PASTEL_STYLES } from '../lib/constants';
import {
  computeMonthBudgetStats,
  formatINR,
  getDaysInMonth,
  parseYearMonth,
} from '../lib/finance';
import { playPopTick } from '../lib/sound';
import type { AppSettings, Category, Expense, MonthlyBudget } from '../types';
import { MonthYearPicker } from './MonthYearPicker';

interface ExpensesSectionProps {
  expenses: Expense[];
  categories: Category[];
  selectedYM: string;
  onChangeYM: (ym: string) => void;
  budgetConfig: MonthlyBudget;
  settings: AppSettings;
  onOpenAdd: (prefill?: Partial<Omit<Expense, 'id' | 'createdAt'>>) => void;
  onEdit: (expense: Expense) => void;
  onDelete: (id: string) => void;
  onJumpToBudget: () => void;
  onOpenWidget?: () => void;
  getReceiptSignedUrl: (path: string) => Promise<string | null>;
}

export function ExpensesSection({
  expenses,
  categories,
  selectedYM,
  onChangeYM,
  budgetConfig,
  settings,
  onOpenAdd,
  onEdit,
  onDelete,
  onJumpToBudget,
  onOpenWidget,
  getReceiptSignedUrl,
}: ExpensesSectionProps) {
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState<string>('All');
  const [typeFilter, setTypeFilter] = useState<'all' | 'daily' | 'extra'>('all');
  const [showCalendar, setShowCalendar] = useState(true);
  const [selectedDay, setSelectedDay] = useState<number | null>(null);
  const [receiptPreview, setReceiptPreview] = useState<string | null>(null);

  const decimals = settings.showDecimals ? 2 : 0;
  const hideAmounts = settings.hideAmounts;
  const sym = settings.currencySymbol;

  const { year, monthIndex0, label } = parseYearMonth(selectedYM);
  const daysInMonth = getDaysInMonth(year, monthIndex0);
  const rawFirstDay = new Date(year, monthIndex0, 1).getDay();
  const firstWeekdayOffset =
    settings.weekStartsOn === 'monday' ? (rawFirstDay === 0 ? 6 : rawFirstDay - 1) : rawFirstDay;
  const weekdayLabels =
    settings.weekStartsOn === 'monday'
      ? ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
      : ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

  const budgetStats = useMemo(
    () => computeMonthBudgetStats(expenses, selectedYM, budgetConfig),
    [expenses, selectedYM, budgetConfig]
  );

  const monthExpenses = useMemo(
    () => expenses.filter((e) => e.expenseDate.startsWith(selectedYM)),
    [expenses, selectedYM]
  );

  const dailyTotals = useMemo(() => {
    const map = new Map<number, number>();
    for (const e of monthExpenses) {
      if (e.isExtra && !budgetConfig.includeExtra) continue;
      const d = Number(e.expenseDate.slice(8, 10));
      map.set(d, (map.get(d) || 0) + e.amount);
    }
    return map;
  }, [monthExpenses, budgetConfig.includeExtra]);

  const regularTotal = useMemo(
    () => monthExpenses.filter((e) => !e.isExtra).reduce((s, e) => s + e.amount, 0),
    [monthExpenses]
  );
  const extraTotal = useMemo(
    () => monthExpenses.filter((e) => e.isExtra).reduce((s, e) => s + e.amount, 0),
    [monthExpenses]
  );

  const dailyTarget = budgetStats.targetDaily;

  const filteredExpenses = useMemo(() => {
    const q = search.trim().toLowerCase();
    return monthExpenses
      .filter((e) => {
        if (catFilter !== 'All' && e.categoryName !== catFilter) return false;
        if (typeFilter === 'daily' && e.isExtra) return false;
        if (typeFilter === 'extra' && !e.isExtra) return false;
        if (selectedDay !== null && Number(e.expenseDate.slice(8, 10)) !== selectedDay) return false;
        if (q) {
          const hay = `${e.categoryName} ${e.note} ${e.paymentMethod} ${e.tags.join(' ')}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => b.expenseDate.localeCompare(a.expenseDate) || b.createdAt.localeCompare(a.createdAt));
  }, [monthExpenses, catFilter, typeFilter, selectedDay, search]);

  const groupedByDate = useMemo(() => {
    const groups: { date: string; items: Expense[]; total: number }[] = [];
    const map = new Map<string, Expense[]>();
    for (const e of filteredExpenses) {
      const list = map.get(e.expenseDate) || [];
      list.push(e);
      map.set(e.expenseDate, list);
    }
    for (const [date, items] of map.entries()) {
      groups.push({
        date,
        items,
        total: items.reduce((s, i) => s + i.amount, 0),
      });
    }
    return groups;
  }, [filteredExpenses]);

  const handleOpenReceipt = async (e: Expense) => {
    if (e.receiptDataUrl) {
      setReceiptPreview(e.receiptDataUrl);
      return;
    }
    if (e.receiptPath) {
      const signed = await getReceiptSignedUrl(e.receiptPath);
      if (signed) setReceiptPreview(signed);
    }
  };

  const catStyleFor = (name: string) => {
    const cat = categories.find((c) => c.name === name);
    const style = PASTEL_STYLES[cat?.color ?? 'slate'] ?? PASTEL_STYLES.slate;
    return { icon: cat?.icon ?? '💳', style };
  };

  const formatGroupHeading = (iso: string) => {
    if (settings.dateFormat === 'YYYY-MM-DD') return iso;
    return new Date(`${iso}T00:00:00`).toLocaleDateString('en-IN', {
      weekday: 'short',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
  };

  return (
    <div className="space-y-5 animate-card-in">
      {/* Top Month Hero Card */}
      <div className="rounded-3xl pastel-hero-light p-5 sm:p-6 shadow-xs border border-black/[0.06] dark:border-white/[0.08]">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
          <div>
            <p className="type-eyebrow" style={{ color: 'var(--accent-primary)' }}>
              Monthly Spend
            </p>
            <h2 className="type-hero text-2xl sm:text-3xl font-bold text-[#141923] dark:text-white mt-0.5">
              {label}
            </h2>
          </div>

          <div className="flex items-center gap-2">
            <MonthYearPicker
              value={selectedYM}
              onChange={(ym) => {
                setSelectedDay(null);
                onChangeYM(ym);
              }}
              expenses={expenses}
            />
            {onOpenWidget && (
              <button
                type="button"
                onClick={() => {
                  playPopTick(settings.soundEffects);
                  onOpenWidget();
                }}
                className="p-2 rounded-2xl transition border border-black/5 dark:border-white/10 bg-white/90 dark:bg-[#1F2636] text-[#586377] tactile-press"
                title="Open Daily Mini-Widget"
                aria-label="Open Daily Mini-Widget"
              >
                <LayoutGrid className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                playPopTick(settings.soundEffects);
                setShowCalendar((s) => !s);
              }}
              className={`p-2 rounded-2xl transition border border-black/5 dark:border-white/10 tactile-press ${
                showCalendar
                  ? 'accent-soft-pill'
                  : 'bg-white/90 dark:bg-[#1F2636] text-[#586377]'
              }`}
              title="Toggle Calendar Heatmap"
            >
              <Calendar className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2.5 sm:gap-3">
          <div className="rounded-2xl bg-[#E6F4EE]/95 dark:bg-[#1E332B]/85 p-3 sm:p-3.5 border border-[#BCE2D2]/60 dark:border-transparent flex flex-col justify-between min-w-0">
            <span className="type-eyebrow text-[10px] sm:text-[11px] text-[#256750] dark:text-[#84D1B5] whitespace-nowrap truncate block">
              Daily
            </span>
            <p className="font-num text-[clamp(0.95rem,3.6vw,1.25rem)] font-bold tabular-nums tracking-tight whitespace-nowrap leading-none text-[#141923] dark:text-white mt-2">
              {formatINR(regularTotal, hideAmounts, decimals, sym)}
            </p>
          </div>
          <div className="rounded-2xl bg-[#EFEAFF]/95 dark:bg-[#2B2542]/85 p-3 sm:p-3.5 border border-[#D4C8FA]/60 dark:border-transparent flex flex-col justify-between min-w-0">
            <span className="type-eyebrow text-[10px] sm:text-[11px] text-[#563DA8] dark:text-[#C5B6FF] whitespace-nowrap truncate block">
              Extra
            </span>
            <p className="font-num text-[clamp(0.95rem,3.6vw,1.25rem)] font-bold tabular-nums tracking-tight whitespace-nowrap leading-none text-[#141923] dark:text-white mt-2">
              {formatINR(extraTotal, hideAmounts, decimals, sym)}
            </p>
          </div>
          <div className="rounded-2xl bg-[#E8F2FF]/95 dark:bg-[#1E2E45]/85 p-3 sm:p-3.5 border border-[#C3DCFC]/60 dark:border-transparent flex flex-col justify-between min-w-0">
            <span className="type-eyebrow text-[10px] sm:text-[11px] text-[#25589E] dark:text-[#8FC0FF] whitespace-nowrap truncate block">
              Total
            </span>
            <p className="font-num text-[clamp(0.95rem,3.6vw,1.25rem)] font-bold tabular-nums tracking-tight whitespace-nowrap leading-none text-[#141923] dark:text-white mt-2">
              {formatINR(regularTotal + extraTotal, hideAmounts, decimals, sym)}
            </p>
          </div>
        </div>

        {/* Short Budget Pace Strip (Max Allowed / Day & Daily Avg) */}
        <button
          type="button"
          onClick={() => {
            playPopTick(settings.soundEffects);
            onJumpToBudget();
          }}
          className="mt-3 block w-full text-left px-3.5 py-3 rounded-2xl bg-white/85 dark:bg-[#1F2636]/90 border border-black/[0.05] dark:border-white/[0.08] text-xs hover:opacity-95 tactile-press"
          title="Open Budget details"
        >
          <div className="grid grid-cols-2 gap-3 items-center">
            <div className="flex items-center gap-1.5 min-w-0">
              <Gauge className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--accent-primary)' }} />
              <div className="min-w-0 leading-snug">
                <span className="block text-[10px] font-semibold uppercase tracking-wide text-[#586377] dark:text-[#A6B1C4] whitespace-nowrap">
                  Max Allowed / Day
                </span>
                <strong className="font-num text-xs sm:text-sm text-[#256750] dark:text-[#84D1B5] whitespace-nowrap block">
                  {formatINR(budgetStats.maxAllowedPerDay, hideAmounts, decimals, sym)}
                </strong>
              </div>
            </div>
            <div className="min-w-0 text-right leading-snug">
              <span className="block text-[10px] font-semibold uppercase tracking-wide text-[#586377] dark:text-[#A6B1C4] whitespace-nowrap">
                Daily Avg ({formatINR(budgetStats.targetDaily, hideAmounts, 0, sym)} goal)
              </span>
              <strong className="font-num text-xs sm:text-sm text-[#25589E] dark:text-[#8FC0FF] whitespace-nowrap block">
                {formatINR(budgetStats.dailyAverage, hideAmounts, decimals, sym)}
              </strong>
            </div>
          </div>
        </button>

        <div className="flex flex-wrap gap-2 mt-4">
          <button
            type="button"
            onClick={() => onOpenAdd()}
            className="flex-1 min-w-[140px] py-2.5 px-4 rounded-2xl accent-btn text-xs font-semibold flex items-center justify-center gap-1.5 shadow-xs tactile-press"
          >
            <Plus className="w-4 h-4" /> Add Expense
          </button>
          <button
            type="button"
            onClick={() => onOpenAdd({ paymentMethod: settings.defaultPaymentMethod })}
            className="py-2.5 px-4 rounded-2xl bg-[#E8F2FF] dark:bg-[#1E2E45] text-[#2E64AD] dark:text-[#8FC0FF] text-xs font-semibold flex items-center gap-1.5 tactile-press"
          >
            <ClipboardPaste className="w-3.5 h-3.5" /> BHIM / UPI Quick Fill
          </button>
        </div>
      </div>

      {/* Calendar Heatmap */}
      {showCalendar && (
        <div className="rounded-3xl bg-white dark:bg-[#161B26] p-4 sm:p-5 shadow-xs border border-black/[0.06] dark:border-white/[0.08]">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <span className="font-heading text-sm font-bold text-[#141923] dark:text-white">
                Daily Spend Heatmap (<span className="font-num">{daysInMonth}</span> days)
              </span>
              {selectedDay !== null && (
                <button
                  type="button"
                  onClick={() => setSelectedDay(null)}
                  className="px-2 py-0.5 rounded-full bg-[#EFEAFF] dark:bg-[#2B2542] text-[#6248B5] dark:text-[#C5B6FF] text-[11px] font-semibold"
                >
                  Day <span className="font-num">{selectedDay}</span> ✕
                </button>
              )}
            </div>
            <div className="flex items-center gap-2 text-[10px] text-[#586377] dark:text-[#A6B1C4]">
              <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-[#5EA38C]" /> Low</span>
              <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-[#E5A93C]" /> Warm</span>
              <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-[#E27D9E]" /> High</span>
            </div>
          </div>

          <div className="grid grid-cols-7 gap-1.5 text-center text-[10px] font-semibold text-[#586377] dark:text-[#A6B1C4] mb-1.5">
            {weekdayLabels.map((d) => (
              <div key={d}>{d}</div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1.5">
            {Array.from({ length: firstWeekdayOffset }).map((_, idx) => (
              <div key={`pad-${idx}`} />
            ))}
            {Array.from({ length: daysInMonth }, (_, i) => i + 1).map((day) => {
              const amt = dailyTotals.get(day) || 0;
              const isSelected = selectedDay === day;
              let tone = 'bg-[#F5F7FC] dark:bg-[#1F2636] text-[#586377] dark:text-[#A6B1C4]';
              if (amt > 0 && amt <= dailyTarget) {
                tone = 'bg-[#E6F4EE] dark:bg-[#1E332B] text-[#2D755C] dark:text-[#84D1B5]';
              } else if (amt > dailyTarget && amt <= dailyTarget * 1.6) {
                tone = 'bg-[#FFF5DF] dark:bg-[#382F1B] text-[#A66E12] dark:text-[#F5CC7A]';
              } else if (amt > dailyTarget * 1.6) {
                tone = 'bg-[#FFEAF1] dark:bg-[#3B222C] text-[#B5436B] dark:text-[#FF9EBF]';
              }

              return (
                <button
                  key={day}
                  type="button"
                  onClick={() => {
                    playPopTick(settings.soundEffects);
                    setSelectedDay(isSelected ? null : day);
                  }}
                  className={`rounded-2xl py-1.5 px-1 flex flex-col items-center justify-center transition ${tone} ${
                    isSelected ? 'ring-2 ring-[#5EA38C] scale-105' : 'hover:opacity-85'
                  }`}
                >
                  <span className="font-num text-[11px] font-semibold">{day}</span>
                  <span className="font-num text-[9px] tabular-nums truncate max-w-full">
                    {amt > 0 ? (hideAmounts ? '••' : `${sym}${Math.round(amt)}`) : '·'}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Search & Filters */}
      <div className="space-y-2.5">
        <div className="flex gap-2">
          <div className="relative flex-1">
            <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-[#586377]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search food, chai, Zomato, #tag, UPI..."
              className="w-full pl-10 pr-4 py-2.5 rounded-2xl bg-white dark:bg-[#161B26] text-xs outline-none border border-black/[0.06] dark:border-white/[0.08]"
            />
          </div>
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value as 'all' | 'daily' | 'extra')}
            className="px-3 py-2.5 rounded-2xl bg-white dark:bg-[#161B26] text-xs font-semibold outline-none border border-black/[0.06] dark:border-white/[0.08]"
          >
            <option value="all">All Types</option>
            <option value="daily">Daily Only</option>
            <option value="extra">Extra Only</option>
          </select>
        </div>

        <div className="flex gap-1.5 overflow-x-auto pb-1">
          <button
            type="button"
            onClick={() => setCatFilter('All')}
            className={`px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition ${
              catFilter === 'All'
                ? 'bg-[#141923] text-white dark:bg-white dark:text-[#141923]'
                : 'bg-white dark:bg-[#161B26] text-[#586377] dark:text-[#A6B1C4]'
            }`}
          >
            All Categories
          </button>
          {categories.map((cat) => {
            const style = PASTEL_STYLES[cat.color] ?? PASTEL_STYLES.slate;
            const active = catFilter === cat.name;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setCatFilter(cat.name)}
                className={`px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap flex items-center gap-1 transition ${
                  active
                    ? `${style.bg} ${style.darkBg} ${style.text} ${style.darkText} ring-2 ${style.ring}`
                    : 'bg-white dark:bg-[#161B26] text-[#586377] dark:text-[#A6B1C4]'
                }`}
              >
                <span>{cat.icon}</span>
                <span>{cat.name}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Expense List */}
      {groupedByDate.length === 0 ? (
        <div className="rounded-3xl bg-white dark:bg-[#161B26] p-8 text-center border border-black/[0.06] dark:border-white/[0.08]">
          <div className="w-12 h-12 rounded-2xl accent-soft-pill flex items-center justify-center mx-auto mb-3">
            <Receipt className="w-6 h-6" />
          </div>
          <p className="font-heading text-sm font-bold text-[#141923] dark:text-white">
            No expenses here yet
          </p>
          <p className="text-xs text-[#586377] dark:text-[#A6B1C4] mt-1">
            Tap “Add Expense” or import your 2026 Excel sheet in Analytics.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {groupedByDate.map((group) => (
            <div
              key={group.date}
              className="rounded-3xl bg-white dark:bg-[#161B26] p-4 shadow-xs border border-black/[0.06] dark:border-white/[0.08] animate-card-in"
            >
              <div className="flex items-center justify-between pb-2.5 mb-2 border-b border-black/5 dark:border-white/5">
                <span className="text-xs font-semibold text-[#586377] dark:text-[#A6B1C4]">
                  {formatGroupHeading(group.date)}
                </span>
                <span className="font-num text-xs font-bold tabular-nums text-[#141923] dark:text-white">
                  {formatINR(group.total, hideAmounts, decimals, sym)}
                </span>
              </div>

              <div className="divide-y divide-black/5 dark:divide-white/5">
                {group.items.map((item) => {
                  const { icon, style } = catStyleFor(item.categoryName);
                  return (
                    <div
                      key={item.id}
                      className={`${settings.compactList ? 'py-1.5' : 'py-2.5'} flex items-center justify-between gap-3`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className={`${settings.compactList ? 'w-8 h-8 text-sm' : 'w-10 h-10 text-base'} rounded-2xl shrink-0 flex items-center justify-center ${style.bg} ${style.darkBg}`}
                        >
                          {icon}
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="text-sm font-semibold text-[#141923] dark:text-white truncate">
                              {item.note || item.categoryName}
                            </span>
                            {item.isExtra && (
                              <span className="px-1.5 py-0.5 rounded-md text-[10px] font-semibold bg-[#EFEAFF] dark:bg-[#2B2542] text-[#6248B5] dark:text-[#C5B6FF]">
                                Extra
                              </span>
                            )}
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[#586377] dark:text-[#A6B1C4]">
                            <span>{item.categoryName}</span>
                            <span>•</span>
                            <span>{item.paymentMethod}</span>
                            {item.tags.map((t) => (
                              <span key={t} style={{ color: 'var(--accent-primary)' }}>
                                #{t}
                              </span>
                            ))}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <span className="font-num text-sm font-bold tabular-nums text-[#141923] dark:text-white mr-1">
                          {formatINR(item.amount, hideAmounts, decimals, sym)}
                        </span>
                        {(item.receiptDataUrl || item.receiptPath) && (
                          <button
                            type="button"
                            onClick={() => handleOpenReceipt(item)}
                            className="p-1.5 rounded-xl hover:bg-black/5 dark:hover:bg-white/10 text-[#6E9FE0]"
                            title="View receipt"
                          >
                            <ImageIcon className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onEdit(item)}
                          className="p-1.5 rounded-xl hover:bg-black/5 dark:hover:bg-white/10 text-[#586377]"
                          title="Edit"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDelete(item.id)}
                          className="p-1.5 rounded-xl hover:bg-rose-50 dark:hover:bg-rose-950/40 text-rose-500"
                          title="Delete"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}

      {receiptPreview && (
        <div
          className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
          onClick={() => setReceiptPreview(null)}
        >
          <div className="relative max-w-md w-full bg-white dark:bg-[#161B26] rounded-3xl p-3">
            <button
              type="button"
              onClick={() => setReceiptPreview(null)}
              className="absolute top-4 right-4 p-2 rounded-full bg-black/50 text-white"
            >
              <X className="w-4 h-4" />
            </button>
            <img src={receiptPreview} alt="Receipt" className="w-full rounded-2xl max-h-[75vh] object-contain" />
          </div>
        </div>
      )}
    </div>
  );
}
