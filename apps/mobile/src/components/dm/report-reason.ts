import { DM_REPORT_REASONS } from "@umamin/contracts/dm/constants";
import type { DmReportReason } from "@umamin/contracts/dm/types";
import { ActionSheetIOS, Alert, Platform } from "react-native";

// Same wording as the website's DM report drawer.
const LABELS: Record<DmReportReason, string> = {
  harassment: "Harassment or bullying",
  sexual: "Sexual content",
  minor_safety: "A minor may be at risk",
  spam: "Spam or scam",
  other: "Something else",
};

/**
 * Asks why a message is being reported, in a native sheet. On Android, whose
 * alerts hold three buttons, the reasons come in two steps.
 */
export function pickDmReportReason(
  peerName: string,
  onPick: (reason: DmReportReason) => void,
) {
  const title = "Report message";
  const message = `Moderators will see this message and the ones just before it. ${peerName} won't know who reported it.`;

  if (Platform.OS === "ios") {
    ActionSheetIOS.showActionSheetWithOptions(
      {
        title,
        message,
        options: [...DM_REPORT_REASONS.map((r) => LABELS[r]), "Cancel"],
        cancelButtonIndex: DM_REPORT_REASONS.length,
      },
      (index) => {
        const reason = DM_REPORT_REASONS[index];
        if (reason) onPick(reason);
      },
    );
    return;
  }

  Alert.alert(title, message, [
    { text: LABELS.harassment, onPress: () => onPick("harassment") },
    {
      text: "Other reasons",
      onPress: () =>
        Alert.alert(title, undefined, [
          { text: LABELS.sexual, onPress: () => onPick("sexual") },
          { text: LABELS.minor_safety, onPress: () => onPick("minor_safety") },
          {
            text: "Spam or something else",
            onPress: () =>
              Alert.alert(title, undefined, [
                { text: LABELS.spam, onPress: () => onPick("spam") },
                { text: LABELS.other, onPress: () => onPick("other") },
                { text: "Cancel", style: "cancel" },
              ]),
          },
        ]),
    },
    { text: "Cancel", style: "cancel" },
  ]);
}
