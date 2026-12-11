import { useSyncExternalStore } from 'react';
import { getBusinessMode, onBusinessModeChange } from './format';

// The current business mode ('retail' | 'distributor'); re-renders when it changes in Settings
export function useBusinessMode() {
  return useSyncExternalStore(onBusinessModeChange, getBusinessMode);
}
