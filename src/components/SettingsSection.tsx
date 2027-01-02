import { useEffect, useState } from 'react';
import type { User } from '@supabase/supabase-js';
import {
  Bell,
  BookOpen,
  Cloud,
  Database,
  Download,
  Edit3,
  Eye,
  EyeOff,
  Fingerprint,
  KeyRound,
  Lock,
  LogOut,
  Mail,
  Palette,
  Plus,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Sliders,
  Trash2,
  Upload,
  Volume2,
  Wifi,
  WifiOff,
} from 'lucide-react';
import {
  ACCENT_PRESETS,
  CATEGORY_EMOJIS,
  PASTEL_STYLES,
  PAYMENT_METHODS,
} from '../lib/constants';
import { isBiometricSupported, registerDeviceBiometric } from '../lib/biometrics';
import {
  formatINR,
  getDaysInMonth,
  hashPinPBKDF2,
  syncBudgetFromDaily,
  syncDailyFromBudget,
} from '../lib/finance';
import { supabase } from '../lib/supabase';
import {
  getNotificationPermissionState,
  requestReminderPermission,
  showExpenseReminderNotification,
} from '../lib/notifications';
import { importWorkbookOrCsv } from '../lib/parsers';
import {
  type BackgroundPushStatus,
  sendServerTestPush,
  sendTestMonthlyReport,
  syncPushSubscriptionToCloud,
} from '../lib/webPush';
import { playPopTick } from '../lib/sound';
import type {
  AccentPreset,
  AppSettings,
  Category,
  CurrencySymbol,
  Expense,
  PastelColorKey,
  PaymentMethod,
} from '../types';

interface SettingsSectionProps {
  user: User | null;
  syncing: boolean;
  isOnline: boolean;
  syncMessage: string;
  lastSyncedAt?: string | null;
  pendingQueueCount?: number;
  onOpenAuth: () => void;
  onRefreshCloud: () => Promise<void>;
  onSignOut: () => Promise<void>;
  onLockNow?: () => void;
  settings: AppSettings;
  onUpdateSettings: (patch: Partial<AppSettings>) => Promise<void>;
  categories: Category[];
  onAddCategory: (cat: Omit<Category, 'id' | 'sortOrder'>) => Promise<void>;
  onUpdateCategory: (id: string, patch: Partial<Category>) => Promise<void>;
  onDeleteCategory: (id: string) => Promise<void>;
  onBulkImport: (items: Omit<Expense, 'id' | 'createdAt'>[]) => Promise<number>;
  onOpenGuide?: () => void;
  onExportBackup: () => void;
  onRestoreBackup: (file: File) => Promise<void>;
  onResetLocal: () => void;
}

export function SettingsSection({
  user,
  syncing,
  isOnline,
  syncMessage,
  lastSyncedAt,
  pendingQueueCount = 0,
  onOpenAuth,
  onRefreshCloud,
  onSignOut,
  onLockNow,
  settings,
  onUpdateSettings,
  categories,
  onAddCategory,
  onUpdateCategory,
  onDeleteCategory,
  onBulkImport,
  onOpenGuide,
  onExportBackup,
  onRestoreBackup,
  onResetLocal,
}: SettingsSectionProps) {
  const [pinInput, setPinInput] = useState('');
  const [pinLenChoice, setPinLenChoice] = useState<4 | 6>(settings.pinLength === 6 ? 6 : 4);
  const [showPin, setShowPin] = useState(false);
  const [securityMsg, setSecurityMsg] = useState<string | null>(null);
  const [pwOpen, setPwOpen] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [pwStatus, setPwStatus] = useState<string | null>(null);
  const bioSupported = isBiometricSupported();

  const [editingCatId, setEditingCatId] = useState<string | null>(null);
  const [catName, setCatName] = useState('');
  const [catEmoji, setCatEmoji] = useState('🍽️');
  const [catColor, setCatColor] = useState<PastelColorKey>('peach');
  const [catExtra, setCatExtra] = useState(false);
  const [catCap, setCatCap] = useState('');

  const [confirmReset, setConfirmReset] = useState(false);
  const [backupStatus, setBackupStatus] = useState<string | null>(null);
  const [importStatus, setImportStatus] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const [notifPerm, setNotifPerm] = useState<NotificationPermission | 'unsupported'>(() =>
    getNotificationPermissionState()
  );
  const [notifFeedback, setNotifFeedback] = useState<string | null>(null);
  const [bgPushStatus, setBgPushStatus] = useState<BackgroundPushStatus | null>(null);
  const [testingBgPush, setTestingBgPush] = useState(false);
  const [extraEmailInput, setExtraEmailInput] = useState('');
  const [testingReport, setTestingReport] = useState(false);

  useEffect(() => {
    let active = true;
    void syncPushSubscriptionToCloud({
      userId: user?.id,
      settings: {
        reminderEnabled: settings.reminderEnabled,
        reminderTime: settings.reminderTime,
        reminderOnlyIfNoExpenseToday: settings.reminderOnlyIfNoExpenseToday,
        reminderMessage: settings.reminderMessage,
        splitNotifyEnabled: settings.splitNotifyEnabled,
        reportNotifyEnabled: settings.reportNotifyEnabled,
        reportTime: settings.reportTime,
      },
      requestIfUnset: false,
    }).then((res) => {
      if (active) setBgPushStatus(res.status);
    });
    return () => {
      active = false;
    };
  }, [
    user?.id,
    settings.reminderEnabled,
    settings.reminderTime,
    settings.reminderOnlyIfNoExpenseToday,
    settings.reminderMessage,
    settings.splitNotifyEnabled,
    settings.reportNotifyEnabled,
    settings.reportTime,
  ]);

  const [nowDate] = useState(() => new Date());
  const baseYear = nowDate.getFullYear();
  const baseMonth0 = nowDate.getMonth();
  const baselineDays = getDaysInMonth(baseYear, baseMonth0);
  const curSymbol = settings.currencySymbol ?? '₹';

  const handleSetPin = async (e: React.FormEvent) => {
    e.preventDefault();
    const rx = pinLenChoice === 6 ? /^\d{6}$/ : /^\d{4}$/;
    if (!rx.test(pinInput)) return;
    const hash = await hashPinPBKDF2(pinInput);
    await onUpdateSettings({ pinHash: hash, pinLength: pinLenChoice });
    setPinInput('');
    setSecurityMsg(`${pinLenChoice}-digit PBKDF2 PIN Lock enabled.`);
  };

  const handleEnableBiometrics = async () => {
    setSecurityMsg(null);
    try {
      const credId = await registerDeviceBiometric(settings.displayName || user?.email || 'You');
      await onUpdateSettings({ biometricCredentialId: credId });
      playPopTick(settings.soundEffects);
      setSecurityMsg('Fingerprint / Face Unlock registered on this device.');
    } catch (err) {
      setSecurityMsg(err instanceof Error ? err.message : 'Biometric setup cancelled.');
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase || newPassword.length < 6) return;
    setPwStatus(null);
    const { error } = await supabase.auth.updateUser({ password: newPassword });
    if (error) {
      setPwStatus(error.message);
    } else {
      setNewPassword('');
      setPwOpen(false);
      setPwStatus('Password updated securely across sessions.');
    }
  };

  const handleSaveCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!catName.trim()) return;
    const parsedCap = Number(catCap);
    const monthlyCap = parsedCap > 0 ? Math.round(parsedCap) : undefined;
    if (editingCatId) {
      await onUpdateCategory(editingCatId, {
        name: catName.trim(),
        icon: catEmoji,
        color: catColor,
        isExtra: catExtra,
        monthlyCap,
      });
      setEditingCatId(null);
    } else {
      await onAddCategory({
        name: catName.trim(),
        icon: catEmoji,
        color: catColor,
        isExtra: catExtra,
        monthlyCap,
      });
    }
    playPopTick(settings.soundEffects);
    setCatName('');
    setCatCap('');
  };

  const startEditCategory = (cat: Category) => {
    setEditingCatId(cat.id);
    setCatName(cat.name);
    setCatEmoji(cat.icon);
    setCatColor(cat.color);
    setCatExtra(cat.isExtra);
    setCatCap(cat.monthlyCap ? String(cat.monthlyCap) : '');
  };

  const handleRestoreFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      await onRestoreBackup(file);
      setBackupStatus('Backup restored cleanly!');
    } catch {
      setBackupStatus('Invalid backup JSON file.');
    }
    e.target.value = '';
  };

  const handleImportSpreadsheet = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImporting(true);
    setImportStatus(null);
    try {
      const res = await importWorkbookOrCsv(file, baseYear);
      if (res.expenses.length > 0) {
        await onBulkImport(res.expenses);
      }
      setImportStatus(res.summary);
    } catch (err) {
      setImportStatus(err instanceof Error ? err.message : 'Failed to parse file.');
    } finally {
      setImporting(false);
      e.target.value = '';
    }
  };

  const jumpToSection = (id: string) => {
    playPopTick(settings.soundEffects);
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div className="space-y-4">
      {/* Organized Settings Quick-Jump Navigation Strip */}
      <div className="flex gap-1.5 overflow-x-auto pb-1">
        {[
          { id: 'sec-account', label: 'Account' },
          { id: 'sec-general', label: 'Budget & Format' },
          { id: 'sec-theme', label: 'Theme & PIN' },
          { id: 'sec-categories', label: 'Categories' },
          { id: 'sec-alerts', label: 'Alerts & Reports' },
          { id: 'sec-data', label: 'Import & Backup' },
        ].map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => jumpToSection(item.id)}
            className="px-3 py-1.5 rounded-full bg-white dark:bg-[#161B26] border border-black/[0.06] dark:border-white/[0.08] text-xs font-semibold text-[#586377] dark:text-[#A6B1C4] whitespace-nowrap tactile-press hover:text-[#141923] dark:hover:text-white"
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* 1. Cloud Sync Card */}
      <div
        id="sec-account"
        className="scroll-mt-20 rounded-3xl bg-white dark:bg-[#161B26] p-5 shadow-xs border border-black/[0.06] dark:border-white/[0.08]"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-[#E6F4EE] dark:bg-[#1E332B] text-[#5EA38C] flex items-center justify-center shrink-0">
              <Cloud className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="font-heading text-sm font-bold text-[#171C26] dark:text-white">
                  {user ? 'Cloud Sync Active' : 'Local Mode (Sign in to Sync)'}
                </h2>
                <span
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                    isOnline
                      ? 'bg-[#E6F4EE] text-[#2D755C] dark:bg-[#1E332B] dark:text-[#84D1B5]'
                      : 'bg-[#FFF5DF] text-[#A66E12] dark:bg-[#382F1B] dark:text-[#F5CC7A]'
                  }`}
                >
                  {isOnline ? <Wifi className="w-3 h-3" /> : <WifiOff className="w-3 h-3" />}
                  {isOnline ? 'Online' : 'Offline'}
                </span>
              </div>
              <p className="text-xs text-[#647084] dark:text-[#9AA5B8] break-all">
                {user
                  ? `${user.email} • ${syncMessage}${lastSyncedAt ? ` (${lastSyncedAt})` : ''}${
                      pendingQueueCount > 0 ? ` • ${pendingQueueCount} queued` : ''
                    }`
                  : `${syncMessage}${pendingQueueCount > 0 ? ` • ${pendingQueueCount} queued` : ''}`}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {onOpenGuide && (
              <button
                type="button"
                onClick={() => {
                  playPopTick(settings.soundEffects);
                  onOpenGuide();
                }}
                className="px-3 py-2 rounded-xl btn-soft text-xs font-semibold flex items-center gap-1.5"
              >
                <BookOpen className="w-3.5 h-3.5" /> App Guide
              </button>
            )}
            {user ? (
              <>
                <button
                  type="button"
                  onClick={onRefreshCloud}
                  disabled={syncing}
                  className="p-2 rounded-xl bg-[#F5F7FC] dark:bg-[#1F2636] text-[#647084]"
                  title="Refresh cloud sync"
                >
                  <RefreshCw className={`w-4 h-4 ${syncing ? 'animate-spin' : ''}`} />
                </button>
                <button
                  type="button"
                  onClick={onSignOut}
                  className="px-3 py-2 rounded-xl bg-rose-50 dark:bg-rose-950/40 text-rose-500 text-xs font-semibold flex items-center gap-1"
                >
                  <LogOut className="w-3.5 h-3.5" /> Sign Out
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={onOpenAuth}
                className="px-4 py-2 rounded-2xl accent-btn text-xs font-semibold"
              >
                Sign In / Sync
              </button>
            )}
          </div>
        </div>

        {user && (
          <div className="mt-3 pt-3 border-t border-black/5 dark:border-white/10 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="text-[#586377] dark:text-[#A6B1C4] flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-[#5EA38C]" />
                Auto-stays signed in across visits
              </span>
              <button
                type="button"
                onClick={() => {
                  setPwOpen((v) => !v);
                  setPwStatus(null);
                }}
                className="font-semibold flex items-center gap-1 hover:underline"
                style={{ color: 'var(--accent-primary)' }}
              >
                <KeyRound className="w-3.5 h-3.5" />
                {pwOpen ? 'Cancel' : 'Change Password'}
              </button>
            </div>
            {pwOpen && (
              <form onSubmit={handleChangePassword} className="flex gap-2">
                <input
                  type="password"
                  minLength={6}
                  required
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="New password (min 6 chars)"
                  className="flex-1 px-3 py-2 rounded-xl bg-[#F5F7FC] dark:bg-[#1F2636] text-xs outline-none"
                />
                <button type="submit" className="px-3.5 py-2 rounded-xl accent-btn text-xs font-semibold">
                  Update
                </button>
              </form>
            )}
            {pwStatus && (
              <p className="text-xs text-[#2D755C] dark:text-[#84D1B5]">{pwStatus}</p>
            )}
          </div>
        )}
      </div>

      {/* 2. General & Preferences */}
      <div
        id="sec-general"
        className="scroll-mt-20 rounded-3xl bg-white dark:bg-[#161B26] p-5 shadow-xs border border-black/5 dark:border-white/5 space-y-4"
      >
        <div className="flex items-center gap-2">
          <Sliders className="w-4 h-4 text-[#5EA38C]" />
          <h2 className="font-heading text-base font-bold text-[#141923] dark:text-white">
            Profile, Budget Defaults & Format
          </h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-[#647084] mb-1">
              Your Display Name
            </label>
            <input
              type="text"
              value={settings.displayName}
              onChange={(e) => void onUpdateSettings({ displayName: e.target.value })}
              className="w-full px-3.5 py-2 rounded-2xl bg-[#F5F7FC] dark:bg-[#1F2636] text-xs font-medium outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#647084] mb-1">
              Default Landing Tab
            </label>
            <select
              value={settings.defaultLandingTab}
              onChange={(e) => {
                playPopTick(settings.soundEffects);
                void onUpdateSettings({
                  defaultLandingTab: e.target.value as AppSettings['defaultLandingTab'],
                });
              }}
              className="w-full px-3.5 py-2 rounded-2xl bg-[#F5F7FC] dark:bg-[#1F2636] text-xs font-medium outline-none"
            >
              <option value="expenses">Expenses (Section 1)</option>
              <option value="budget">Budget & Daily Limit (Section 2)</option>
              <option value="analytics">Analytics & Exports (Section 3)</option>
              <option value="splits">Group Splits (Section 4)</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#647084] mb-1">
              Default Daily Target ({curSymbol}/day) ↔ Monthly Sync
            </label>
            <input
              type="number"
              min="0"
              value={settings.defaultDailyTarget}
              onChange={(e) => {
                const daily = Math.max(0, Number(e.target.value) || 0);
                const monthly = syncBudgetFromDaily(daily, baseYear, baseMonth0);
                void onUpdateSettings({
                  defaultDailyTarget: daily,
                  defaultMonthlyBudget: monthly,
                });
              }}
              className="w-full px-3.5 py-2 rounded-2xl bg-[#F5F7FC] dark:bg-[#1F2636] text-xs font-bold font-num outline-none"
            />
            <p className="text-xs text-[#647084] dark:text-[#9AA5B8] mt-1">
              {baselineDays}-day month auto-fits to {formatINR(syncBudgetFromDaily(settings.defaultDailyTarget, baseYear, baseMonth0), false, 0, curSymbol)}
            </p>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#647084] mb-1">
              Default Monthly Budget ({curSymbol}) ↔ Daily Sync
            </label>
            <input
              type="number"
              min="0"
              value={settings.defaultMonthlyBudget}
              onChange={(e) => {
                const monthly = Math.max(0, Number(e.target.value) || 0);
                const daily = syncDailyFromBudget(monthly, baseYear, baseMonth0);
                void onUpdateSettings({
                  defaultMonthlyBudget: monthly,
                  defaultDailyTarget: daily,
                });
              }}
              className="w-full px-3.5 py-2 rounded-2xl bg-[#F5F7FC] dark:bg-[#1F2636] text-xs font-bold font-num outline-none"
            />
            <p className="text-xs text-[#647084] dark:text-[#9AA5B8] mt-1">
              Equals {formatINR(syncDailyFromBudget(settings.defaultMonthlyBudget, baseYear, baseMonth0), false, 0, curSymbol)}/day target
            </p>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#647084] mb-1">
              Currency Symbol
            </label>
            <select
              value={curSymbol}
              onChange={(e) => {
                playPopTick(settings.soundEffects);
                void onUpdateSettings({ currencySymbol: e.target.value as CurrencySymbol });
              }}
              className="w-full px-3.5 py-2 rounded-2xl bg-[#F5F7FC] dark:bg-[#1F2636] text-xs font-medium outline-none"
            >
              <option value="₹">₹ — Indian Rupee (INR)</option>
              <option value="$">$ — US Dollar (USD)</option>
              <option value="€">€ — Euro (EUR)</option>
              <option value="£">£ — British Pound (GBP)</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#647084] mb-1">
              Default Payment Mode
            </label>
            <select
              value={settings.defaultPaymentMethod}
              onChange={(e) =>
                void onUpdateSettings({ defaultPaymentMethod: e.target.value as PaymentMethod })
              }
              className="w-full px-3.5 py-2 rounded-2xl bg-[#F5F7FC] dark:bg-[#1F2636] text-xs font-medium outline-none"
            >
              {PAYMENT_METHODS.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#647084] mb-1">
              Budget Warning Alert At
            </label>
            <select
              value={settings.warningThresholdPct}
              onChange={(e) =>
                void onUpdateSettings({
                  warningThresholdPct: Number(e.target.value) as 70 | 80 | 90,
                })
              }
              className="w-full px-3.5 py-2 rounded-2xl bg-[#F5F7FC] dark:bg-[#1F2636] text-xs font-medium outline-none"
            >
              <option value={70}>70% used (Early nudge)</option>
              <option value={80}>80% used (Recommended)</option>
              <option value={90}>90% used (Late warning)</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#647084] mb-1">
              Calendar Week Starts On
            </label>
            <select
              value={settings.weekStartsOn}
              onChange={(e) =>
                void onUpdateSettings({ weekStartsOn: e.target.value as 'sunday' | 'monday' })
              }
              className="w-full px-3.5 py-2 rounded-2xl bg-[#F5F7FC] dark:bg-[#1F2636] text-xs font-medium outline-none"
            >
              <option value="sunday">Sunday</option>
              <option value="monday">Monday</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#647084] mb-1">
              Date Display Format
            </label>
            <select
              value={settings.dateFormat}
              onChange={(e) =>
                void onUpdateSettings({
                  dateFormat: e.target.value as 'DD/MM/YYYY' | 'YYYY-MM-DD',
                })
              }
              className="w-full px-3.5 py-2 rounded-2xl bg-[#F5F7FC] dark:bg-[#1F2636] text-xs font-medium outline-none"
            >
              <option value="DD/MM/YYYY">31/12/2026 (DD/MM/YYYY)</option>
              <option value="YYYY-MM-DD">2026-12-31 (ISO)</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <label className="flex items-center gap-3 px-3.5 py-3 rounded-2xl bg-[#F5F7FC] dark:bg-[#1F2636] cursor-pointer">
            <input
              type="checkbox"
              checked={settings.showDecimals}
              onChange={(e) => void onUpdateSettings({ showDecimals: e.target.checked })}
              className="accent-[var(--accent-primary)] w-4 h-4 shrink-0"
            />
            <span className="text-xs font-medium">Show Decimals (.00)</span>
          </label>

          <label className="flex items-center gap-3 px-3.5 py-3 rounded-2xl bg-[#F5F7FC] dark:bg-[#1F2636] cursor-pointer">
            <input
              type="checkbox"
              checked={settings.compactList}
              onChange={(e) => void onUpdateSettings({ compactList: e.target.checked })}
              className="accent-[var(--accent-primary)] w-4 h-4 shrink-0"
            />
            <span className="text-xs font-medium">Compact Expense Rows</span>
          </label>

          <label className="flex items-center gap-3 px-3.5 py-3 rounded-2xl bg-[#F5F7FC] dark:bg-[#1F2636] cursor-pointer">
            <input
              type="checkbox"
              checked={settings.quickAddDefaultExtra}
              onChange={(e) => void onUpdateSettings({ quickAddDefaultExtra: e.target.checked })}
              className="accent-[var(--accent-primary)] w-4 h-4 shrink-0"
            />
            <span className="text-xs font-medium">Quick-Add Default to &quot;Extra&quot;</span>
          </label>

          <label className="flex items-center gap-3 px-3.5 py-3 rounded-2xl bg-[#F5F7FC] dark:bg-[#1F2636] cursor-pointer">
            <input
              type="checkbox"
              checked={settings.soundEffects}
              onChange={(e) => {
                playPopTick(e.target.checked);
                void onUpdateSettings({ soundEffects: e.target.checked });
              }}
              className="accent-[var(--accent-primary)] w-4 h-4 shrink-0"
            />
            <span className="text-xs font-medium flex items-center gap-1.5">
              <Volume2 className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
              Sound Chimes & Haptics
            </span>
          </label>
        </div>
      </div>

      {/* 3. Appearance, Accent, Privacy & PIN */}
      <div
        id="sec-theme"
        className="scroll-mt-20 rounded-3xl bg-white dark:bg-[#161B26] p-5 shadow-xs border border-black/5 dark:border-white/5 space-y-4"
      >
        <div className="flex items-center gap-2">
          <Lock className="w-4 h-4 text-[#9B89D9]" />
          <h2 className="font-heading text-base font-bold text-[#141923] dark:text-white">
            Theme, Colour Palette, Privacy & PIN
          </h2>
        </div>

        <div className="grid grid-cols-3 gap-2">
          {(['light', 'dark', 'system'] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => {
                playPopTick(settings.soundEffects);
                void onUpdateSettings({ themePreference: t });
              }}
              className={`py-2 rounded-2xl text-xs font-semibold capitalize transition ${
                settings.themePreference === t
                  ? 'accent-btn shadow-xs'
                  : 'bg-[#F5F7FC] dark:bg-[#1F2636] text-[#647084] dark:text-[#9AA5B8]'
              }`}
            >
              {t} Theme
            </button>
          ))}
        </div>

        <div>
          <span className="block text-[11px] font-semibold text-[#647084] mb-1.5">
            Accent Colour Mood
          </span>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {(Object.keys(ACCENT_PRESETS) as AccentPreset[]).map((key) => {
              const p = ACCENT_PRESETS[key];
              const active = settings.accentPreset === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => {
                    playPopTick(settings.soundEffects);
                    void onUpdateSettings({ accentPreset: key });
                  }}
                  className={`py-2 px-3 rounded-2xl text-xs font-semibold flex items-center gap-2 transition ${
                    active
                      ? 'ring-2 ring-[var(--accent-primary)] bg-[#F5F7FC] dark:bg-[#1F2636]'
                      : 'bg-[#F5F7FC] dark:bg-[#1F2636] opacity-80'
                  }`}
                >
                  <span className="w-3.5 h-3.5 rounded-full shrink-0" style={{ backgroundColor: p.primary }} />
                  <span className="truncate">{p.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <label className="flex items-center gap-3 px-3.5 py-3 rounded-2xl bg-[#F5F7FC] dark:bg-[#1F2636] cursor-pointer">
            <input
              type="checkbox"
              checked={settings.hideAmounts}
              onChange={(e) => void onUpdateSettings({ hideAmounts: e.target.checked })}
              className="accent-[var(--accent-primary)] w-4 h-4 shrink-0"
            />
            <div className="flex items-center gap-2 text-xs font-medium">
              {settings.hideAmounts ? (
                <EyeOff className="w-4 h-4 text-[var(--accent-primary)]" />
              ) : (
                <Eye className="w-4 h-4 text-[var(--accent-primary)]" />
              )}
              <span>Hide {curSymbol} Amounts Now</span>
            </div>
          </label>

          <label className="flex items-center gap-3 px-3.5 py-3 rounded-2xl bg-[#F5F7FC] dark:bg-[#1F2636] cursor-pointer">
            <input
              type="checkbox"
              checked={settings.autoHideOnLaunch}
              onChange={(e) => void onUpdateSettings({ autoHideOnLaunch: e.target.checked })}
              className="accent-[var(--accent-primary)] w-4 h-4 shrink-0"
            />
            <span className="text-xs font-medium">Auto-Hide Amounts on Launch</span>
          </label>
        </div>

        {settings.pinHash ? (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-2xl bg-[#E6F4EE] dark:bg-[#1E332B]">
              <span className="text-xs font-semibold text-[#2D755C] dark:text-[#84D1B5] flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4" />
                {settings.pinLength === 6 ? '6-Digit' : '4-Digit'} Salted PIN Lock Enabled
              </span>
              <div className="flex items-center gap-2">
                {onLockNow && (
                  <button
                    type="button"
                    onClick={onLockNow}
                    className="px-2.5 py-1 rounded-xl bg-white/90 dark:bg-[#161B26] text-xs font-semibold text-[#141923] dark:text-white"
                  >
                    Lock Now
                  </button>
                )}
                <button
                  type="button"
                  onClick={() =>
                    void onUpdateSettings({ pinHash: null, biometricCredentialId: null })
                  }
                  className="px-2.5 py-1 rounded-xl bg-white/90 dark:bg-[#161B26] text-xs font-semibold text-rose-500"
                >
                  Remove PIN
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[11px] font-semibold text-[#647084] mb-1">
                  Auto-Lock After Inactivity
                </label>
                <select
                  value={settings.autoLockMinutes ?? 0}
                  onChange={(e) =>
                    void onUpdateSettings({
                      autoLockMinutes: Number(e.target.value) as 0 | 1 | 5 | 15,
                    })
                  }
                  className="w-full px-3 py-2 rounded-2xl bg-[#F5F7FC] dark:bg-[#1F2636] text-xs font-medium outline-none"
                >
                  <option value={0}>On Launch Only</option>
                  <option value={1}>After 1 minute idle</option>
                  <option value={5}>After 5 minutes idle</option>
                  <option value={15}>After 15 minutes idle</option>
                </select>
              </div>

              {bioSupported && (
                <div className="flex items-end">
                  {settings.biometricCredentialId ? (
                    <button
                      type="button"
                      onClick={() => void onUpdateSettings({ biometricCredentialId: null })}
                      className="w-full px-3 py-2 rounded-2xl bg-[#E6F4EE] dark:bg-[#1E332B] text-[#2D755C] dark:text-[#84D1B5] text-xs font-semibold flex items-center justify-center gap-1.5"
                    >
                      <Fingerprint className="w-4 h-4" /> Biometric Active (Tap to Remove)
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void handleEnableBiometrics()}
                      className="w-full px-3 py-2 rounded-2xl btn-soft text-xs font-semibold flex items-center justify-center gap-1.5"
                    >
                      <Fingerprint className="w-4 h-4" /> Enable Fingerprint / Face ID
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        ) : (
          <form onSubmit={handleSetPin} className="space-y-2">
            <div className="flex items-center gap-2">
              {([4, 6] as const).map((len) => (
                <button
                  key={len}
                  type="button"
                  onClick={() => {
                    setPinLenChoice(len);
                    setPinInput('');
                  }}
                  className={`px-3 py-1 rounded-xl text-xs font-semibold ${
                    pinLenChoice === len
                      ? 'accent-soft-pill'
                      : 'bg-[#F5F7FC] dark:bg-[#1F2636] text-[#647084]'
                  }`}
                >
                  {len}-Digit PIN
                </button>
              ))}
            </div>
            <div className="flex gap-2">
              <div className="relative flex-1">
                <input
                  type={showPin ? 'text' : 'password'}
                  maxLength={pinLenChoice}
                  pattern={pinLenChoice === 6 ? '\\d{6}' : '\\d{4}'}
                  value={pinInput}
                  onChange={(e) =>
                    setPinInput(e.target.value.replace(/\D/g, '').slice(0, pinLenChoice))
                  }
                  placeholder={`Set ${pinLenChoice}-digit PIN`}
                  className="w-full px-3.5 pr-9 py-2 rounded-2xl bg-[#F5F7FC] dark:bg-[#1F2636] text-xs font-num outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPin((v) => !v)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#647084]"
                  aria-label={showPin ? 'Hide PIN' : 'Show PIN'}
                >
                  {showPin ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                </button>
              </div>
              <button
                type="submit"
                disabled={pinInput.length !== pinLenChoice}
                className="px-4 py-2 rounded-2xl bg-[#9B89D9] text-white text-xs font-semibold disabled:opacity-50"
              >
                Lock App
              </button>
            </div>
          </form>
        )}
        {securityMsg && (
          <p className="text-xs text-[#2D755C] dark:text-[#84D1B5]">{securityMsg}</p>
        )}

        <p className="text-[11px] text-[#586377] dark:text-[#A6B1C4] bg-[#F5F7FC] dark:bg-[#1F2636] px-3.5 py-2.5 rounded-2xl leading-relaxed">
          <strong className="text-[#141923] dark:text-white">Privacy &amp; Ownership:</strong>{' '}
          Your expenses are isolated with Postgres Row-Level Security, sent over HTTPS/TLS, contain zero third-party ad trackers, and can be exported or wiped anytime.
        </p>
      </div>

      {/* 4. Custom Category Studio */}
      <div
        id="sec-categories"
        className="scroll-mt-20 rounded-3xl bg-white dark:bg-[#161B26] p-5 shadow-xs border border-black/5 dark:border-white/5 space-y-4"
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Palette className="w-4 h-4 text-[#F4976C]" />
            <h2 className="font-heading text-base font-bold text-[#141923] dark:text-white">
              Custom Category Studio
            </h2>
          </div>
          {editingCatId && (
            <button
              type="button"
              onClick={() => {
                setEditingCatId(null);
                setCatName('');
              }}
              className="text-xs text-[#647084]"
            >
              Cancel Edit
            </button>
          )}
        </div>

        <form onSubmit={handleSaveCategory} className="space-y-3 p-3.5 rounded-2xl bg-[#F5F7FC] dark:bg-[#1F2636]">
          <div className="flex flex-wrap gap-2">
            <input
              type="text"
              value={catName}
              onChange={(e) => setCatName(e.target.value)}
              placeholder={editingCatId ? 'Edit category name' : 'New category (e.g. Coffee, Petrol)'}
              className="flex-1 min-w-[140px] px-3 py-2 rounded-xl bg-white dark:bg-[#161B26] text-xs outline-none"
            />
            <input
              type="number"
              min="0"
              value={catCap}
              onChange={(e) => setCatCap(e.target.value)}
              placeholder={`Monthly cap (${curSymbol}, optional)`}
              className="w-36 px-3 py-2 rounded-xl bg-white dark:bg-[#161B26] text-xs font-num outline-none"
            />
            <button
              type="submit"
              className="px-3.5 py-2 rounded-xl accent-btn text-xs font-semibold flex items-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" /> {editingCatId ? 'Save' : 'Add'}
            </button>
          </div>

          <div className="flex flex-wrap gap-2">
            {CATEGORY_EMOJIS.map((em) => (
              <button
                key={em}
                type="button"
                onClick={() => setCatEmoji(em)}
                className={`w-10 h-10 rounded-2xl text-lg flex items-center justify-center transition ${
                  catEmoji === em
                    ? 'bg-white dark:bg-[#161B26] ring-2 ring-[#5EA38C]'
                    : 'bg-white/60 dark:bg-[#161B26]/50 hover:bg-white dark:hover:bg-[#161B26]'
                }`}
              >
                {em}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex flex-wrap gap-2.5">
              {(Object.keys(PASTEL_STYLES) as PastelColorKey[]).map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setCatColor(c)}
                  aria-label={`Category colour ${c}`}
                  className={`w-8 h-8 rounded-full ${PASTEL_STYLES[c].dot} ${
                    catColor === c ? 'ring-2 ring-offset-2 ring-[#171C26] dark:ring-white' : ''
                  }`}
                />
              ))}
            </div>
            <label className="flex items-center gap-1.5 text-xs text-[#647084]">
              <input
                type="checkbox"
                checked={catExtra}
                onChange={(e) => setCatExtra(e.target.checked)}
                className="accent-[#5EA38C]"
              />
              Mark as Extra
            </label>
          </div>
        </form>

        <div className="flex flex-wrap gap-2">
          {categories.map((cat) => {
            const style = PASTEL_STYLES[cat.color] ?? PASTEL_STYLES.slate;
            return (
              <div
                key={cat.id}
                className={`px-3 py-1.5 rounded-2xl text-xs font-medium flex items-center gap-1.5 ${style.bg} ${style.darkBg} ${style.text} ${style.darkText}`}
              >
                <span>{cat.icon}</span>
                <span>{cat.name}</span>
                {cat.monthlyCap && cat.monthlyCap > 0 && (
                  <span className="text-[10px] opacity-80 font-num">
                    ({curSymbol}{cat.monthlyCap})
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => startEditCategory(cat)}
                  className="ml-1 opacity-70 hover:opacity-100"
                  title="Edit category"
                >
                  <Edit3 className="w-3 h-3" />
                </button>
                {categories.length > 1 && (
                  <button
                    type="button"
                    onClick={() => onDeleteCategory(cat.id)}
                    className="opacity-70 hover:opacity-100"
                    title="Delete category"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* 5. Notifications, Split Alerts & Monthly Reports */}
      <div
        id="sec-alerts"
        data-tour="settings-alerts"
        className="scroll-mt-20 rounded-3xl bg-white dark:bg-[#161B26] p-5 shadow-xs border border-black/5 dark:border-white/5 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Bell className="w-4 h-4 text-[#E5A93C]" />
            <h2 className="font-heading text-base font-bold text-[#141923] dark:text-white">
              Notifications, Split Alerts &amp; Auto Reports
            </h2>
          </div>
          <span
            className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${
              notifPerm === 'granted' &&
              (settings.reminderEnabled || settings.splitNotifyEnabled || settings.reportNotifyEnabled) &&
              bgPushStatus === 'synced'
                ? 'bg-[#E6F4EE] text-[#2D755C] dark:bg-[#1E332B] dark:text-[#84D1B5]'
                : notifPerm === 'denied'
                ? 'bg-rose-50 text-rose-600 dark:bg-rose-950/40 dark:text-rose-300'
                : notifPerm === 'granted'
                ? 'bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300'
                : 'bg-[#F5F7FC] dark:bg-[#1F2636] text-[#586377] dark:text-[#A6B1C4]'
            }`}
          >
            {notifPerm === 'unsupported'
              ? 'Unsupported Browser'
              : notifPerm === 'denied'
              ? 'Permission Blocked'
              : bgPushStatus === 'synced'
              ? `Cloud Push Active`
              : bgPushStatus === 'signed_out'
              ? 'Sign in for Background Alerts'
              : 'Permissions Needed'}
          </span>
        </div>

        <label className="flex items-center gap-3 px-3.5 py-3 rounded-2xl bg-[#F5F7FC] dark:bg-[#1F2636] cursor-pointer">
          <input
            type="checkbox"
            checked={settings.reminderEnabled}
            onChange={async (e) => {
              const next = e.target.checked;
              setNotifFeedback(null);
              if (next) {
                const perm = await requestReminderPermission();
                setNotifPerm(perm);
                if (perm !== 'granted') {
                  setNotifFeedback(
                    perm === 'denied'
                      ? 'Notifications are blocked in browser/phone settings. Allow notifications for this site to enable.'
                      : 'Notification permission is not granted yet.'
                  );
                  return;
                }
              }
              playPopTick(true);
              await onUpdateSettings({ reminderEnabled: next });
              const syncRes = await syncPushSubscriptionToCloud({
                userId: user?.id,
                settings: {
                  reminderEnabled: next,
                  reminderTime: settings.reminderTime,
                  reminderOnlyIfNoExpenseToday: settings.reminderOnlyIfNoExpenseToday,
                  reminderMessage: settings.reminderMessage,
                  splitNotifyEnabled: settings.splitNotifyEnabled,
                  reportNotifyEnabled: settings.reportNotifyEnabled,
                  reportTime: settings.reportTime,
                },
                requestIfUnset: next,
              });
              setBgPushStatus(syncRes.status);
              if (next && syncRes.status === 'synced') {
                setNotifFeedback('Background Cloud Push enabled — fires even when LekkaChara is closed.');
              } else if (next && syncRes.status === 'signed_out') {
                setNotifFeedback('Sign in to Cloud Sync above so reminders still arrive when the app is closed.');
              } else if (next && syncRes.error) {
                setNotifFeedback(syncRes.error);
              }
            }}
            className="accent-[var(--accent-primary)] w-4 h-4 shrink-0"
          />
          <span className="text-xs font-medium">
            Daily expense reminder at set time (works even when app is closed)
          </span>
        </label>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-[#647084] mb-1">
              Reminder Time (Default 10:00 PM / 22:00)
            </label>
            <input
              type="time"
              value={settings.reminderTime || '22:00'}
              onChange={(e) => void onUpdateSettings({ reminderTime: e.target.value || '22:00' })}
              className="w-full px-3.5 py-2 rounded-2xl bg-[#F5F7FC] dark:bg-[#1F2636] text-xs font-semibold font-num outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#647084] mb-1">
              Reminder Message
            </label>
            <input
              type="text"
              maxLength={100}
              value={settings.reminderMessage || ''}
              onChange={(e) => void onUpdateSettings({ reminderMessage: e.target.value })}
              placeholder="Did you miss logging any expense today?"
              className="w-full px-3.5 py-2 rounded-2xl bg-[#F5F7FC] dark:bg-[#1F2636] text-xs outline-none"
            />
          </div>
        </div>

        <label className="flex items-center gap-3 px-3.5 py-3 rounded-2xl bg-[#F5F7FC] dark:bg-[#1F2636] cursor-pointer">
          <input
            type="checkbox"
            checked={settings.reminderOnlyIfNoExpenseToday}
            onChange={(e) =>
              void onUpdateSettings({ reminderOnlyIfNoExpenseToday: e.target.checked })
            }
            className="accent-[var(--accent-primary)] w-4 h-4 shrink-0"
          />
          <span className="text-xs font-medium">
            Skip reminder if I already logged at least 1 expense today
          </span>
        </label>

        <label className="flex items-center gap-3 px-3.5 py-3 rounded-2xl bg-[#F5F7FC] dark:bg-[#1F2636] cursor-pointer">
          <input
            type="checkbox"
            checked={settings.splitNotifyEnabled !== false}
            onChange={async (e) => {
              const next = e.target.checked;
              if (next) {
                const perm = await requestReminderPermission();
                setNotifPerm(perm);
              }
              playPopTick(true);
              await onUpdateSettings({ splitNotifyEnabled: next });
            }}
            className="accent-[var(--accent-primary)] w-4 h-4 shrink-0"
          />
          <span className="text-xs font-medium">
            Instant push alert when someone adds/settles in 1-on-1, Trips, or Groups (opens split on tap)
          </span>
        </label>

        {/* 1st-of-Next-Month Automated PDF & Email Report */}
        <div className="rounded-2xl bg-[#F5F7FC] dark:bg-[#1F2636] p-3.5 space-y-3">
          <div className="flex items-center gap-2">
            <Mail className="w-4 h-4 text-[#6E9FE0]" />
            <span className="text-xs font-bold text-[#141923] dark:text-white">
              1st-of-Month Automated PDF Report (Previous Month + Yearly on Jan 1)
            </span>
          </div>

          <label className="flex items-center gap-3 cursor-pointer">
            <input
              type="checkbox"
              checked={settings.reportEmailEnabled !== false}
              onChange={(e) => void onUpdateSettings({ reportEmailEnabled: e.target.checked })}
              className="accent-[var(--accent-primary)] w-4 h-4 shrink-0"
            />
            <span className="text-xs font-medium">
              Email completed previous month’s detailed PDF (Daily, Extra, Total highlighted) on the 1st of next month — includes Yearly PDF only on Jan 1
            </span>
          </label>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
            <label className="flex items-center gap-3 cursor-pointer py-1.5">
              <input
                type="checkbox"
                checked={settings.reportNotifyEnabled !== false}
                onChange={async (e) => {
                  if (e.target.checked) {
                    const perm = await requestReminderPermission();
                    setNotifPerm(perm);
                  }
                  void onUpdateSettings({ reportNotifyEnabled: e.target.checked });
                }}
                className="accent-[var(--accent-primary)] w-4 h-4 shrink-0"
              />
              <span className="text-xs font-medium">
                Send mobile push with 1-tap PDF download
              </span>
            </label>

            <div>
              <label className="block text-xs font-semibold text-[#647084] mb-1">
                1st-of-Month Delivery Time
              </label>
              <input
                type="time"
                value={settings.reportTime || '09:00'}
                onChange={(e) => void onUpdateSettings({ reportTime: e.target.value || '09:00' })}
                className="w-full px-3.5 py-2 rounded-2xl bg-white dark:bg-[#161B26] text-xs font-semibold font-num outline-none"
              />
            </div>
          </div>

          <div className="space-y-2 pt-1">
            <span className="block text-xs font-semibold text-[#647084]">
              Recipient Emails (Default signed-in email + optional extra emails)
            </span>
            <div className="flex flex-wrap gap-1.5">
              {user?.email ? (
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#E6F4EE] dark:bg-[#1E332B] text-[#2D755C] dark:text-[#84D1B5] text-xs font-semibold">
                  <span>{user.email}</span>
                  <span className="text-[10px] opacity-80">(Default)</span>
                </span>
              ) : (
                <span className="text-xs text-[#647084] italic">Sign in above to include your login email automatically.</span>
              )}

              {(settings.reportEmails ?? []).map((mail) => (
                <span
                  key={mail}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white dark:bg-[#161B26] text-xs font-medium border border-black/8 dark:border-white/10"
                >
                  <span>{mail}</span>
                  <button
                    type="button"
                    onClick={() =>
                      void onUpdateSettings({
                        reportEmails: (settings.reportEmails ?? []).filter((m) => m !== mail),
                      })
                    }
                    className="text-rose-500 font-bold leading-none px-0.5"
                    aria-label={`Remove ${mail}`}
                  >
                    ×
                  </button>
                </span>
              ))}
            </div>

            <div className="flex gap-2">
              <input
                type="email"
                value={extraEmailInput}
                onChange={(e) => setExtraEmailInput(e.target.value)}
                placeholder="Add another email (e.g. parent@gmail.com)"
                className="flex-1 px-3.5 py-2 rounded-2xl bg-white dark:bg-[#161B26] text-xs outline-none"
              />
              <button
                type="button"
                onClick={() => {
                  const clean = extraEmailInput.trim().toLowerCase();
                  if (!clean || !clean.includes('@')) return;
                  if (clean === user?.email?.toLowerCase()) {
                    setExtraEmailInput('');
                    return;
                  }
                  const existing = settings.reportEmails ?? [];
                  if (!existing.includes(clean)) {
                    void onUpdateSettings({ reportEmails: [...existing, clean] });
                  }
                  setExtraEmailInput('');
                  playPopTick(true);
                }}
                className="px-3.5 py-2 btn-soft text-xs font-semibold shrink-0"
              >
                Add Mail
              </button>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={async () => {
              const perm = await requestReminderPermission();
              setNotifPerm(perm);
              if (perm !== 'granted') {
                setNotifFeedback('Allow notifications in browser/phone settings to test.');
                return;
              }
              const ok = await showExpenseReminderNotification(
                'LekkaChara Daily Check-In',
                settings.reminderMessage || 'Did you miss logging any expense today?'
              );
              setNotifFeedback(
                ok
                  ? 'Instant notification sent! Tap it to open Quick Add.'
                  : 'Browser blocked the test notification.'
              );
            }}
            className="py-2 px-3.5 btn-soft text-xs font-semibold flex items-center gap-1.5"
          >
            <Bell className="w-3.5 h-3.5" /> Send Test Notification
          </button>
          {user && notifPerm === 'granted' && (
            <button
              type="button"
              disabled={testingBgPush}
              onClick={async () => {
                setTestingBgPush(true);
                setNotifFeedback(null);
                const synced = await syncPushSubscriptionToCloud({
                  userId: user.id,
                  settings: {
                    reminderEnabled: settings.reminderEnabled,
                    reminderTime: settings.reminderTime,
                    reminderOnlyIfNoExpenseToday: settings.reminderOnlyIfNoExpenseToday,
                    reminderMessage: settings.reminderMessage,
                    splitNotifyEnabled: settings.splitNotifyEnabled,
                    reportNotifyEnabled: settings.reportNotifyEnabled,
                    reportTime: settings.reportTime,
                  },
                  requestIfUnset: true,
                });
                setBgPushStatus(synced.status);
                if (!synced.ok) {
                  setTestingBgPush(false);
                  setNotifFeedback(synced.error || 'Could not register background push on this device.');
                  return;
                }
                const res = await sendServerTestPush();
                setTestingBgPush(false);
                setNotifFeedback(
                  res.ok
                    ? 'Cloud Background Push sent! This works even after closing LekkaChara.'
                    : res.error || 'Cloud push failed — reload the installed app and retry.'
                );
              }}
              className="py-2 px-3.5 btn-soft text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${testingBgPush ? 'animate-spin' : ''}`} />
              {testingBgPush ? 'Sending Cloud Push...' : 'Test Background Push'}
            </button>
          )}
          {user && (
            <button
              type="button"
              disabled={testingReport}
              onClick={async () => {
                setTestingReport(true);
                setNotifFeedback(null);
                const res = await sendTestMonthlyReport();
                setTestingReport(false);
                if (!res.ok) {
                  setNotifFeedback(res.error || 'Could not send test report.');
                } else if (res.emailed) {
                  setNotifFeedback('Previous-month PDF emailed to your recipient list + push sent!');
                } else if (!res.smtpConfigured) {
                  setNotifFeedback(
                    res.pushed
                      ? 'Report push sent (tap it to download PDF)! Add GMAIL_USER + GMAIL_APP_PASSWORD in Supabase Secrets to enable inbox mailing.'
                      : 'Report generated! Add GMAIL_USER + GMAIL_APP_PASSWORD in Supabase Secrets for automatic inbox email.'
                  );
                } else {
                  setNotifFeedback('Test report processed.');
                }
              }}
              className="py-2 px-3.5 btn-soft text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50"
            >
              <Mail className="w-3.5 h-3.5" />
              {testingReport ? 'Sending PDF Report...' : 'Send Test Report Now'}
            </button>
          )}
        </div>

        {notifFeedback && (
          <p className="text-xs text-[#2D755C] dark:text-[#84D1B5] bg-[#E6F4EE] dark:bg-[#1E332B] px-3 py-2 rounded-xl">
            {notifFeedback}
          </p>
        )}
      </div>

      {/* 6. Import Excel/CSV, Data Backup & Reset */}
      <div
        id="sec-data"
        className="scroll-mt-20 rounded-3xl bg-white dark:bg-[#161B26] p-5 shadow-xs border border-black/5 dark:border-white/5 space-y-3"
      >
        <div className="flex items-center gap-2">
          <Database className="w-4 h-4 text-[#6E9FE0]" />
          <h2 className="font-heading text-sm font-bold text-[#141923] dark:text-white">
            Import Excel / BHIM CSV, Backup &amp; Reset
          </h2>
        </div>

        <label className="flex items-center justify-between gap-3 px-4 py-3 rounded-2xl border border-dashed border-[#5EA38C]/50 bg-[#F5F7FC] dark:bg-[#1F2636] cursor-pointer hover:border-[#5EA38C] transition">
          <div className="flex items-center gap-2.5 min-w-0">
            <Upload className="w-4 h-4 text-[#5EA38C] shrink-0" />
            <div className="min-w-0">
              <p className="text-xs font-semibold text-[#171C26] dark:text-white truncate">
                {importing ? 'Importing file...' : 'Import Excel (.xlsx) or BHIM / Bank CSV'}
              </p>
              <p className="text-[11px] text-[#647084] dark:text-[#9AA5B8] truncate">
                Supports Expense_Tracker spreadsheets &amp; bank statements
              </p>
            </div>
          </div>
          <span className="px-3 py-1 rounded-xl bg-white dark:bg-[#161B26] text-xs font-semibold text-[#5EA38C] shadow-xs shrink-0">
            Choose File
          </span>
          <input
            type="file"
            accept=".xlsx,.xls,.csv"
            onChange={handleImportSpreadsheet}
            className="hidden"
          />
        </label>

        {importStatus && (
          <p className="text-xs text-[#2D755C] dark:text-[#84D1B5] bg-[#E6F4EE] dark:bg-[#1E332B] px-3 py-2 rounded-xl">
            {importStatus}
          </p>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <button
            type="button"
            onClick={onExportBackup}
            className="py-2.5 px-3 btn-ghost border border-black/8 dark:border-white/10 text-xs flex items-center justify-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" /> Backup JSON
          </button>

          <label className="py-2.5 px-3 btn-ghost border border-black/8 dark:border-white/10 text-xs flex items-center justify-center gap-1.5 cursor-pointer">
            <Upload className="w-3.5 h-3.5" /> Restore JSON
            <input type="file" accept=".json" onChange={handleRestoreFile} className="hidden" />
          </label>

          {!confirmReset ? (
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              className="py-2.5 px-3 btn-danger text-xs flex items-center justify-center gap-1.5"
            >
              <RotateCcw className="w-3.5 h-3.5" /> Reset Local Cache
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                onResetLocal();
                setConfirmReset(false);
                setBackupStatus('Local data reset cleanly.');
              }}
              className="py-2.5 px-3 rounded-2xl bg-rose-600 text-white text-xs font-semibold flex items-center justify-center gap-1.5"
            >
              <RotateCcw className="w-3.5 h-3.5" /> Confirm Reset?
            </button>
          )}
        </div>

        {backupStatus && (
          <p className="text-xs text-[#2D755C] dark:text-[#84D1B5]">{backupStatus}</p>
        )}
      </div>

      {/* Designer Signature Footer */}
      <div className="relative overflow-hidden rounded-3xl pastel-hero-light p-6 text-center border border-black/[0.06] dark:border-white/[0.08] shadow-xs">
        <div
          className="w-12 h-12 rounded-2xl mx-auto mb-3 flex items-center justify-center shadow-xs"
          style={{ backgroundColor: 'var(--accent-soft)' }}
        >
          <svg
            viewBox="0 0 48 48"
            className="w-7 h-7"
            fill="none"
            aria-hidden="true"
          >
            <path
              d="M24 40C24 40 9 30.5 9 19.5C9 14.5 13 11 17.5 11C20.5 11 22.8 12.6 24 14.8C25.2 12.6 27.5 11 30.5 11C35 11 39 14.5 39 19.5C39 30.5 24 40 24 40Z"
              fill="#E27D9E"
            />
            <path
              d="M20.5 21H27.5M20.5 24.5H26.5M22.5 21C24.5 21 25.5 22.2 25.5 23.5C25.5 24.8 24.3 25.8 22.5 25.8L26.2 29.8"
              stroke="#FFFFFF"
              strokeWidth="2.1"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <circle cx="38" cy="10" r="2" fill="#E5A93C" />
            <circle cx="11" cy="11" r="1.5" fill="var(--accent-primary)" />
          </svg>
        </div>

        <p className="font-label text-[11px] uppercase tracking-[0.2em] text-[#586377] dark:text-[#A6B1C4] font-semibold">
          Crafted with Love by
        </p>
        <p
          className="font-serif-display text-2xl sm:text-3xl font-bold mt-1 tracking-tight"
          style={{ color: 'var(--accent-primary)' }}
        >
          D Utkarsha
        </p>
        <div className="mt-2.5 flex items-center justify-center gap-2 text-xs text-[#586377] dark:text-[#9AA5B8]">
          <span className="inline-block w-6 h-px bg-black/15 dark:bg-white/15" />
          <span className="font-label font-medium">LekkaChara · Personal Finance Companion</span>
          <span className="inline-block w-6 h-px bg-black/15 dark:bg-white/15" />
        </div>
      </div>
    </div>
  );
}
