import { Capacitor, registerPlugin } from '@capacitor/core';
import { getShortExerciseName } from './exerciseCatalog.js';

const SessionNotification = registerPlugin('SessionNotification');

const REST_NOTIF_ID = 1001;
const UNFINISHED_NOTIF_ID = 1002;
const WEEKLY_WRAP_NOTIF_ID = 1003;
const WEEKLY_WRAP_STORAGE_KEY = 'athix_weekly_wrap_notif';

export function getWeeklyWrapNotifEnabled() {
  try {
    if (typeof localStorage === 'undefined') return false;
    return localStorage.getItem(WEEKLY_WRAP_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

export function setWeeklyWrapNotifStorage(enabled) {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(WEEKLY_WRAP_STORAGE_KEY, enabled ? 'true' : 'false');
    }
  } catch {
    // ignore storage errors
  }
}

async function getLocalNotificationsPlugin() {
  const { Capacitor } = await import('@capacitor/core');
  if (!Capacitor.isNativePlatform()) return null;
  const { LocalNotifications } = await import('@capacitor/local-notifications');
  return LocalNotifications;
}

async function ensureNotificationPermission(LocalNotifications) {
  let perm = await LocalNotifications.checkPermissions();
  if (perm.display === 'prompt') {
    perm = await LocalNotifications.requestPermissions();
  }
  return perm.display === 'granted';
}

export async function scheduleRestNotification(seconds, nextExerciseName = '', nextSetNumber = 1) {
  try {
    const LocalNotifications = await getLocalNotificationsPlugin();
    if (!LocalNotifications) return;
    const granted = await ensureNotificationPermission(LocalNotifications);
    if (!granted) return;

    await LocalNotifications.createChannel({
      id: 'rest-timer-v2',
      name: 'Rest Timer',
      description: 'Alerts when your workout rest timer finishes',
      importance: 5,
      visibility: 1,
      vibration: true,
    }).catch(() => {});

    const shortName = nextExerciseName ? getShortExerciseName(nextExerciseName) : '';
    const body = shortName
      ? `Rest over, next: ${shortName}, set ${nextSetNumber || 1}`
      : 'Rest over, time for your next set.';

    await LocalNotifications.cancel({ notifications: [{ id: REST_NOTIF_ID }] }).catch(() => {});
    await LocalNotifications.schedule({
      notifications: [
        {
          id: REST_NOTIF_ID,
          channelId: 'rest-timer-v2',
          title: 'Athix',
          body,
          schedule: { at: new Date(Date.now() + seconds * 1000), allowWhileIdle: true },
          isExactNotification: true,
        },
      ],
    });
  } catch {
    // Ignore permission denied or unsupported platform
  }
}

export async function cancelRestNotification() {
  try {
    const LocalNotifications = await getLocalNotificationsPlugin();
    if (!LocalNotifications) return;
    await LocalNotifications.cancel({ notifications: [{ id: REST_NOTIF_ID }] });
  } catch {
    // Ignore
  }
}

const ROUND_NOTIF_BASE_ID = 2001;
const ROUND_NOTIF_MAX_COUNT = 32;

/**
 * Schedules native exact local notifications for each upcoming work/rest
 * boundary in a boxing/HIIT interval timer so bells fire while the phone is locked.
 */
export async function scheduleRoundNotifications({ totalRounds, workSec, restSec, startedAt = Date.now() }) {
  try {
    const LocalNotifications = await getLocalNotificationsPlugin();
    if (!LocalNotifications) return;
    const granted = await ensureNotificationPermission(LocalNotifications);
    if (!granted) return;

    await LocalNotifications.createChannel({
      id: 'rest-timer-v2',
      name: 'Rest Timer',
      description: 'Alerts when your workout rest timer or boxing round finishes',
      importance: 5,
      visibility: 1,
      vibration: true,
    }).catch(() => {});

    await cancelRoundNotifications();

    const rounds = Math.min(16, Math.max(1, Number(totalRounds) || 1));
    const workMs = Math.max(10, Number(workSec) || 180) * 1000;
    const restMs = Math.max(0, Number(restSec) || 0) * 1000;
    const notifications = [];
    let cursor = Number(startedAt) || Date.now();
    let id = ROUND_NOTIF_BASE_ID;

    for (let r = 1; r <= rounds; r += 1) {
      cursor += workMs;
      if (cursor > Date.now() && id < ROUND_NOTIF_BASE_ID + ROUND_NOTIF_MAX_COUNT) {
        notifications.push({
          id: id++,
          channelId: 'rest-timer-v2',
          title: 'Athix',
          body: r === rounds ? `Round ${r} complete — all rounds done!` : `Round ${r} complete — rest!`,
          schedule: { at: new Date(cursor), allowWhileIdle: true },
          isExactNotification: true,
        });
      }
      if (r < rounds && restMs > 0) {
        cursor += restMs;
        if (cursor > Date.now() && id < ROUND_NOTIF_BASE_ID + ROUND_NOTIF_MAX_COUNT) {
          notifications.push({
            id: id++,
            channelId: 'rest-timer-v2',
            title: 'Athix',
            body: `Rest over — Round ${r + 1} START!`,
            schedule: { at: new Date(cursor), allowWhileIdle: true },
            isExactNotification: true,
          });
        }
      }
    }

    if (notifications.length > 0) {
      await LocalNotifications.schedule({ notifications });
    }
  } catch {
    // Ignore permission denied or unsupported platform
  }
}

export async function cancelRoundNotifications() {
  try {
    const LocalNotifications = await getLocalNotificationsPlugin();
    if (!LocalNotifications) return;
    const list = Array.from({ length: ROUND_NOTIF_MAX_COUNT }, (_, i) => ({ id: ROUND_NOTIF_BASE_ID + i }));
    await LocalNotifications.cancel({ notifications: list }).catch(() => {});
  } catch {
    // Ignore
  }
}

export async function scheduleUnfinishedWorkoutReminder(dayTitle = 'Workout') {
  try {
    const LocalNotifications = await getLocalNotificationsPlugin();
    if (!LocalNotifications) return;
    const granted = await ensureNotificationPermission(LocalNotifications);
    if (!granted) return;

    await LocalNotifications.createChannel({
      id: 'workout-reminders',
      name: 'Workout Reminders',
      description: 'Unfinished workout and weekly wrap reminders',
      importance: 3,
      visibility: 1,
    }).catch(() => {});

    await LocalNotifications.cancel({ notifications: [{ id: UNFINISHED_NOTIF_ID }] }).catch(() => {});
    await LocalNotifications.schedule({
      notifications: [
        {
          id: UNFINISHED_NOTIF_ID,
          channelId: 'workout-reminders',
          title: 'Athix',
          body: `${dayTitle} left unfinished. Tap to save or finish.`,
          schedule: { at: new Date(Date.now() + 2 * 60 * 60 * 1000), allowWhileIdle: true },
        },
      ],
    });
  } catch {
    // Ignore
  }
}

export async function cancelUnfinishedWorkoutReminder() {
  try {
    const LocalNotifications = await getLocalNotificationsPlugin();
    if (!LocalNotifications) return;
    await LocalNotifications.cancel({ notifications: [{ id: UNFINISHED_NOTIF_ID }] });
  } catch {
    // Ignore
  }
}

export async function syncWeeklyWrapNotification(enabled) {
  setWeeklyWrapNotifStorage(enabled);
  try {
    const LocalNotifications = await getLocalNotificationsPlugin();
    if (!LocalNotifications) return true;
    await LocalNotifications.cancel({ notifications: [{ id: WEEKLY_WRAP_NOTIF_ID }] }).catch(() => {});
    if (!enabled) return true;

    const granted = await ensureNotificationPermission(LocalNotifications);
    if (!granted) {
      setWeeklyWrapNotifStorage(false);
      return false;
    }

    await LocalNotifications.createChannel({
      id: 'workout-reminders',
      name: 'Workout Reminders',
      description: 'Unfinished workout and weekly wrap reminders',
      importance: 3,
      visibility: 1,
    }).catch(() => {});

    await LocalNotifications.schedule({
      notifications: [
        {
          id: WEEKLY_WRAP_NOTIF_ID,
          channelId: 'workout-reminders',
          title: 'Athix',
          body: 'Your weekly wrap is ready.',
          schedule: { on: { weekday: 1, hour: 19, minute: 0 }, allowWhileIdle: true },
        },
      ],
    });
    return true;
  } catch {
    return false;
  }
}

export async function showActiveSessionNotification({ title, body, startedAt }) {
  try {
    if (!Capacitor.isNativePlatform()) return;
    const LocalNotifications = await getLocalNotificationsPlugin();
    if (!LocalNotifications) return;
    const granted = await ensureNotificationPermission(LocalNotifications);
    if (!granted) return;
    await SessionNotification.show({
      title: title || 'Workout in progress',
      body: body || 'Tap to return to Athix',
      startedAt: startedAt || Date.now(),
    });
  } catch {
    // Ignore unsupported platform
  }
}

export async function hideActiveSessionNotification() {
  try {
    if (!Capacitor.isNativePlatform()) return;
    await SessionNotification.hide();
  } catch {
    // Ignore
  }
}
