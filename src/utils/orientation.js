import * as ScreenOrientation from 'expo-screen-orientation';

export const ORIENTATION_OPTIONS = [
  { key: 'auto', label: 'Auto (Rotate)', icon: 'sync-outline' },
  { key: 'portrait', label: 'Portrait', icon: 'phone-portrait-outline' },
  { key: 'landscape', label: 'Landscape', icon: 'phone-landscape-outline' },
];

/**
 * Apply the user's preferred screen orientation ('auto' | 'portrait' | 'landscape').
 * Fails silently on unsupported platforms or resizable windows.
 */
export async function applyOrientation(mode = 'auto') {
  try {
    if (mode === 'portrait') {
      await ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT);
    } else if (mode === 'landscape') {
      await ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.LANDSCAPE);
    } else {
      await ScreenOrientation.unlockAsync();
    }
  } catch (_) {
    // Some environments (web, iOS split-screen/resizable windows) ignore orientation locks
  }
}

