import { useState } from 'react';
import { Check, Copy, ExternalLink, Plus, RefreshCw, Download, Smartphone, Users } from 'lucide-react';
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
        { id: 'spent', label: "Today's Spend Formula", value: `$wg("${feedUrl}", json, .daily_spent)$` },
        { id: 'max', label: 'Max Allowed Formula', value: `$wg("${feedUrl}", json, .max_allowed)$` },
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
              data-tour={`widget-size-${sz}`}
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

      {/* WIDGET CARD — Matches User's Home Widget: Today's Spend, Max Allowed, Round Splits(1-1) + Add Expense */}
      {slotSize === '2x2' ? (
        <div
          data-tour="widget-card"
          className="max-w-[300px] mx-auto rounded-3xl bg-[#161B26] text-white p-4 shadow-xl border border-white/10 space-y-3.5"
        >
          <div className="flex items-center justify-between px-0.5">
            <div className="flex items-center gap-2">
              <img src="./icon-192.png" alt="LekkaChara" className="w-6 h-6 rounded-lg" />
              <span className="font-serif-display text-sm font-bold tracking-tight text-white">
                LekkaChara
              </span>
            </div>
            <button
              type="button"
              onClick={() => void handleWidgetRefresh()}
              disabled={refreshing || syncing}
              className="p-1.5 rounded-full bg-white/10 text-white/90 hover:bg-white/15 tactile-press"
              title="Refresh widget stats"
              aria-label="Refresh widget stats"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing || syncing ? 'animate-spin' : ''}`} />
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div className="rounded-2xl bg-[#2F211B] p-2.5 flex flex-col justify-center items-center text-center min-w-0 h-24">
              <span className="text-[11px] font-medium text-[#FFB08A] whitespace-nowrap">
                Today&apos;s Spend
              </span>
              <p className="font-num text-[clamp(1rem,4vw,1.25rem)] font-bold tabular-nums leading-none whitespace-nowrap text-white mt-2">
                {formatINR(stats.todaySpent, hide, dec, sym)}
              </p>
            </div>

            <div className="rounded-2xl bg-[#1E332B] p-2.5 flex flex-col justify-center items-center text-center min-w-0 h-24">
              <span className="text-[11px] font-medium text-[#84D1B5] whitespace-nowrap">
                Max Allowed
              </span>
              <p className="font-num text-[clamp(1.05rem,4vw,1.3rem)] font-bold tabular-nums leading-none whitespace-nowrap text-white mt-2">
                {formatINR(stats.maxAllowedPerDay, hide, dec, sym)}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5 pt-0.5 pb-1">
            <button
              type="button"
              onClick={openSplits}
              className="flex flex-col items-center justify-center gap-1.5 tactile-press group"
            >
              <span className="w-12 h-12 rounded-full bg-[#244372] text-[#CFE2FF] flex items-center justify-center shadow-sm group-hover:scale-105 transition">
                <Users className="w-5 h-5" />
              </span>
              <span className="text-xs font-semibold text-[#8FC0FF] whitespace-nowrap">
                Splits(1-1)
              </span>
            </button>

            <button
              type="button"
              onClick={openAddModal}
              className="flex flex-col items-center justify-center gap-1.5 tactile-press group"
            >
              <span className="w-12 h-12 rounded-full bg-[#77BA99] text-[#141923] flex items-center justify-center shadow-sm group-hover:scale-105 transition">
                <Plus className="w-6 h-6" />
              </span>
              <span className="text-xs font-semibold text-white whitespace-nowrap">
                Add Expense
              </span>
            </button>
          </div>
        </div>
      ) : (
        <div
          data-tour="widget-card"
          className="rounded-3xl bg-[#161B26] text-white p-3.5 shadow-xl border border-white/10 space-y-2.5"
        >
          <div className="flex items-center justify-between px-0.5">
            <div className="flex items-center gap-2">
              <img src="./icon-192.png" alt="LekkaChara" className="w-5 h-5 rounded-md" />
              <span className="font-serif-display text-xs font-bold text-white">
                LekkaChara
              </span>
            </div>
            <button
              type="button"
              onClick={() => void handleWidgetRefresh()}
              disabled={refreshing || syncing}
              className="p-1.5 rounded-full bg-white/10 text-white/90 hover:bg-white/15 tactile-press"
              title="Refresh widget stats"
              aria-label="Refresh widget stats"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing || syncing ? 'animate-spin' : ''}`} />
            </button>
          </div>

          <div className="grid grid-cols-[1.15fr_1.15fr_0.85fr_0.85fr] gap-1.5 sm:gap-2 items-center">
            <div className="rounded-2xl bg-[#2F211B] px-2 py-2.5 flex flex-col justify-between min-w-0 h-16">
              <span className="text-[10px] font-medium text-[#FFB08A] whitespace-nowrap leading-tight">
                Today&apos;s Spend
              </span>
              <p className="font-num text-[clamp(0.82rem,3vw,1.02rem)] font-bold tabular-nums leading-none whitespace-nowrap text-white">
                {formatINR(stats.todaySpent, hide, dec, sym)}
              </p>
            </div>

            <div className="rounded-2xl bg-[#1E332B] px-2 py-2.5 flex flex-col justify-between min-w-0 h-16">
              <span className="text-[10px] font-medium text-[#84D1B5] whitespace-nowrap leading-tight">
                Max Allowed
              </span>
              <p className="font-num text-[clamp(0.85rem,3vw,1.05rem)] font-bold tabular-nums leading-none whitespace-nowrap text-white">
                {formatINR(stats.maxAllowedPerDay, hide, dec, sym)}
              </p>
            </div>

            <button
              type="button"
              onClick={openSplits}
              className="flex flex-col items-center justify-center gap-1 tactile-press"
            >
              <span className="w-10 h-10 rounded-full bg-[#244372] text-[#CFE2FF] flex items-center justify-center">
                <Users className="w-4 h-4" />
              </span>
              <span className="text-[10px] font-semibold text-[#8FC0FF] whitespace-nowrap">
                Splits(1-1)
              </span>
            </button>

            <button
              type="button"
              onClick={openAddModal}
              className="flex flex-col items-center justify-center gap-1 tactile-press"
            >
              <span className="w-10 h-10 rounded-full bg-[#77BA99] text-[#141923] flex items-center justify-center">
                <Plus className="w-4 h-4" />
              </span>
              <span className="text-[10px] font-semibold text-white whitespace-nowrap">
                Add
              </span>
            </button>
          </div>
        </div>
      )}

      {/* KWGT Formulas & Touch Links */}
      <div className="rounded-3xl bg-white dark:bg-[#161B26] p-4 border border-black/[0.06] dark:border-white/[0.08] space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-bold text-[#141923] dark:text-white">
            <Smartphone className="w-4 h-4 shrink-0" style={{ color: 'var(--accent-primary)' }} />
            <span>KWGT Links &amp; Formulas</span>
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
              Splits(1-1) Touch Link (?tab=splits&amp;kind=person)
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

          {!isSignedIn ? (
            <p className="text-[11px] text-[#586377] dark:text-[#A6B1C4] px-1">
              Sign in via Sync to unlock your private live JSON feed formulas.
            </p>
          ) : (
            <>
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
            </>
          )}
        </div>
      </div>
    </div>
  );
}
