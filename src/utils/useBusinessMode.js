import { useEffect, useState } from 'react';
import { getBusinessMode, onBusinessModeChange } from './format';

// The current business mode ('retail' | 'distributor'); re-renders when it changes in Settings
export function useBusinessMode() {
  const [mode, setMode] = useState(getBusinessMode);
  useEffect(() => {
    setMode(getBusinessMode()); // it may have loaded between the first render and this effect
    return onBusinessModeChange(setMode);
  }, []);
  return mode;
}
