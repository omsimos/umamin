import { DM_REPORT_REASONS } from "@umamin/contracts/dm/constants";
import type { DmReportReason } from "@umamin/contracts/dm/types";
import type { MenuRequest } from "@/components/post/action-menu";

// Same wording as the website's DM report drawer.
const LABELS: Record<DmReportReason, string> = {
  harassment: "Harassment or bullying",
  sexual: "Sexual content",
  minor_safety: "A minor may be at risk",
  spam: "Spam or scam",
  other: "Something else",
};

/**
 * Asks why a message is being reported, in the caller's action menu (pass its
 * `show`).
 */
export function pickDmReportReason(
  showMenu: (req: MenuRequest) => void,
  peerName: string,
  onPick: (reason: DmReportReason) => void,
) {
  showMenu({
    title: "Why are you reporting this message?",
    message: `Moderators will see this message and the ones just before it. ${peerName} won't know who reported it.`,
    actions: DM_REPORT_REASONS.map((reason) => ({
      label: LABELS[reason],
      onPress: () => onPick(reason),
    })),
  });
}
