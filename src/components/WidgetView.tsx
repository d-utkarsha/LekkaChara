import { useState } from 'react';
import { Check, Copy, Download, ExternalLink, Plus, RefreshCw, Smartphone, Users } from 'lucide-react';
import { computeMonthBudgetStats, formatINR, toYearMonth } from '../lib/finance';
import { playPopTick, triggerHaptic } from '../lib/sound';
import type { AppSettings, Expense, MonthlyBudget } from '../types';

interface WidgetViewProps {
  expenses: Expense[];
  budgetConfig: MonthlyBudget;
  settings: AppSettings;
  isSignedIn: boolean;
  syncing?: boolean;
  widgetToken?: string | null;
  onRegenerateToken?: () => Promise<string | null>;
  onRefreshCloud?: () => Promise<void>;
  onOpenCustomAdd: () => void;
  onOpenSplits1on1: () => void;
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
  syncing = false,
  widgetToken,
  onRegenerateToken,
  onRefreshCloud,
  onOpenCustomAdd,
  onOpenSplits1on1,
  onExitWidget,
}: WidgetViewProps) {
  const [slotSize, setSlotSize] = useState<WidgetSlotSize>('2x2');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [rotating, setRotating] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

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
  const baseOrigin =
    typeof window !== 'undefined'
      ? `${window.location.origin}${window.location.pathname}`
      : '';
  const addExpenseUrl = `${baseOrigin}?add=1`;
  const splits1on1Url = `${baseOrigin}?tab=splits&kind=person`;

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

  const handleWidgetRefresh = async () => {
    triggerHaptic(10);
    playPopTick(settings.soundEffects);
    if (!onRefreshCloud || refreshing) return;
    setRefreshing(true);
    try {
      await onRefreshCloud();
    } finally {
      setRefreshing(false);
    }
  };

  const openAddModal = () => {
    triggerHaptic(10);
    onOpenCustomAdd();
  };

  const openSplits = () => {
    triggerHaptic(10);
    playPopTick(settings.soundEffects);
    onOpenSplits1on1();
  };

  const formulas = feedUrl
    ? [
        { id: 'spent', label: 'Daily Spent Formula', value: `$wg("${feedUrl}", json, .daily_spent)$` },
        { id: 'max', label: 'Max Allowed Formula', value: `$wg("${feedUrl}", json, .max_allowed)$` },
        { id: 'avg', label: 'Avg Text Formula (optional)', value: `$wg("${feedUrl}", json, .daily_avg)$` },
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

      {/* WIDGET CARD — Top-right Refresh + Daily Spent / Max Allowed / Splits 1-on-1 / Add */}
      {slotSize === '2x2' ? (
        <div className="max-w-[290px] mx-auto rounded-3xl pastel-hero-light p-4 shadow-lg border border-black/[0.08] dark:border-white/[0.1] space-y-2.5">
          <div className="flex items-center justify-between px-0.5">
            <div className="flex items-center gap-1.5">
              <img src="./icon-192.png" alt="LekkaChara" className="w-5 h-5 rounded-md" />
              <span className="font-serif-display text-sm font-bold text-[#141923] dark:text-white">
                LekkaChara
              </span>
            </div>
            <button
              type="button"
              onClick={() => void handleWidgetRefresh()}
              disabled={refreshing || syncing}
              className="p-1.5 rounded-full bg-white/80 dark:bg-[#1F2636] text-[#586377] dark:text-[#A6B1C4] hover:opacity-85 tactile-press"
              title="Refresh widget stats"
              aria-label="Refresh widget stats"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing || syncing ? 'animate-spin' : ''}`} />
            </button>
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

            <button
              type="button"
              onClick={openSplits}
              className="rounded-2xl bg-[#E8F2FF]/95 dark:bg-[#1E2E45]/90 p-3 flex flex-col items-start justify-between min-w-0 text-left hover:opacity-90 tactile-press"
              title="Open Splits 1-on-1"
            >
              <span className="type-eyebrow text-[9.5px] text-[#25589E] dark:text-[#8FC0FF] whitespace-nowrap flex items-center gap-1 w-full">
                <Users className="w-3 h-3 shrink-0" />
                <span className="truncate">Splits 1-1</span>
              </span>
              <div className="w-full">
                <p className="font-num text-[clamp(0.95rem,3.5vw,1.1rem)] font-bold tabular-nums leading-none whitespace-nowrap text-[#141923] dark:text-white">
                  {formatINR(stats.dailyAverage, hide, dec, sym)}
                </p>
                <span className="text-[9px] font-semibold text-[#25589E] dark:text-[#8FC0FF]">
                  Tap for 1-on-1 ↗
                </span>
              </div>
            </button>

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
            <button
              type="button"
              onClick={() => void handleWidgetRefresh()}
              disabled={refreshing || syncing}
              className="p-1.5 rounded-full bg-white/80 dark:bg-[#1F2636] text-[#586377] dark:text-[#A6B1C4] hover:opacity-85 tactile-press"
              title="Refresh widget stats"
              aria-label="Refresh widget stats"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing || syncing ? 'animate-spin' : ''}`} />
            </button>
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

            <button
              type="button"
              onClick={openSplits}
              className="rounded-2xl bg-[#E8F2FF]/95 dark:bg-[#1E2E45]/90 px-2.5 py-2.5 flex flex-col items-start justify-between min-w-0 text-left hover:opacity-90 tactile-press"
              title="Open Splits 1-on-1"
            >
              <span className="type-eyebrow text-[8.5px] sm:text-[9.5px] text-[#25589E] dark:text-[#8FC0FF] whitespace-nowrap flex items-center gap-1 w-full">
                <Users className="w-3 h-3 shrink-0" />
                <span className="truncate">1-on-1</span>
              </span>
              <p className="text-[10px] font-bold text-[#141923] dark:text-white mt-2 truncate w-full">
                Splits ↗
              </p>
            </button>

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

      {/* KWGT Live Data & Icons Setup Panel */}
      <div className="rounded-3xl bg-white dark:bg-[#161B26] p-4 border border-black/[0.06] dark:border-white/[0.08] space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-bold text-[#141923] dark:text-white">
            <Smartphone className="w-4 h-4 shrink-0" style={{ color: 'var(--accent-primary)' }} />
            <span>KWGT Widget &amp; Battery-Fast Setup</span>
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

        {/* Always-available App Icon & Touch Links */}
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-2xl bg-[#F5F7FC] dark:bg-[#1F2636]">
            <span className="text-[11px] font-semibold text-[#141923] dark:text-white truncate">
              App Icon PNG (for KWGT Image)
            </span>
            <a
              href="./icon-192.png"
              download="LekkaChara-icon.png"
              className="px-2.5 py-1 rounded-xl accent-soft-pill text-[11px] font-semibold flex items-center gap-1 shrink-0 tactile-press"
            >
              <Download className="w-3 h-3" /> Save PNG
            </a>
          </div>

          <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-2xl bg-[#F5F7FC] dark:bg-[#1F2636]">
            <span className="text-[11px] font-semibold text-[#141923] dark:text-white truncate">
              Splits 1-on-1 Touch Link (?tab=splits&amp;kind=person)
            </span>
            <button
              type="button"
              onClick={() => void copyItem('splits1on1', splits1on1Url)}
              className="px-2.5 py-1 rounded-xl accent-soft-pill text-[11px] font-semibold flex items-center gap-1 shrink-0 tactile-press"
            >
              {copiedKey === 'splits1on1' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
              {copiedKey === 'splits1on1' ? 'Copied!' : 'Copy'}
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

        {!isSignedIn ? (
          <p className="text-[11px] text-[#586377] dark:text-[#A6B1C4] leading-relaxed">
            Tap <strong>Sync</strong> at top-right and sign in to generate your private live JSON feed formulas for KWGT!
          </p>
        ) : (
          <div className="space-y-2">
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

            <div className="p-3 rounded-2xl bg-[#F5F7FC] dark:bg-[#1F2636] space-y-1.5 text-[11px] text-[#586377] dark:text-[#A6B1C4] leading-relaxed">
              <p className="font-bold text-[#141923] dark:text-white">
                How to add Icons &amp; Instant Refresh in KWGT:
              </p>
              <p>
                • <strong>Top-right Refresh icon:</strong> In KWGT tap <strong>+ → FontIcon</strong> → Set: <strong>Material</strong> → Icon: <strong>refresh</strong>. Set <strong>Touch → Single → Kustom Action → Force Update (Text/RSS)</strong>. (Zero battery drain when idle, 1-tap instant update!)
              </p>
              <p>
                • <strong>Splits 1-on-1 icon:</strong> Tap <strong>+ → FontIcon</strong> → Set: <strong>Material</strong> → Icon: <strong>group</strong> (or <strong>people</strong>). Set <strong>Touch → Single → Open Link</strong> → paste the <strong>Splits 1-on-1 Touch Link</strong> above.
              </p>
              <p>
                • <strong>Why KWGT background refresh feels slow:</strong> KWGT throttles network polling to save battery. Keep KWGT → Settings → Network Refresh reasonable and tap your top-right Refresh icon right after logging!
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
