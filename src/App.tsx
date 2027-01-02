import { Suspense, lazy, useEffect, useState } from 'react';
import {
  BarChart3,
  Cloud,
  CloudOff,
  Eye,
  EyeOff,
  Gauge,
  LayoutGrid,
  Plus,
  RefreshCw,
  RotateCcw,
  Settings,
  Sparkles,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { AuthModal } from './components/AuthModal';
import { ExpensesSection } from './components/ExpensesSection';
import { OnboardingGuideModal } from './components/OnboardingGuideModal';
import { PinLockScreen } from './components/PinLockScreen';
import { QuickAddModal } from './components/QuickAddModal';
import { useExpenseStore } from './hooks/useExpenseStore';
import { ACCENT_PRESETS, APP_NAME, APP_TAGLINE } from './lib/constants';
import { toISODate, toYearMonth } from './lib/finance';
import { showExpenseReminderNotification, requestReminderPermission } from './lib/notifications';
import { syncPushSubscriptionToCloud } from './lib/webPush';
import { playModalOpenChime, playPopTick } from './lib/sound';
import type { Expense, GroupKind, SectionTab } from './types';

const AnalyticsSection = lazy(() =>
  import('./components/AnalyticsSection').then((m) => ({ default: m.AnalyticsSection }))
);
const BudgetSection = lazy(() =>
  import('./components/BudgetSection').then((m) => ({ default: m.BudgetSection }))
);
const SettingsSection = lazy(() =>
  import('./components/SettingsSection').then((m) => ({ default: m.SettingsSection }))
);
const SplitsSection = lazy(() =>
  import('./components/SplitsSection').then((m) => ({ default: m.SplitsSection }))
);
const WidgetView = lazy(() =>
  import('./components/WidgetView').then((m) => ({ default: m.WidgetView }))
);

function SectionSkeleton() {
  return (
    <div className="rounded-3xl bg-white dark:bg-[#161B26] p-6 border border-black/[0.06] dark:border-white/[0.08] animate-pulse space-y-3">
      <div className="h-4 w-32 rounded-full bg-black/10 dark:bg-white/10" />
      <div className="h-8 w-48 rounded-2xl bg-black/10 dark:bg-white/10" />
      <div className="grid grid-cols-3 gap-2.5 pt-2">
        <div className="h-20 rounded-2xl bg-black/5 dark:bg-white/5" />
        <div className="h-20 rounded-2xl bg-black/5 dark:bg-white/5" />
        <div className="h-20 rounded-2xl bg-black/5 dark:bg-white/5" />
      </div>
    </div>
  );
}

function readInitialQuickAdd(): Partial<Omit<Expense, 'id' | 'createdAt'>> | null {
  const params = new URLSearchParams(window.location.search);
  if (params.get('add') !== '1') return null;
  const amt = Number(params.get('amount') || '');
  return {
    amount: amt > 0 ? amt : undefined,
    note: params.get('note') || '',
    categoryName: params.get('category') || undefined,
    paymentMethod: params.get('method') || 'BHIM UPI',
  };
}

function readInitialJoinCode(): string | null {
  const params = new URLSearchParams(window.location.search);
  const code = params.get('join');
  if (code) return code.trim().toUpperCase();
  try {
    const saved = localStorage.getItem('lekkachara_oauth_join_code');
    if (saved) {
      localStorage.removeItem('lekkachara_oauth_join_code');
      return saved.trim().toUpperCase();
    }
  } catch {
    // Ignore storage error
  }
  return null;
}

function readInitialTab(fallback: SectionTab): SectionTab {
  const params = new URLSearchParams(window.location.search);
  const t = params.get('tab');
  if (t === 'expenses' || t === 'budget' || t === 'analytics' || t === 'splits' || t === 'settings') {
    return t;
  }
  return fallback;
}

function readInitialSplitTarget(): { groupId?: string; kind?: GroupKind } | null {
  const params = new URLSearchParams(window.location.search);
  const group = params.get('group') || undefined;
  const kindRaw = params.get('kind');
  const kind: GroupKind | undefined =
    kindRaw === 'person' || kindRaw === 'trip' || kindRaw === 'group' ? kindRaw : undefined;
  return group || kind ? { groupId: group, kind } : null;
}

function readInitialReportTarget(): { ym: string; yearly?: number } | null {
  const params = new URLSearchParams(window.location.search);
  if (params.get('report') !== 'monthly') return null;
  const ym = params.get('ym');
  if (!ym || !/^\d{4}-\d{2}$/.test(ym)) return null;
  const yrRaw = Number(params.get('yearly'));
  return { ym, yearly: Number.isFinite(yrRaw) && yrRaw > 2000 ? yrRaw : undefined };
}

export function App() {
  const store = useExpenseStore();
  const [pendingJoinCode, setPendingJoinCode] = useState<string | null>(() => readInitialJoinCode());
  const [splitTarget, setSplitTarget] = useState<{ groupId?: string; kind?: GroupKind } | null>(() =>
    readInitialSplitTarget()
  );
  const [pendingReport, setPendingReport] = useState<{ ym: string; yearly?: number } | null>(() =>
    readInitialReportTarget()
  );
  const [widgetMode, setWidgetMode] = useState<boolean>(
    () => new URLSearchParams(window.location.search).get('widget') === '1'
  );
  const [activeTab, setActiveTab] = useState<SectionTab>(() =>
    readInitialJoinCode() ? 'splits' : readInitialTab(store.settings.defaultLandingTab || 'expenses')
  );
  const [swRegistration, setSwRegistration] = useState<ServiceWorkerRegistration | null>(null);
  const [selectedYM, setSelectedYM] = useState<string>(() => toYearMonth(new Date()));
  const [prefill, setPrefill] = useState<Partial<Omit<Expense, 'id' | 'createdAt'>> | null>(
    () => readInitialQuickAdd()
  );
  const [quickAddOpen, setQuickAddOpen] = useState(() => readInitialQuickAdd() !== null);
  const [editingExpense, setEditingExpense] = useState<Expense | null>(null);
  const [authOpen, setAuthOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [unlocked, setUnlocked] = useState(false);
  const [joinBanner, setJoinBanner] = useState<string | null>(null);
  const [inspectCategory, setInspectCategory] = useState<string | null>(null);

  useEffect(() => {
    const root = document.documentElement;
    const preset = ACCENT_PRESETS[store.settings.accentPreset] ?? ACCENT_PRESETS.sage;
    const applyTheme = () => {
      const dark =
        store.settings.themePreference === 'dark' ||
        (store.settings.themePreference === 'system' &&
          window.matchMedia('(prefers-color-scheme: dark)').matches);
      root.classList.toggle('dark', dark);
      root.setAttribute('data-splash-accent', store.settings.accentPreset);
      root.style.setProperty('--accent-primary', preset.primary);
      root.style.setProperty('--accent-hover', preset.hover);
      root.style.setProperty('--accent-soft', dark ? preset.darkSoftBg : preset.softBg);
      root.style.setProperty('--accent-ink', dark ? preset.darkSoftText : preset.softText);
      try {
        localStorage.setItem(
          'lekkachara_splash_theme',
          JSON.stringify({ dark, accent: store.settings.accentPreset })
        );
      } catch {
        // Ignore storage errors
      }
    };
    applyTheme();
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    mq.addEventListener('change', applyTheme);
    return () => mq.removeEventListener('change', applyTheme);
  }, [store.settings.themePreference, store.settings.accentPreset]);

  useEffect(() => {
    const onSwUpdate = (e: Event) => {
      const ce = e as CustomEvent<ServiceWorkerRegistration>;
      if (ce.detail) setSwRegistration(ce.detail);
    };
    window.addEventListener('lekkachara:sw-update', onSwUpdate);
    return () => window.removeEventListener('lekkachara:sw-update', onSwUpdate);
  }, []);

  const handleApplySwUpdate = () => {
    if (!swRegistration?.waiting) {
      window.location.reload();
      return;
    }
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.addEventListener(
        'controllerchange',
        () => {
          window.location.reload();
        },
        { once: true }
      );
    }
    swRegistration.waiting.postMessage({ type: 'SKIP_WAITING' });
  };

  // Listen for notification click messages from Service Worker (Quick Add, Split redirect, or Monthly PDF report)
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    const onMsg = (e: MessageEvent) => {
      if (!e.data) return;
      if (e.data.type === 'OPEN_QUICK_ADD') {
        setWidgetMode(false);
        setEditingExpense(null);
        setPrefill(null);
        setQuickAddOpen(true);
      } else if (e.data.type === 'OPEN_NOTIFICATION_URL' && typeof e.data.url === 'string') {
        try {
          const parsed = new URL(e.data.url);
          const tab = parsed.searchParams.get('tab');
          const group = parsed.searchParams.get('group') || undefined;
          const kindRaw = parsed.searchParams.get('kind');
          const kind: GroupKind | undefined =
            kindRaw === 'person' || kindRaw === 'trip' || kindRaw === 'group' ? kindRaw : undefined;
          if (tab === 'splits' || group || kind) {
            setWidgetMode(false);
            setActiveTab('splits');
            setSplitTarget({ groupId: group, kind });
            void store.refreshSplits();
          }
          if (parsed.searchParams.get('report') === 'monthly') {
            const ym = parsed.searchParams.get('ym');
            const yr = Number(parsed.searchParams.get('yearly'));
            if (ym && /^\d{4}-\d{2}$/.test(ym)) {
              setPendingReport({ ym, yearly: Number.isFinite(yr) && yr > 2000 ? yr : undefined });
            }
          }
        } catch {
          // Ignore malformed URL
        }
      }
    };
    navigator.serviceWorker.addEventListener('message', onMsg);
    return () => navigator.serviceWorker.removeEventListener('message', onMsg);
  }, [store]);

  // Auto-generate & download previous month (and Jan 1 yearly) PDF when opened from 1st-of-month push
  useEffect(() => {
    if (!pendingReport || store.syncing) return;
    const { ym, yearly } = pendingReport;
    const timer = window.setTimeout(() => {
      void (async () => {
        setPendingReport(null);
        const b = store.getMonthBudget(ym);
        const { exportMonthlyStatementPdf, exportYearlyReportPdf } = await import('./lib/pdfExport');
        exportMonthlyStatementPdf(
          store.expenses,
          ym,
          b,
          store.settings.displayName || 'Personal',
          store.settings.currencySymbol
        );
        if (yearly) {
          exportYearlyReportPdf(
            store.expenses,
            yearly,
            store.settings.displayName || 'Personal',
            store.settings.currencySymbol
          );
        }
        setJoinBanner(
          yearly
            ? `Downloaded ${ym} Monthly & ${yearly} Yearly PDF reports!`
            : `Downloaded ${ym} Monthly PDF report!`
        );
      })();
    }, 350);
    return () => window.clearTimeout(timer);
  }, [pendingReport, store]);

  // Battery-optimized Daily Reminder Scheduler (single scheduled timer + visibility check; no background interval polling)
  useEffect(() => {
    if (!store.settings.reminderEnabled) return;
    if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;

    const REMINDER_SENT_KEY = 'lekkachara_last_reminded_date';
    let scheduledTimer: number | null = null;

    const checkAndNotify = () => {
      const now = new Date();
      const todayISO = toISODate(now);
      if (localStorage.getItem(REMINDER_SENT_KEY) === todayISO) return;

      const [hStr, mStr] = (store.settings.reminderTime || '22:00').split(':');
      const targetHour = Math.min(23, Math.max(0, Number(hStr) || 22));
      const targetMin = Math.min(59, Math.max(0, Number(mStr) || 0));

      const targetDate = new Date(
        now.getFullYear(),
        now.getMonth(),
        now.getDate(),
        targetHour,
        targetMin,
        0,
        0
      );

      const diffMs = targetDate.getTime() - now.getTime();
      if (diffMs > 0) {
        if (scheduledTimer) window.clearTimeout(scheduledTimer);
        if (diffMs <= 12 * 3600_000) {
          scheduledTimer = window.setTimeout(checkAndNotify, diffMs + 500);
        }
        return;
      }

      if (store.settings.reminderOnlyIfNoExpenseToday) {
        const loggedToday = store.expenses.some((e) => e.expenseDate === todayISO);
        if (loggedToday) {
          localStorage.setItem(REMINDER_SENT_KEY, todayISO);
          return;
        }
      }

      const body =
        store.settings.reminderMessage?.trim() ||
        "Did you miss logging any expense today? Tap to add in 2 seconds.";
      localStorage.setItem(REMINDER_SENT_KEY, todayISO);
      void showExpenseReminderNotification(`${APP_NAME} Daily Check-In`, body);
    };

    checkAndNotify();
    const onVisible = () => {
      if (document.visibilityState === 'visible') checkAndNotify();
    };
    document.addEventListener('visibilitychange', onVisible);

    return () => {
      if (scheduledTimer) window.clearTimeout(scheduledTimer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [
    store.settings.reminderEnabled,
    store.settings.reminderTime,
    store.settings.reminderOnlyIfNoExpenseToday,
    store.settings.reminderMessage,
    store.expenses,
  ]);

  // Show 4-step Onboarding Guide automatically when a user newly signs in on a device
  const { user, undoToast, dismissUndoToast } = store;
  useEffect(() => {
    if (!user?.id) return;
    try {
      const seenKey = `lekkachara_guide_seen_${user.id}`;
      const isFreshLogin = localStorage.getItem('lekkachara_fresh_login') === '1';
      const hasSeenBefore = localStorage.getItem(seenKey) === '1';
      if (isFreshLogin) {
        localStorage.removeItem('lekkachara_fresh_login');
      }
      if (!hasSeenBefore && (isFreshLogin || store.expenses.length === 0)) {
        localStorage.setItem(seenKey, '1');
        const t = window.setTimeout(() => setGuideOpen(true), 350);
        return () => window.clearTimeout(t);
      }
    } catch {
      // Ignore storage access errors
    }
  }, [user?.id, store.expenses.length]);

  useEffect(() => {
    if (!user?.id) return;
    void syncPushSubscriptionToCloud({
      userId: user.id,
      settings: {
        reminderEnabled: store.settings.reminderEnabled,
        reminderTime: store.settings.reminderTime,
        reminderOnlyIfNoExpenseToday: store.settings.reminderOnlyIfNoExpenseToday,
        reminderMessage: store.settings.reminderMessage,
        splitNotifyEnabled: store.settings.splitNotifyEnabled,
        reportNotifyEnabled: store.settings.reportNotifyEnabled,
        reportTime: store.settings.reportTime,
      },
      requestIfUnset: false,
    });
  }, [
    user?.id,
    store.settings.reminderEnabled,
    store.settings.reminderTime,
    store.settings.reminderOnlyIfNoExpenseToday,
    store.settings.reminderMessage,
    store.settings.splitNotifyEnabled,
    store.settings.reportNotifyEnabled,
    store.settings.reportTime,
  ]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (
      params.get('add') === '1' ||
      params.get('join') ||
      params.get('tab') ||
      params.get('group') ||
      params.get('kind') ||
      params.get('report')
    ) {
      window.history.replaceState({}, '', window.location.pathname);
    }
  }, []);

  // Auto-join shared split group if user opens ?join=CODE and is signed in
  useEffect(() => {
    if (!pendingJoinCode) return;
    if (!user) {
      const t = window.setTimeout(() => {
        setAuthOpen(true);
        setJoinBanner(`Sign in to inspect invite code ${pendingJoinCode}.`);
      }, 0);
      return () => window.clearTimeout(t);
    }
  }, [pendingJoinCode, user]);

  useEffect(() => {
    if (!undoToast) return;
    const id = window.setTimeout(() => dismissUndoToast(), 7000);
    return () => window.clearTimeout(id);
  }, [undoToast, dismissUndoToast]);

  // Auto-lock after configured inactivity minutes when PIN Lock is active
  const autoLockMin = store.settings.autoLockMinutes ?? 0;
  useEffect(() => {
    if (!store.settings.pinHash || !unlocked || autoLockMin <= 0) return;
    let timer: number | null = null;
    const ms = autoLockMin * 60_000;
    const resetTimer = () => {
      if (timer) window.clearTimeout(timer);
      timer = window.setTimeout(() => setUnlocked(false), ms);
    };
    resetTimer();
    const events = ['pointerdown', 'keydown', 'scroll'];
    for (const ev of events) window.addEventListener(ev, resetTimer, { passive: true });
    return () => {
      if (timer) window.clearTimeout(timer);
      for (const ev of events) window.removeEventListener(ev, resetTimer);
    };
  }, [store.settings.pinHash, unlocked, autoLockMin]);

  if (store.settings.pinHash && !unlocked) {
    return (
      <PinLockScreen
        pinHash={store.settings.pinHash}
        pinLength={store.settings.pinLength}
        biometricCredentialId={store.settings.biometricCredentialId}
        onUnlock={() => setUnlocked(true)}
      />
    );
  }

  const budgetConfig = store.getMonthBudget(selectedYM);
  const accent = ACCENT_PRESETS[store.settings.accentPreset] ?? ACCENT_PRESETS.sage;

  const handleGlobalRefresh = () => {
    playPopTick(store.settings.soundEffects);
    if (store.user) {
      void store.refreshCloud();
    }
  };

  const handleGlobalUndo = () => {
    if (store.undoHistory.length === 0) return;
    void store.triggerUndo(store.undoHistory[0]);
  };

  const switchTab = (tab: SectionTab) => {
    playPopTick(store.settings.soundEffects);
    setWidgetMode(false);
    setActiveTab(tab);
    if (tab === 'splits') {
      void store.refreshSplits();
    }
  };

  const navItems: { id: SectionTab; label: string; icon: typeof Wallet }[] = [
    { id: 'expenses', label: 'Expenses', icon: Wallet },
    { id: 'budget', label: 'Budget', icon: Gauge },
    { id: 'analytics', label: 'Analytics', icon: BarChart3 },
    { id: 'splits', label: 'Splits', icon: Users },
  ];

  const openNewAdd = (data?: Partial<Omit<Expense, 'id' | 'createdAt'>>) => {
    playModalOpenChime(store.settings.soundEffects);
    setEditingExpense(null);
    setPrefill(data ?? null);
    setQuickAddOpen(true);
  };

  const handleSaveExpense = async (
    data: Omit<Expense, 'id' | 'createdAt'>,
    editId?: string
  ) => {
    if (editId) {
      await store.updateExpense(editId, data);
    } else {
      await store.addExpense(data);
    }
  };

  return (
    <div className="min-h-dvh bg-[#F5F7FC] dark:bg-[#0D1017] text-[#171C26] dark:text-[#F4F6FB] flex flex-col md:flex-row">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[120] focus:px-3.5 focus:py-2 focus:rounded-xl focus:bg-[#141923] focus:text-white focus:text-xs focus:font-bold"
      >
        Skip to content
      </a>
      {/* Desktop / Windows Sidebar */}
      <aside className="hidden md:flex md:w-64 md:flex-col md:fixed md:inset-y-0 bg-white/90 dark:bg-[#161B26]/92 backdrop-blur-xl border-r border-black/5 dark:border-white/5 p-5 justify-between">
        <div className="space-y-6">
          <div className="flex items-center gap-3 px-1">
            <img src="./icon-192.png" alt={APP_NAME} className="w-10 h-10 rounded-2xl shadow-xs" />
            <div>
              <h1 className="font-serif-display text-lg font-bold leading-tight">{APP_NAME}</h1>
              <p className="font-label text-xs text-[#586377] dark:text-[#A6B1C4]">{APP_TAGLINE}</p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => openNewAdd()}
            className="w-full py-3 px-4 rounded-2xl accent-btn text-sm font-semibold shadow-sm flex items-center justify-center gap-2"
          >
            <Plus className="w-4 h-4" /> Add Expense
          </button>

          <nav className="space-y-1.5" aria-label="Primary sections">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = !widgetMode && activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-current={active ? 'page' : undefined}
                  onClick={() => switchTab(item.id)}
                  className={`w-full px-3.5 py-2.5 rounded-2xl font-label text-sm font-semibold flex items-center gap-3 tactile-press ${
                    active
                      ? 'accent-soft-pill shadow-2xs'
                      : 'text-[#586377] dark:text-[#A6B1C4] hover:bg-black/5 dark:hover:bg-white/5'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  <span>{item.label}</span>
                </button>
              );
            })}
            <button
              type="button"
              aria-current={widgetMode ? 'page' : undefined}
              onClick={() => {
                playPopTick(store.settings.soundEffects);
                setWidgetMode(true);
              }}
              className={`w-full px-3.5 py-2.5 rounded-2xl font-label text-sm font-semibold flex items-center gap-3 tactile-press ${
                widgetMode
                  ? 'accent-soft-pill shadow-2xs'
                  : 'text-[#586377] dark:text-[#A6B1C4] hover:bg-black/5 dark:hover:bg-white/5'
              }`}
            >
              <LayoutGrid className="w-4 h-4" />
              <span>Daily Widget</span>
            </button>
            <button
              type="button"
              aria-current={!widgetMode && activeTab === 'settings' ? 'page' : undefined}
              onClick={() => switchTab('settings')}
              className={`w-full px-3.5 py-2.5 rounded-2xl font-label text-sm font-semibold flex items-center gap-3 tactile-press ${
                !widgetMode && activeTab === 'settings'
                  ? 'accent-soft-pill shadow-2xs'
                  : 'text-[#586377] dark:text-[#A6B1C4] hover:bg-black/5 dark:hover:bg-white/5'
              }`}
            >
              <Settings className="w-4 h-4" />
              <span>Settings</span>
            </button>
          </nav>
        </div>

        <div className="space-y-2">
          <div className="space-y-1.5">
            <button
              type="button"
              onClick={handleGlobalRefresh}
              disabled={store.syncing || !store.user}
              className="w-full px-3.5 py-2.5 rounded-2xl btn-ghost text-sm font-medium flex items-center gap-3 tactile-press disabled:opacity-50"
              title="Refresh all synced data"
            >
              <RefreshCw className={`w-4 h-4 ${store.syncing ? 'animate-spin' : ''}`} />
              <span>{store.syncing ? 'Refreshing...' : 'Refresh All'}</span>
            </button>

            <button
              type="button"
              onClick={handleGlobalUndo}
              disabled={store.undoHistory.length === 0}
              className={`w-full px-3.5 py-2.5 rounded-2xl text-sm font-medium flex items-center justify-between gap-2 tactile-press ${
                store.undoHistory.length > 0
                  ? 'bg-[#FFF5DF] dark:bg-[#382F1B] text-[#A66E12] dark:text-[#F5CC7A]'
                  : 'btn-ghost opacity-50'
              }`}
              title={store.undoHistory[0] ? `Undo: ${store.undoHistory[0].label}` : 'Nothing to undo'}
            >
              <span className="flex items-center gap-3 min-w-0">
                <RotateCcw className="w-4 h-4 shrink-0" />
                <span className="truncate">
                  {store.undoHistory[0] ? `Undo: ${store.undoHistory[0].label}` : 'Undo'}
                </span>
              </span>
            </button>

            <button
              type="button"
              onClick={() => store.updateSettings({ hideAmounts: !store.settings.hideAmounts })}
              className="w-full px-3.5 py-2.5 rounded-2xl btn-ghost text-sm font-medium flex items-center gap-3 tactile-press"
              title="Privacy mode"
            >
              {store.settings.hideAmounts ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              <span>{store.settings.hideAmounts ? 'Show Amounts' : 'Hide Amounts'}</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => (store.user ? setActiveTab('settings') : setAuthOpen(true))}
            className="w-full px-3.5 py-2.5 rounded-2xl btn-ghost text-xs font-semibold flex items-center gap-2.5 text-left"
          >
            {store.user ? (
              <Cloud className="w-4 h-4 text-[#5EA38C] shrink-0" />
            ) : (
              <CloudOff className="w-4 h-4 text-[#9AA5B8] shrink-0" />
            )}
            <span className="break-all leading-snug">{store.user ? store.user.email : 'Sign in for Cloud Sync'}</span>
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 md:pl-64 flex flex-col min-h-dvh">
        {/* Mobile Frosted Header */}
        <header className="md:hidden sticky top-0 z-30 bg-[#F5F7FC]/88 dark:bg-[#0D1017]/88 backdrop-blur-xl px-3 sm:px-4 py-3 flex items-center justify-between gap-2 border-b border-black/5 dark:border-white/5">
          <div className="flex items-center gap-2 min-w-0">
            <img src="./icon-192.png" alt={APP_NAME} className="w-8 h-8 rounded-xl shadow-xs shrink-0" />
            <div className="min-w-0">
              <span className="font-serif-display text-base font-bold block leading-tight">{APP_NAME}</span>
              <span className="font-label text-[10px] sm:text-[11px] text-[#586377] dark:text-[#A6B1C4] block leading-tight whitespace-nowrap">
                Daily lekkha, effortless
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleGlobalUndo}
              disabled={store.undoHistory.length === 0}
              className={`p-1.5 sm:p-2 rounded-full shadow-xs transition tactile-press ${
                store.undoHistory.length > 0
                  ? 'bg-[#FFF5DF] dark:bg-[#382F1B] text-[#A66E12] dark:text-[#F5CC7A]'
                  : 'bg-white dark:bg-[#161B26] text-[#9AA5B8] opacity-60'
              }`}
              title={
                store.undoHistory[0] ? `Undo: ${store.undoHistory[0].label}` : 'Global Undo (nothing to undo)'
              }
              aria-label="Global undo"
            >
              <RotateCcw className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={handleGlobalRefresh}
              disabled={store.syncing || !store.user}
              className="p-1.5 sm:p-2 rounded-full bg-white dark:bg-[#161B26] text-[#586377] dark:text-[#A6B1C4] shadow-xs tactile-press disabled:opacity-50"
              title="Global Refresh (sync all data)"
              aria-label="Global refresh"
            >
              <RefreshCw
                className={`w-4 h-4 ${store.syncing ? 'animate-spin' : ''}`}
                style={store.syncing ? { color: 'var(--accent-primary)' } : undefined}
              />
            </button>

            <button
              type="button"
              onClick={() => store.updateSettings({ hideAmounts: !store.settings.hideAmounts })}
              className="p-1.5 sm:p-2 rounded-full bg-white dark:bg-[#161B26] text-[#647084] shadow-xs"
              title="Toggle privacy mode"
            >
              {store.settings.hideAmounts ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={() => (store.user ? setActiveTab('settings') : setAuthOpen(true))}
              className="px-2 sm:px-2.5 py-1.5 rounded-full bg-white dark:bg-[#161B26] text-[11px] font-semibold flex items-center gap-1 shadow-xs"
            >
              {store.user ? (
                <>
                  <Cloud className="w-3.5 h-3.5" style={{ color: 'var(--accent-primary)' }} />
                  <span>Synced</span>
                </>
              ) : (
                <>
                  <CloudOff className="w-3.5 h-3.5 text-[#9AA5B8]" />
                  <span>Sync</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => switchTab('settings')}
              className={`p-1.5 sm:p-2 rounded-full shadow-xs ${
                activeTab === 'settings'
                  ? 'accent-soft-pill'
                  : 'bg-white dark:bg-[#161B26] text-[#647084]'
              }`}
              title="Settings"
            >
              <Settings className="w-4 h-4" />
            </button>
          </div>
        </header>

        <main id="main-content" className="flex-1 w-full max-w-4xl mx-auto px-4 pt-5 pb-28 md:py-8 md:px-8 space-y-5">
          {swRegistration && (
            <div className="px-4 py-2.5 rounded-2xl accent-soft-pill text-xs font-semibold flex items-center justify-between gap-3 animate-chime-pop">
              <span>A fresh version of {APP_NAME} is ready!</span>
              <button
                type="button"
                onClick={handleApplySwUpdate}
                className="px-3 py-1.5 btn-ghost text-xs font-semibold flex items-center gap-1.5 shrink-0 border border-black/10 dark:border-white/10"
              >
                <RefreshCw className="w-3.5 h-3.5" /> Refresh
              </button>
            </div>
          )}

          {joinBanner && (
            <div className="mb-4 px-4 py-2.5 rounded-2xl bg-[#E8F2FF] dark:bg-[#1E2E45] text-[#2E64AD] dark:text-[#8FC0FF] text-xs font-semibold flex items-center justify-between">
              <span>{joinBanner}</span>
              <button type="button" aria-label="Dismiss banner" onClick={() => setJoinBanner(null)}>
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {widgetMode ? (
            <Suspense fallback={<SectionSkeleton />}>
            <WidgetView
              expenses={store.expenses}
              budgetConfig={budgetConfig}
              settings={store.settings}
              isSignedIn={Boolean(store.user)}
              syncing={store.syncing}
              widgetToken={store.widgetToken}
              onRegenerateToken={store.regenerateWidgetToken}
              onRefreshCloud={store.refreshCloud}
              onOpenCustomAdd={() => openNewAdd()}
              onOpenSplits1on1={() => {
                setWidgetMode(false);
                setSplitTarget({ kind: 'person' });
                setActiveTab('splits');
                void store.refreshSplits();
              }}
              onExitWidget={() => {
                setWidgetMode(false);
                if (new URLSearchParams(window.location.search).get('widget') === '1') {
                  window.history.replaceState({}, '', window.location.pathname);
                }
              }}
            />
            </Suspense>
          ) : (
            <Suspense fallback={<SectionSkeleton />}>
          {activeTab === 'expenses' && (
            <div key="tab-expenses" className="animate-card-in">
              <ExpensesSection
                expenses={store.expenses}
                categories={store.categories}
                selectedYM={selectedYM}
                onChangeYM={setSelectedYM}
                budgetConfig={budgetConfig}
                settings={store.settings}
                initialCatFilter={inspectCategory}
                onClearInitialCatFilter={() => setInspectCategory(null)}
                onLoadSampleData={store.loadSampleData}
                onOpenAdd={openNewAdd}
                onEdit={(exp) => {
                  playModalOpenChime(store.settings.soundEffects);
                  setEditingExpense(exp);
                  setPrefill(null);
                  setQuickAddOpen(true);
                }}
                onDelete={store.deleteExpense}
                onJumpToBudget={() => switchTab('budget')}
                onOpenWidget={() => setWidgetMode(true)}
                getReceiptSignedUrl={store.getReceiptSignedUrl}
              />
            </div>
          )}

          {activeTab === 'budget' && (
            <div key="tab-budget" className="animate-card-in">
              <BudgetSection
              expenses={store.expenses}
              categories={store.categories}
              selectedYM={selectedYM}
              onChangeYM={setSelectedYM}
              budgetConfig={budgetConfig}
              onSaveBudget={store.saveMonthBudget}
              recurring={store.recurring}
              onAddRecurring={store.addRecurring}
              onUpdateRecurring={store.updateRecurring}
              onToggleRecurring={store.toggleRecurring}
              onDeleteRecurring={store.deleteRecurring}
              onRunRecurringNow={() => store.runDueRecurringNow(true)}
              settings={store.settings}
            />
            </div>
          )}

          {activeTab === 'analytics' && (
            <div key="tab-analytics" className="animate-card-in">
            <AnalyticsSection
              expenses={store.expenses}
              categories={store.categories}
              selectedYM={selectedYM}
              onChangeYM={setSelectedYM}
              budgetConfig={budgetConfig}
              settings={store.settings}
              onInspectCategory={(catName) => {
                setInspectCategory(catName);
                setWidgetMode(false);
                setActiveTab('expenses');
              }}
              onInspectMonth={(ym) => {
                setSelectedYM(ym);
                setWidgetMode(false);
                setActiveTab('expenses');
              }}
            />
            </div>
          )}

          {activeTab === 'splits' && (
            <div key="tab-splits" className="animate-card-in">
            <SplitsSection
              groups={store.groups}
              splitExpenses={store.splitExpenses}
              categories={store.categories}
              settings={store.settings}
              isSignedIn={Boolean(store.user)}
              currentUserId={store.user?.id ?? null}
              initialJoinCode={store.user ? pendingJoinCode : null}
              onClearInitialJoinCode={() => setPendingJoinCode(null)}
              initialGroupTarget={splitTarget}
              onClearGroupTarget={() => setSplitTarget(null)}
              onAddGroup={store.addGroup}
              onUpdateGroup={store.updateGroup}
              onDeleteGroup={store.deleteGroup}
              onEnsureShareCode={store.ensureGroupShareCode}
              onLookupCode={store.lookupSharedGroupByCode}
              onJoinByCode={(code, claimMemberId, displayNameOverride) =>
                store.joinSharedGroupByCode(
                  code,
                  displayNameOverride || store.settings.displayName,
                  claimMemberId
                )
              }
              onRemoveMemberAccess={store.removeMemberAccess}
              onLeaveGroup={store.leaveSharedGroup}
              onAddSplitExpense={store.addSplitExpense}
              onUpdateSplitExpense={store.updateSplitExpense}
              onDeleteSplitExpense={store.deleteSplitExpense}
              uploadReceipt={store.uploadReceipt}
            />
            </div>
          )}

          {activeTab === 'settings' && (
            <div key="tab-settings" className="animate-card-in">
            <SettingsSection
              user={store.user}
              syncing={store.syncing}
              isOnline={store.isOnline}
              syncMessage={store.syncMessage}
              lastSyncedAt={store.lastSyncedAt}
              pendingQueueCount={store.pendingQueueCount}
              onOpenAuth={() => setAuthOpen(true)}
              onRefreshCloud={store.refreshCloud}
              onSignOut={store.signOut}
              onLockNow={store.settings.pinHash ? () => setUnlocked(false) : undefined}
              settings={store.settings}
              onUpdateSettings={store.updateSettings}
              categories={store.categories}
              onAddCategory={store.addCategory}
              onUpdateCategory={store.updateCategory}
              onDeleteCategory={store.deleteCategory}
              onBulkImport={store.bulkAddExpenses}
              onOpenGuide={() => setGuideOpen(true)}
              onExportBackup={store.exportFullBackupJson}
              onRestoreBackup={store.restoreFullBackupJson}
              onResetLocal={store.resetLocalData}
            />
            </div>
          )}
            </Suspense>
          )}
        </main>
      </div>

      {/* Global Floating Chime & Undo Prompt */}
      {store.undoToast && (
        <div
          key={store.undoToast.id}
          className="fixed bottom-20 md:bottom-6 left-1/2 -translate-x-1/2 z-50 w-[calc(100%-2rem)] max-w-md rounded-2xl bg-[#171C26] dark:bg-white text-white dark:text-[#171C26] px-4 py-3 shadow-2xl flex items-center justify-between gap-3 animate-chime-pop border border-white/10 dark:border-black/10"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            {store.undoToast.tone === 'success' && (
              <span
                style={{ backgroundColor: accent.primary }}
                className="w-7 h-7 rounded-xl text-white flex items-center justify-center shrink-0"
              >
                <Sparkles className="w-3.5 h-3.5" />
              </span>
            )}
            <div className="min-w-0">
              <p className="text-xs font-bold leading-snug">{store.undoToast.label}</p>
              {store.undoToast.detail && (
                <p className="text-[11px] opacity-85 leading-snug">{store.undoToast.detail}</p>
              )}
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => void store.triggerUndo()}
              style={{ backgroundColor: accent.primary }}
              className="px-2.5 py-1.5 rounded-xl text-white text-xs font-bold flex items-center gap-1 hover:opacity-90"
            >
              <RotateCcw className="w-3 h-3" /> Undo
            </button>
            <button
              type="button"
              onClick={store.dismissUndoToast}
              className="p-1 opacity-70 hover:opacity-100"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Mobile Floating Pill Bottom Tab Bar */}
      <nav aria-label="Mobile sections" className="md:hidden fixed bottom-0 inset-x-0 z-40 px-3 pb-[max(0.65rem,env(safe-area-inset-bottom))] pt-1 pointer-events-none">
        <div className="max-w-md mx-auto pointer-events-auto rounded-full bg-white/94 dark:bg-[#161B26]/95 backdrop-blur-xl border border-black/[0.07] dark:border-white/[0.09] shadow-xl px-2 py-1.5 grid grid-cols-5 items-center gap-1">
          {navItems.slice(0, 2).map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id && !widgetMode;
            return (
              <button
                key={item.id}
                type="button"
                aria-current={active ? 'page' : undefined}
                onClick={() => switchTab(item.id)}
                className={`flex flex-col items-center justify-center py-1.5 px-1 rounded-full font-label text-[10px] font-semibold transition tactile-press ${
                  active
                    ? 'accent-soft-pill shadow-2xs'
                    : 'text-[#647084] dark:text-[#9AA5B8]'
                }`}
              >
                <Icon className="w-4 h-4 mb-0.5" />
                <span>{item.label}</span>
              </button>
            );
          })}

          <div className="flex justify-center">
            <button
              type="button"
              onClick={() => openNewAdd()}
              style={{ backgroundColor: accent.primary }}
              className="-mt-6 w-12 h-12 rounded-full text-white shadow-lg ring-4 ring-[#F5F7FC] dark:ring-[#0D1017] flex items-center justify-center active:scale-95 transition"
              aria-label="Quick add expense"
            >
              <Plus className="w-6 h-6" />
            </button>
          </div>

          {navItems.slice(2).map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id && !widgetMode;
            return (
              <button
                key={item.id}
                type="button"
                aria-current={active ? 'page' : undefined}
                onClick={() => switchTab(item.id)}
                className={`flex flex-col items-center justify-center py-1.5 px-1 rounded-full font-label text-[10px] font-semibold transition tactile-press ${
                  active
                    ? 'accent-soft-pill shadow-2xs'
                    : 'text-[#647084] dark:text-[#9AA5B8]'
                }`}
              >
                <Icon className="w-4 h-4 mb-0.5" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      <QuickAddModal
        open={quickAddOpen}
        onClose={() => setQuickAddOpen(false)}
        categories={store.categories}
        defaultPaymentMethod={store.settings.defaultPaymentMethod}
        defaultIsExtra={store.settings.quickAddDefaultExtra}
        currencySymbol={store.settings.currencySymbol}
        soundEnabled={store.settings.soundEffects}
        editingExpense={editingExpense}
        prefill={prefill}
        onSave={handleSaveExpense}
        uploadReceipt={store.uploadReceipt}
      />

      <AuthModal open={authOpen} inviteCode={pendingJoinCode} onClose={() => setAuthOpen(false)} />

      {guideOpen && (
        <OnboardingGuideModal
          open={guideOpen}
          userName={store.settings.displayName && store.settings.displayName !== 'You' ? store.settings.displayName : null}
          soundEnabled={store.settings.soundEffects}
          defaultDailyGoal={budgetConfig.targetDaily ?? Math.round(budgetConfig.budgetAmount / 30)}
          currencySymbol={store.settings.currencySymbol}
          onNavigateTab={(tab, opts) => {
            setWidgetMode(Boolean(opts?.widget));
            setActiveTab(tab);
            if (tab === 'splits') {
              void store.refreshSplits();
            }
          }}
          onRequestNotifications={requestReminderPermission}
          onClose={() => {
            setGuideOpen(false);
            if (store.user?.id) {
              try {
                localStorage.setItem(`lekkachara_guide_seen_${store.user.id}`, '1');
              } catch {
                // ignore storage errors
              }
            }
          }}
        />
      )}
    </div>
  );
}

export default App;
