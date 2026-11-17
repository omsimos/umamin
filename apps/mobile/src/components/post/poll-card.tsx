import { useQueryClient } from "@tanstack/react-query";
import {
  isPollEnded,
  POLL_ENDED_ERROR,
  pollPercentages,
  pollTotalVotes,
} from "@umamin/contracts/poll";
import type { PollData } from "@umamin/contracts/types";
import { useEffect, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { Icon, Text, useToast } from "@/components/ui";
import { actionError, callAction } from "@/lib/api";
import { haptics } from "@/lib/haptics";
import { shortTimeUntil } from "@/lib/time";
import { useTheme } from "@/theme/theme";
import { radius, space } from "@/theme/tokens";
import { patchPostEverywhere } from "./cache";

type VoteResult = {
  success: true;
  alreadyVoted?: boolean;
  votedOptionId?: string;
};

/**
 * Poll options before voting, results after (or once it ends). A vote is
 * final, so it buzzes like the website's. The server owns expiry: a vote
 * rejected as ended flips the card even if the device clock disagrees.
 */
export function PollCard({ postId, poll }: { postId: string; poll: PollData }) {
  const { colors } = useTheme();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [myVote, setMyVote] = useState<string | null>(
    poll.myVoteOptionId ?? null,
  );
  const [counts, setCounts] = useState(() =>
    poll.options.map((o) => o.voteCount),
  );
  const [forceEnded, setForceEnded] = useState(false);
  const [pending, setPending] = useState(false);

  // Scalar deps so a fresh `poll` object from a refetch doesn't reset an
  // in-flight optimistic vote unless the numbers really changed.
  const countsKey = poll.options.map((o) => o.voteCount).join(".");
  const dataVote = poll.myVoteOptionId ?? null;
  useEffect(() => {
    setMyVote(dataVote);
    setCounts(countsKey.split(".").map(Number));
  }, [dataVote, countsKey]);

  const ended = forceEnded || isPollEnded(poll.endsAt);
  const showResults = myVote != null || ended;
  const asCounts = counts.map((voteCount) => ({ voteCount }));
  const total = pollTotalVotes(asCounts);
  const percentages = pollPercentages(asCounts);
  const endsIn = shortTimeUntil(poll.endsAt);

  const syncCache = (vote: string | null, next: number[]) =>
    patchPostEverywhere(queryClient, postId, (post) =>
      post.poll
        ? {
            ...post,
            poll: {
              ...post.poll,
              myVoteOptionId: vote,
              options: post.poll.options.map((o, i) => ({
                ...o,
                voteCount: next[i] ?? o.voteCount,
              })),
            },
          }
        : post,
    );

  const vote = async (optionId: string) => {
    if (pending || showResults) return;
    haptics.medium();
    const prev = counts;
    const index = poll.options.findIndex((o) => o.id === optionId);
    const next = counts.map((c, i) => (i === index ? c + 1 : c));
    setMyVote(optionId);
    setCounts(next);
    setPending(true);

    const res = await callAction<VoteResult>("votePollAction", { optionId });
    setPending(false);
    const error = actionError(res);
    if (error) {
      setMyVote(null);
      setCounts(prev);
      if (error === POLL_ENDED_ERROR) {
        setForceEnded(true);
        toast.show("This poll has ended.");
      } else {
        toast.show(error, "error");
      }
      return;
    }
    const ok = res as VoteResult;
    // Already voted from another device: the server's pick wins and the
    // counts never moved.
    if (ok.alreadyVoted) {
      setMyVote(ok.votedOptionId ?? null);
      setCounts(prev);
      syncCache(ok.votedOptionId ?? null, prev);
      return;
    }
    syncCache(optionId, next);
  };

  return (
    <View style={styles.wrap}>
      {poll.options.map((option, i) => {
        const pct = percentages[i] ?? 0;
        const mine = myVote === option.id;
        if (showResults) {
          const votes = counts[i] ?? 0;
          return (
            <View
              key={option.id}
              accessible
              accessibilityLabel={`${option.label}: ${pct}%, ${votes} ${votes === 1 ? "vote" : "votes"}${mine ? ", your vote" : ""}`}
              style={[styles.option, { borderColor: colors.border }]}
            >
              <View
                style={[
                  styles.bar,
                  {
                    width: `${pct}%`,
                    backgroundColor: mine ? colors.primary : colors.muted,
                    opacity: mine ? 0.25 : 1,
                  },
                ]}
              />
              <View style={styles.optionRow}>
                <View style={styles.label}>
                  <Text variant="small" numberOfLines={1} style={styles.shrink}>
                    {option.label}
                  </Text>
                  {mine ? (
                    <Icon
                      name={{
                        ios: "checkmark.circle.fill",
                        android: "check_circle",
                      }}
                      size={16}
                      color={colors.primary}
                    />
                  ) : null}
                </View>
                <Text
                  variant="small"
                  tone="muted"
                  style={{ fontVariant: ["tabular-nums"] }}
                >
                  {pct}%
                </Text>
              </View>
            </View>
          );
        }
        return (
          <Pressable
            key={option.id}
            accessibilityRole="button"
            accessibilityLabel={`Vote for ${option.label}`}
            disabled={pending}
            onPress={() => void vote(option.id)}
            style={({ pressed }) => [
              styles.option,
              styles.optionRow,
              {
                borderColor: colors.border,
                backgroundColor: pressed ? colors.muted : "transparent",
              },
            ]}
          >
            <Text variant="small" numberOfLines={1}>
              {option.label}
            </Text>
          </Pressable>
        );
      })}
      <Text variant="caption" tone="muted">
        {total} {total === 1 ? "vote" : "votes"}
        {ended || !endsIn ? " · Final results" : ` · ends in ${endsIn}`}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.sm },
  option: {
    minHeight: 40,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: "hidden",
    justifyContent: "center",
  },
  optionRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: space.sm,
    paddingHorizontal: space.md,
  },
  bar: { position: "absolute", top: 0, bottom: 0, left: 0 },
  label: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: space.xs,
  },
  shrink: { flexShrink: 1 },
});
