import { useCallback } from "react";
import type { MenuRequest } from "@/components/post/action-menu";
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
 * Returns `report({ kind, id })`, which asks for a reason in the caller's
 * action menu (pass its `show`) and sends it to the moderators
 * (reportContentAction). App Store guideline 1.2 needs this on every piece of
 * user content.
 */
export function useReport(showMenu: (req: MenuRequest) => void) {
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

      showMenu({
        title: `Why are you reporting this ${NOUN[kind]}?`,
        actions: REASONS.map((r) => ({
          label: r.label,
          onPress: () => void send(r.value),
        })),
      });
    },
    [toast, showMenu],
  );
}
