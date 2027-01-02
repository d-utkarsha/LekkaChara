import type { AppSettings } from '../types';
import { supabase } from './supabase';

// Public VAPID key only (safe to embed in client bundle; private key stays server-side in Supabase)
export const VAPID_PUBLIC_KEY =
  'BDsdXLKMDRZp8FYK7QZ6z54FJrbl1kJurSBk9UZvx7gn5JGSY1MIiScDsqKzHVEBXw4B6XWqWuXHLZIfVk5zRz4';

export type BackgroundPushStatus =
  | 'synced'
  | 'disabled'
  | 'signed_out'
  | 'permission_needed'
  | 'unsupported'
  | 'no_sw'
  | 'error';

export interface BackgroundPushSyncResult {
  ok: boolean;
  active: boolean;
  status: BackgroundPushStatus;
  error?: string;
}

export function isBackgroundPushSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    'Notification' in window &&
    'serviceWorker' in navigator &&
    'PushManager' in window
  );
}

export function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(base64);
  const buffer = new ArrayBuffer(raw.length);
  const output = new Uint8Array(buffer);
  for (let i = 0; i < raw.length; i += 1) {
    output[i] = raw.charCodeAt(i);
  }
  return output;
}

function arrayBufferToBase64Url(buffer: ArrayBuffer | null): string {
  if (!buffer) return '';
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function bytesEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

async function getReadyServiceWorker(timeoutMs = 5000): Promise<ServiceWorkerRegistration | null> {
  if (!('serviceWorker' in navigator)) return null;
  const existing = await navigator.serviceWorker.getRegistration();
  if (!existing && import.meta.env.DEV) {
    return null;
  }
  return Promise.race([
    navigator.serviceWorker.ready,
    new Promise<null>((resolve) => {
      window.setTimeout(() => resolve(null), timeoutMs);
    }),
  ]);
}

function extractSubscriptionKeys(sub: PushSubscription): { p256dh: string; auth: string } | null {
  const json = sub.toJSON();
  const p256dh = json.keys?.p256dh || arrayBufferToBase64Url(sub.getKey('p256dh'));
  const auth = json.keys?.auth || arrayBufferToBase64Url(sub.getKey('auth'));
  if (!p256dh || !auth) return null;
  return { p256dh, auth };
}

export async function ensureBrowserPushSubscription(): Promise<{
  ok: boolean;
  subscription?: PushSubscription;
  status?: BackgroundPushStatus;
  error?: string;
}> {
  if (!isBackgroundPushSupported()) {
    return { ok: false, status: 'unsupported', error: 'Push API unsupported in this browser.' };
  }
  if (Notification.permission !== 'granted') {
    return { ok: false, status: 'permission_needed', error: 'Notification permission not granted.' };
  }

  const registration = await getReadyServiceWorker();
  if (!registration || !registration.pushManager) {
    return {
      ok: false,
      status: 'no_sw',
      error: 'Service Worker is not active yet. Reload or install the app to enable background push.',
    };
  }

  const expectedKey = urlBase64ToUint8Array(VAPID_PUBLIC_KEY);
  let subscription = await registration.pushManager.getSubscription();

  if (subscription?.options?.applicationServerKey) {
    const currentKey = new Uint8Array(subscription.options.applicationServerKey);
    if (!bytesEqual(currentKey, expectedKey)) {
      await subscription.unsubscribe();
      subscription = null;
    }
  }

  if (!subscription) {
    try {
      subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: expectedKey,
      });
    } catch (err) {
      return {
        ok: false,
        status: 'error',
        error: err instanceof Error ? err.message : 'Could not register background push.',
      };
    }
  }

  return { ok: true, subscription };
}

export type PushSyncSettings = Pick<
  AppSettings,
  | 'reminderEnabled'
  | 'reminderTime'
  | 'reminderOnlyIfNoExpenseToday'
  | 'reminderMessage'
  | 'splitNotifyEnabled'
  | 'reportNotifyEnabled'
  | 'reportTime'
>;

export async function syncPushSubscriptionToCloud(params: {
  userId: string | null | undefined;
  settings: PushSyncSettings;
  requestIfUnset?: boolean;
}): Promise<BackgroundPushSyncResult> {
  const { userId, settings, requestIfUnset = false } = params;

  if (!supabase || !userId) {
    return {
      ok: false,
      active: false,
      status: 'signed_out',
      error: 'Sign in to Cloud Sync so Supabase can wake this device when the app is closed.',
    };
  }

  if (!isBackgroundPushSupported()) {
    return { ok: false, active: false, status: 'unsupported' };
  }

  const registration = await getReadyServiceWorker();
  if (!registration || !registration.pushManager) {
    return { ok: false, active: false, status: 'no_sw' };
  }

  const utcOffsetMin = -new Date().getTimezoneOffset();
  const anyPushWanted = Boolean(
    settings.reminderEnabled || settings.splitNotifyEnabled || settings.reportNotifyEnabled
  );

  if (!anyPushWanted) {
    const existing = await registration.pushManager.getSubscription();
    if (existing) {
      const keys = extractSubscriptionKeys(existing);
      if (keys) {
        await supabase.rpc('upsert_my_push_subscription', {
          p_endpoint: existing.endpoint,
          p_p256dh: keys.p256dh,
          p_auth: keys.auth,
          p_reminder_enabled: false,
          p_reminder_time: settings.reminderTime || '22:00',
          p_utc_offset_min: utcOffsetMin,
          p_only_if_no_expense_today: Boolean(settings.reminderOnlyIfNoExpenseToday),
          p_reminder_message:
            settings.reminderMessage || "Did you add today's expenses? Tap to log quickly.",
          p_split_notify_enabled: false,
          p_report_notify_enabled: false,
          p_report_time: settings.reportTime || '09:00',
        });
      }
    }
    return { ok: true, active: false, status: 'disabled' };
  }

  if (Notification.permission === 'default' && requestIfUnset) {
    await Notification.requestPermission();
  }
  if (Notification.permission !== 'granted') {
    return { ok: false, active: false, status: 'permission_needed' };
  }

  const ensured = await ensureBrowserPushSubscription();
  if (!ensured.ok || !ensured.subscription) {
    return {
      ok: false,
      active: false,
      status: ensured.status || 'error',
      error: ensured.error,
    };
  }

  const keys = extractSubscriptionKeys(ensured.subscription);
  if (!keys) {
    return {
      ok: false,
      active: false,
      status: 'error',
      error: 'Browser did not provide encryption keys for this push subscription.',
    };
  }

  const { error } = await supabase.rpc('upsert_my_push_subscription', {
    p_endpoint: ensured.subscription.endpoint,
    p_p256dh: keys.p256dh,
    p_auth: keys.auth,
    p_reminder_enabled: Boolean(settings.reminderEnabled),
    p_reminder_time: settings.reminderTime || '22:00',
    p_utc_offset_min: utcOffsetMin,
    p_only_if_no_expense_today: Boolean(settings.reminderOnlyIfNoExpenseToday),
    p_reminder_message:
      settings.reminderMessage || "Did you add today's expenses? Tap to log quickly.",
    p_split_notify_enabled: settings.splitNotifyEnabled !== false,
    p_report_notify_enabled: settings.reportNotifyEnabled !== false,
    p_report_time: settings.reportTime || '09:00',
  });

  if (error) {
    return { ok: false, active: false, status: 'error', error: error.message };
  }

  return { ok: true, active: true, status: 'synced' };
}

export async function sendServerTestPush(): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) {
    return { ok: false, error: 'Cloud Sync is not configured.' };
  }
  const { data: sessionData } = await supabase.auth.getSession();
  if (!sessionData?.session) {
    return { ok: false, error: 'Please sign in first to test background push.' };
  }

  const registration = await getReadyServiceWorker();
  const sub = registration?.pushManager ? await registration.pushManager.getSubscription() : null;
  if (!sub) {
    return { ok: false, error: 'No active push subscription on this device yet.' };
  }

  const { data, error } = await supabase.functions.invoke('send-daily-reminders', {
    body: { action: 'test', endpoint: sub.endpoint },
  });

  if (error) {
    return { ok: false, error: error.message };
  }
  if (data && typeof data === 'object' && 'sent' in data && Number(data.sent) < 1) {
    return { ok: false, error: 'Push service rejected or skipped this device.' };
  }
  return { ok: true };
}

export async function notifySplitMembersInBackground(payload: {
  groupId: string;
  action: 'added' | 'updated' | 'settled';
  title: string;
  amount: number;
  categoryName: string;
  paidByMemberId: string;
  splits: Record<string, number>;
  isSettlement: boolean;
}): Promise<void> {
  if (!supabase || (typeof navigator !== 'undefined' && !navigator.onLine)) return;
  try {
    await supabase.functions.invoke('notify-split-expense', { body: payload });
  } catch {
    // Non-blocking notification failure should never interrupt expense save
  }
}

export async function sendTestMonthlyReport(): Promise<{
  ok: boolean;
  smtpConfigured?: boolean;
  emailed?: boolean;
  pushed?: boolean;
  error?: string;
}> {
  if (!supabase) return { ok: false, error: 'Cloud Sync not configured.' };
  const { data, error } = await supabase.functions.invoke('send-monthly-reports', {
    body: { action: 'test' },
  });
  if (error) return { ok: false, error: error.message };
  const res = (data ?? {}) as { smtpConfigured?: boolean; emailed?: boolean; pushed?: boolean; error?: string };
  if (res.error) return { ok: false, error: res.error };
  return {
    ok: true,
    smtpConfigured: res.smtpConfigured,
    emailed: res.emailed,
    pushed: res.pushed,
  };
}
