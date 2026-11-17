import * as Haptics from "expo-haptics";

// Same moments the website buzzes on (CHANGELOG 5.10.0): opening a sealed
// message, liking, voting, reacting. Failures are ignored; a device without a
// haptic engine just stays quiet.
export const haptics = {
  tap: () => void Haptics.selectionAsync().catch(() => {}),
  light: () =>
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {}),
  medium: () =>
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(
      () => {},
    ),
  success: () =>
    void Haptics.notificationAsync(
      Haptics.NotificationFeedbackType.Success,
    ).catch(() => {}),
  error: () =>
    void Haptics.notificationAsync(
      Haptics.NotificationFeedbackType.Error,
    ).catch(() => {}),
};
