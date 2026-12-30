/**
 * System-wide haptics matching the exact Liquid Glass UI vibration cadence:
 * - Notifications: [85, 100, 85]
 * - Calls: continuous loop [85, 100, 85, 500] every 770ms (no gap/overlap)
 */
export const NOTIFICATION_VIBRATE_PATTERN: number[] = [85, 100, 85];
export const CALL_VIBRATE_PATTERN: number[] = [85, 100, 85, 500];
export const CALL_VIBRATE_INTERVAL_MS = 770;

let activeCallVibrateTimer: number | null = null;

function canVibrate(): boolean {
  return typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function';
}

export function vibrateNotification(): boolean {
  if (!canVibrate()) return false;
  try {
    return navigator.vibrate(NOTIFICATION_VIBRATE_PATTERN);
  } catch {
    return false;
  }
}

export function stopCallVibrationLoop(): void {
  if (activeCallVibrateTimer !== null) {
    window.clearInterval(activeCallVibrateTimer);
    activeCallVibrateTimer = null;
  }
  if (canVibrate()) {
    try {
      navigator.vibrate(0);
    } catch {
      // Ignore platform restrictions
    }
  }
}

export function startCallVibrationLoop(): void {
  stopCallVibrationLoop();
  if (!canVibrate()) return;
  const pulse = () => {
    try {
      navigator.vibrate(CALL_VIBRATE_PATTERN);
    } catch {
      // Ignore platform restrictions
    }
  };
  pulse();
  activeCallVibrateTimer = window.setInterval(pulse, CALL_VIBRATE_INTERVAL_MS);
}
