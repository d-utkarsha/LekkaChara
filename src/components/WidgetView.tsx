import { useState } from 'react';
import { Check, Copy, ExternalLink, Plus, RefreshCw, Smartphone } from 'lucide-react';
import { computeMonthBudgetStats, formatINR, toYearMonth } from '../lib/finance';
import { playPopTick, triggerHaptic } from '../lib/sound';
import type { AppSettings, Expense, MonthlyBudget } from '../types';

interface WidgetViewProps {
  expenses: Expense[];
  budgetConfig: MonthlyBudget;
  settings: AppSettings;
  isSignedIn: boolean;
  widgetToken?: string | null;
  onRegenerateToken?: () => Promise<string | null>;
  onOpenCustomAdd: () => void;
  onExitWidget: () => void;
}

type WidgetSlotSize = '2x2' | '2x4';

const FUNCTIONS_BASE =
  (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.replace(/\/$/, '') ||
  'https://ahhfvmxwwaadgqywsblt.supabase.co';

export function WidgetView({
  expenses,
  budgetConfig,
  settings,
  isSignedIn,
  widgetToken,
  onRegenerateToken,
  onOpenCustomAdd,
  onExitWidget,
}: WidgetViewProps) {
  const [slotSize, setSlotSize] = useState<WidgetSlotSize>('2x2');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [rotating, setRotating] = useState(false);

  const [today] = useState(() => new Date());
  const ym = toYearMonth(today);
  const stats = computeMonthBudgetStats(expenses, ym, budgetConfig, today);
  const sym = settings.currencySymbol ?? '₹';
  const dec = settings.showDecimals ? 2 : 0;
  const hide = settings.hideAmounts;

  const tzOffsetMin = -today.getTimezoneOffset();
  const feedUrl =
    widgetToken && isSignedIn
      ? `${FUNCTIONS_BASE}/functions/v1/widget-summary?token=${widgetToken}&tz=${tzOffsetMin}`
      : '';
  const addExpenseUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}${window.location.pathname}?add=1`
      : '?add=1';

  const copyItem = async (key: string, text: string) => {
    playPopTick(settings.soundEffects);
    await navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 2200);
  };

  const handleRegenerate = async () => {
    if (!onRegenerateToken) return;
    playPopTick(settings.soundEffects);
    setRotating(true);
    try {
      await onRegenerateToken();
    } finally {
      setRotating(false);
    }
  };

  const openAddModal = () => {
    triggerHaptic(10);
    onOpenCustomAdd();
  };

  const formulas = feedUrl
    ? [
        { id: 'spent', label: 'Daily Spent Formula', value: `$wg("${feedUrl}", json, .daily_spent)$` },
        { id: 'max', label: 'Max Allowed Formula', value: `$wg("${feedUrl}", json, .max_allowed)$` },
        { id: 'avg', label: 'Avg Formula', value: `$wg("${feedUrl}", json, .daily_avg)$` },
      ]
    : [];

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

      {/* WIDGET CARD — Exact order: Daily Spent -> Max Allowed -> Avg -> Add Expense Button */}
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
            <div className="rounded-2xl bg-[#FFEFE6]/95 dark:bg-[#2F211B]/90 p-3 flex flex-col justify-between min-w-0">
              <span className="type-eyebrow text-[9.5px] text-[#A84D24] dark:text-[#FFB08A] whitespace-nowrap truncate">
                Daily Spent
              </span>
              <p className="font-num text-[clamp(1rem,4vw,1.25rem)] font-bold tabular-nums leading-none whitespace-nowrap text-[#141923] dark:text-white">
                {formatINR(stats.todaySpent, hide, dec, sym)}
              </p>
            </div>

            <div className="rounded-2xl bg-[#E6F4EE]/95 dark:bg-[#1E332B]/90 p-3 flex flex-col justify-between min-w-0">
              <span className="type-eyebrow text-[9.5px] text-[#256750] dark:text-[#84D1B5] whitespace-nowrap truncate">
                Max Allowed
              </span>
              <p className="font-num text-[clamp(1rem,4vw,1.25rem)] font-bold tabular-nums leading-none whitespace-nowrap text-[#141923] dark:text-white">
                {formatINR(stats.maxAllowedPerDay, hide, dec, sym)}
              </p>
            </div>

            <div className="rounded-2xl bg-[#E8F2FF]/95 dark:bg-[#1E2E45]/90 p-3 flex flex-col justify-between min-w-0">
              <span className="type-eyebrow text-[9.5px] text-[#25589E] dark:text-[#8FC0FF] whitespace-nowrap truncate">
                Avg
              </span>
              <p className="font-num text-[clamp(1rem,4vw,1.25rem)] font-bold tabular-nums leading-none whitespace-nowrap text-[#141923] dark:text-white">
                {formatINR(stats.dailyAverage, hide, dec, sym)}
              </p>
            </div>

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
            <div className="rounded-2xl bg-[#FFEFE6]/95 dark:bg-[#2F211B]/90 px-2.5 py-2.5 flex flex-col justify-between min-w-0">
              <span className="type-eyebrow text-[8.5px] sm:text-[9.5px] text-[#A84D24] dark:text-[#FFB08A] whitespace-nowrap truncate">
                Spent
              </span>
              <p className="font-num text-[clamp(0.8rem,3.1vw,1rem)] font-bold tabular-nums leading-none whitespace-nowrap text-[#141923] dark:text-white mt-2">
                {formatINR(stats.todaySpent, hide, dec, sym)}
              </p>
            </div>

            <div className="rounded-2xl bg-[#E6F4EE]/95 dark:bg-[#1E332B]/90 px-2.5 py-2.5 flex flex-col justify-between min-w-0">
              <span className="type-eyebrow text-[8.5px] sm:text-[9.5px] text-[#256750] dark:text-[#84D1B5] whitespace-nowrap truncate">
                Max
              </span>
              <p className="font-num text-[clamp(0.8rem,3.1vw,1rem)] font-bold tabular-nums leading-none whitespace-nowrap text-[#141923] dark:text-white mt-2">
                {formatINR(stats.maxAllowedPerDay, hide, dec, sym)}
              </p>
            </div>

            <div className="rounded-2xl bg-[#E8F2FF]/95 dark:bg-[#1E2E45]/90 px-2.5 py-2.5 flex flex-col justify-between min-w-0">
              <span className="type-eyebrow text-[8.5px] sm:text-[9.5px] text-[#25589E] dark:text-[#8FC0FF] whitespace-nowrap truncate">
                Avg
              </span>
              <p className="font-num text-[clamp(0.8rem,3.1vw,1rem)] font-bold tabular-nums leading-none whitespace-nowrap text-[#141923] dark:text-white mt-2">
                {formatINR(stats.dailyAverage, hide, dec, sym)}
              </p>
            </div>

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

      {/* KWGT Live Data Setup Panel */}
      <div className="rounded-3xl bg-white dark:bg-[#161B26] p-4 border border-black/[0.06] dark:border-white/[0.08] space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-bold text-[#141923] dark:text-white">
            <Smartphone className="w-4 h-4 shrink-0" style={{ color: 'var(--accent-primary)' }} />
            <span>KWGT Live Wallpaper Widget Setup</span>
          </div>
          {isSignedIn && onRegenerateToken && (
            <button
              type="button"
              onClick={() => void handleRegenerate()}
              disabled={rotating}
              className="px-2.5 py-1 rounded-xl bg-[#F5F7FC] dark:bg-[#1F2636] text-[10px] font-semibold text-[#586377] dark:text-[#A6B1C4] flex items-center gap-1 tactile-press"
              title="Rotate private KWGT feed token"
            >
              <RefreshCw className={`w-3 h-3 ${rotating ? 'animate-spin' : ''}`} />
              Reset Key
            </button>
          )}
        </div>

        {!isSignedIn ? (
          <p className="text-[11px] text-[#586377] dark:text-[#A6B1C4] leading-relaxed">
            Tap <strong>Sync</strong> at top-right and sign in to generate your private live JSON feed formulas for KWGT!
          </p>
        ) : (
          <div className="space-y-2">
            <p className="text-[11px] text-[#586377] dark:text-[#A6B1C4]">
              Copy these 3 live formulas into your KWGT <strong>Text</strong> items, and set the 4th button’s{' '}
              <strong>Touch → Open link</strong> to the Add Expense link:
            </p>

            {formulas.map((f) => (
              <div
                key={f.id}
                className="flex items-center justify-between gap-2 px-3 py-2 rounded-2xl bg-[#F5F7FC] dark:bg-[#1F2636]"
              >
                <span className="text-[11px] font-semibold text-[#141923] dark:text-white truncate">
                  {f.label}
                </span>
                <button
                  type="button"
                  onClick={() => void copyItem(f.id, f.value)}
                  className="px-2.5 py-1 rounded-xl accent-soft-pill text-[11px] font-semibold flex items-center gap-1 shrink-0 tactile-press"
                >
                  {copiedKey === f.id ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                  {copiedKey === f.id ? 'Copied!' : 'Copy'}
                </button>
              </div>
            ))}

            <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-2xl bg-[#F5F7FC] dark:bg-[#1F2636]">
              <span className="text-[11px] font-semibold text-[#141923] dark:text-white truncate">
                JSON Feed URL (Simple JSON / API Widget)
              </span>
              <button
                type="button"
                disabled={!feedUrl}
                onClick={() => void copyItem('feedUrl', feedUrl)}
                className="px-2.5 py-1 rounded-xl accent-soft-pill text-[11px] font-semibold flex items-center gap-1 shrink-0 tactile-press disabled:opacity-50"
              >
                {copiedKey === 'feedUrl' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                {copiedKey === 'feedUrl' ? 'Copied!' : 'Copy'}
              </button>
            </div>

            <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-2xl bg-[#F5F7FC] dark:bg-[#1F2636]">
              <span className="text-[11px] font-semibold text-[#141923] dark:text-white truncate">
                Add Expense Touch Link (?add=1)
              </span>
              <button
                type="button"
                onClick={() => void copyItem('addLink', addExpenseUrl)}
                className="px-2.5 py-1 rounded-xl accent-btn text-[11px] font-semibold flex items-center gap-1 shrink-0 tactile-press"
              >
                {copiedKey === 'addLink' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                {copiedKey === 'addLink' ? 'Copied!' : 'Copy'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
