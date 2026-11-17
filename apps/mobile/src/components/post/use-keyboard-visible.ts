import { useEffect, useState } from "react";
import { Keyboard } from "react-native";

/**
 * Whether the software keyboard is up. A bar docked above the keyboard drops
 * its home-indicator padding while it is, since the keyboard covers that
 * area. iOS sends the "will" events, Android only the "did" ones.
 */
export function useKeyboardVisible() {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const subs = [
      Keyboard.addListener("keyboardWillShow", () => setVisible(true)),
      Keyboard.addListener("keyboardWillHide", () => setVisible(false)),
      Keyboard.addListener("keyboardDidShow", () => setVisible(true)),
      Keyboard.addListener("keyboardDidHide", () => setVisible(false)),
    ];
    return () => {
      for (const sub of subs) sub.remove();
    };
  }, []);
  return visible;
}
