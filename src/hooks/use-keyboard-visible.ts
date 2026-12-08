import { useEffect, useState } from 'react';
import { Keyboard, Platform } from 'react-native';

/**
 * Tracks whether a real soft keyboard (taller than `minHeight`) is open.
 * `onShow` fires each time the keyboard opens and should be stable.
 */
export function useKeyboardVisible(minHeight: number, onShow?: () => void) {
  const [isKeyboardVisible, setIsKeyboardVisible] = useState(false);

  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';

    const showSub = Keyboard.addListener(showEvent, (e) => {
      const kbHeight = e?.endCoordinates?.height ?? 0;
      setIsKeyboardVisible(kbHeight > minHeight);
      onShow?.();
    });
    const hideSub = Keyboard.addListener(hideEvent, () => setIsKeyboardVisible(false));

    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, [minHeight, onShow]);

  return isKeyboardVisible;
}
