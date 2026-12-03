import type { ContentLabel } from "./types";

// Uma's explanations for a folded or covered post, comment, note or message.
// Shared so the website's explainer dialog and the app's sheet say the same
// thing.
export type CoverKind =
  | "dispute"
  | "severe"
  | "scam"
  | "message"
  | "message-scam";

// Messages render as plain text, so only public content had links to turn off.
const SCAM_ADVICE =
  "Don't send anyone your password or a one-time code (OTP). I turned off the links in it so you can't open one by accident.";

export function umaCoverCopy(kind: CoverKind, noun: string) {
  if (kind === "dispute") {
    return {
      title: "Why is this folded?",
      lines: [
        `Hi, I'm Uma. I fold ${noun}s that look like callouts, indirects, gossip or fights, so you can choose whether to read them.`,
        "I'm automated, and I get it wrong sometimes, often on sad or love posts. A fold doesn't mean anyone broke a rule, and nothing gets removed.",
        "To see everything, turn off Hide disputes in Settings, under Privacy.",
      ],
      action: `Show ${noun}`,
    };
  }
  if (kind === "severe") {
    return {
      title: "Why is this covered?",
      lines: [
        `I covered this ${noun} for everyone because it may contain slurs, threats or someone's private details.`,
        `Moderators review ${noun}s like this and remove the ones that break the rules. I'm automated, so if I got this one wrong, they can clear it.`,
        "You can still view it if you choose to.",
      ],
      action: `View ${noun}`,
    };
  }
  if (kind === "scam") {
    return {
      title: "Why is this covered?",
      lines: [
        `I covered this ${noun} for everyone because it looks like a scam, like free money, a prize, or a link that asks you to log in.`,
        SCAM_ADVICE,
        `Moderators review ${noun}s like this and remove the ones that break the rules. I'm automated, so if I got this one wrong, they can clear it.`,
      ],
      action: `View ${noun}`,
    };
  }
  if (kind === "message-scam") {
    return {
      title: "Why is this covered?",
      lines: [
        "You turned on Filter hurtful messages, and this one looks like a scam, like free money, a prize, or a link that asks you to log in.",
        "Don't send anyone your password or a one-time code (OTP), and don't open links from it.",
        "I'm automated, and I might be wrong about it. Only you see this cover.",
      ],
      action: "View message",
    };
  }
  return {
    title: "Why is this covered?",
    lines: [
      "You turned on Filter hurtful messages, and this one looked hurtful, so I covered it.",
      "I'm automated, and I might be wrong about it. Only you see this cover.",
    ],
    action: "View message",
  };
}

/**
 * Which explanation applies. Private messages pass `coverDrama` (the receiver
 * turned on Filter hurtful messages), so their covers explain the filter.
 */
export function coverKindFor(
  label: ContentLabel,
  coverDrama: boolean | undefined,
): CoverKind {
  if (label === "scam") return coverDrama ? "message-scam" : "scam";
  if (coverDrama) return "message";
  return label === "drama" ? "dispute" : "severe";
}
