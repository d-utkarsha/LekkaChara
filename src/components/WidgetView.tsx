import { useState } from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  Gauge,
  Plus,
  Smartphone,
  Sparkles,
} from 'lucide-react';
import { computeMonthBudgetStats, formatINR, toISODate, toYearMonth } from '../lib/finance';
import { playPopTick, triggerHaptic } from '../lib/sound';
import type { AppSettings, Category, Expense, MonthlyBudget } from '../types';

interface WidgetViewProps {
  expenses: Expense[];
  categories: Category[];
  budgetConfig: MonthlyBudget;
  settings: AppSettings;
  onQuickLog: (data: Omit<Expense, 'id' | 'createdAt'>) => Promise<void>;
  onOpenCustomAdd: () => void;
  onExitWidget: () => void;
}

type WidgetSlotSize = '2x4' | '4x4';

const PRESET_TAPS: { amount: number; label: string; category: string; emoji: string }[] = [
  { amount: 20, label: 'Chai', category: 'Food', emoji: '☕' },
  { amount: 50, label: 'Auto', category: 'Travel', emoji: '🛺' },
  { amount: 100, label: 'Snack', category: 'Food', emoji: '🍪' },
  { amount: 200, label: 'Meal', category: 'Food', emoji: '🍽️' },
];

export function WidgetView({
  expenses,
  categories,
  budgetConfig,
  settings,
  onQuickLog,
  onOpenCustomAdd,
  onExitWidget,
}: WidgetViewProps) {
  const [slotSize, setSlotSize] = useState<WidgetSlotSize>('4x4');
  const [loggingIdx, setLoggingIdx] = useState<number | null>(null);
  const [copiedUrl, setCopiedUrl] = useState(false);

  const [today] = useState(() => new Date());
  const ym = toYearMonth(today);
  const isoToday = toISODate(today);
  const stats = computeMonthBudgetStats(expenses, ym, budgetConfig, today);
  const sym = settings.currencySymbol ?? '₹';
  const dec = settings.showDecimals ? 2 : 0;
  const hide = settings.hideAmounts;

  const todayEntries = expenses.filter((e) => e.expenseDate === isoToday).slice(0, 2);

  const handlePresetTap = async (preset: (typeof PRESET_TAPS)[number], idx: number) => {
    setLoggingIdx(idx);
    try {
      const matched = categories.find((c) => c.name === preset.category);
      await onQuickLog({
        amount: preset.amount,
        expenseDate: isoToday,
        categoryId: matched?.id ?? null,
        categoryName: matched?.name ?? preset.category,
        isExtra: false,
        paymentMethod: settings.defaultPaymentMethod,
        note: preset.label,
        tags: ['widget'],
      });
    } finally {
      setLoggingIdx(null);
    }
  };

  const handleCopyWidgetUrl = async () => {
    playPopTick(settings.soundEffects);
    const widgetUrl = `${window.location.origin}${window.location.pathname}?widget=1`;
    await navigator.clipboard.writeText(widgetUrl);
    setCopiedUrl(true);
    setTimeout(() => setCopiedUrl(false), 2200);
  };

  return (
    <div className="max-w-md mx-auto space-y-4 animate-card-in">
      {/* Header + 2x4 / 4x4 Layout Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-1">
        <div className="flex items-center gap-1 p-1 rounded-2xl bg-white dark:bg-[#161B26] border border-black/[0.06] dark:border-white/[0.08]">
          {(['2x4', '4x4'] as const).map((sz) => (
            <button
              key={sz}
              type="button"
              onClick={() => {
                playPopTick(settings.soundEffects);
                setSlotSize(sz);
              }}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold tactile-press ${
                slotSize === sz
                  ? 'accent-btn shadow-2xs'
                  : 'text-[#586377] dark:text-[#A6B1C4]'
              }`}
            >
              {sz === '2x4' ? '2×4 Compact' : '4×4 Card'}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => {
            playPopTick(settings.soundEffects);
            onExitWidget();
          }}
          className="px-3 py-1.5 rounded-xl bg-white dark:bg-[#161B26] text-xs font-semibold text-[#141923] dark:text-white flex items-center gap-1 border border-black/[0.06] dark:border-white/[0.08] tactile-press"
        >
          <span>Full App</span>
          <ExternalLink className="w-3 h-3" />
        </button>
      </div>

      {/* WIDGET SURFACE */}
      {slotSize === '2x4' ? (
        /* 2x4 COMPACT HORIZONTAL STRIP */
        <div className="rounded-3xl pastel-hero-light p-4 shadow-md border border-black/[0.07] dark:border-white/[0.1] space-y-3">
          <div className="grid grid-cols-3 gap-2">
            <div className="rounded-2xl bg-white/85 dark:bg-[#1F2636]/90 px-2.5 py-2 flex flex-col justify-between min-w-0">
              <span className="type-eyebrow text-[9px] text-[#256750] dark:text-[#84D1B5] whitespace-nowrap truncate">
                Max / Day
              </span>
              <p className="font-num text-[clamp(0.9rem,3.4vw,1.1rem)] font-bold tabular-nums leading-none whitespace-nowrap text-[#141923] dark:text-white mt-1.5">
                {formatINR(stats.maxAllowedPerDay, hide, dec, sym)}
              </p>
            </div>
            <div className="rounded-2xl bg-white/85 dark:bg-[#1F2636]/90 px-2.5 py-2 flex flex-col justify-between min-w-0">
              <span className="type-eyebrow text-[9px] text-[#25589E] dark:text-[#8FC0FF] whitespace-nowrap truncate">
                Daily Avg
              </span>
              <p className="font-num text-[clamp(0.9rem,3.4vw,1.1rem)] font-bold tabular-nums leading-none whitespace-nowrap text-[#141923] dark:text-white mt-1.5">
                {formatINR(stats.dailyAverage, hide, dec, sym)}
              </p>
            </div>
            <div className="rounded-2xl bg-white/85 dark:bg-[#1F2636]/90 px-2.5 py-2 flex flex-col justify-between min-w-0">
              <span className="type-eyebrow text-[9px] text-[#A84D24] dark:text-[#FFB08A] whitespace-nowrap truncate">
                Today
              </span>
              <p className="font-num text-[clamp(0.9rem,3.4vw,1.1rem)] font-bold tabular-nums leading-none whitespace-nowrap text-[#141923] dark:text-white mt-1.5">
                {formatINR(stats.todaySpent, hide, dec, sym)}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-4 gap-1.5">
            {PRESET_TAPS.slice(0, 3).map((p, idx) => (
              <button
                key={p.label}
                type="button"
                disabled={loggingIdx !== null}
                onClick={() => void handlePresetTap(p, idx)}
                className="py-2 px-1.5 rounded-xl bg-white/95 dark:bg-[#1F2636] border border-black/[0.06] dark:border-white/[0.08] text-[11px] font-bold font-num text-[#141923] dark:text-white flex items-center justify-center gap-1 tactile-press"
              >
                <span>{p.emoji}</span>
                <span>+{sym}{p.amount}</span>
              </button>
            ))}
            <button
              type="button"
              onClick={() => {
                triggerHaptic(10);
                onOpenCustomAdd();
              }}
              className="py-2 px-1.5 rounded-xl accent-btn text-[11px] font-bold flex items-center justify-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" /> Add
            </button>
          </div>
        </div>
      ) : (
        /* 4x4 FULL WIDGET CARD (NO GOAL/STREAK) */
        <div className="rounded-3xl pastel-hero-light p-5 shadow-md border border-black/[0.07] dark:border-white/[0.1] space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <img src="./icon-192.png" alt="LekkaChara" className="w-8 h-8 rounded-xl shadow-xs shrink-0" />
              <div className="min-w-0">
                <p className="type-eyebrow text-[10px]" style={{ color: 'var(--accent-primary)' }}>
                  4×4 Daily Widget
                </p>
                <h2 className="type-hero text-lg font-bold text-[#141923] dark:text-white leading-tight">
                  Today&apos;s Allowance
                </h2>
              </div>
            </div>
            <span className="px-2.5 py-1 rounded-full accent-soft-pill font-num text-[11px] font-bold whitespace-nowrap">
              {stats.daysRemaining}d left
            </span>
          </div>

          {/* 3 Aligned KPI Tiles */}
          <div className="grid grid-cols-3 gap-2.5">
            <div className="rounded-2xl bg-[#E6F4EE]/95 dark:bg-[#1E332B]/90 p-3 flex flex-col justify-between min-w-0 border border-[#BCE2D2]/60 dark:border-transparent">
              <span className="type-eyebrow text-[9.5px] text-[#256750] dark:text-[#84D1B5] whitespace-nowrap truncate">
                Max / Day
              </span>
              <p className="font-num text-[clamp(0.95rem,3.6vw,1.2rem)] font-bold tabular-nums whitespace-nowrap leading-none text-[#141923] dark:text-white mt-2">
                {formatINR(stats.maxAllowedPerDay, hide, dec, sym)}
              </p>
            </div>

            <div className="rounded-2xl bg-[#E8F2FF]/95 dark:bg-[#1E2E45]/90 p-3 flex flex-col justify-between min-w-0 border border-[#C3DCFC]/60 dark:border-transparent">
              <span className="type-eyebrow text-[9.5px] text-[#25589E] dark:text-[#8FC0FF] whitespace-nowrap truncate">
                Daily Avg
              </span>
              <p className="font-num text-[clamp(0.95rem,3.6vw,1.2rem)] font-bold tabular-nums whitespace-nowrap leading-none text-[#141923] dark:text-white mt-2">
                {formatINR(stats.dailyAverage, hide, dec, sym)}
              </p>
            </div>

            <div className="rounded-2xl bg-[#FFEFE6]/90 dark:bg-[#2F211B]/90 p-3 flex flex-col justify-between min-w-0">
              <span className="type-eyebrow text-[9.5px] text-[#A84D24] dark:text-[#FFB08A] whitespace-nowrap truncate">
                Spent Today
              </span>
              <p className="font-num text-[clamp(0.95rem,3.6vw,1.2rem)] font-bold tabular-nums whitespace-nowrap leading-none text-[#141923] dark:text-white mt-2">
                {formatINR(stats.todaySpent, hide, dec, sym)}
              </p>
            </div>
          </div>

          {/* Monthly Remaining Strip */}
          <div className="rounded-2xl bg-white/85 dark:bg-[#1F2636]/90 p-3 space-y-1.5 border border-black/[0.04] dark:border-white/[0.06]">
            <div className="flex items-center justify-between text-[11px] font-semibold">
              <span className="flex items-center gap-1.5 text-[#586377] dark:text-[#A6B1C4]">
                <Gauge className="w-3.5 h-3.5" style={{ color: 'var(--accent-primary)' }} />
                Month left:{' '}
                <strong className="font-num text-[#141923] dark:text-white">
                  {formatINR(stats.amountLeft, hide, dec, sym)}
                </strong>
              </span>
              <span className="font-num text-[#141923] dark:text-white">
                {Math.round(stats.progressPct)}%
              </span>
            </div>
            <div className="h-2 rounded-full bg-black/5 dark:bg-white/10 overflow-hidden">
              <div
                className="h-full rounded-full transition-all duration-500 ease-out"
                style={{
                  width: `${Math.min(100, Math.round(stats.progressPct))}%`,
                  backgroundColor: stats.amountLeft < 0 ? '#E06C75' : 'var(--accent-primary)',
                }}
              />
            </div>
          </div>

          {/* 1-Tap Quick-Log Chips */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="type-eyebrow text-[#586377] dark:text-[#A6B1C4]">
                1-Tap Quick Log
              </span>
              <span className="text-[10px] text-[#586377] dark:text-[#A6B1C4] flex items-center gap-1">
                <Sparkles className="w-3 h-3" style={{ color: 'var(--accent-primary)' }} />
                Instant haptic save
              </span>
            </div>

            <div className="grid grid-cols-4 gap-2">
              {PRESET_TAPS.map((p, idx) => (
                <button
                  key={p.label}
                  type="button"
                  disabled={loggingIdx !== null}
                  onClick={() => void handlePresetTap(p, idx)}
                  className="py-2.5 px-2 rounded-2xl bg-white dark:bg-[#1F2636] border border-black/[0.06] dark:border-white/[0.08] flex flex-col items-center justify-center gap-0.5 shadow-2xs tactile-press"
                >
                  <span className="text-base">{p.emoji}</span>
                  <span className="font-num text-xs font-bold text-[#141923] dark:text-white">
                    +{sym}{p.amount}
                  </span>
                  <span className="text-[10px] text-[#586377] dark:text-[#A6B1C4]">{p.label}</span>
                </button>
              ))}
            </div>

            {todayEntries.length > 0 && (
              <div className="pt-1 space-y-1">
                {todayEntries.map((e) => (
                  <div
                    key={e.id}
                    className="flex items-center justify-between text-[11px] px-2.5 py-1.5 rounded-xl bg-white/70 dark:bg-[#1F2636]/70"
                  >
                    <span className="truncate text-[#586377] dark:text-[#A6B1C4]">
                      {e.categoryName} · {e.note || 'Logged'}
                    </span>
                    <strong className="font-num text-[#141923] dark:text-white shrink-0 ml-2">
                      {formatINR(e.amount, hide, dec, sym)}
                    </strong>
                  </div>
                ))}
              </div>
            )}

            <button
              type="button"
              onClick={() => {
                triggerHaptic(10);
                onOpenCustomAdd();
              }}
              className="w-full py-3 rounded-2xl accent-btn text-xs font-semibold flex items-center justify-center gap-1.5 shadow-sm"
            >
              <Plus className="w-4 h-4" /> Custom Amount / BHIM Paste
            </button>
          </div>
        </div>
      )}

      {/* Home Screen Setup Card */}
      <div className="rounded-3xl bg-white dark:bg-[#161B26] p-4 border border-black/[0.06] dark:border-white/[0.08] space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-bold text-[#141923] dark:text-white">
            <Smartphone className="w-4 h-4" style={{ color: 'var(--accent-primary)' }} />
            <span>Pin to Phone Home Screen</span>
          </div>
          <button
            type="button"
            onClick={() => void handleCopyWidgetUrl()}
            className="px-2.5 py-1 rounded-xl accent-soft-pill text-[11px] font-semibold flex items-center gap-1 tactile-press"
          >
            {copiedUrl ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
            {copiedUrl ? 'Copied' : 'Copy Link'}
          </button>
        </div>
        <p className="text-[11px] text-[#586377] dark:text-[#A6B1C4] leading-relaxed">
          • Long-press the installed LekkaChara icon for <strong>Daily Widget</strong> /{' '}
          <strong>Add Expense</strong>, or open the copied <code>?widget=1</code> link in Chrome and tap{' '}
          <strong>Add to Home screen</strong>.
        </p>
      </div>
    </div>
  );
}
