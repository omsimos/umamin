import { useCallback } from "react";
import { ActionSheetIOS, Alert, Platform } from "react-native";
import { useToast } from "@/components/ui";
import { actionError, callAction } from "@/lib/api";

export type ReportKind = "message" | "post" | "comment" | "note" | "user";
export type ReportReason =
  | "harassment"
  | "sexual"
  | "minor_safety"
  | "spam"
  | "other";

// Same wording as the website's DM report drawer.
const REASONS: { value: ReportReason; label: string }[] = [
  { value: "harassment", label: "Harassment or bullying" },
  { value: "sexual", label: "Sexual content" },
  { value: "minor_safety", label: "A minor may be at risk" },
  { value: "spam", label: "Spam or scam" },
  { value: "other", label: "Something else" },
];

const NOUN: Record<ReportKind, string> = {
  message: "message",
  post: "post",
  comment: "comment",
  note: "note",
  user: "account",
};

/**
 * Returns `report({ kind, id })`, which asks for a reason in a native action
 * sheet and sends it to the moderators (reportContentAction). App Store
 * guideline 1.2 needs this on every piece of user content.
 */
export function useReport() {
  const toast = useToast();

  return useCallback(
    ({ kind, id }: { kind: ReportKind; id: string }) => {
      const send = async (reason: ReportReason) => {
        const error = actionError(
          await callAction("reportContentAction", { kind, id, reason }),
        );
        if (error) toast.show(error, "error");
        else toast.show("Thanks. A moderator will look at it.", "success");
      };

      const title = `Report this ${NOUN[kind]}`;
      const message = "Why are you reporting it?";

      if (Platform.OS === "ios") {
        ActionSheetIOS.showActionSheetWithOptions(
          {
            title,
            message,
            options: [...REASONS.map((r) => r.label), "Cancel"],
            cancelButtonIndex: REASONS.length,
          },
          (index) => {
            const reason = REASONS[index];
            if (reason) void send(reason.value);
          },
        );
        return;
      }

      // Android alerts hold at most three buttons, so pick in two steps.
      Alert.alert(title, message, [
        {
          text: "Harassment or hate",
          onPress: () => void send("harassment"),
        },
        {
          text: "Other reasons",
          onPress: () =>
            Alert.alert(title, message, [
              { text: "Sexual content", onPress: () => void send("sexual") },
              {
                text: "A minor may be at risk",
                onPress: () => void send("minor_safety"),
              },
              {
                text: "Spam or something else",
                onPress: () =>
                  Alert.alert(title, message, [
                    { text: "Spam or scam", onPress: () => void send("spam") },
                    {
                      text: "Something else",
                      onPress: () => void send("other"),
                    },
                    { text: "Cancel", style: "cancel" },
                  ]),
              },
            ]),
        },
        { text: "Cancel", style: "cancel" },
      ]);
    },
    [toast],
  );
}
