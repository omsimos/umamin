import { useMutation } from "@tanstack/react-query";
import type { ContentLabel, ReviewKind } from "@umamin/contracts/types";
import { coverKindFor, umaCoverCopy } from "@umamin/contracts/uma";
import { type ReactNode, useState } from "react";
import { Alert, type AlertButton, StyleSheet, View } from "react-native";
import { Button, Icon, Text, useToast } from "@/components/ui";
import { actionError, callAction } from "@/lib/api";
import { useMeUser } from "@/providers/auth";
import { useTheme } from "@/theme/theme";
import { radius, space } from "@/theme/tokens";

// Session-scoped like the website's, so a revealed item stays open when a
// list recycles its row, and a review request isn't offered twice.
const revealed = new Set<string>();
const requested = new Set<string>();

/** Whether the viewer tapped Show on this item this session. */
export function isCoverRevealed(revealKey: string) {
  return revealed.has(revealKey);
}

type Props = {
  label: ContentLabel | null | undefined;
  // Unique per item, e.g. `post:<id>`.
  revealKey: string;
  // The author always sees their own content as written.
  isOwn: boolean;
  // Private messages pass true: the receiver turned on Filter hurtful
  // messages, so drama is covered like severe content.
  coverDrama?: boolean;
  noun?: string;
  // The public item behind the cover. Enables "Ask for review" for the author
  // and "Got this wrong" for viewers. Private messages leave it out.
  target?: { kind: ReviewKind; id: string };
  children: ReactNode;
};

/**
 * Port of apps/web components/content-cover.tsx. Severe and scam content is
 * hidden behind a notice for everyone; drama folds into one line for viewers
 * who hide disputes (the default). Nothing is removed: one tap shows it.
 * Uma's explanation comes from @umamin/contracts/uma, shared with the web.
 */
export function ContentCover(props: Props) {
  if (!props.label) return props.children;
  // FlashList reuses a mounted row for a different item. Keying by item
  // remounts the cover so its revealed and review state can't carry over.
  return <Covered key={props.revealKey} {...props} label={props.label} />;
}

function Covered({
  label,
  revealKey,
  isOwn,
  coverDrama,
  noun = "post",
  target,
  children,
}: Props & { label: ContentLabel }) {
  const { colors } = useTheme();
  const user = useMeUser();
  const appeal = useReviewRequest(target, "appealContentLabelAction");
  const dispute = useReviewRequest(target, "disputeContentLabelAction");
  const [isRevealed, setIsRevealed] = useState(() => revealed.has(revealKey));

  if (isRevealed) return children;

  if (isOwn) {
    return (
      <View style={styles.gap}>
        {children}
        <View style={styles.ownNote}>
          <Icon
            name={{ ios: "eye.slash", android: "visibility_off" }}
            size={14}
            color={colors.mutedForeground}
          />
          <Text variant="caption" tone="muted" style={styles.flex}>
            {label === "drama"
              ? "Folded for people who hide disputes."
              : `Others see this ${noun} covered.`}
          </Text>
          {target ? (
            appeal.sent ? (
              <Text variant="caption" tone="muted">
                Sent for review.
              </Text>
            ) : (
              <Button
                title="Ask for review"
                variant="ghost"
                size="sm"
                loading={appeal.pending}
                onPress={appeal.send}
              />
            )
          ) : null}
        </View>
      </View>
    );
  }

  const reveal = () => {
    revealed.add(revealKey);
    setIsRevealed(true);
  };

  // Signed-out viewers and anyone who hasn't turned the setting off hide
  // disputes, the same default as the website.
  const hidesDrama = coverDrama || user?.hideDrama !== false;
  if (label === "drama" && !hidesDrama) return children;

  const kind = coverKindFor(label, coverDrama);
  const showWhy = () => {
    const copy = umaCoverCopy(kind, noun);
    const buttons: AlertButton[] = [{ text: copy.action, onPress: reveal }];
    if (target && user && !dispute.sent) {
      buttons.push({ text: "Uma got this wrong", onPress: dispute.send });
    }
    buttons.push({ text: "Close", style: "cancel" });
    Alert.alert(copy.title, copy.lines.join("\n\n"), buttons);
  };

  if (kind === "dispute") {
    return (
      <View style={[styles.fold, { borderColor: colors.border }]}>
        <Icon
          name={{ ios: "rectangle.compress.vertical", android: "unfold_less" }}
          size={16}
          color={colors.mutedForeground}
        />
        <Text
          variant="small"
          tone="muted"
          numberOfLines={1}
          style={styles.flex}
        >
          Folded: possible dispute
        </Text>
        <Button title="Why?" variant="ghost" size="sm" onPress={showWhy} />
        <Button title="Show" variant="ghost" size="sm" onPress={reveal} />
      </View>
    );
  }

  return (
    <View
      style={[
        styles.cover,
        { backgroundColor: colors.muted, borderColor: colors.border },
      ]}
    >
      <Icon
        name={{ ios: "exclamationmark.shield", android: "shield" }}
        size={26}
        color={colors.mutedForeground}
      />
      <Text variant="label" style={styles.center}>
        {label === "scam"
          ? `This ${noun} looks like a scam.`
          : `This ${noun} may contain hurtful content.`}
      </Text>
      <View style={styles.actions}>
        <Button title="Why?" variant="ghost" size="sm" onPress={showWhy} />
        <Button title="View" variant="outline" size="sm" onPress={reveal} />
      </View>
    </View>
  );
}

function useReviewRequest(
  target: Props["target"],
  name: "appealContentLabelAction" | "disputeContentLabelAction",
) {
  const toast = useToast();
  const key = target && `${name}:${target.kind}:${target.id}`;
  const [sent, setSent] = useState(() => !!key && requested.has(key));
  const mutation = useMutation({
    mutationFn: async () => {
      const error = actionError(await callAction(name, target));
      if (error) throw new Error(error);
    },
    onSuccess: () => {
      if (key) requested.add(key);
      setSent(true);
      toast.show("Sent to a moderator.", "success");
    },
    onError: (err) => toast.show(err.message, "error"),
  });
  return { sent, pending: mutation.isPending, send: () => mutation.mutate() };
}

const styles = StyleSheet.create({
  gap: { gap: space.sm },
  flex: { flex: 1 },
  center: { textAlign: "center" },
  ownNote: { flexDirection: "row", alignItems: "center", gap: space.xs },
  fold: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.sm,
    minHeight: 44,
    paddingLeft: space.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.lg,
  },
  cover: {
    alignItems: "center",
    justifyContent: "center",
    gap: space.sm,
    minHeight: 140,
    padding: space.lg,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
  },
  actions: { flexDirection: "row", gap: space.sm },
});
