import { FlashList } from "@shopify/flash-list";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  LEADERBOARD_MIN_VALUE,
  type LeaderboardEntry,
  type LeaderboardRankResponse,
  type LeaderboardResponse,
  type LeaderboardTab,
  parseLeaderboardTab,
} from "@umamin/contracts/leaderboard";
import { streakTier } from "@umamin/contracts/streak";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { useCallback, useState } from "react";
import { Pressable, RefreshControl, StyleSheet, View } from "react-native";
import { GroupBadge, groupBadgeA11y } from "@/components/group-badge";
import { SegmentedControl } from "@/components/post/segmented-control";
import {
  Avatar,
  EmptyState,
  ErrorState,
  Icon,
  LoadingState,
  Text,
} from "@/components/ui";
import { usePullToRefresh } from "@/components/use-pull-to-refresh";
import { isVerified, VerifiedBadge } from "@/components/verified-badge";
import { getJson, withQuery } from "@/lib/api";
import { leaderboardValueLabel, rankCard } from "@/lib/leaderboard";
import { qk } from "@/lib/query-keys";
import { useMe } from "@/providers/auth";
import { useTheme } from "@/theme/theme";
import { fonts, radius, space, streakColors } from "@/theme/tokens";

const TABS = [
  { value: "aura", label: "Aura" },
  { value: "streak", label: "Best streak" },
] as const;

/**
 * The top 50 by all-time aura or best streak, with competition ranks from the
 * server (ties share a rank) and the viewer's own rank on top.
 */
export default function LeaderboardScreen() {
  const params = useLocalSearchParams<{ tab?: string }>();
  const [tab, setTab] = useState<LeaderboardTab>(
    () => parseLeaderboardTab(params.tab) ?? "aura",
  );
  const { colors } = useTheme();
  const { user } = useMe();
  const queryClient = useQueryClient();

  const list = useQuery({
    queryKey: qk.leaderboard(tab),
    queryFn: ({ signal }) =>
      getJson<LeaderboardResponse>(
        withQuery("/api/public/leaderboard", { tab }),
        signal,
      ),
  });
  const entries = list.data?.entries ?? [];

  const { refreshing: pulling, onRefresh } = usePullToRefresh(
    useCallback(
      () =>
        queryClient.refetchQueries(
          { queryKey: ["leaderboard"] },
          { throwOnError: true },
        ),
      [queryClient],
    ),
  );

  const renderItem = useCallback(
    ({ item }: { item: LeaderboardEntry }) => (
      <LeaderboardRow
        entry={item}
        tab={tab}
        isViewer={item.user.id === user?.id}
      />
    ),
    [tab, user?.id],
  );

  let empty;
  if (list.isPending) empty = <LoadingState />;
  else if (list.isError)
    empty = (
      <ErrorState
        message={list.error.message}
        onRetry={() => void list.refetch()}
      />
    );
  else
    empty = (
      <EmptyState
        icon={{ ios: "trophy", android: "trophy" }}
        title={
          tab === "aura"
            ? "No one has earned aura yet."
            : `No one has a streak of ${LEADERBOARD_MIN_VALUE.streak} days or more yet.`
        }
      />
    );

  return (
    <>
      <Stack.Screen options={{ title: "Leaderboard" }} />
      <FlashList
        data={entries}
        keyExtractor={(e) => e.user.id}
        renderItem={renderItem}
        extraData={user?.id}
        contentInsetAdjustmentBehavior="automatic"
        ListHeaderComponent={
          <View style={styles.header}>
            <SegmentedControl
              accessibilityLabel="Leaderboard"
              options={TABS}
              value={tab}
              onChange={setTab}
            />
            {/* The list is edge-cached and the rank is live, so a stale
                empty list could sit under "You're #2". */}
            {user && entries.length > 0 ? (
              <ViewerRank
                tab={tab}
                viewerListed={entries.some((e) => e.user.id === user.id)}
                lastListedRank={entries.at(-1)?.rank ?? 0}
              />
            ) : null}
          </View>
        }
        ListEmptyComponent={empty}
        refreshControl={
          <RefreshControl
            refreshing={pulling}
            onRefresh={onRefresh}
            tintColor={colors.mutedForeground}
          />
        }
      />
    </>
  );
}

function ViewerRank({
  tab,
  viewerListed,
  lastListedRank,
}: {
  tab: LeaderboardTab;
  viewerListed: boolean;
  lastListedRank: number;
}) {
  const { colors } = useTheme();
  const { data } = useQuery({
    queryKey: qk.leaderboardRank(tab),
    queryFn: ({ signal }) =>
      getJson<LeaderboardRankResponse>(
        withQuery("/api/leaderboard/me", { tab }),
        signal,
      ),
  });
  if (!data) return null;
  const card = rankCard(tab, data, viewerListed, lastListedRank);

  return (
    <View style={[styles.rankCard, { borderColor: colors.border }]}>
      <Icon
        name={
          card.kind === "hidden"
            ? { ios: "eye.slash", android: "visibility_off" }
            : { ios: "trophy", android: "trophy" }
        }
        size={18}
        color={colors.mutedForeground}
      />
      <View style={styles.flex}>
        <Text variant="small">{card.text}</Text>
        {card.kind === "hidden" ? (
          <Text
            variant="small"
            tone="primary"
            accessibilityRole="link"
            onPress={() => router.push("/settings/privacy")}
          >
            Change this in settings
          </Text>
        ) : null}
      </View>
    </View>
  );
}

function LeaderboardRow({
  entry,
  tab,
  isViewer,
}: {
  entry: LeaderboardEntry;
  tab: LeaderboardTab;
  isViewer: boolean;
}) {
  const { colors } = useTheme();
  const { user, rank, value } = entry;
  const name = user.displayName || user.username;
  const valueLabel = leaderboardValueLabel(tab, value);

  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={`Rank ${rank}, ${name}${isVerified(user.username) ? ", verified" : ""}, @${user.username}, ${valueLabel}${isViewer ? ", you" : ""}`}
      {...groupBadgeA11y(user.groupBadge)}
      onPress={() =>
        router.push({
          pathname: "/user/[username]",
          params: { username: user.username },
        })
      }
      style={({ pressed }) => [
        styles.row,
        (isViewer || pressed) && { backgroundColor: colors.muted },
      ]}
    >
      <Text
        variant={rank <= 3 ? "label" : "small"}
        tone={rank <= 3 ? "default" : "muted"}
        style={[styles.rank, rank <= 3 && styles.top]}
      >
        {rank}
      </Text>
      <Avatar uri={user.imageUrl} name={name} size={40} />
      <View style={styles.flex}>
        <View style={styles.nameLine}>
          <Text variant="label" numberOfLines={1} style={styles.shrink}>
            {name}
          </Text>
          <VerifiedBadge username={user.username} size={14} />
          <GroupBadge badge={user.groupBadge} />
        </View>
        <Text variant="caption" tone="muted" numberOfLines={1}>
          @{user.username}
        </Text>
      </View>
      <View style={styles.value}>
        <Icon
          name={
            tab === "aura"
              ? { ios: "sparkles", android: "auto_awesome" }
              : { ios: "bolt.fill", android: "bolt" }
          }
          size={14}
          color={
            tab === "aura"
              ? colors.mutedForeground
              : streakColors[streakTier(value)]
          }
        />
        <Text variant="small" style={{ fontVariant: ["tabular-nums"] }}>
          {valueLabel}
        </Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  header: { padding: space.lg, gap: space.md },
  rankCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.md,
    padding: space.md,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.md,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
  },
  rank: {
    width: 28,
    textAlign: "center",
    fontVariant: ["tabular-nums"],
  },
  top: { fontFamily: fonts.bold },
  flex: { flex: 1 },
  nameLine: { flexDirection: "row", alignItems: "center", gap: space.xs },
  shrink: { flexShrink: 1 },
  value: { flexDirection: "row", alignItems: "center", gap: space.xs },
});
