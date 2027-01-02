import { useEffect, useState } from 'react';
import {
  BarChart3,
  Cloud,
  CloudOff,
  Eye,
  EyeOff,
  Gauge,
  LayoutGrid,
  Moon,
  Plus,
  RefreshCw,
  RotateCcw,
  Settings,
  Sparkles,
  Sun,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { AnalyticsSection } from './components/AnalyticsSection';
import { AuthModal } from './components/AuthModal';
import { BudgetSection } from './components/BudgetSection';
import { ExpensesSection } from './components/ExpensesSection';
import { PinLockScreen } from './components/PinLockScreen';
import { QuickAddModal } from './components/QuickAddModal';
import { SettingsSection } from './components/SettingsSection';
import { SplitsSection } from './components/SplitsSection';
import { WidgetView } from './components/WidgetView';
import { useExpenseStore } from './hooks/useExpenseStore';
import { ACCENT_PRESETS, APP_NAME, APP_TAGLINE } from './lib/constants';
import { toISODate, toYearMonth } from './lib/finance';
import { showExpenseReminderNotification } from './lib/notifications';
import { syncPushSubscriptionToCloud } from './lib/webPush';
import { playModalOpenChime, playPopTick } from './lib/sound';
import type { Expense, SectionTab } from './types';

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
  return code ? code.trim().toUpperCase() : null;
}

function readInitialTab(fallback: SectionTab): SectionTab {
  const params = new URLSearchParams(window.location.search);
  const t = params.get('tab');
  if (t === 'expenses' || t === 'budget' || t === 'analytics' || t === 'splits' || t === 'settings') {
    return t;
  }
  return fallback;
}

export function App() {
  const store = useExpenseStore();
  const [pendingJoinCode, setPendingJoinCode] = useState<string | null>(() => readInitialJoinCode());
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
  const [unlocked, setUnlocked] = useState(false);
  const [joinBanner, setJoinBanner] = useState<string | null>(null);

  useEffect(() => {
    const root = document.documentElement;
    const preset = ACCENT_PRESETS[store.settings.accentPreset] ?? ACCENT_PRESETS.sage;
    const applyTheme = () => {
      const dark =
        store.settings.themePreference === 'dark' ||
        (store.settings.themePreference === 'system' &&
          window.matchMedia('(prefers-color-scheme: dark)').matches);
      root.classList.toggle('dark', dark);
      root.style.setProperty('--accent-primary', preset.primary);
      root.style.setProperty('--accent-hover', preset.hover);
      root.style.setProperty('--accent-soft', dark ? preset.darkSoftBg : preset.softBg);
      root.style.setProperty('--accent-ink', dark ? preset.darkSoftText : preset.softText);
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

  // Listen for notification click message from Service Worker to open Quick Add directly
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    const onMsg = (e: MessageEvent) => {
      if (e.data && e.data.type === 'OPEN_QUICK_ADD') {
        setEditingExpense(null);
        setPrefill(null);
        setQuickAddOpen(true);
      }
    };
    navigator.serviceWorker.addEventListener('message', onMsg);
    return () => navigator.serviceWorker.removeEventListener('message', onMsg);
  }, []);

  // Configurable Daily Reminder Scheduler (e.g., 10:00 PM / 22:00)
  useEffect(() => {
    if (!store.settings.reminderEnabled) return;
    if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;

    const REMINDER_SENT_KEY = 'lekkachara_last_reminded_date';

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

      if (now.getTime() < targetDate.getTime()) return;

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
    const interval = window.setInterval(checkAndNotify, 30000);
    const onVisible = () => {
      if (document.visibilityState === 'visible') checkAndNotify();
    };
    document.addEventListener('visibilitychange', onVisible);

    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [
    store.settings.reminderEnabled,
    store.settings.reminderTime,
    store.settings.reminderOnlyIfNoExpenseToday,
    store.settings.reminderMessage,
    store.expenses,
  ]);

  // Keep cloud Web Push subscription synced so daily reminders fire even when app is closed
  const { user, undoToast, dismissUndoToast } = store;
  useEffect(() => {
    if (!user?.id) return;
    void syncPushSubscriptionToCloud({
      userId: user.id,
      settings: {
        reminderEnabled: store.settings.reminderEnabled,
        reminderTime: store.settings.reminderTime,
        reminderOnlyIfNoExpenseToday: store.settings.reminderOnlyIfNoExpenseToday,
        reminderMessage: store.settings.reminderMessage,
      },
      requestIfUnset: false,
    });
  }, [
    user?.id,
    store.settings.reminderEnabled,
    store.settings.reminderTime,
    store.settings.reminderOnlyIfNoExpenseToday,
    store.settings.reminderMessage,
  ]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('add') === '1' || params.get('join')) {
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

  if (store.settings.pinHash && !unlocked) {
    return <PinLockScreen pinHash={store.settings.pinHash} onUnlock={() => setUnlocked(true)} />;
  }

  const budgetConfig = store.getMonthBudget(selectedYM);
  const accent = ACCENT_PRESETS[store.settings.accentPreset] ?? ACCENT_PRESETS.sage;
  const isDarkActive =
    store.settings.themePreference === 'dark' ||
    (store.settings.themePreference === 'system' &&
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-color-scheme: dark)').matches);

  const toggleLightDark = () => {
    playPopTick(store.settings.soundEffects);
    void store.updateSettings({ themePreference: isDarkActive ? 'light' : 'dark' });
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

          <nav className="space-y-1.5">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = !widgetMode && activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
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
          {store.undoHistory.length > 0 && (
            <button
              type="button"
              onClick={() => void store.triggerUndo(store.undoHistory[0])}
              className="w-full px-3.5 py-2 rounded-2xl bg-[#FFF5DF] dark:bg-[#382F1B] text-xs font-semibold text-[#A66E12] dark:text-[#F5CC7A] flex items-center justify-between"
            >
              <span className="truncate">Undo: {store.undoHistory[0].label}</span>
              <RotateCcw className="w-3.5 h-3.5 shrink-0" />
            </button>
          )}

          <div className="space-y-1.5">
            <button
              type="button"
              onClick={() => store.updateSettings({ hideAmounts: !store.settings.hideAmounts })}
              className="w-full px-3.5 py-2.5 rounded-2xl btn-ghost text-sm font-medium flex items-center gap-3 tactile-press"
              title="Privacy mode"
            >
              {store.settings.hideAmounts ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              <span>{store.settings.hideAmounts ? 'Show Amounts' : 'Hide Amounts'}</span>
            </button>
            <button
              type="button"
              onClick={toggleLightDark}
              className="w-full px-3.5 py-2.5 rounded-2xl btn-ghost text-sm font-medium flex items-center gap-3 tactile-press"
              title="Toggle theme"
            >
              {isDarkActive ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
              <span>{isDarkActive ? 'Light Mode' : 'Dark Mode'}</span>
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
        <header className="md:hidden sticky top-0 z-30 bg-[#F5F7FC]/88 dark:bg-[#0D1017]/88 backdrop-blur-xl px-4 py-3 flex items-center justify-between border-b border-black/5 dark:border-white/5">
          <div className="flex items-center gap-2 min-w-0">
            <img src="./icon-192.png" alt={APP_NAME} className="w-8 h-8 rounded-xl shadow-xs shrink-0" />
            <div className="min-w-0">
              <span className="font-serif-display text-base font-bold block leading-tight">{APP_NAME}</span>
              <span className="font-label text-xs text-[#586377] dark:text-[#A6B1C4] block leading-tight">
                Daily lekkha, effortless
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {store.undoHistory.length > 0 && (
              <button
                type="button"
                onClick={() => void store.triggerUndo(store.undoHistory[0])}
                className="p-2 rounded-full bg-[#FFF5DF] dark:bg-[#382F1B] text-[#A66E12] dark:text-[#F5CC7A] shadow-xs"
                title={`Undo: ${store.undoHistory[0].label}`}
              >
                <RotateCcw className="w-4 h-4" />
              </button>
            )}

            <button
              type="button"
              onClick={toggleLightDark}
              className="p-2 rounded-full bg-white dark:bg-[#161B26] text-[#647084] shadow-xs"
              title="Toggle Light/Dark theme"
            >
              {isDarkActive ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={() => store.updateSettings({ hideAmounts: !store.settings.hideAmounts })}
              className="p-2 rounded-full bg-white dark:bg-[#161B26] text-[#647084] shadow-xs"
              title="Toggle privacy mode"
            >
              {store.settings.hideAmounts ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={() => (store.user ? setActiveTab('settings') : setAuthOpen(true))}
              className="px-2.5 py-1.5 rounded-full bg-white dark:bg-[#161B26] text-[11px] font-semibold flex items-center gap-1 shadow-xs"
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
              className={`p-2 rounded-full shadow-xs ${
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

        <main className="flex-1 w-full max-w-4xl mx-auto px-4 pt-5 pb-28 md:py-8 md:px-8 space-y-5">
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
              <button type="button" onClick={() => setJoinBanner(null)}>
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {widgetMode ? (
            <WidgetView
              expenses={store.expenses}
              budgetConfig={budgetConfig}
              settings={store.settings}
              isSignedIn={Boolean(store.user)}
              widgetToken={store.widgetToken}
              onRegenerateToken={store.regenerateWidgetToken}
              onOpenCustomAdd={() => openNewAdd()}
              onExitWidget={() => {
                setWidgetMode(false);
                if (new URLSearchParams(window.location.search).get('widget') === '1') {
                  window.history.replaceState({}, '', window.location.pathname);
                }
              }}
            />
          ) : (
            <>
          {activeTab === 'expenses' && (
            <div key="tab-expenses" className="animate-card-in">
              <ExpensesSection
                expenses={store.expenses}
                categories={store.categories}
                selectedYM={selectedYM}
                onChangeYM={setSelectedYM}
                budgetConfig={budgetConfig}
                settings={store.settings}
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
              onBulkImport={store.bulkAddExpenses}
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
              syncing={store.syncing}
              onRefreshSplits={store.refreshSplits}
              initialJoinCode={store.user ? pendingJoinCode : null}
              onClearInitialJoinCode={() => setPendingJoinCode(null)}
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
              onOpenAuth={() => setAuthOpen(true)}
              onRefreshCloud={store.refreshCloud}
              onSignOut={store.signOut}
              settings={store.settings}
              onUpdateSettings={store.updateSettings}
              categories={store.categories}
              onAddCategory={store.addCategory}
              onUpdateCategory={store.updateCategory}
              onDeleteCategory={store.deleteCategory}
              onExportBackup={store.exportFullBackupJson}
              onRestoreBackup={store.restoreFullBackupJson}
              onResetLocal={store.resetLocalData}
            />
            </div>
          )}
            </>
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

      {/* Mobile Floating Bottom Tab Bar */}
      <nav className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-white/92 dark:bg-[#161B26]/94 backdrop-blur-xl border-t border-black/5 dark:border-white/5 px-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-1.5">
        <div className="max-w-md mx-auto grid grid-cols-5 items-center">
          {navItems.slice(0, 2).map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => switchTab(item.id)}
                style={active ? { color: accent.primary } : undefined}
                className={`flex flex-col items-center py-1 font-label text-[10px] font-semibold transition ${
                  active ? '' : 'text-[#647084] dark:text-[#9AA5B8]'
                }`}
              >
                <Icon className="w-5 h-5 mb-0.5" />
                <span>{item.label}</span>
              </button>
            );
          })}

          <div className="flex justify-center">
            <button
              type="button"
              onClick={() => openNewAdd()}
              style={{ backgroundColor: accent.primary }}
              className="-mt-6 w-13 h-13 rounded-full text-white shadow-lg flex items-center justify-center active:scale-95 transition"
              aria-label="Quick add expense"
            >
              <Plus className="w-6 h-6" />
            </button>
          </div>

          {navItems.slice(2).map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => switchTab(item.id)}
                style={active ? { color: accent.primary } : undefined}
                className={`flex flex-col items-center py-1 font-label text-[10px] font-semibold transition ${
                  active ? '' : 'text-[#647084] dark:text-[#9AA5B8]'
                }`}
              >
                <Icon className="w-5 h-5 mb-0.5" />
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

      <AuthModal open={authOpen} onClose={() => setAuthOpen(false)} />
    </div>
  );
}

export default App;
