import { useState } from 'react';
import { Check, Copy, ExternalLink, Plus, Smartphone } from 'lucide-react';
import { computeMonthBudgetStats, formatINR, toYearMonth } from '../lib/finance';
import { playPopTick, triggerHaptic } from '../lib/sound';
import type { AppSettings, Expense, MonthlyBudget } from '../types';

interface WidgetViewProps {
  expenses: Expense[];
  budgetConfig: MonthlyBudget;
  settings: AppSettings;
  onOpenCustomAdd: () => void;
  onExitWidget: () => void;
}

type WidgetSlotSize = '2x2' | '2x4';

export function WidgetView({
  expenses,
  budgetConfig,
  settings,
  onOpenCustomAdd,
  onExitWidget,
}: WidgetViewProps) {
  const [slotSize, setSlotSize] = useState<WidgetSlotSize>('2x2');
  const [copiedUrl, setCopiedUrl] = useState(false);

  const [today] = useState(() => new Date());
  const ym = toYearMonth(today);
  const stats = computeMonthBudgetStats(expenses, ym, budgetConfig, today);
  const sym = settings.currencySymbol ?? '₹';
  const dec = settings.showDecimals ? 2 : 0;
  const hide = settings.hideAmounts;

  const handleCopyWidgetUrl = async () => {
    playPopTick(settings.soundEffects);
    const widgetUrl = `${window.location.origin}${window.location.pathname}?widget=1`;
    await navigator.clipboard.writeText(widgetUrl);
    setCopiedUrl(true);
    setTimeout(() => setCopiedUrl(false), 2200);
  };

  const openAddModal = () => {
    triggerHaptic(10);
    onOpenCustomAdd();
  };

  return (
    <div className="max-w-md mx-auto space-y-4 animate-card-in">
      {/* Switcher: 2x2 vs 2x4 */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-1">
        <div className="flex items-center gap-1 p-1 rounded-2xl bg-white dark:bg-[#161B26] border border-black/[0.06] dark:border-white/[0.08]">
          {(['2x2', '2x4'] as const).map((sz) => (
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
              {sz === '2x2' ? '2×2 Widget' : '2×4 Widget'}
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

      {/* WIDGET CARD — Exact order: Daily Spent -> Max Allowed -> Daily Avg -> Add Expense Button */}
      {slotSize === '2x2' ? (
        <div className="max-w-[290px] mx-auto rounded-3xl pastel-hero-light p-4 shadow-lg border border-black/[0.08] dark:border-white/[0.1] space-y-2.5">
          <div className="flex items-center justify-between px-0.5">
            <div className="flex items-center gap-1.5">
              <img src="./icon-192.png" alt="LekkaChara" className="w-5 h-5 rounded-md" />
              <span className="font-serif-display text-sm font-bold text-[#141923] dark:text-white">
                LekkaChara
              </span>
            </div>
            <span className="type-eyebrow text-[9px] text-[#586377] dark:text-[#A6B1C4]">
              2×2
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2.5 aspect-square">
            {/* 1. Daily Spent */}
            <div className="rounded-2xl bg-[#FFEFE6]/95 dark:bg-[#2F211B]/90 p-3 flex flex-col justify-between min-w-0">
              <span className="type-eyebrow text-[9.5px] text-[#A84D24] dark:text-[#FFB08A] whitespace-nowrap truncate">
                Daily Spent
              </span>
              <p className="font-num text-[clamp(1rem,4vw,1.25rem)] font-bold tabular-nums leading-none whitespace-nowrap text-[#141923] dark:text-white">
                {formatINR(stats.todaySpent, hide, dec, sym)}
              </p>
            </div>

            {/* 2. Max Allowed */}
            <div className="rounded-2xl bg-[#E6F4EE]/95 dark:bg-[#1E332B]/90 p-3 flex flex-col justify-between min-w-0">
              <span className="type-eyebrow text-[9.5px] text-[#256750] dark:text-[#84D1B5] whitespace-nowrap truncate">
                Max Allowed
              </span>
              <p className="font-num text-[clamp(1rem,4vw,1.25rem)] font-bold tabular-nums leading-none whitespace-nowrap text-[#141923] dark:text-white">
                {formatINR(stats.maxAllowedPerDay, hide, dec, sym)}
              </p>
            </div>

            {/* 3. Daily Avg */}
            <div className="rounded-2xl bg-[#E8F2FF]/95 dark:bg-[#1E2E45]/90 p-3 flex flex-col justify-between min-w-0">
              <span className="type-eyebrow text-[9.5px] text-[#25589E] dark:text-[#8FC0FF] whitespace-nowrap truncate">
                Avg
              </span>
              <p className="font-num text-[clamp(1rem,4vw,1.25rem)] font-bold tabular-nums leading-none whitespace-nowrap text-[#141923] dark:text-white">
                {formatINR(stats.dailyAverage, hide, dec, sym)}
              </p>
            </div>

            {/* 4. Add Expense Button */}
            <button
              type="button"
              onClick={openAddModal}
              className="rounded-2xl accent-btn p-3 flex flex-col items-center justify-center gap-1.5 shadow-sm tactile-press"
            >
              <span className="w-8 h-8 rounded-full bg-white/20 flex items-center justify-center">
                <Plus className="w-5 h-5" />
              </span>
              <span className="text-xs font-bold leading-tight text-center">Add Expense</span>
            </button>
          </div>
        </div>
      ) : (
        /* 2x4 WIDE STRIP WIDGET — Exact same order: Daily Spent | Max Allowed | Avg | Add Expense */
        <div className="rounded-3xl pastel-hero-light p-3.5 shadow-lg border border-black/[0.08] dark:border-white/[0.1] space-y-2">
          <div className="flex items-center justify-between px-0.5">
            <div className="flex items-center gap-1.5">
              <img src="./icon-192.png" alt="LekkaChara" className="w-4 h-4 rounded-md" />
              <span className="font-serif-display text-xs font-bold text-[#141923] dark:text-white">
                LekkaChara
              </span>
            </div>
            <span className="type-eyebrow text-[9px] text-[#586377] dark:text-[#A6B1C4]">
              2×4
            </span>
          </div>

          <div className="grid grid-cols-4 gap-2 items-stretch">
            {/* 1. Daily Spent */}
            <div className="rounded-2xl bg-[#FFEFE6]/95 dark:bg-[#2F211B]/90 px-2.5 py-2.5 flex flex-col justify-between min-w-0">
              <span className="type-eyebrow text-[8.5px] sm:text-[9.5px] text-[#A84D24] dark:text-[#FFB08A] whitespace-nowrap truncate">
                Spent
              </span>
              <p className="font-num text-[clamp(0.8rem,3.1vw,1rem)] font-bold tabular-nums leading-none whitespace-nowrap text-[#141923] dark:text-white mt-2">
                {formatINR(stats.todaySpent, hide, dec, sym)}
              </p>
            </div>

            {/* 2. Max Allowed */}
            <div className="rounded-2xl bg-[#E6F4EE]/95 dark:bg-[#1E332B]/90 px-2.5 py-2.5 flex flex-col justify-between min-w-0">
              <span className="type-eyebrow text-[8.5px] sm:text-[9.5px] text-[#256750] dark:text-[#84D1B5] whitespace-nowrap truncate">
                Max
              </span>
              <p className="font-num text-[clamp(0.8rem,3.1vw,1rem)] font-bold tabular-nums leading-none whitespace-nowrap text-[#141923] dark:text-white mt-2">
                {formatINR(stats.maxAllowedPerDay, hide, dec, sym)}
              </p>
            </div>

            {/* 3. Avg */}
            <div className="rounded-2xl bg-[#E8F2FF]/95 dark:bg-[#1E2E45]/90 px-2.5 py-2.5 flex flex-col justify-between min-w-0">
              <span className="type-eyebrow text-[8.5px] sm:text-[9.5px] text-[#25589E] dark:text-[#8FC0FF] whitespace-nowrap truncate">
                Avg
              </span>
              <p className="font-num text-[clamp(0.8rem,3.1vw,1rem)] font-bold tabular-nums leading-none whitespace-nowrap text-[#141923] dark:text-white mt-2">
                {formatINR(stats.dailyAverage, hide, dec, sym)}
              </p>
            </div>

            {/* 4. Add Button */}
            <button
              type="button"
              onClick={openAddModal}
              className="rounded-2xl accent-btn px-2 py-2.5 flex flex-col items-center justify-center gap-1 shadow-xs tactile-press"
            >
              <Plus className="w-4 h-4" />
              <span className="text-[10px] font-bold leading-none whitespace-nowrap">Add</span>
            </button>
          </div>
        </div>
      )}

      {/* Honest Home-Screen Native Widget Note */}
      <div className="rounded-3xl bg-white dark:bg-[#161B26] p-4 border border-black/[0.06] dark:border-white/[0.08] space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-bold text-[#141923] dark:text-white">
            <Smartphone className="w-4 h-4 shrink-0" style={{ color: 'var(--accent-primary)' }} />
            <span>True 2×2 / 2×4 Android Launcher Widget</span>
          </div>
          <button
            type="button"
            onClick={() => void handleCopyWidgetUrl()}
            className="px-2.5 py-1 rounded-xl accent-soft-pill text-[11px] font-semibold flex items-center gap-1 tactile-press shrink-0"
          >
            {copiedUrl ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
            {copiedUrl ? 'Copied' : 'Copy URL'}
          </button>
        </div>
        <p className="text-[11px] text-[#586377] dark:text-[#A6B1C4] leading-relaxed">
          Browser web apps (PWAs) open as icons/shortcuts and cannot directly render live Android{' '}
          <code>AppWidgetProvider</code> boxes on your wallpaper by themselves. Use the copied{' '}
          <code>?widget=1</code> shortcut for 1-tap access, or pin a free <strong>KWGT</strong> /{' '}
          <strong>HTTP Shortcuts</strong> 2×2 or 2×4 Android widget linked to <code>?add=1</code>.
        </p>
      </div>
    </div>
  );
}
