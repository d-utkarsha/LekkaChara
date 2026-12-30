import { useState } from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  Flame,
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
  const [loggingIdx, setLoggingIdx] = useState<number | null>(null);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [showPinHelp, setShowPinHelp] = useState(true);

  const [today] = useState(() => new Date());
  const ym = toYearMonth(today);
  const isoToday = toISODate(today);
  const stats = computeMonthBudgetStats(expenses, ym, budgetConfig, today);
  const sym = settings.currencySymbol ?? '₹';
  const dec = settings.showDecimals ? 2 : 0;
  const hide = settings.hideAmounts;

  const dailyPct =
    stats.targetDaily > 0 ? Math.min(100, Math.round((stats.todaySpent / stats.targetDaily) * 100)) : 0;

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
      <div className="rounded-3xl pastel-hero-light p-5 shadow-md border border-black/[0.07] dark:border-white/[0.1] space-y-4">
        {/* Widget Top Bar */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <img src="./icon-192.png" alt="LekkaChara" className="w-8 h-8 rounded-xl shadow-xs" />
            <div className="min-w-0">
              <p className="type-eyebrow text-[#256750] dark:text-[#84D1B5]">
                Daily Mini-Widget
              </p>
              <h2 className="type-hero text-lg font-bold text-[#141923] dark:text-white leading-tight">
                Today&apos;s Allowance
              </h2>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              playPopTick(settings.soundEffects);
              onExitWidget();
            }}
            className="px-3 py-1.5 rounded-xl bg-white/90 dark:bg-[#1F2636] text-xs font-semibold text-[#141923] dark:text-white flex items-center gap-1 shadow-2xs tactile-press shrink-0"
          >
            <span>Full App</span>
            <ExternalLink className="w-3 h-3" />
          </button>
        </div>

        {/* Aligned 2x2 Widget KPIs */}
        <div className="grid grid-cols-2 gap-2.5">
          <div className="rounded-2xl bg-[#E6F4EE]/95 dark:bg-[#1E332B]/90 p-3.5 flex flex-col justify-between min-w-0 border border-[#BCE2D2]/60 dark:border-transparent">
            <span className="type-eyebrow text-[10px] text-[#256750] dark:text-[#84D1B5] whitespace-nowrap truncate">
              Max Allowed / Day
            </span>
            <p className="font-num text-[clamp(1.05rem,4vw,1.35rem)] font-bold tabular-nums whitespace-nowrap leading-none text-[#141923] dark:text-white mt-2">
              {formatINR(stats.maxAllowedPerDay, hide, dec, sym)}
            </p>
          </div>

          <div className="rounded-2xl bg-[#E8F2FF]/95 dark:bg-[#1E2E45]/90 p-3.5 flex flex-col justify-between min-w-0 border border-[#C3DCFC]/60 dark:border-transparent">
            <span className="type-eyebrow text-[10px] text-[#25589E] dark:text-[#8FC0FF] whitespace-nowrap truncate">
              Daily Avg
            </span>
            <p className="font-num text-[clamp(1.05rem,4vw,1.35rem)] font-bold tabular-nums whitespace-nowrap leading-none text-[#141923] dark:text-white mt-2">
              {formatINR(stats.dailyAverage, hide, dec, sym)}
            </p>
          </div>

          <div className="rounded-2xl bg-[#FFEFE6]/90 dark:bg-[#2F211B]/90 p-3.5 flex flex-col justify-between min-w-0">
            <span className="type-eyebrow text-[10px] text-[#A84D24] dark:text-[#FFB08A] whitespace-nowrap truncate">
              Spent Today
            </span>
            <p className="font-num text-[clamp(1.05rem,4vw,1.35rem)] font-bold tabular-nums whitespace-nowrap leading-none text-[#141923] dark:text-white mt-2">
              {formatINR(stats.todaySpent, hide, dec, sym)}
            </p>
          </div>

          <div className="rounded-2xl bg-[#EFEAFF]/90 dark:bg-[#241E38]/90 p-3.5 flex flex-col justify-between min-w-0">
            <span className="type-eyebrow text-[10px] text-[#563DA8] dark:text-[#C5B6FF] whitespace-nowrap truncate">
              Goal &amp; Streak
            </span>
            <p className="font-num text-[clamp(1.05rem,4vw,1.35rem)] font-bold tabular-nums whitespace-nowrap leading-none text-[#141923] dark:text-white mt-2 flex items-center gap-1.5">
              <span>{formatINR(stats.targetDaily, hide, 0, sym)}</span>
              <span className="text-[11px] text-[#A66E12] dark:text-[#F5CC7A] flex items-center gap-0.5">
                <Flame className="w-3 h-3" /> {stats.streakDays}d
              </span>
            </p>
          </div>
        </div>

        {/* Today's Pace Bar */}
        <div className="rounded-2xl bg-white/85 dark:bg-[#1F2636]/90 p-3 space-y-1.5 border border-black/[0.04] dark:border-white/[0.06]">
          <div className="flex items-center justify-between text-[11px] font-semibold">
            <span className="flex items-center gap-1 text-[#586377] dark:text-[#A6B1C4]">
              <Gauge className="w-3.5 h-3.5" style={{ color: 'var(--accent-primary)' }} />
              Today vs {formatINR(stats.targetDaily, hide, 0, sym)} goal
            </span>
            <span className="font-num text-[#141923] dark:text-white">{dailyPct}%</span>
          </div>
          <div className="h-2 rounded-full bg-black/5 dark:bg-white/10 overflow-hidden">
            <div
              className="h-full rounded-full transition-all duration-500 ease-out"
              style={{
                width: `${dailyPct}%`,
                backgroundColor: stats.todaySpent > stats.maxAllowedPerDay ? '#E06C75' : 'var(--accent-primary)',
              }}
            />
          </div>
        </div>

        {/* 1-Tap Quick-Log Preset Buttons */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="type-eyebrow text-[#586377] dark:text-[#A6B1C4]">
              1-Tap Quick Log
            </span>
            <span className="text-[10px] text-[#586377] dark:text-[#A6B1C4] flex items-center gap-1">
              <Sparkles className="w-3 h-3" style={{ color: 'var(--accent-primary)' }} />
              Instant save + haptic
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {PRESET_TAPS.map((p, idx) => (
              <button
                key={p.label}
                type="button"
                disabled={loggingIdx !== null}
                onClick={() => void handlePresetTap(p, idx)}
                className="py-2.5 px-2.5 rounded-2xl bg-white dark:bg-[#1F2636] border border-black/[0.06] dark:border-white/[0.08] flex flex-col items-center justify-center gap-0.5 shadow-2xs tactile-press hover:border-[var(--accent-primary)]"
              >
                <span className="text-base">{p.emoji}</span>
                <span className="font-num text-xs font-bold text-[#141923] dark:text-white">
                  +{sym}{p.amount}
                </span>
                <span className="text-[10px] text-[#586377] dark:text-[#A6B1C4]">{p.label}</span>
              </button>
            ))}
          </div>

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

      {/* Pin to Home Screen Instructions */}
      <div className="rounded-3xl bg-white dark:bg-[#161B26] p-4 border border-black/[0.06] dark:border-white/[0.08] space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => {
              playPopTick(settings.soundEffects);
              setShowPinHelp((s) => !s);
            }}
            className="flex items-center gap-2 text-xs font-bold text-[#141923] dark:text-white"
          >
            <Smartphone className="w-4 h-4" style={{ color: 'var(--accent-primary)' }} />
            <span>Pin This Widget to Phone Home Screen</span>
          </button>
          <button
            type="button"
            onClick={() => void handleCopyWidgetUrl()}
            className="px-2.5 py-1 rounded-xl accent-soft-pill text-[11px] font-semibold flex items-center gap-1 tactile-press"
          >
            {copiedUrl ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
            {copiedUrl ? 'Copied' : 'Copy Link'}
          </button>
        </div>

        {showPinHelp && (
          <p className="text-[11px] text-[#586377] dark:text-[#A6B1C4] leading-relaxed">
            • <strong>Fastest (Zero Extra Apps):</strong> After installing LekkaChara,{' '}
            <strong>long-press</strong> its app icon on Android Home Screen (or right-click on Windows) to open instant{' '}
            <strong>Daily Widget</strong>, <strong>+ Add Expense</strong>, and <strong>BHIM Fill</strong> shortcuts.
            <br />• <strong>Separate Home Icon for Widget:</strong> Open the copied <code>?widget=1</code> link in Chrome → <strong>Add to Home Screen</strong>.
          </p>
        )}
      </div>
    </div>
  );
}
