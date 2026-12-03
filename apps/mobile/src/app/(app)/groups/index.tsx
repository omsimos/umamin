import { FlashList } from "@shopify/flash-list";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { JOINED_GROUPS_CAP, OWNED_GROUPS_CAP } from "@umamin/contracts/group";
import { hasPlusFeatures } from "@umamin/contracts/plus";
import type {
  UserGroupInviteItem,
  UserGroupItem,
  UserGroupsResponse,
} from "@umamin/contracts/types";
import { router, Stack } from "expo-router";
import { type ReactNode } from "react";
import { Pressable, RefreshControl, StyleSheet, View } from "react-native";
import { GroupGlyph, GroupTagChip } from "@/components/groups/group-glyph";
import {
  Button,
  ErrorState,
  Icon,
  IconButton,
  LoadingState,
  Separator,
  Text,
  useToast,
} from "@/components/ui";
import { usePullToRefresh } from "@/components/use-pull-to-refresh";
import { actionError, callAction, getJson } from "@/lib/api";
import { memberCountLabel } from "@/lib/groups";
import { haptics } from "@/lib/haptics";
import { qk } from "@/lib/query-keys";
import { useMe } from "@/providers/auth";
import { largeTitleHeaderStyle } from "@/theme/header";
import { useTheme } from "@/theme/theme";
import { radius, space } from "@/theme/tokens";

type GroupCard = UserGroupItem["group"];

// /api/groups doesn't list the requests the viewer sent yet. When it does,
// with the same shape as `invites`, they show here with a Cancel button.
type SentRequestItem = { group: GroupCard; requestedAt: Date };
type HubResponse = UserGroupsResponse & { requests?: SentRequestItem[] };

type Row =
  | { kind: "section"; key: string; title: string }
  | { kind: "invite"; key: string; item: UserGroupInviteItem }
  | { kind: "request"; key: string; item: SentRequestItem }
  | { kind: "group"; key: string; item: UserGroupItem }
  | { kind: "note"; key: string; text: string };

function openGroup(tag: string) {
  router.push({ pathname: "/groups/[tag]", params: { tag } });
}

export default function GroupsScreen() {
  const { colors } = useTheme();
  const toast = useToast();
  const queryClient = useQueryClient();
  const { user } = useMe();
  const isPlus = hasPlusFeatures(user);

  const query = useQuery({
    queryKey: qk.groups,
    queryFn: ({ signal }) => getJson<HubResponse>("/api/groups", signal),
  });

  const memberships = query.data?.data ?? [];
  const invites = query.data?.invites ?? [];
  const requests = query.data?.requests ?? [];
  const ownsGroup = memberships.some((m) => m.role === "owner");

  const respondInvite = useMutation({
    mutationFn: async (vars: { groupId: string; accept: boolean }) => {
      const error = actionError(
        await callAction("respondToInviteAction", vars),
      );
      if (error) throw new Error(error);
      return vars.accept;
    },
    onSuccess: (accepted) => {
      if (accepted) haptics.success();
      toast.show(accepted ? "You're in!" : "Invite declined.", "success");
      void queryClient.invalidateQueries({ queryKey: qk.groups });
      // Accepting may equip the group's tag.
      void queryClient.invalidateQueries({ queryKey: qk.me });
    },
    onError: (err) => toast.show(err.message, "error"),
  });

  const cancelRequest = useMutation({
    mutationFn: async (groupId: string) => {
      const error = actionError(
        await callAction("cancelJoinRequestAction", { groupId }),
      );
      if (error) throw new Error(error);
    },
    onSuccess: () => {
      toast.show("Request withdrawn.", "success");
      void queryClient.invalidateQueries({ queryKey: qk.groups });
    },
    onError: (err) => toast.show(err.message, "error"),
  });

  const { refreshing, onRefresh } = usePullToRefresh(query.refetch);

  const rows: Row[] = [];
  if (invites.length > 0) {
    rows.push({ kind: "section", key: "s-invites", title: "Invites" });
    for (const item of invites) {
      rows.push({ kind: "invite", key: `i-${item.group.id}`, item });
    }
  }
  if (requests.length > 0) {
    rows.push({
      kind: "section",
      key: "s-requests",
      title: "Requests you sent",
    });
    for (const item of requests) {
      rows.push({ kind: "request", key: `r-${item.group.id}`, item });
    }
  }
  rows.push({ kind: "section", key: "s-groups", title: "Your groups" });
  if (memberships.length === 0) {
    rows.push({
      kind: "note",
      key: "n-empty",
      text: "You're not in any groups yet. Ask a group owner to invite you, or request to join from a group's page.",
    });
  }
  for (const item of memberships) {
    rows.push({ kind: "group", key: `g-${item.group.id}`, item });
  }
  rows.push({
    kind: "note",
    key: "n-caps",
    text: `You can be in up to ${JOINED_GROUPS_CAP} groups and own ${OWNED_GROUPS_CAP}.`,
  });

  const header = (
    <Stack.Screen
      options={{
        title: "Groups",
        headerLargeTitle: true,
        headerStyle: largeTitleHeaderStyle(colors.background),
        headerRight:
          isPlus && !ownsGroup
            ? () => (
                <IconButton
                  icon={{ ios: "plus", android: "add" }}
                  accessibilityLabel="Create a group"
                  onPress={() => router.push("/groups/new")}
                />
              )
            : undefined,
      }}
    />
  );

  if (query.isPending) {
    return (
      <>
        {header}
        <LoadingState />
      </>
    );
  }
  if (query.isError && !query.data) {
    return (
      <>
        {header}
        <ErrorState
          message="Couldn't load your groups."
          onRetry={() => void query.refetch()}
        />
      </>
    );
  }

  const intro = (
    <View style={styles.intro}>
      <Text tone="muted">Wear a group's tag next to your name.</Text>
      {isPlus && !ownsGroup ? (
        // The header + is easy to miss on Android, like the website's
        // Create button beside the title.
        <Button
          title="Create a group"
          variant="secondary"
          fullWidth
          onPress={() => router.push("/groups/new")}
        />
      ) : null}
      {!isPlus ? (
        <View
          style={[
            styles.card,
            { borderColor: colors.border, backgroundColor: colors.muted },
          ]}
        >
          <Text variant="bodyMedium">Create your own group with Umamin+</Text>
          <Text variant="small" tone="muted">
            Umamin+ unlocks on its own once your account is a year old. You can
            still join groups you're invited to and wear their tag.
          </Text>
        </View>
      ) : null}
    </View>
  );

  return (
    <>
      {header}
      <FlashList
        data={rows}
        keyExtractor={(r) => r.key}
        getItemType={(r) => r.kind}
        contentInsetAdjustmentBehavior="automatic"
        ListHeaderComponent={intro}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={colors.mutedForeground}
          />
        }
        renderItem={({ item: row }) => {
          switch (row.kind) {
            case "section":
              return (
                <Text
                  variant="label"
                  tone="muted"
                  accessibilityRole="header"
                  style={styles.section}
                >
                  {row.title}
                </Text>
              );
            case "note":
              return (
                <Text variant="small" tone="muted" style={styles.note}>
                  {row.text}
                </Text>
              );
            case "invite":
              return (
                <GroupRow
                  group={row.item.group}
                  subtitle="Invited you"
                  trailing={
                    <View style={styles.actions}>
                      <Button
                        title="Accept"
                        size="sm"
                        disabled={respondInvite.isPending}
                        onPress={() =>
                          respondInvite.mutate({
                            groupId: row.item.group.id,
                            accept: true,
                          })
                        }
                      />
                      <IconButton
                        icon={{ ios: "xmark", android: "close" }}
                        accessibilityLabel={`Decline the invite to ${row.item.group.name}`}
                        color={colors.mutedForeground}
                        disabled={respondInvite.isPending}
                        onPress={() =>
                          respondInvite.mutate({
                            groupId: row.item.group.id,
                            accept: false,
                          })
                        }
                      />
                    </View>
                  }
                />
              );
            case "request":
              return (
                <GroupRow
                  group={row.item.group}
                  subtitle="Waiting for the owner"
                  trailing={
                    <Button
                      title="Cancel"
                      size="sm"
                      variant="outline"
                      disabled={cancelRequest.isPending}
                      onPress={() => cancelRequest.mutate(row.item.group.id)}
                    />
                  }
                />
              );
            case "group":
              return (
                <GroupRow
                  group={row.item.group}
                  subtitle={`${memberCountLabel(row.item.group.memberCount)}${row.item.role === "owner" ? " · Owner" : ""}`}
                />
              );
          }
        }}
        ItemSeparatorComponent={({ leadingItem }) =>
          (leadingItem as Row).kind === "section" ||
          (leadingItem as Row).kind === "note" ? null : (
            <View style={styles.separator}>
              <Separator />
            </View>
          )
        }
      />
    </>
  );
}

function GroupRow({
  group,
  subtitle,
  trailing,
}: {
  group: GroupCard;
  subtitle: string;
  trailing?: ReactNode;
}) {
  const { colors } = useTheme();
  return (
    <View style={styles.row}>
      <Pressable
        accessibilityRole="link"
        accessibilityLabel={`${group.name}, tag ${group.tag}. ${subtitle}`}
        onPress={() => openGroup(group.tag)}
        style={({ pressed }) => [styles.rowMain, pressed && { opacity: 0.6 }]}
      >
        <GroupGlyph icon={group.icon} accent={group.accent} size={44} />
        <View style={styles.rowText}>
          <View style={styles.nameLine}>
            <Text variant="bodyMedium" numberOfLines={1} style={styles.shrink}>
              {group.name}
            </Text>
            <GroupTagChip tag={group.tag} />
          </View>
          <Text variant="caption" tone="muted" numberOfLines={1}>
            {subtitle}
          </Text>
        </View>
      </Pressable>
      {trailing ?? (
        <Icon
          name={{ ios: "chevron.right", android: "chevron_right" }}
          size={16}
          color={colors.mutedForeground}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  intro: { paddingHorizontal: space.lg, paddingTop: space.sm, gap: space.md },
  card: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.xl,
    padding: space.lg,
    gap: space.xs,
  },
  section: {
    paddingHorizontal: space.lg,
    paddingTop: space.xl,
    paddingBottom: space.sm,
  },
  note: { paddingHorizontal: space.lg, paddingVertical: space.md },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.sm,
    paddingHorizontal: space.lg,
    paddingVertical: space.sm,
  },
  rowMain: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: space.md,
  },
  rowText: { flex: 1, gap: 2 },
  nameLine: { flexDirection: "row", alignItems: "center", gap: space.sm },
  shrink: { flexShrink: 1 },
  actions: { flexDirection: "row", alignItems: "center", gap: space.xs },
  separator: { paddingLeft: space.lg + 44 + space.md },
});
