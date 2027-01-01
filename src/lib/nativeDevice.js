import { useEffect } from 'react';

/**
 * Keeps the screen awake during an active workout using the standard
 * Screen Wake Lock API (supported in modern Android WebView & browsers).
 * Gracefully no-ops when unsupported or blocked by battery saver.
 */
export function useScreenWakeLock(active = false) {
  useEffect(() => {
    if (!active || typeof window === 'undefined') {
      return undefined;
    }
    let sentinel = null;
    let usedNative = false;
    let cancelled = false;

    const acquire = async () => {
      try {
        if (window.Capacitor?.isNativePlatform?.()) {
          const { KeepAwake } = await import('@capacitor-community/keep-awake');
          if (!cancelled) {
            await KeepAwake.keepAwake();
            usedNative = true;
          }
          return;
        }
      } catch {
        // Fall back to standard Web Screen Wake Lock API.
      }
      try {
        if (typeof navigator !== 'undefined' && navigator.wakeLock?.request && document.visibilityState === 'visible' && !cancelled) {
          sentinel = await navigator.wakeLock.request('screen');
        }
      } catch {
        // Ignore if denied or unsupported on this device.
      }
    };

    acquire();
    const onVisibility = () => {
      if (document.visibilityState === 'visible' && !usedNative) acquire();
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisibility);
      sentinel?.release?.().catch(() => {});
      if (usedNative) {
        import('@capacitor-community/keep-awake')
          .then(({ KeepAwake }) => KeepAwake.allowSleep())
          .catch(() => {});
      }
    };
  }, [active]);
}

/**
 * Lightweight zero-tracking check against a static version.json file.
 * Only called manually when the user taps "Check for updates".
 */
export async function checkStaticUpdate(currentVersion, url = 'https://athix-d800d.web.app/version.json') {
  const res = await fetch(url, { cache: 'no-store' });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = await res.json();
  const latest = String(data?.version || '').trim();
  if (!latest) return { updateAvailable: false, latest: currentVersion };
  const toNums = (v) => v.split('.').map((n) => parseInt(n, 10) || 0);
  const a = toNums(currentVersion);
  const b = toNums(latest);
  let isNewer = false;
  for (let i = 0; i < Math.max(a.length, b.length); i += 1) {
    const ai = a[i] || 0;
    const bi = b[i] || 0;
    if (bi > ai) {
      isNewer = true;
      break;
    }
    if (bi < ai) break;
  }
  return {
    updateAvailable: isNewer,
    latest,
    notes: data?.notes || '',
    downloadUrl: data?.downloadUrl || 'https://athix-d800d.web.app/download.html',
  };
}

/**
 * Syncs Android/iOS native status bar style & color with Athix theme.
 * Safely no-ops on web browsers.
 */
export async function syncNativeStatusBar(isDark) {
  if (typeof window === 'undefined' || !window.Capacitor?.isNativePlatform?.()) return;
  try {
    const { StatusBar, Style } = await import('@capacitor/status-bar');
    await StatusBar.setStyle({ style: isDark ? Style.Dark : Style.Light });
    await StatusBar.setBackgroundColor({ color: isDark ? '#0e1424' : '#eef0f5' });
  } catch {
    // Ignore on platforms where status bar styling is unavailable.
  }
}
