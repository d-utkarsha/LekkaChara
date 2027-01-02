export function getNotificationPermissionState(): NotificationPermission | 'unsupported' {
  if (typeof window === 'undefined' || typeof Notification === 'undefined') {
    return 'unsupported';
  }
  return Notification.permission;
}

export async function requestReminderPermission(): Promise<NotificationPermission | 'unsupported'> {
  if (typeof window === 'undefined' || typeof Notification === 'undefined') {
    return 'unsupported';
  }
  if (Notification.permission === 'granted') return 'granted';
  try {
    return await Notification.requestPermission();
  } catch {
    return Notification.permission;
  }
}

export async function showExpenseReminderNotification(
  title: string,
  body: string
): Promise<boolean> {
  if (typeof window === 'undefined' || typeof Notification === 'undefined') {
    return false;
  }
  if (Notification.permission !== 'granted') {
    return false;
  }

  const safeTitle = title && title.trim() && title.trim() !== 'undefined' ? title.trim() : 'LekkaChara — Daily Expense Reminder';
  const safeBody = body && body.trim() && body.trim() !== 'undefined' ? body.trim() : "Did you miss logging any expense today?";

  const options: NotificationOptions & { vibrate?: number[] } = {
    body: safeBody,
    icon: './icon-192.png',
    badge: './icon-192.png',
    tag: 'lekkachara-daily-reminder',
    vibrate: [120, 60, 120],
  };

  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg) {
        await reg.showNotification(safeTitle, options);
        return true;
      }
    }
    new Notification(safeTitle, options);
    return true;
  } catch {
    try {
      new Notification(safeTitle, options);
      return true;
    } catch {
      return false;
    }
  }
}
