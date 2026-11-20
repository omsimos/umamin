import { useEffect, useState } from "react";
import { Dimensions, Keyboard, Platform } from "react-native";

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

/**
 * How far the keyboard reaches up from the bottom of the screen, for a form
 * sheet that runs to the bottom edge. KeyboardAvoidingView can't be used in
 * one: it measures its frame from the top of the sheet, not the screen, so it
 * leaves the bottom of the sheet under the keyboard by the sheet's top gap.
 */
export function useKeyboardInset() {
  const [inset, setInset] = useState(0);
  useEffect(() => {
    const ios = Platform.OS === "ios";
    const subs = [
      Keyboard.addListener(
        ios ? "keyboardWillChangeFrame" : "keyboardDidShow",
        (e) =>
          setInset(
            Math.max(
              0,
              Dimensions.get("screen").height - e.endCoordinates.screenY,
            ),
          ),
      ),
      Keyboard.addListener(ios ? "keyboardWillHide" : "keyboardDidHide", () =>
        setInset(0),
      ),
    ];
    return () => {
      for (const sub of subs) sub.remove();
    };
  }, []);
  return inset;
}
