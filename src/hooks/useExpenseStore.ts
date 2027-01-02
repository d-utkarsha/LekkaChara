import { useCallback, useEffect, useRef, useState } from 'react';
import type { User } from '@supabase/supabase-js';
import { DEFAULT_CATEGORIES } from '../lib/constants';
import {
  clampDayToMonth,
  computeMonthBudgetStats,
  formatINR,
  parseYearMonth,
  syncBudgetFromDaily,
  syncDailyFromBudget,
  toYearMonth,
} from '../lib/finance';
import {
  playDeleteTone,
  playMilestoneChime,
  playSaveChime,
  playSettleFanfare,
  playUndoTone,
} from '../lib/sound';
import {
  normalizeSplitExpenses,
  normalizeSplitGroups,
  type RawSplitAccessRow,
  type RawSplitExpenseRow,
  type RawSplitGroupRow,
} from '../lib/splitNormalize';
import { supabase } from '../lib/supabase';
import { notifySplitMembersInBackground } from '../lib/webPush';
import type {
  AppSettings,
  Category,
  Expense,
  MonthlyBudget,
  RecurringExpense,
  SplitExpense,
  SplitGroup,
} from '../types';

const STORAGE_KEY = 'lekkachara_store_v3';
const LEGACY_STORAGE_KEYS = ['expense_tracker_store_v2', 'pebble_expense_store_v1'];
const QUEUE_KEY = 'lekkachara_pending_queue_v1';
const LAST_USER_KEY = 'lekkachara_last_uid';
const PENDING_NAME_KEY = 'lekkachara_pending_name';

interface LocalSnapshot {
  categories: Category[];
  expenses: Expense[];
  budgets: Record<string, MonthlyBudget>;
  recurring: RecurringExpense[];
  groups: SplitGroup[];
  splitExpenses: SplitExpense[];
  settings: AppSettings;
}

interface PendingOp {
  id: string;
  table: string;
  action: 'upsert' | 'insert' | 'update' | 'delete';
  payload?: Record<string, unknown>;
  matchId?: string;
}

export interface UndoEntry {
  id: string;
  label: string;
  detail?: string;
  tone?: 'success' | 'neutral';
  restore: () => Promise<void>;
}

const DEFAULT_SETTINGS: AppSettings = {
  displayName: 'You',
  defaultDailyTarget: 220,
  defaultMonthlyBudget: 6820,
  includeExtraInBudget: false,
  defaultPaymentMethod: 'BHIM UPI',
  defaultLandingTab: 'expenses',
  quickAddDefaultExtra: false,
  currencySymbol: '₹',
  weekStartsOn: 'sunday',
  dateFormat: 'DD/MM/YYYY',
  showDecimals: false,
  warningThresholdPct: 80,
  compactList: false,
  soundEffects: true,
  accentPreset: 'sage',
  themePreference: 'light',
  hideAmounts: false,
  autoHideOnLaunch: false,
  pinHash: null,
  pinLength: 4,
  autoLockMinutes: 0,
  biometricCredentialId: null,
  reminderEnabled: false,
  reminderTime: '22:00',
  reminderOnlyIfNoExpenseToday: true,
  reminderMessage: "Did you miss logging any expense today?",
  splitNotifyEnabled: true,
  reportEmailEnabled: true,
  reportNotifyEnabled: true,
  reportTime: '09:00',
  reportEmails: [],
};

function loadLocalSnapshot(): LocalSnapshot {
  try {
    let raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      for (const legacyKey of LEGACY_STORAGE_KEYS) {
        const legacy = localStorage.getItem(legacyKey);
        if (legacy) {
          raw = legacy;
          break;
        }
      }
    }
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<LocalSnapshot>;
      const mergedSettings: AppSettings = { ...DEFAULT_SETTINGS, ...(parsed.settings ?? {}) };
      if (mergedSettings.autoHideOnLaunch) {
        mergedSettings.hideAmounts = true;
      }
      return {
        categories: parsed.categories?.length ? parsed.categories : DEFAULT_CATEGORIES,
        expenses: parsed.expenses ?? [],
        budgets: parsed.budgets ?? {},
        recurring: parsed.recurring ?? [],
        groups: (parsed.groups ?? []).map((g) => ({
          ...g,
          groupType: g.groupType ?? (g.isDirectPerson ? 'person' : 'trip'),
        })),
        splitExpenses: parsed.splitExpenses ?? [],
        settings: mergedSettings,
      };
    }
  } catch {
    // Fall back to fresh snapshot
  }
  return {
    categories: DEFAULT_CATEGORIES,
    expenses: [],
    budgets: {},
    recurring: [],
    groups: [],
    splitExpenses: [],
    settings: DEFAULT_SETTINGS,
  };
}

function loadQueue(): PendingOp[] {
  try {
    const raw = localStorage.getItem(QUEUE_KEY);
    return raw ? (JSON.parse(raw) as PendingOp[]) : [];
  } catch {
    return [];
  }
}

function saveQueue(ops: PendingOp[]) {
  try {
    localStorage.setItem(QUEUE_KEY, JSON.stringify(ops));
  } catch {
    // Ignore storage quota issues
  }
}

function makeShareCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 6; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

export async function compressImageFile(file: File): Promise<{ blob: Blob; dataUrl: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxW = 900;
        const scale = img.width > maxW ? maxW / img.width : 1;
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas unsupported'));
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.75);
        canvas.toBlob(
          (blob) => {
            if (blob) resolve({ blob, dataUrl });
            else reject(new Error('Blob compression failed'));
          },
          'image/jpeg',
          0.75
        );
      };
      img.onerror = () => reject(new Error('Invalid image file'));
      img.src = String(reader.result);
    };
    reader.onerror = () => reject(new Error('Failed to read image'));
    reader.readAsDataURL(file);
  });
}

export function useExpenseStore() {
  const [snapshot, setSnapshot] = useState<LocalSnapshot>(() => loadLocalSnapshot());
  const snapshotRef = useRef<LocalSnapshot>(snapshot);
  useEffect(() => {
    snapshotRef.current = snapshot;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(snapshot));
    } catch {
      // Ignore quota errors
    }
  }, [snapshot]);

  const [user, setUser] = useState<User | null>(null);
  const [widgetToken, setWidgetToken] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const syncInFlightRef = useRef<Promise<void> | null>(null);
  const realtimeTimerRef = useRef<number | null>(null);
  const splitRealtimeTimerRef = useRef<number | null>(null);
  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [syncMessage, setSyncMessage] = useState<string>('Local mode');
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [pendingQueueCount, setPendingQueueCount] = useState<number>(() => loadQueue().length);
  const [undoToast, setUndoToast] = useState<UndoEntry | null>(null);
  const [undoHistory, setUndoHistory] = useState<UndoEntry[]>([]);
  const syncBusRef = useRef<BroadcastChannel | null>(null);

  const notifyOtherTabs = useCallback((kind: 'DATA' | 'AUTH' = 'DATA') => {
    try {
      syncBusRef.current?.postMessage({ kind, ts: Date.now() });
    } catch {
      // Ignore BroadcastChannel errors
    }
  }, []);

  const pushUndo = useCallback(
    (
      label: string,
      restore: () => Promise<void>,
      opts?: { detail?: string; tone?: 'success' | 'neutral' }
    ) => {
      const entry: UndoEntry = {
        id: crypto.randomUUID(),
        label,
        detail: opts?.detail,
        tone: opts?.tone ?? 'neutral',
        restore,
      };
      setUndoToast(entry);
      setUndoHistory((prev) => [entry, ...prev].slice(0, 15));
    },
    []
  );

  const triggerUndo = useCallback(
    async (entry?: UndoEntry) => {
      const target = entry ?? undoToast ?? undoHistory[0];
      if (!target) return;
      playUndoTone(snapshotRef.current.settings.soundEffects);
      await target.restore();
      setUndoToast((cur) => (cur?.id === target.id ? null : cur));
      setUndoHistory((prev) => prev.filter((u) => u.id !== target.id));
    },
    [undoToast, undoHistory]
  );

  const dismissUndoToast = useCallback(() => setUndoToast(null), []);

  const runCloudOp = useCallback(
    async (op: Omit<PendingOp, 'id'>, activeUser: User | null) => {
      if (!supabase || !activeUser) {
        if (supabase) {
          const q = loadQueue();
          q.push({ ...op, id: crypto.randomUUID() });
          saveQueue(q);
          setPendingQueueCount(q.length);
          setSyncMessage('Saved locally — sign in to sync');
        }
        notifyOtherTabs('DATA');
        return;
      }
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        const q = loadQueue();
        q.push({ ...op, id: crypto.randomUUID() });
        saveQueue(q);
        setPendingQueueCount(q.length);
        setSyncMessage('Offline — queued for sync');
        notifyOtherTabs('DATA');
        return;
      }

      try {
        if (op.action === 'insert' && op.payload) {
          const { error } = await supabase.from(op.table).insert(op.payload);
          if (error) throw error;
        } else if (op.action === 'upsert' && op.payload) {
          const { error } = await supabase.from(op.table).upsert(op.payload);
          if (error) throw error;
        } else if (op.action === 'update' && op.payload && op.matchId) {
          const { error } = await supabase.from(op.table).update(op.payload).eq('id', op.matchId);
          if (error) throw error;
        } else if (op.action === 'delete' && op.matchId) {
          const { error } = await supabase.from(op.table).delete().eq('id', op.matchId);
          if (error) throw error;
        }
        setSyncMessage('Cloud synced');
        setLastSyncedAt(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
        notifyOtherTabs('DATA');
      } catch (err) {
        console.warn('Cloud sync deferred to retry queue:', op.table, op.action, err);
        const q = loadQueue();
        q.push({ ...op, id: crypto.randomUUID() });
        saveQueue(q);
        setPendingQueueCount(q.length);
        setSyncMessage('Saved locally — will retry sync');
        notifyOtherTabs('DATA');
      }
    },
    [notifyOtherTabs]
  );

  const flushPendingQueue = useCallback(async (activeUser: User | null) => {
    if (!supabase || !activeUser) return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;
    const queue = loadQueue();
    if (queue.length === 0) return;

    const remaining: PendingOp[] = [];
    for (const op of queue) {
      try {
        const stampedPayload = op.payload
          ? op.table === 'profiles'
            ? { ...op.payload, id: activeUser.id }
            : op.action === 'update'
            ? op.payload
            : { ...op.payload, user_id: activeUser.id }
          : undefined;
        if (op.action === 'insert' && stampedPayload) {
          const { error } = await supabase.from(op.table).upsert(stampedPayload, { onConflict: 'id' });
          if (error) throw error;
        } else if (op.action === 'upsert' && stampedPayload) {
          const { error } = await supabase.from(op.table).upsert(stampedPayload);
          if (error) throw error;
        } else if (op.action === 'update' && stampedPayload && op.matchId) {
          const { error } = await supabase.from(op.table).update(stampedPayload).eq('id', op.matchId);
          if (error) throw error;
        } else if (op.action === 'delete' && op.matchId) {
          const { error } = await supabase.from(op.table).delete().eq('id', op.matchId);
          if (error) throw error;
        }
      } catch (err) {
        console.warn('Queued sync op deferred:', op.table, op.action, err);
        remaining.push(op);
      }
    }
    saveQueue(remaining);
    setPendingQueueCount(remaining.length);
    if (remaining.length === 0) {
      setSyncMessage('Cloud synced');
      setLastSyncedAt(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
    }
  }, []);

  const fetchCloudData = useCallback(
    async (activeUser: User) => {
      if (!supabase) return;
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        setSyncMessage('Offline mode (cached)');
        return;
      }
      if (syncInFlightRef.current) {
        await syncInFlightRef.current;
      }

      const run = (async () => {
        setSyncing(true);
        setSyncMessage('Syncing cloud...');
        try {
          const prevUid = localStorage.getItem(LAST_USER_KEY);
          const switchedUser = Boolean(prevUid && prevUid !== activeUser.id);
          if (switchedUser) {
            localStorage.removeItem(STORAGE_KEY);
            localStorage.removeItem(QUEUE_KEY);
            setSnapshot({
              categories: DEFAULT_CATEGORIES,
              expenses: [],
              budgets: {},
              recurring: [],
              groups: [],
              splitExpenses: [],
              settings: DEFAULT_SETTINGS,
            });
          }
          localStorage.setItem(LAST_USER_KEY, activeUser.id);

          await flushPendingQueue(activeUser);

          const [
            profileRes,
            catRes,
            budgetRes,
            expRes,
            recRes,
            grpRes,
            splitRes,
            accessRes,
          ] = await Promise.all([
            supabase.from('profiles').select('*').eq('id', activeUser.id).maybeSingle(),
            supabase.from('categories').select('*').order('sort_order', { ascending: true }),
            supabase.from('monthly_budgets').select('*'),
            supabase.from('expenses').select('*').order('expense_date', { ascending: false }),
            supabase.from('recurring_expenses').select('*').order('day_of_month', { ascending: true }),
            supabase.from('split_groups').select('*').order('created_at', { ascending: true }),
            supabase.from('split_expenses').select('*').order('expense_date', { ascending: false }),
            supabase.from('split_group_access').select('group_id, member_id, user_id, display_name'),
          ]);

          const profileData = profileRes.error ? null : profileRes.data;
          const catData = catRes.error ? null : catRes.data;
          const budgetData = budgetRes.error ? null : budgetRes.data;
          const expData = expRes.error ? null : expRes.data;
          const recData = recRes.error ? null : recRes.data;
          const grpData = grpRes.error ? null : grpRes.data;
          const splitData = splitRes.error ? null : splitRes.data;
          const accessData = accessRes.error ? [] : accessRes.data ?? [];

          const pendingSignupName = localStorage.getItem(PENDING_NAME_KEY)?.trim() || '';
          const metaDisplayName =
            typeof activeUser.user_metadata?.display_name === 'string'
              ? activeUser.user_metadata.display_name.trim()
              : '';
          const emailFallbackName =
            activeUser.email?.split('@')[0]?.replace(/[^a-zA-Z0-9 _.-]/g, ' ').trim() || 'Member';
          const resolvedDisplayName =
            pendingSignupName ||
            profileData?.display_name?.trim() ||
            metaDisplayName ||
            emailFallbackName;
          if (pendingSignupName) {
            localStorage.removeItem(PENDING_NAME_KEY);
          }

          const hasCloudData =
            (catData && catData.length > 0) ||
            (expData && expData.length > 0) ||
            (grpData && grpData.length > 0);

        if (!hasCloudData) {
          const local = switchedUser
            ? {
                categories: DEFAULT_CATEGORIES,
                expenses: [],
                budgets: {},
                recurring: [],
                groups: [],
                splitExpenses: [],
                settings: { ...DEFAULT_SETTINGS, displayName: resolvedDisplayName },
              }
            : {
                ...loadLocalSnapshot(),
                settings: {
                  ...loadLocalSnapshot().settings,
                  displayName:
                    loadLocalSnapshot().settings.displayName &&
                    loadLocalSnapshot().settings.displayName !== 'You'
                      ? loadLocalSnapshot().settings.displayName
                      : resolvedDisplayName,
                },
              };
          await supabase.from('profiles').upsert({
            id: activeUser.id,
            display_name: local.settings.displayName,
            monthly_budget: local.settings.defaultMonthlyBudget,
            include_extra_in_budget: local.settings.includeExtraInBudget,
            theme_preference: local.settings.themePreference,
            pin_hash: local.settings.pinHash,
            preferences: local.settings,
          });

          const catPayload = local.categories.map((c, idx) => ({
            id: c.id.length === 36 ? c.id : crypto.randomUUID(),
            user_id: activeUser.id,
            name: c.name,
            icon: c.icon,
            color: c.color,
            is_extra: c.isExtra,
            monthly_cap: c.monthlyCap ?? null,
            sort_order: idx + 1,
          }));
          if (catPayload.length) await supabase.from('categories').insert(catPayload);

          if (local.expenses.length) {
            for (let i = 0; i < local.expenses.length; i += 200) {
              await supabase.from('expenses').insert(
                local.expenses.slice(i, i + 200).map((e) => ({
                  id: e.id.length === 36 ? e.id : crypto.randomUUID(),
                  user_id: activeUser.id,
                  amount: e.amount,
                  expense_date: e.expenseDate,
                  category_name: e.categoryName,
                  is_extra: e.isExtra,
                  payment_method: e.paymentMethod,
                  note: e.note,
                  tags: e.tags,
                  receipt_path: e.receiptPath ?? null,
                }))
              );
            }
          }

          const budgetsArr = Object.values(local.budgets);
          if (budgetsArr.length) {
            await supabase.from('monthly_budgets').insert(
              budgetsArr.map((b) => ({
                user_id: activeUser.id,
                year_month: b.yearMonth,
                budget_amount: b.budgetAmount,
                include_extra: b.includeExtra,
              }))
            );
          }

          if (local.recurring.length) {
            await supabase.from('recurring_expenses').insert(
              local.recurring.map((r) => ({
                id: r.id.length === 36 ? r.id : crypto.randomUUID(),
                user_id: activeUser.id,
                title: r.title,
                amount: r.amount,
                category_name: r.categoryName,
                is_extra: r.isExtra,
                payment_method: r.paymentMethod,
                day_of_month: r.dayOfMonth,
                last_generated_ym: r.lastGeneratedYm ?? null,
                is_active: r.isActive,
              }))
            );
          }

          if (local.groups.length) {
            await supabase.from('split_groups').insert(
              local.groups.map((g) => ({
                id: g.id.length === 36 ? g.id : crypto.randomUUID(),
                user_id: activeUser.id,
                name: g.name,
                is_direct_person: g.isDirectPerson,
                group_type: g.groupType,
                avatar_emoji: g.avatarEmoji,
                color: g.color,
                members: g.members,
                share_code: g.shareCode ?? makeShareCode(),
                budget_limit: g.budgetLimit ?? null,
                trip_start_date: g.tripStartDate ?? null,
                trip_end_date: g.tripEndDate ?? null,
                creator_name: local.settings.displayName || 'Creator',
              }))
            );
          }

          if (local.splitExpenses.length) {
            await supabase.from('split_expenses').insert(
              local.splitExpenses.map((se) => ({
                id: se.id.length === 36 ? se.id : crypto.randomUUID(),
                user_id: activeUser.id,
                group_id: se.groupId,
                title: se.title,
                amount: se.amount,
                expense_date: se.expenseDate,
                category_name: se.categoryName,
                paid_by_member_id: se.paidByMemberId,
                split_type: se.splitType,
                splits: se.splits,
                is_settlement: se.isSettlement,
                receipt_path: se.receiptPath ?? null,
                note: se.note,
              }))
            );
          }

          if (switchedUser) {
            setSnapshot((prev) => ({ ...prev, settings: local.settings }));
          }
          setSyncMessage('Cloud synced');
          setSyncing(false);
          return;
        }

        const budgetsRecord: Record<string, MonthlyBudget> = {};
        for (const b of budgetData ?? []) {
          const { year, monthIndex0 } = parseYearMonth(b.year_month);
          const amt = Number(b.budget_amount);
          budgetsRecord[b.year_month] = {
            yearMonth: b.year_month,
            budgetAmount: amt,
            targetDaily:
              b.target_daily != null
                ? Number(b.target_daily)
                : syncDailyFromBudget(amt, year, monthIndex0),
            includeExtra: Boolean(b.include_extra),
          };
        }

        setSnapshot((prev) => ({
          categories:
            catData && catData.length > 0
              ? catData.map((c) => ({
                  id: c.id,
                  name: c.name,
                  icon: c.icon,
                  color: c.color,
                  isExtra: Boolean(c.is_extra),
                  monthlyCap: c.monthly_cap ? Number(c.monthly_cap) : null,
                  sortOrder: c.sort_order ?? 0,
                }))
              : prev.categories,
          expenses:
            expData !== null
              ? expData.map((e) => ({
                  id: e.id,
                  amount: Number(e.amount),
                  expenseDate: e.expense_date,
                  categoryId: e.category_id,
                  categoryName: e.category_name,
                  isExtra: Boolean(e.is_extra),
                  paymentMethod: e.payment_method,
                  note: e.note ?? '',
                  tags: e.tags ?? [],
                  receiptPath: e.receipt_path,
                  createdAt: e.created_at,
                }))
              : prev.expenses,
          budgets: budgetData !== null ? budgetsRecord : prev.budgets,
          recurring:
            recData !== null
              ? recData.map((r) => ({
                  id: r.id,
                  title: r.title,
                  amount: Number(r.amount),
                  categoryName: r.category_name,
                  isExtra: Boolean(r.is_extra),
                  paymentMethod: r.payment_method,
                  dayOfMonth: r.day_of_month,
                  lastGeneratedYm: r.last_generated_ym,
                  isActive: Boolean(r.is_active),
                }))
              : prev.recurring,
          groups:
            grpData !== null
              ? normalizeSplitGroups(
                  grpData as RawSplitGroupRow[],
                  accessData as RawSplitAccessRow[],
                  activeUser.id
                )
              : prev.groups,
          splitExpenses:
            splitData !== null
              ? normalizeSplitExpenses(splitData as RawSplitExpenseRow[])
              : prev.splitExpenses,
          settings: profileData
            ? {
                ...prev.settings,
                ...(profileData.preferences ?? {}),
                displayName: resolvedDisplayName,
                defaultMonthlyBudget: Number(
                  profileData.monthly_budget ?? prev.settings.defaultMonthlyBudget
                ),
                includeExtraInBudget: Boolean(profileData.include_extra_in_budget),
                themePreference:
                  (profileData.preferences?.themePreference as AppSettings['themePreference']) ||
                  profileData.theme_preference ||
                  prev.settings.themePreference,
                pinHash: profileData.pin_hash ?? prev.settings.pinHash,
              }
            : { ...prev.settings, displayName: resolvedDisplayName },
        }));
        const anyErr = [profileRes.error, catRes.error, budgetRes.error, expRes.error, recRes.error, grpRes.error, splitRes.error].find(Boolean);
        if (profileData && typeof profileData.widget_token === 'string') {
          setWidgetToken(profileData.widget_token);
        }
        setSyncMessage(anyErr ? 'Partial sync (local preserved)' : 'Cloud synced');
        if (!anyErr) {
          setLastSyncedAt(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
        }
      } catch (err) {
        console.error(err);
        setSyncMessage('Saved locally (sync pending)');
      } finally {
        setSyncing(false);
        syncInFlightRef.current = null;
      }
      })();
      syncInFlightRef.current = run;
      await run;
    },
    [flushPendingQueue]
  );

  // Fast targeted refresh for shared splits (skips personal tables for snappy mobile updates)
  const refreshSplitsOnly = useCallback(
    async (activeUser: User) => {
      if (!supabase) return;
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        setSyncMessage('Offline mode (cached)');
        return;
      }
      setSyncing(true);
      try {
        if (loadQueue().length > 0) {
          await flushPendingQueue(activeUser);
        }
        const [grpRes, splitRes, accessRes] = await Promise.all([
          supabase.from('split_groups').select('*').order('created_at', { ascending: true }),
          supabase.from('split_expenses').select('*').order('expense_date', { ascending: false }),
          supabase.from('split_group_access').select('group_id, member_id, user_id, display_name'),
        ]);
        const grpData = grpRes.error ? null : grpRes.data;
        const splitData = splitRes.error ? null : splitRes.data;
        const accessData = accessRes.error ? [] : accessRes.data ?? [];

        setSnapshot((prev) => ({
          ...prev,
          groups:
            grpData !== null
              ? normalizeSplitGroups(
                  grpData as RawSplitGroupRow[],
                  accessData as RawSplitAccessRow[],
                  activeUser.id
                )
              : prev.groups,
          splitExpenses:
            splitData !== null
              ? normalizeSplitExpenses(splitData as RawSplitExpenseRow[])
              : prev.splitExpenses,
        }));
        const anyErr = [grpRes.error, splitRes.error].find(Boolean);
        setSyncMessage(anyErr ? 'Partial sync (local preserved)' : 'Cloud synced');
        if (!anyErr) {
          setLastSyncedAt(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
        }
      } catch (err) {
        console.warn('Fast split refresh deferred:', err);
      } finally {
        setSyncing(false);
      }
    },
    [flushPendingQueue]
  );

  // Battery-optimized Realtime listener: only holds WebSocket open while app is visible
  useEffect(() => {
    if (!supabase || !user) return;
    let channel: ReturnType<typeof supabase.channel> | null = null;
    let lastFullSyncAt = Date.now();

    const scheduleFullRefresh = () => {
      if (realtimeTimerRef.current) window.clearTimeout(realtimeTimerRef.current);
      realtimeTimerRef.current = window.setTimeout(() => {
        lastFullSyncAt = Date.now();
        void fetchCloudData(user);
      }, 350);
    };
    const scheduleSplitRefresh = () => {
      if (splitRealtimeTimerRef.current) window.clearTimeout(splitRealtimeTimerRef.current);
      splitRealtimeTimerRef.current = window.setTimeout(() => {
        void refreshSplitsOnly(user);
      }, 150);
    };

    const connectChannel = () => {
      if (!supabase || channel || !navigator.onLine) return;
      channel = supabase
        .channel('lekkachara_full_sync')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'split_expenses' }, scheduleSplitRefresh)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'split_groups' }, scheduleSplitRefresh)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'split_group_access' }, scheduleSplitRefresh)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'expenses' }, scheduleFullRefresh)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'monthly_budgets' }, scheduleFullRefresh)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'categories' }, scheduleFullRefresh)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'recurring_expenses' }, scheduleFullRefresh)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'profiles' }, scheduleFullRefresh)
        .subscribe();
    };

    const disconnectChannel = () => {
      if (realtimeTimerRef.current) {
        window.clearTimeout(realtimeTimerRef.current);
        realtimeTimerRef.current = null;
      }
      if (splitRealtimeTimerRef.current) {
        window.clearTimeout(splitRealtimeTimerRef.current);
        splitRealtimeTimerRef.current = null;
      }
      if (channel && supabase) {
        const ch = channel;
        channel = null;
        void supabase.removeChannel(ch);
      }
    };

    if (document.visibilityState === 'visible') {
      connectChannel();
    }

    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        connectChannel();
        if (navigator.onLine) {
          if (Date.now() - lastFullSyncAt > 60_000) {
            lastFullSyncAt = Date.now();
            void fetchCloudData(user);
          } else {
            void refreshSplitsOnly(user);
          }
        }
      } else {
        disconnectChannel();
      }
    };
    document.addEventListener('visibilitychange', onVisible);

    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      disconnectChannel();
    };
  }, [user, fetchCloudData, refreshSplitsOnly]);

  useEffect(() => {
    if (typeof BroadcastChannel !== 'undefined') {
      const bc = new BroadcastChannel('lekkachara_sync_bus');
      syncBusRef.current = bc;
      bc.onmessage = (ev) => {
        const msg = ev.data as { kind?: 'DATA' | 'AUTH' } | undefined;
        setPendingQueueCount(loadQueue().length);
        if (msg?.kind === 'AUTH' && supabase) {
          void supabase.auth.getSession().then(({ data }) => {
            const u = data.session?.user ?? null;
            setUser(u);
            if (u) void fetchCloudData(u);
            else setSnapshot(loadLocalSnapshot());
          });
          return;
        }
        setSnapshot(loadLocalSnapshot());
        if (user && navigator.onLine) {
          void fetchCloudData(user);
        }
      };
    }

    const onStorage = (ev: StorageEvent) => {
      if (ev.key === STORAGE_KEY) {
        setSnapshot(loadLocalSnapshot());
      } else if (ev.key === QUEUE_KEY) {
        setPendingQueueCount(loadQueue().length);
      } else if (ev.key === 'lekkachara_auth_token' && supabase) {
        void supabase.auth.getSession().then(({ data }) => {
          const u = data.session?.user ?? null;
          setUser(u);
          if (u) void fetchCloudData(u);
        });
      }
    };
    window.addEventListener('storage', onStorage);

    const onOnline = () => {
      setIsOnline(true);
      if (supabase) {
        void supabase.auth.getSession().then(({ data }) => {
          const u = data.session?.user ?? user;
          if (u) {
            setUser(u);
            void fetchCloudData(u);
          }
        });
      }
    };
    const onOffline = () => {
      setIsOnline(false);
      setSyncMessage('Offline — saving locally');
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      syncBusRef.current?.close();
      syncBusRef.current = null;
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [user, fetchCloudData]);

  useEffect(() => {
    if (!supabase) return;
    let initialDone = false;
    supabase.auth.getSession().then(({ data }) => {
      const u = data.session?.user ?? null;
      setUser(u);
      if (u && !initialDone) {
        initialDone = true;
        void fetchCloudData(u);
      }
    });
    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      const u = session?.user ?? null;
      setUser(u);
      if (!u) {
        setSyncMessage('Local mode');
        return;
      }
      if (event === 'TOKEN_REFRESHED') return;
      if (event === 'INITIAL_SESSION' && initialDone) return;
      initialDone = true;
      void fetchCloudData(u);
    });
    return () => sub.subscription.unsubscribe();
  }, [fetchCloudData]);

  const getMonthBudget = useCallback(
    (yearMonth: string): MonthlyBudget => {
      const cur = snapshotRef.current;
      const saved = cur.budgets[yearMonth] ?? snapshot.budgets[yearMonth];
      const { year, monthIndex0 } = parseYearMonth(yearMonth);
      if (saved) {
        return {
          ...saved,
          targetDaily: saved.targetDaily ?? syncDailyFromBudget(saved.budgetAmount, year, monthIndex0),
        };
      }
      const daily = snapshot.settings.defaultDailyTarget;
      return {
        yearMonth,
        budgetAmount: syncBudgetFromDaily(daily, year, monthIndex0),
        targetDaily: daily,
        includeExtra: snapshot.settings.includeExtraInBudget,
      };
    },
    [snapshot.budgets, snapshot.settings.defaultDailyTarget, snapshot.settings.includeExtraInBudget]
  );

  const uploadReceipt = useCallback(
    async (file: File): Promise<{ receiptPath: string | null; receiptDataUrl: string }> => {
      const { blob, dataUrl } = await compressImageFile(file);
      if (supabase && user && navigator.onLine) {
        const path = `${user.id}/${crypto.randomUUID()}.jpg`;
        const { error } = await supabase.storage
          .from('receipts')
          .upload(path, blob, { contentType: 'image/jpeg', upsert: true });
        if (!error) {
          return { receiptPath: path, receiptDataUrl: dataUrl };
        }
      }
      return { receiptPath: null, receiptDataUrl: dataUrl };
    },
    [user]
  );

  const getReceiptSignedUrl = useCallback(async (path: string): Promise<string | null> => {
    if (!supabase) return null;
    const { data } = await supabase.storage.from('receipts').createSignedUrl(path, 3600);
    return data?.signedUrl ?? null;
  }, []);

  // --- Expenses CRUD ---
  const addExpense = useCallback(
    async (input: Omit<Expense, 'id' | 'createdAt'>) => {
      const item: Expense = {
        ...input,
        id: crypto.randomUUID(),
        createdAt: new Date().toISOString(),
      };
      const cur = snapshotRef.current;
      const nextExpenses = [item, ...cur.expenses];
      setSnapshot((prev) => ({ ...prev, expenses: [item, ...prev.expenses] }));

      playSaveChime(cur.settings.soundEffects);

      const ym = item.expenseDate.slice(0, 7);
      const budgetCfg = getMonthBudget(ym);
      const stats = computeMonthBudgetStats(nextExpenses, ym, budgetCfg);
      const sym = cur.settings.currencySymbol;
      const dec = cur.settings.showDecimals ? 2 : 0;
      const paceBadge =
        stats.todaySpent <= stats.targetDaily
          ? 'On goal today ✨'
          : `Today: ${formatINR(stats.todaySpent, cur.settings.hideAmounts, dec, sym)}`;
      const detail =
        stats.amountLeft >= 0
          ? `Max/day: ${formatINR(stats.maxAllowedPerDay, cur.settings.hideAmounts, dec, sym)} • ${paceBadge}`
          : `Over monthly budget by ${formatINR(Math.abs(stats.amountLeft), cur.settings.hideAmounts, dec, sym)}`;

      await runCloudOp(
        {
          table: 'expenses',
          action: 'insert',
          payload: {
            id: item.id,
            user_id: user?.id,
            amount: item.amount,
            expense_date: item.expenseDate,
            category_id: item.categoryId ?? null,
            category_name: item.categoryName,
            is_extra: item.isExtra,
            payment_method: item.paymentMethod,
            note: item.note,
            tags: item.tags,
            receipt_path: item.receiptPath ?? null,
          },
        },
        user
      );

      pushUndo(
        `Saved ${sym}${item.amount.toLocaleString('en-IN')} · ${item.categoryName}`,
        async () => {
          setSnapshot((prev) => ({ ...prev, expenses: prev.expenses.filter((e) => e.id !== item.id) }));
          await runCloudOp({ table: 'expenses', action: 'delete', matchId: item.id }, user);
        },
        { detail, tone: 'success' }
      );
      return item;
    },
    [user, getMonthBudget, runCloudOp, pushUndo]
  );

  const bulkAddExpenses = useCallback(
    async (items: Omit<Expense, 'id' | 'createdAt'>[]) => {
      const now = new Date().toISOString();
      const created: Expense[] = items.map((i) => ({
        ...i,
        id: crypto.randomUUID(),
        createdAt: now,
      }));
      setSnapshot((prev) => ({ ...prev, expenses: [...created, ...prev.expenses] }));
      playSaveChime(snapshotRef.current.settings.soundEffects);

      if (supabase && user && created.length > 0) {
        for (let idx = 0; idx < created.length; idx += 200) {
          const chunk = created.slice(idx, idx + 200).map((e) => ({
            id: e.id,
            user_id: user.id,
            amount: e.amount,
            expense_date: e.expenseDate,
            category_name: e.categoryName,
            is_extra: e.isExtra,
            payment_method: e.paymentMethod,
            note: e.note,
            tags: e.tags,
          }));
          await supabase.from('expenses').insert(chunk);
        }
      }
      const createdIds = new Set(created.map((c) => c.id));
      pushUndo(
        `Imported ${created.length} entries`,
        async () => {
          setSnapshot((prev) => ({
            ...prev,
            expenses: prev.expenses.filter((e) => !createdIds.has(e.id)),
          }));
          if (supabase && user) {
            const ids = Array.from(createdIds);
            for (let i = 0; i < ids.length; i += 200) {
              await supabase.from('expenses').delete().in('id', ids.slice(i, i + 200));
            }
          }
        },
        { tone: 'success' }
      );
      return created.length;
    },
    [user, pushUndo]
  );

  const updateExpense = useCallback(
    async (id: string, patch: Partial<Expense>) => {
      const previous = snapshotRef.current.expenses.find((e) => e.id === id);
      setSnapshot((prev) => ({
        ...prev,
        expenses: prev.expenses.map((e) => (e.id === id ? { ...e, ...patch } : e)),
      }));
      playSaveChime(snapshotRef.current.settings.soundEffects);

      await runCloudOp(
        {
          table: 'expenses',
          action: 'update',
          matchId: id,
          payload: {
            ...(patch.amount !== undefined ? { amount: patch.amount } : {}),
            ...(patch.expenseDate !== undefined ? { expense_date: patch.expenseDate } : {}),
            ...(patch.categoryName !== undefined ? { category_name: patch.categoryName } : {}),
            ...(patch.isExtra !== undefined ? { is_extra: patch.isExtra } : {}),
            ...(patch.paymentMethod !== undefined ? { payment_method: patch.paymentMethod } : {}),
            ...(patch.note !== undefined ? { note: patch.note } : {}),
            ...(patch.tags !== undefined ? { tags: patch.tags } : {}),
            updated_at: new Date().toISOString(),
          },
        },
        user
      );

      if (previous) {
        pushUndo('Expense updated', async () => {
          setSnapshot((prev) => ({
            ...prev,
            expenses: prev.expenses.map((e) => (e.id === id ? previous : e)),
          }));
          await runCloudOp(
            {
              table: 'expenses',
              action: 'update',
              matchId: id,
              payload: {
                amount: previous.amount,
                expense_date: previous.expenseDate,
                category_name: previous.categoryName,
                is_extra: previous.isExtra,
                payment_method: previous.paymentMethod,
                note: previous.note,
                tags: previous.tags,
              },
            },
            user
          );
        });
      }
    },
    [user, runCloudOp, pushUndo]
  );

  const deleteExpense = useCallback(
    async (id: string) => {
      const deleted = snapshotRef.current.expenses.find((e) => e.id === id);
      setSnapshot((prev) => ({
        ...prev,
        expenses: prev.expenses.filter((e) => e.id !== id),
      }));
      playDeleteTone(snapshotRef.current.settings.soundEffects);
      await runCloudOp({ table: 'expenses', action: 'delete', matchId: id }, user);

      if (deleted) {
        pushUndo(`Deleted "${deleted.note || deleted.categoryName}"`, async () => {
          setSnapshot((prev) => ({ ...prev, expenses: [deleted, ...prev.expenses] }));
          await runCloudOp(
            {
              table: 'expenses',
              action: 'insert',
              payload: {
                id: deleted.id,
                user_id: user?.id,
                amount: deleted.amount,
                expense_date: deleted.expenseDate,
                category_id: deleted.categoryId ?? null,
                category_name: deleted.categoryName,
                is_extra: deleted.isExtra,
                payment_method: deleted.paymentMethod,
                note: deleted.note,
                tags: deleted.tags,
                receipt_path: deleted.receiptPath ?? null,
              },
            },
            user
          );
        });
      }
    },
    [user, runCloudOp, pushUndo]
  );

  // --- Budgets ---
  const saveMonthBudget = useCallback(
    async (budget: MonthlyBudget, alsoSetDefaultDaily = false) => {
      const prevBudget = snapshotRef.current.budgets[budget.yearMonth];
      const { year, monthIndex0 } = parseYearMonth(budget.yearMonth);
      const targetDaily =
        budget.targetDaily ?? syncDailyFromBudget(budget.budgetAmount, year, monthIndex0);
      const normalized: MonthlyBudget = { ...budget, targetDaily };

      setSnapshot((prev) => {
        const nextSettings = alsoSetDefaultDaily
          ? {
              ...prev.settings,
              defaultDailyTarget: targetDaily,
              defaultMonthlyBudget: normalized.budgetAmount,
            }
          : prev.settings;
        return {
          ...prev,
          budgets: { ...prev.budgets, [normalized.yearMonth]: normalized },
          settings: nextSettings,
        };
      });
      playMilestoneChime(snapshotRef.current.settings.soundEffects);

      if (supabase && user) {
        await supabase.from('monthly_budgets').upsert(
          {
            user_id: user.id,
            year_month: normalized.yearMonth,
            budget_amount: normalized.budgetAmount,
            target_daily: normalized.targetDaily ?? null,
            include_extra: normalized.includeExtra,
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'user_id,year_month' }
        );
        if (alsoSetDefaultDaily) {
          const nextSettings = {
            ...snapshotRef.current.settings,
            defaultDailyTarget: targetDaily,
            defaultMonthlyBudget: normalized.budgetAmount,
          };
          await supabase.from('profiles').upsert({
            id: user.id,
            monthly_budget: normalized.budgetAmount,
            preferences: nextSettings,
            updated_at: new Date().toISOString(),
          });
        }
      }
      pushUndo(
        `Budget set (${formatINR(normalized.budgetAmount, false, 0, snapshotRef.current.settings.currencySymbol)} · ${formatINR(targetDaily, false, 0, snapshotRef.current.settings.currencySymbol)}/day)`,
        async () => {
          setSnapshot((prev) => {
            const next = { ...prev.budgets };
            if (prevBudget) next[normalized.yearMonth] = prevBudget;
            else delete next[normalized.yearMonth];
            return { ...prev, budgets: next };
          });
          if (supabase && user) {
            if (prevBudget) {
              await supabase.from('monthly_budgets').upsert(
                {
                  user_id: user.id,
                  year_month: prevBudget.yearMonth,
                  budget_amount: prevBudget.budgetAmount,
                  target_daily: prevBudget.targetDaily ?? null,
                  include_extra: prevBudget.includeExtra,
                  updated_at: new Date().toISOString(),
                },
                { onConflict: 'user_id,year_month' }
              );
            } else {
              await supabase
                .from('monthly_budgets')
                .delete()
                .eq('user_id', user.id)
                .eq('year_month', normalized.yearMonth);
            }
          }
        },
        { tone: 'success' }
      );
    },
    [user, pushUndo]
  );

  // --- Categories ---
  const addCategory = useCallback(
    async (cat: Omit<Category, 'id' | 'sortOrder'>) => {
      const created: Category = {
        ...cat,
        id: crypto.randomUUID(),
        sortOrder: snapshotRef.current.categories.length + 1,
      };
      setSnapshot((prev) => ({ ...prev, categories: [...prev.categories, created] }));
      playSaveChime(snapshotRef.current.settings.soundEffects);
      await runCloudOp(
        {
          table: 'categories',
          action: 'insert',
          payload: {
            id: created.id,
            user_id: user?.id,
            name: created.name,
            icon: created.icon,
            color: created.color,
            is_extra: created.isExtra,
            monthly_cap: created.monthlyCap ?? null,
            sort_order: created.sortOrder,
          },
        },
        user
      );
    },
    [user, runCloudOp]
  );

  const updateCategory = useCallback(
    async (id: string, patch: Partial<Category>) => {
      const previous = snapshotRef.current.categories.find((c) => c.id === id);
      setSnapshot((prev) => ({
        ...prev,
        categories: prev.categories.map((c) => (c.id === id ? { ...c, ...patch } : c)),
      }));
      await runCloudOp(
        {
          table: 'categories',
          action: 'update',
          matchId: id,
          payload: {
            ...(patch.name !== undefined ? { name: patch.name } : {}),
            ...(patch.icon !== undefined ? { icon: patch.icon } : {}),
            ...(patch.color !== undefined ? { color: patch.color } : {}),
            ...(patch.isExtra !== undefined ? { is_extra: patch.isExtra } : {}),
            ...(patch.monthlyCap !== undefined ? { monthly_cap: patch.monthlyCap } : {}),
          },
        },
        user
      );
      if (previous) {
        pushUndo(`Updated ${previous.name}`, async () => {
          setSnapshot((prev) => ({
            ...prev,
            categories: prev.categories.map((c) => (c.id === id ? previous : c)),
          }));
          await runCloudOp(
            {
              table: 'categories',
              action: 'update',
              matchId: id,
              payload: {
                name: previous.name,
                icon: previous.icon,
                color: previous.color,
                is_extra: previous.isExtra,
                monthly_cap: previous.monthlyCap ?? null,
              },
            },
            user
          );
        });
      }
    },
    [user, runCloudOp, pushUndo]
  );

  const deleteCategory = useCallback(
    async (id: string) => {
      const deleted = snapshotRef.current.categories.find((c) => c.id === id);
      setSnapshot((prev) => ({
        ...prev,
        categories: prev.categories.filter((c) => c.id !== id),
      }));
      await runCloudOp({ table: 'categories', action: 'delete', matchId: id }, user);
      if (deleted) {
        pushUndo(`Deleted category "${deleted.name}"`, async () => {
          setSnapshot((prev) => ({ ...prev, categories: [...prev.categories, deleted] }));
          await runCloudOp(
            {
              table: 'categories',
              action: 'insert',
              payload: {
                id: deleted.id,
                user_id: user?.id,
                name: deleted.name,
                icon: deleted.icon,
                color: deleted.color,
                is_extra: deleted.isExtra,
                monthly_cap: deleted.monthlyCap ?? null,
                sort_order: deleted.sortOrder,
              },
            },
            user
          );
        });
      }
    },
    [user, runCloudOp, pushUndo]
  );

  // --- Recurring ---
  const addRecurring = useCallback(
    async (rec: Omit<RecurringExpense, 'id'>) => {
      const created: RecurringExpense = { ...rec, id: crypto.randomUUID() };
      setSnapshot((prev) => ({ ...prev, recurring: [...prev.recurring, created] }));
      playSaveChime(snapshotRef.current.settings.soundEffects);
      await runCloudOp(
        {
          table: 'recurring_expenses',
          action: 'insert',
          payload: {
            id: created.id,
            user_id: user?.id,
            title: created.title,
            amount: created.amount,
            category_name: created.categoryName,
            is_extra: created.isExtra,
            payment_method: created.paymentMethod,
            day_of_month: created.dayOfMonth,
            last_generated_ym: created.lastGeneratedYm ?? null,
            is_active: created.isActive,
          },
        },
        user
      );
    },
    [user, runCloudOp]
  );

  const updateRecurring = useCallback(
    async (id: string, patch: Partial<RecurringExpense>) => {
      const previous = snapshotRef.current.recurring.find((r) => r.id === id);
      setSnapshot((prev) => ({
        ...prev,
        recurring: prev.recurring.map((r) => (r.id === id ? { ...r, ...patch } : r)),
      }));
      await runCloudOp(
        {
          table: 'recurring_expenses',
          action: 'update',
          matchId: id,
          payload: {
            ...(patch.title !== undefined ? { title: patch.title } : {}),
            ...(patch.amount !== undefined ? { amount: patch.amount } : {}),
            ...(patch.categoryName !== undefined ? { category_name: patch.categoryName } : {}),
            ...(patch.paymentMethod !== undefined ? { payment_method: patch.paymentMethod } : {}),
            ...(patch.dayOfMonth !== undefined ? { day_of_month: patch.dayOfMonth } : {}),
            ...(patch.isActive !== undefined ? { is_active: patch.isActive } : {}),
          },
        },
        user
      );
      if (previous) {
        pushUndo(`Updated "${previous.title}"`, async () => {
          setSnapshot((prev) => ({
            ...prev,
            recurring: prev.recurring.map((r) => (r.id === id ? previous : r)),
          }));
          await runCloudOp(
            {
              table: 'recurring_expenses',
              action: 'update',
              matchId: id,
              payload: {
                title: previous.title,
                amount: previous.amount,
                category_name: previous.categoryName,
                payment_method: previous.paymentMethod,
                day_of_month: previous.dayOfMonth,
                is_active: previous.isActive,
              },
            },
            user
          );
        });
      }
    },
    [user, runCloudOp, pushUndo]
  );

  const toggleRecurring = useCallback(
    async (id: string) => {
      const target = snapshotRef.current.recurring.find((r) => r.id === id);
      if (!target) return;
      await updateRecurring(id, { isActive: !target.isActive });
    },
    [updateRecurring]
  );

  const deleteRecurring = useCallback(
    async (id: string) => {
      const deleted = snapshotRef.current.recurring.find((r) => r.id === id);
      setSnapshot((prev) => ({
        ...prev,
        recurring: prev.recurring.filter((r) => r.id !== id),
      }));
      await runCloudOp({ table: 'recurring_expenses', action: 'delete', matchId: id }, user);
      if (deleted) {
        pushUndo(`Deleted recurring "${deleted.title}"`, async () => {
          setSnapshot((prev) => ({ ...prev, recurring: [...prev.recurring, deleted] }));
          await runCloudOp(
            {
              table: 'recurring_expenses',
              action: 'insert',
              payload: {
                id: deleted.id,
                user_id: user?.id,
                title: deleted.title,
                amount: deleted.amount,
                category_name: deleted.categoryName,
                is_extra: deleted.isExtra,
                payment_method: deleted.paymentMethod,
                day_of_month: deleted.dayOfMonth,
                last_generated_ym: deleted.lastGeneratedYm ?? null,
                is_active: deleted.isActive,
              },
            },
            user
          );
        });
      }
    },
    [user, runCloudOp, pushUndo]
  );

  const runDueRecurringNow = useCallback(
    async (forceAll = false) => {
      const now = new Date();
      const currentYM = toYearMonth(now);
      const year = now.getFullYear();
      const monthIndex0 = now.getMonth();
      const todayDay = now.getDate();

      const due = snapshotRef.current.recurring.filter((r) => {
        if (!r.isActive || r.lastGeneratedYm === currentYM) return false;
        const effectiveDay = clampDayToMonth(year, monthIndex0, r.dayOfMonth);
        return forceAll || effectiveDay <= todayDay;
      });
      if (due.length === 0) return 0;

      const newExpenses: Expense[] = due.map((r) => {
        const clampedDay = clampDayToMonth(year, monthIndex0, r.dayOfMonth);
        const dd = String(clampedDay).padStart(2, '0');
        return {
          id: crypto.randomUUID(),
          amount: r.amount,
          expenseDate: `${currentYM}-${dd}`,
          categoryName: r.categoryName,
          isExtra: r.isExtra,
          paymentMethod: r.paymentMethod,
          note: `${r.title} (Recurring)`,
          tags: ['recurring'],
          createdAt: now.toISOString(),
        };
      });

      const dueIds = new Set(due.map((d) => d.id));
      setSnapshot((prev) => ({
        ...prev,
        expenses: [...newExpenses, ...prev.expenses],
        recurring: prev.recurring.map((r) =>
          dueIds.has(r.id) ? { ...r, lastGeneratedYm: currentYM } : r
        ),
      }));

      for (const e of newExpenses) {
        await runCloudOp(
          {
            table: 'expenses',
            action: 'insert',
            payload: {
              id: e.id,
              user_id: user?.id,
              amount: e.amount,
              expense_date: e.expenseDate,
              category_name: e.categoryName,
              is_extra: e.isExtra,
              payment_method: e.paymentMethod,
              note: e.note,
              tags: e.tags,
            },
          },
          user
        );
      }
      for (const r of due) {
        await runCloudOp(
          {
            table: 'recurring_expenses',
            action: 'update',
            matchId: r.id,
            payload: { last_generated_ym: currentYM },
          },
          user
        );
      }
      return newExpenses.length;
    },
    [user, runCloudOp]
  );

  useEffect(() => {
    const now = new Date();
    const currentYM = toYearMonth(now);
    const year = now.getFullYear();
    const monthIndex0 = now.getMonth();
    const hasDue = snapshot.recurring.some((r) => {
      if (!r.isActive || r.lastGeneratedYm === currentYM) return false;
      return clampDayToMonth(year, monthIndex0, r.dayOfMonth) <= now.getDate();
    });
    if (!hasDue) return;
    const timer = window.setTimeout(() => {
      void runDueRecurringNow(false);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [snapshot.recurring, runDueRecurringNow]);

  // --- Section 4: Split Groups, Trips & Live Sharing ---
  const addGroup = useCallback(
    async (group: Omit<SplitGroup, 'id' | 'createdAt'>) => {
      const shareCode = group.shareCode ?? makeShareCode();
      const creatorName = snapshotRef.current.settings.displayName?.trim() || 'Creator';
      const normalizedInitMembers = group.members.map((m) =>
        m.isSelf || m.id === 'me'
          ? { ...m, joined: true, isHost: true }
          : { ...m, joined: false }
      );
      const created: SplitGroup = {
        ...group,
        members: normalizedInitMembers,
        shareCode,
        inviteSent: Boolean(group.inviteSent),
        ownerUserId: user?.id ?? null,
        creatorName,
        id: crypto.randomUUID(),
        createdAt: new Date().toISOString(),
      };
      setSnapshot((prev) => ({ ...prev, groups: [...prev.groups, created] }));
      playSaveChime(snapshotRef.current.settings.soundEffects);
      await runCloudOp(
        {
          table: 'split_groups',
          action: 'insert',
          payload: {
            id: created.id,
            user_id: user?.id,
            name: created.name,
            is_direct_person: created.isDirectPerson,
            group_type: created.groupType,
            avatar_emoji: created.avatarEmoji,
            color: created.color,
            members: created.members,
            tagline: created.tagline ?? null,
            share_code: created.shareCode,
            invite_sent: Boolean(created.inviteSent),
            budget_limit: created.budgetLimit ?? null,
            trip_start_date: created.tripStartDate ?? null,
            trip_end_date: created.tripEndDate ?? null,
            creator_name: creatorName,
          },
        },
        user
      );
      return created;
    },
    [user, runCloudOp]
  );

  const updateGroup = useCallback(
    async (groupId: string, patch: Partial<SplitGroup>) => {
      const previous = snapshotRef.current.groups.find((g) => g.id === groupId);
      const creatorName = snapshotRef.current.settings.displayName?.trim() || 'Creator';
      setSnapshot((prev) => ({
        ...prev,
        groups: prev.groups.map((g) => (g.id === groupId ? { ...g, ...patch } : g)),
      }));
      await runCloudOp(
        {
          table: 'split_groups',
          action: 'update',
          matchId: groupId,
          payload: {
            ...(patch.name !== undefined ? { name: patch.name } : {}),
            ...(patch.isDirectPerson !== undefined ? { is_direct_person: patch.isDirectPerson } : {}),
            ...(patch.groupType !== undefined ? { group_type: patch.groupType } : {}),
            ...(patch.avatarEmoji !== undefined ? { avatar_emoji: patch.avatarEmoji } : {}),
            ...(patch.color !== undefined ? { color: patch.color } : {}),
            ...(patch.members !== undefined ? { members: patch.members } : {}),
            ...(patch.tagline !== undefined ? { tagline: patch.tagline } : {}),
            ...(patch.shareCode !== undefined ? { share_code: patch.shareCode } : {}),
            ...(patch.inviteSent !== undefined ? { invite_sent: patch.inviteSent } : {}),
            ...(patch.budgetLimit !== undefined ? { budget_limit: patch.budgetLimit } : {}),
            ...(patch.tripStartDate !== undefined ? { trip_start_date: patch.tripStartDate } : {}),
            ...(patch.tripEndDate !== undefined ? { trip_end_date: patch.tripEndDate } : {}),
            creator_name: creatorName,
          },
        },
        user
      );
      const isInviteOnlyPatch =
        Object.keys(patch).every((k) => k === 'shareCode' || k === 'inviteSent');
      if (previous && !isInviteOnlyPatch) {
        pushUndo(`Updated "${previous.name}"`, async () => {
          setSnapshot((prev) => ({
            ...prev,
            groups: prev.groups.map((g) => (g.id === groupId ? previous : g)),
          }));
          await runCloudOp(
            {
              table: 'split_groups',
              action: 'update',
              matchId: groupId,
              payload: {
                name: previous.name,
                avatar_emoji: previous.avatarEmoji,
                color: previous.color,
                members: previous.members,
                tagline: previous.tagline ?? null,
                budget_limit: previous.budgetLimit ?? null,
              },
            },
            user
          );
        });
      }
    },
    [user, runCloudOp, pushUndo]
  );

  const ensureGroupShareCode = useCallback(
    async (groupId: string): Promise<string> => {
      const existing = snapshotRef.current.groups.find((g) => g.id === groupId);
      if (existing?.shareCode) return existing.shareCode;
      const code = makeShareCode();
      await updateGroup(groupId, { shareCode: code });
      return code;
    },
    [updateGroup]
  );

  const lookupSharedGroupByCode = useCallback(
    async (code: string) => {
      if (!supabase || !user) {
        throw new Error('Sign in first (Sync button) to join a live shared split.');
      }
      const { data, error } = await supabase.rpc('lookup_shared_group', {
        p_share_code: code.trim().toUpperCase(),
      });
      if (error) {
        throw new Error(error.message);
      }
      return data;
    },
    [user]
  );

  const joinSharedGroupByCode = useCallback(
    async (
      code: string,
      displayName: string,
      claimMemberId?: string | null
    ): Promise<{ ok: boolean; message: string; groupId?: string }> => {
      if (!supabase || !user) {
        return { ok: false, message: 'Sign in first (Sync button) to join a live shared split.' };
      }
      const { data, error } = await supabase.rpc('join_shared_group', {
        p_share_code: code.trim().toUpperCase(),
        p_display_name: displayName || snapshotRef.current.settings.displayName || 'Friend',
        p_claim_member_id: claimMemberId ?? null,
      });
      if (error) {
        return { ok: false, message: error.message };
      }
      playSettleFanfare(snapshotRef.current.settings.soundEffects);
      await refreshSplitsOnly(user);
      return { ok: true, message: 'Joined live shared split!', groupId: String(data) };
    },
    [user, refreshSplitsOnly]
  );

  const removeMemberAccess = useCallback(
    async (groupId: string, memberId: string) => {
      if (!supabase || !user) return;
      await supabase.rpc('remove_group_member_access', {
        p_group_id: groupId,
        p_member_id: memberId,
      });
    },
    [user]
  );

  const leaveSharedGroup = useCallback(
    async (groupId: string) => {
      if (!supabase || !user) return;
      const { error } = await supabase
        .from('split_group_access')
        .delete()
        .eq('group_id', groupId)
        .eq('user_id', user.id);
      if (error) return;
      setSnapshot((prev) => ({
        ...prev,
        groups: prev.groups.filter((g) => g.id !== groupId),
        splitExpenses: prev.splitExpenses.filter((e) => e.groupId !== groupId),
      }));
      playDeleteTone(snapshotRef.current.settings.soundEffects);
    },
    [user]
  );

  const deleteGroup = useCallback(
    async (groupId: string) => {
      const deletedGroup = snapshotRef.current.groups.find((g) => g.id === groupId);
      const deletedExps = snapshotRef.current.splitExpenses.filter((e) => e.groupId === groupId);
      setSnapshot((prev) => ({
        ...prev,
        groups: prev.groups.filter((g) => g.id !== groupId),
        splitExpenses: prev.splitExpenses.filter((e) => e.groupId !== groupId),
      }));
      await runCloudOp({ table: 'split_groups', action: 'delete', matchId: groupId }, user);

      if (deletedGroup) {
        pushUndo(`Deleted "${deletedGroup.name}"`, async () => {
          setSnapshot((prev) => ({
            ...prev,
            groups: [...prev.groups, deletedGroup],
            splitExpenses: [...deletedExps, ...prev.splitExpenses],
          }));
          await runCloudOp(
            {
              table: 'split_groups',
              action: 'insert',
              payload: {
                id: deletedGroup.id,
                user_id: user?.id,
                name: deletedGroup.name,
                is_direct_person: deletedGroup.isDirectPerson,
                group_type: deletedGroup.groupType,
                avatar_emoji: deletedGroup.avatarEmoji,
                color: deletedGroup.color,
                members: deletedGroup.members,
                tagline: deletedGroup.tagline ?? null,
                share_code: deletedGroup.shareCode ?? makeShareCode(),
                budget_limit: deletedGroup.budgetLimit ?? null,
                creator_name: deletedGroup.creatorName ?? snapshotRef.current.settings.displayName ?? 'Creator',
              },
            },
            user
          );
          for (const se of deletedExps) {
            await runCloudOp(
              {
                table: 'split_expenses',
                action: 'insert',
                payload: {
                  id: se.id,
                  user_id: user?.id,
                  group_id: se.groupId,
                  title: se.title,
                  amount: se.amount,
                  expense_date: se.expenseDate,
                  category_name: se.categoryName,
                  paid_by_member_id: se.paidByMemberId,
                  split_type: se.splitType,
                  splits: se.splits,
                  is_settlement: se.isSettlement,
                  receipt_path: se.receiptPath ?? null,
                  note: se.note,
                },
              },
              user
            );
          }
        });
      }
    },
    [user, runCloudOp, pushUndo]
  );

  const addSplitExpense = useCallback(
    async (input: Omit<SplitExpense, 'id' | 'createdAt' | 'syncedPersonalExpenseId'>) => {
      const created: SplitExpense = {
        ...input,
        id: crypto.randomUUID(),
        createdAt: new Date().toISOString(),
      };

      setSnapshot((prev) => ({ ...prev, splitExpenses: [created, ...prev.splitExpenses] }));
      if (created.isSettlement) {
        playSettleFanfare(snapshotRef.current.settings.soundEffects);
      } else {
        playSaveChime(snapshotRef.current.settings.soundEffects);
      }

      await runCloudOp(
        {
          table: 'split_expenses',
          action: 'insert',
          payload: {
            id: created.id,
            user_id: user?.id,
            group_id: created.groupId,
            title: created.title,
            amount: created.amount,
            expense_date: created.expenseDate,
            category_name: created.categoryName,
            paid_by_member_id: created.paidByMemberId,
            split_type: created.splitType,
            splits: created.splits,
            is_settlement: created.isSettlement,
            receipt_path: created.receiptPath ?? null,
            note: created.note,
          },
        },
        user
      );

      if (user) {
        void notifySplitMembersInBackground({
          groupId: created.groupId,
          action: created.isSettlement ? 'settled' : 'added',
          title: created.title,
          amount: created.amount,
          categoryName: created.categoryName,
          paidByMemberId: created.paidByMemberId,
          splits: created.splits,
          isSettlement: created.isSettlement,
        });
      }

      const sym = snapshotRef.current.settings.currencySymbol;
      pushUndo(
        created.isSettlement ? `Settled ${sym}${created.amount}` : `Split saved · ${created.title}`,
        async () => {
          setSnapshot((prev) => ({
            ...prev,
            splitExpenses: prev.splitExpenses.filter((e) => e.id !== created.id),
          }));
          await runCloudOp({ table: 'split_expenses', action: 'delete', matchId: created.id }, user);
        },
        {
          detail: created.isSettlement
            ? 'All settled balances updated!'
            : `${sym}${created.amount.toLocaleString('en-IN')} · ${created.categoryName}`,
          tone: 'success',
        }
      );

      return created;
    },
    [user, runCloudOp, pushUndo]
  );

  const updateSplitExpense = useCallback(
    async (id: string, patch: Partial<SplitExpense>) => {
      const previous = snapshotRef.current.splitExpenses.find((e) => e.id === id);
      setSnapshot((prev) => ({
        ...prev,
        splitExpenses: prev.splitExpenses.map((e) => (e.id === id ? { ...e, ...patch } : e)),
      }));
      playSaveChime(snapshotRef.current.settings.soundEffects);

      await runCloudOp(
        {
          table: 'split_expenses',
          action: 'update',
          matchId: id,
          payload: {
            ...(patch.title !== undefined ? { title: patch.title } : {}),
            ...(patch.amount !== undefined ? { amount: patch.amount } : {}),
            ...(patch.expenseDate !== undefined ? { expense_date: patch.expenseDate } : {}),
            ...(patch.categoryName !== undefined ? { category_name: patch.categoryName } : {}),
            ...(patch.paidByMemberId !== undefined ? { paid_by_member_id: patch.paidByMemberId } : {}),
            ...(patch.splitType !== undefined ? { split_type: patch.splitType } : {}),
            ...(patch.splits !== undefined ? { splits: patch.splits } : {}),
            ...(patch.note !== undefined ? { note: patch.note } : {}),
          },
        },
        user
      );

      if (user && previous && (patch.amount !== undefined || patch.splits !== undefined || patch.title !== undefined)) {
        const merged = { ...previous, ...patch };
        void notifySplitMembersInBackground({
          groupId: merged.groupId,
          action: 'updated',
          title: merged.title,
          amount: merged.amount,
          categoryName: merged.categoryName,
          paidByMemberId: merged.paidByMemberId,
          splits: merged.splits,
          isSettlement: merged.isSettlement,
        });
      }

      if (previous) {
        pushUndo(`Updated split "${previous.title}"`, async () => {
          setSnapshot((prev) => ({
            ...prev,
            splitExpenses: prev.splitExpenses.map((e) => (e.id === id ? previous : e)),
          }));
          await runCloudOp(
            {
              table: 'split_expenses',
              action: 'update',
              matchId: id,
              payload: {
                title: previous.title,
                amount: previous.amount,
                expense_date: previous.expenseDate,
                category_name: previous.categoryName,
                paid_by_member_id: previous.paidByMemberId,
                split_type: previous.splitType,
                splits: previous.splits,
                note: previous.note,
              },
            },
            user
          );
        });
      }
    },
    [user, runCloudOp, pushUndo]
  );

  const deleteSplitExpense = useCallback(
    async (id: string) => {
      const deleted = snapshotRef.current.splitExpenses.find((e) => e.id === id);
      setSnapshot((prev) => ({
        ...prev,
        splitExpenses: prev.splitExpenses.filter((e) => e.id !== id),
      }));
      playDeleteTone(snapshotRef.current.settings.soundEffects);
      await runCloudOp({ table: 'split_expenses', action: 'delete', matchId: id }, user);

      if (deleted) {
        pushUndo(
          deleted.isSettlement ? 'Undid settlement removal' : `Deleted split "${deleted.title}"`,
          async () => {
            setSnapshot((prev) => ({
              ...prev,
              splitExpenses: [deleted, ...prev.splitExpenses],
            }));
            await runCloudOp(
              {
                table: 'split_expenses',
                action: 'insert',
                payload: {
                  id: deleted.id,
                  user_id: user?.id,
                  group_id: deleted.groupId,
                  title: deleted.title,
                  amount: deleted.amount,
                  expense_date: deleted.expenseDate,
                  category_name: deleted.categoryName,
                  paid_by_member_id: deleted.paidByMemberId,
                  split_type: deleted.splitType,
                  splits: deleted.splits,
                  is_settlement: deleted.isSettlement,
                  receipt_path: deleted.receiptPath ?? null,
                  note: deleted.note,
                },
              },
              user
            );
          }
        );
      }
    },
    [user, runCloudOp, pushUndo]
  );

  const updateSettings = useCallback(
    async (patch: Partial<AppSettings>) => {
      const nextSettings: AppSettings = { ...snapshotRef.current.settings, ...patch };
      snapshotRef.current = { ...snapshotRef.current, settings: nextSettings };
      setSnapshot((prev) => ({
        ...prev,
        settings: { ...prev.settings, ...patch },
      }));

      if (supabase && user) {
        const profilePayload = {
          id: user.id,
          display_name: nextSettings.displayName,
          monthly_budget: nextSettings.defaultMonthlyBudget,
          include_extra_in_budget: nextSettings.includeExtraInBudget,
          theme_preference: nextSettings.themePreference,
          pin_hash: nextSettings.pinHash,
          preferences: nextSettings,
          updated_at: new Date().toISOString(),
        };
        await runCloudOp({ table: 'profiles', action: 'upsert', payload: profilePayload }, user);
      } else {
        const q = loadQueue();
        q.push({
          id: crypto.randomUUID(),
          table: 'profiles',
          action: 'upsert',
          payload: {
            display_name: nextSettings.displayName,
            monthly_budget: nextSettings.defaultMonthlyBudget,
            include_extra_in_budget: nextSettings.includeExtraInBudget,
            theme_preference: nextSettings.themePreference,
            pin_hash: nextSettings.pinHash,
            preferences: nextSettings,
            updated_at: new Date().toISOString(),
          },
        });
        saveQueue(q);
      }
    },
    [user, runCloudOp]
  );

  const exportFullBackupJson = useCallback(() => {
    const blob = new Blob([JSON.stringify(snapshotRef.current, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `LekkaChara_Backup_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }, []);

  const restoreFullBackupJson = useCallback(async (file: File) => {
    const text = await file.text();
    const parsed = JSON.parse(text) as Partial<LocalSnapshot>;
    if (
      !parsed ||
      typeof parsed !== 'object' ||
      (!Array.isArray(parsed.expenses) &&
        !Array.isArray(parsed.categories) &&
        !Array.isArray(parsed.groups))
    ) {
      throw new Error('Invalid LekkaChara backup file.');
    }
    const cleanExpenses = Array.isArray(parsed.expenses)
      ? parsed.expenses.filter(
          (e) =>
            e &&
            typeof e.id === 'string' &&
            typeof e.amount === 'number' &&
            Number.isFinite(e.amount) &&
            typeof e.expenseDate === 'string'
        )
      : undefined;
    setSnapshot((prev) => ({
      categories: parsed.categories?.length ? parsed.categories : prev.categories,
      expenses: cleanExpenses ?? prev.expenses,
      budgets: parsed.budgets && typeof parsed.budgets === 'object' ? parsed.budgets : prev.budgets,
      recurring: Array.isArray(parsed.recurring) ? parsed.recurring : prev.recurring,
      groups: Array.isArray(parsed.groups) ? parsed.groups : prev.groups,
      splitExpenses: Array.isArray(parsed.splitExpenses) ? parsed.splitExpenses : prev.splitExpenses,
      settings: { ...prev.settings, ...(parsed.settings ?? {}) },
    }));
    notifyOtherTabs('DATA');
  }, [notifyOtherTabs]);

  const loadSampleData = useCallback(() => {
    const today = new Date();
    const ym = toYearMonth(today);
    const day = (offset: number) => {
      const d = new Date(today);
      d.setDate(Math.max(1, today.getDate() - offset));
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    };
    const samples: Expense[] = [
      {
        id: crypto.randomUUID(),
        amount: 65,
        expenseDate: day(0),
        categoryName: 'Food',
        isExtra: false,
        paymentMethod: 'BHIM UPI',
        note: 'Filter coffee & breakfast',
        tags: ['chai', 'morning'],
        createdAt: new Date().toISOString(),
      },
      {
        id: crypto.randomUUID(),
        amount: 120,
        expenseDate: day(0),
        categoryName: 'Travel',
        isExtra: false,
        paymentMethod: 'BHIM UPI',
        note: 'Metro & auto commute',
        tags: ['commute'],
        createdAt: new Date().toISOString(),
      },
      {
        id: crypto.randomUUID(),
        amount: 210,
        expenseDate: day(1),
        categoryName: 'Groceries',
        isExtra: false,
        paymentMethod: 'UPI',
        note: 'Fruits, milk & staples',
        tags: ['home'],
        createdAt: new Date().toISOString(),
      },
      {
        id: crypto.randomUUID(),
        amount: 145,
        expenseDate: day(2),
        categoryName: 'Food',
        isExtra: false,
        paymentMethod: 'Cash',
        note: 'Lunch thali',
        tags: ['lunch'],
        createdAt: new Date().toISOString(),
      },
      {
        id: crypto.randomUUID(),
        amount: 499,
        expenseDate: day(2),
        categoryName: 'Shopping',
        isExtra: true,
        paymentMethod: 'Card',
        note: 'Desk lamp cable',
        tags: ['setup'],
        createdAt: new Date().toISOString(),
      },
    ];
    setSnapshot((prev) => ({
      ...prev,
      expenses: [...samples, ...prev.expenses],
      budgets: prev.budgets[ym]
        ? prev.budgets
        : {
            ...prev.budgets,
            [ym]: {
              yearMonth: ym,
              budgetAmount: prev.settings.defaultMonthlyBudget,
              targetDaily: prev.settings.defaultDailyTarget,
              includeExtra: prev.settings.includeExtraInBudget,
            },
          },
    }));
    playSaveChime(snapshotRef.current.settings.soundEffects);
    pushUndo(
      'Loaded 5 sample expenses',
      async () => {
        const ids = new Set(samples.map((s) => s.id));
        setSnapshot((prev) => ({
          ...prev,
          expenses: prev.expenses.filter((e) => !ids.has(e.id)),
        }));
      },
      { detail: `${ym} starter dataset added`, tone: 'success' }
    );
  }, [pushUndo]);

  const resetLocalData = useCallback(() => {
    setSnapshot({
      categories: DEFAULT_CATEGORIES,
      expenses: [],
      budgets: {},
      recurring: [],
      groups: [],
      splitExpenses: [],
      settings: DEFAULT_SETTINGS,
    });
    notifyOtherTabs('DATA');
  }, [notifyOtherTabs]);

  const signOut = useCallback(async () => {
    if (!supabase) return;
    await supabase.auth.signOut();
    localStorage.removeItem(STORAGE_KEY);
    localStorage.removeItem(QUEUE_KEY);
    localStorage.removeItem(LAST_USER_KEY);
    localStorage.removeItem(PENDING_NAME_KEY);
    setPendingQueueCount(0);
    setLastSyncedAt(null);
    setSnapshot({
      categories: DEFAULT_CATEGORIES,
      expenses: [],
      budgets: {},
      recurring: [],
      groups: [],
      splitExpenses: [],
      settings: DEFAULT_SETTINGS,
    });
    setUser(null);
    setWidgetToken(null);
    setSyncMessage('Local mode');
    notifyOtherTabs('AUTH');
  }, [notifyOtherTabs]);

  const regenerateWidgetToken = useCallback(async (): Promise<string | null> => {
    if (!supabase || !user) return null;
    const nextToken = crypto.randomUUID();
    const { error } = await supabase
      .from('profiles')
      .update({ widget_token: nextToken, updated_at: new Date().toISOString() })
      .eq('id', user.id);
    if (error) return null;
    setWidgetToken(nextToken);
    return nextToken;
  }, [user]);

  return {
    ...snapshot,
    user,
    widgetToken,
    syncing,
    isOnline,
    syncMessage,
    lastSyncedAt,
    pendingQueueCount,
    undoToast,
    undoHistory,
    triggerUndo,
    dismissUndoToast,
    refreshCloud: () => (user ? fetchCloudData(user) : Promise.resolve()),
    refreshSplits: () => (user ? refreshSplitsOnly(user) : Promise.resolve()),
    regenerateWidgetToken,
    signOut,
    loadSampleData,
    uploadReceipt,
    getReceiptSignedUrl,
    addExpense,
    bulkAddExpenses,
    updateExpense,
    deleteExpense,
    getMonthBudget,
    saveMonthBudget,
    addCategory,
    updateCategory,
    deleteCategory,
    addRecurring,
    updateRecurring,
    toggleRecurring,
    deleteRecurring,
    runDueRecurringNow,
    addGroup,
    updateGroup,
    ensureGroupShareCode,
    lookupSharedGroupByCode,
    joinSharedGroupByCode,
    removeMemberAccess,
    leaveSharedGroup,
    deleteGroup,
    addSplitExpense,
    updateSplitExpense,
    deleteSplitExpense,
    updateSettings,
    exportFullBackupJson,
    restoreFullBackupJson,
    resetLocalData,
  };
}
