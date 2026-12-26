import { useEffect, useState } from 'react';
import { AccessibilityInfo } from 'react-native';

/** True when the phone is set to reduce motion. */
export function useStill() {
  const [still, setStill] = useState(false);
  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().then(setStill);
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setStill);
    return () => sub.remove();
  }, []);
  return still;
}
