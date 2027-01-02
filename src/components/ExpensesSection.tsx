import { useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  ClipboardPaste,
  Edit3,
  Image as ImageIcon,
  LayoutGrid,
  Plus,
  Receipt,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { PASTEL_STYLES, PAYMENT_METHODS } from '../lib/constants';
import {
  computeMonthBudgetStats,
  formatDateDMY,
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
  initialCatFilter?: string | null;
  onClearInitialCatFilter?: () => void;
  onLoadSampleData?: () => void;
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
  initialCatFilter,
  onClearInitialCatFilter,
  onLoadSampleData,
  onOpenAdd,
  onEdit,
  onDelete,
  onJumpToBudget,
  onOpenWidget,
  getReceiptSignedUrl,
}: ExpensesSectionProps) {
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState<string>(() => initialCatFilter || 'All');
  const [typeFilter, setTypeFilter] = useState<'all' | 'daily' | 'extra'>('all');
  const [methodFilter, setMethodFilter] = useState<string>('All');
  const [showCalendar, setShowCalendar] = useState(false);
  const [selectedDay, setSelectedDay] = useState<number | null>(null);
  const [visibleLimit, setVisibleLimit] = useState(60);
  const [receiptPreview, setReceiptPreview] = useState<string | null>(null);

  useEffect(() => {
    if (!initialCatFilter) return;
    const target = initialCatFilter;
    const timer = window.setTimeout(() => {
      setCatFilter(target);
      setSelectedDay(null);
      onClearInitialCatFilter?.();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [initialCatFilter, onClearInitialCatFilter]);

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

  const dailyTarget = budgetStats.targetDaily;

  const paymentMethodOptions = useMemo(() => {
    const set = new Set<string>(PAYMENT_METHODS);
    for (const e of monthExpenses) {
      if (e.paymentMethod) set.add(e.paymentMethod);
    }
    return Array.from(set);
  }, [monthExpenses]);

  const filteredExpenses = useMemo(() => {
    const q = search.trim().toLowerCase();
    return monthExpenses
      .filter((e) => {
        if (catFilter !== 'All' && e.categoryName !== catFilter) return false;
        if (typeFilter === 'daily' && e.isExtra) return false;
        if (typeFilter === 'extra' && !e.isExtra) return false;
        if (methodFilter !== 'All' && e.paymentMethod !== methodFilter) return false;
        if (selectedDay !== null && Number(e.expenseDate.slice(8, 10)) !== selectedDay) return false;
        if (q) {
          const hay = `${e.categoryName} ${e.note} ${e.paymentMethod} ${e.tags.join(' ')}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => b.expenseDate.localeCompare(a.expenseDate) || b.createdAt.localeCompare(a.createdAt));
  }, [monthExpenses, catFilter, typeFilter, methodFilter, selectedDay, search]);

  const paginatedExpenses = useMemo(
    () => filteredExpenses.slice(0, visibleLimit),
    [filteredExpenses, visibleLimit]
  );

  const groupedByDate = useMemo(() => {
    const groups: { date: string; items: Expense[]; total: number }[] = [];
    const map = new Map<string, Expense[]>();
    for (const e of paginatedExpenses) {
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
  }, [paginatedExpenses]);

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
    const weekday = new Date(`${iso}T00:00:00`).toLocaleDateString('en-IN', {
      weekday: 'short',
    });
    return `${weekday}, ${formatDateDMY(iso)}`;
  };

  return (
    <div className="space-y-4 animate-card-in">
      {/* Bold Minimalist Hero: Today's Spend | Max Allowed | Daily Avg */}
      <div
        data-tour="expenses-hero"
        className="rounded-3xl pastel-hero-light p-4 sm:p-5 shadow-xs border border-black/[0.06] dark:border-white/[0.08] space-y-3.5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div>
            <p className="type-eyebrow" style={{ color: 'var(--accent-primary)' }}>
              Daily Ledger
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
              title={showCalendar ? 'Hide Calendar Heatmap' : 'Show Calendar Heatmap'}
              aria-label="Toggle Calendar Heatmap"
            >
              <Calendar className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Clean 3-Card Strip: Today's Spend | Max Allowed | Daily Avg */}
        <div className="grid grid-cols-3 gap-2 sm:gap-2.5">
          <div className="rounded-2xl bg-[#FFEFE6]/95 dark:bg-[#2F211B]/90 px-2 py-3 sm:p-3.5 border border-[#F7CBB2]/50 dark:border-transparent flex flex-col justify-between min-w-0">
            <span className="font-label text-[11px] sm:text-xs font-bold leading-tight text-[#A84D24] dark:text-[#FFB08A] whitespace-nowrap block">
              Today’s Spend
            </span>
            <p className="font-num text-[clamp(0.95rem,3.6vw,1.3rem)] font-bold tabular-nums tracking-tight whitespace-nowrap leading-none text-[#141923] dark:text-white mt-2">
              {formatINR(budgetStats.todaySpent, hideAmounts, decimals, sym)}
            </p>
          </div>

          <button
            type="button"
            onClick={() => {
              playPopTick(settings.soundEffects);
              onJumpToBudget();
            }}
            className="rounded-2xl bg-[#E6F4EE]/95 dark:bg-[#1E332B]/90 px-2 py-3 sm:p-3.5 border border-[#BCE2D2]/50 dark:border-transparent flex flex-col justify-between min-w-0 text-left hover:opacity-90 tactile-press"
            title="Open Budget details"
          >
            <span className="font-label text-[11px] sm:text-xs font-bold leading-tight text-[#256750] dark:text-[#84D1B5] whitespace-nowrap block w-full">
              Max Allowed
            </span>
            <div className="mt-2 w-full">
              <p className="font-num text-[clamp(0.95rem,3.6vw,1.3rem)] font-bold tabular-nums tracking-tight whitespace-nowrap leading-none text-[#141923] dark:text-white">
                {formatINR(budgetStats.maxAllowedPerDay, hideAmounts, decimals, sym)}
              </p>
              <span className="text-[10.5px] font-medium text-[#256750]/85 dark:text-[#84D1B5]/85 block mt-0.5">
                left today
              </span>
            </div>
          </button>

          <div className="rounded-2xl bg-[#E8F2FF]/95 dark:bg-[#1E2E45]/90 px-2 py-3 sm:p-3.5 border border-[#C3DCFC]/50 dark:border-transparent flex flex-col justify-between min-w-0">
            <span className="font-label text-[11px] sm:text-xs font-bold leading-tight text-[#25589E] dark:text-[#8FC0FF] whitespace-nowrap block">
              Daily Avg
            </span>
            <div className="mt-2">
              <p className="font-num text-[clamp(0.95rem,3.6vw,1.3rem)] font-bold tabular-nums tracking-tight whitespace-nowrap leading-none text-[#141923] dark:text-white">
                {formatINR(budgetStats.dailyAverage, hideAmounts, decimals, sym)}
              </p>
              <span className="text-[10.5px] font-medium text-[#25589E]/85 dark:text-[#8FC0FF]/85 block mt-0.5">
                goal {formatINR(budgetStats.targetDaily, hideAmounts, 0, sym)}
              </span>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => onOpenAdd()}
            className="py-2.5 px-4 rounded-2xl accent-btn text-xs font-semibold flex items-center justify-center gap-1.5 shadow-xs tactile-press"
          >
            <Plus className="w-4 h-4" /> Add Expense
          </button>
          <button
            type="button"
            onClick={() => onOpenAdd({ paymentMethod: settings.defaultPaymentMethod })}
            className="py-2.5 px-4 rounded-2xl btn-soft text-xs font-semibold flex items-center justify-center gap-1.5 tactile-press"
          >
            <ClipboardPaste className="w-3.5 h-3.5" /> BHIM Quick Fill
          </button>
        </div>
      </div>

      {/* Calendar Heatmap */}
      {showCalendar && (
        <div className="rounded-3xl bg-white dark:bg-[#161B26] p-4 sm:p-5 shadow-xs border border-black/[0.06] dark:border-white/[0.08]">
          <div className="flex items-center justify-between gap-2 mb-3">
            <div className="flex items-center gap-2">
              <h3 className="font-heading text-sm font-bold text-[#141923] dark:text-white">
                Daily Spend Heatmap (<span className="font-num">{daysInMonth}</span> days)
              </h3>
              {selectedDay !== null && (
                <button
                  type="button"
                  onClick={() => setSelectedDay(null)}
                  className="px-2.5 py-1 rounded-full btn-soft text-xs font-semibold"
                >
                  Day <span className="font-num">{selectedDay}</span> ✕
                </button>
              )}
            </div>
            <div className="flex items-center gap-2.5 text-xs text-[#586377] dark:text-[#A6B1C4]">
              <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-[#5EA38C]" /> Low</span>
              <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-[#E5A93C]" /> Warm</span>
              <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-[#E27D9E]" /> High</span>
            </div>
          </div>

          <div className="grid grid-cols-7 gap-1.5 text-center text-xs font-semibold text-[#586377] dark:text-[#A6B1C4] mb-1.5">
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
                  className={`rounded-2xl py-2 px-1 flex flex-col items-center justify-center gap-0.5 transition ${tone} ${
                    isSelected ? 'ring-2 ring-[#5EA38C] scale-105' : 'hover:opacity-85'
                  }`}
                >
                  <span className="font-num text-[10px] font-medium opacity-75 leading-none">{day}</span>
                  <span className="font-num text-xs font-bold tabular-nums leading-tight truncate max-w-full">
                    {hideAmounts ? '••' : `${sym}${amt > 0 ? Math.round(amt) : 0}`}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Search & Filters */}
      <div className="space-y-2.5">
        <div className="flex flex-wrap gap-2">
          <div className="relative flex-1 min-w-[160px]">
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
            aria-label="Filter by expense type"
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value as 'all' | 'daily' | 'extra')}
            className="px-3 py-2.5 rounded-2xl bg-white dark:bg-[#161B26] text-xs font-semibold outline-none border border-black/[0.06] dark:border-white/[0.08]"
          >
            <option value="all">All Types</option>
            <option value="daily">Daily Only</option>
            <option value="extra">Extra Only</option>
          </select>
          <select
            aria-label="Filter by payment method"
            value={methodFilter}
            onChange={(e) => {
              playPopTick(settings.soundEffects);
              setMethodFilter(e.target.value);
            }}
            className="px-3 py-2.5 rounded-2xl bg-white dark:bg-[#161B26] text-xs font-semibold outline-none border border-black/[0.06] dark:border-white/[0.08]"
          >
            <option value="All">All Payments</option>
            {paymentMethodOptions.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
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
            Tap “Add Expense” or import your Excel/CSV statement in Settings.
          </p>
          {expenses.length === 0 && onLoadSampleData && (
            <button
              type="button"
              onClick={() => {
                playPopTick(settings.soundEffects);
                onLoadSampleData();
              }}
              className="mt-4 px-4 py-2 rounded-2xl btn-soft text-xs font-bold inline-flex items-center gap-1.5 tactile-press"
            >
              Try Sample Data
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-2.5">
          {groupedByDate.map((group) => (
            <div
              key={group.date}
              className="rounded-3xl bg-white dark:bg-[#161B26] px-4 py-3 shadow-xs border border-black/[0.06] dark:border-white/[0.08] animate-card-in"
            >
              <div className="flex items-center justify-between pb-1.5 mb-1 border-b border-black/5 dark:border-white/5">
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
                  const isImported =
                    item.tags.includes('imported-excel') || /\(imported\)$/i.test(item.note);
                  const cleanTitle =
                    item.note &&
                    !/^[A-Za-z]+\s+(Day\s+\d+|Extra Expenses)\s*\(Imported\)$/i.test(item.note)
                      ? item.note
                      : item.categoryName;
                  return (
                    <div
                      key={item.id}
                      className={`${settings.compactList ? 'py-1.5' : 'py-2'} flex items-center justify-between gap-3`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div
                          className={`${settings.compactList ? 'w-8 h-8 text-sm' : 'w-9 h-9 text-base'} rounded-2xl shrink-0 flex items-center justify-center ${style.bg} ${style.darkBg}`}
                        >
                          {icon}
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="text-sm font-semibold text-[#141923] dark:text-white truncate">
                              {cleanTitle}
                            </span>
                            {isImported && (
                              <span className="px-1.5 py-0.5 rounded-md text-xs font-medium bg-[#F5F7FC] dark:bg-[#1F2636] text-[#586377] dark:text-[#A6B1C4]">
                                Imported
                              </span>
                            )}
                            {item.isExtra && (
                              <span className="px-1.5 py-0.5 rounded-md text-xs font-semibold bg-[#EFEAFF] dark:bg-[#2B2542] text-[#6248B5] dark:text-[#C5B6FF]">
                                Extra
                              </span>
                            )}
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5 text-xs text-[#586377] dark:text-[#A6B1C4]">
                            <span>{item.categoryName}</span>
                            <span>•</span>
                            <span>{item.paymentMethod}</span>
                            {item.tags
                              .filter((t) => t !== 'imported-excel')
                              .map((t) => (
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
                            className="p-2.5 rounded-xl hover:bg-black/5 dark:hover:bg-white/10 text-[#6E9FE0]"
                            title="View receipt"
                            aria-label="View receipt"
                          >
                            <ImageIcon className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onEdit(item)}
                          className="p-2.5 rounded-xl hover:bg-black/5 dark:hover:bg-white/10 text-[#586377]"
                          title="Edit"
                          aria-label="Edit expense"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDelete(item.id)}
                          className="p-2.5 rounded-xl hover:bg-rose-50 dark:hover:bg-rose-950/40 text-rose-500"
                          title="Delete"
                          aria-label="Delete expense"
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

          {filteredExpenses.length > visibleLimit && (
            <div className="pt-1 flex justify-center">
              <button
                type="button"
                onClick={() => {
                  playPopTick(settings.soundEffects);
                  setVisibleLimit((n) => n + 60);
                }}
                className="px-4 py-2.5 rounded-2xl btn-ghost border border-black/8 dark:border-white/10 text-xs font-semibold tactile-press"
              >
                Show Older Expenses (<span className="font-num">{filteredExpenses.length - visibleLimit}</span> more)
              </button>
            </div>
          )}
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
