import { FlashList } from "@shopify/flash-list";
import {
  type InfiniteData,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { GROUP_MEMBER_CAP } from "@umamin/contracts/group";
import type {
  CurrentUserResponse,
  GroupMemberItem,
  GroupMembersResponse,
  GroupRequestItem,
  GroupRequestsResponse,
  GroupViewerResponse,
} from "@umamin/contracts/types";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { type ReactNode, useCallback, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Platform,
  Pressable,
  RefreshControl,
  StyleSheet,
  View,
} from "react-native";
import { KeyboardAvoidingView } from "react-native-keyboard-controller";
import { GroupGlyph, GroupTagChip } from "@/components/groups/group-glyph";
import { fetchGroup, patchGroup } from "@/components/groups/queries";
import { useActionMenu } from "@/components/post/action-menu";
import { patchProfile } from "@/components/profile/queries";
import {
  Avatar,
  Button,
  EmptyState,
  ErrorState,
  IconButton,
  LoadingState,
  Separator,
  Text,
  TextField,
  useToast,
} from "@/components/ui";
import { usePullToRefresh } from "@/components/use-pull-to-refresh";
import {
  ApiError,
  actionError,
  callAction,
  getJson,
  withQuery,
} from "@/lib/api";
import {
  groupAccentColor,
  inviteUsername,
  liveMemberCount,
  memberCountLabel,
  removeFromPages,
} from "@/lib/groups";
import { haptics } from "@/lib/haptics";
import { qk } from "@/lib/query-keys";
import { shortTimeAgo } from "@/lib/time";
import { useMe } from "@/providers/auth";
import { useTheme } from "@/theme/theme";
import { fonts, radius, space } from "@/theme/tokens";

type JoinResult = {
  success: true;
  joined?: boolean;
  requested?: boolean;
  equipped?: boolean;
};

async function run(name: string, input: unknown) {
  const res = await callAction<Record<string, unknown>>(name, input);
  const error = actionError(res);
  if (error) throw new Error(error);
  return res as Record<string, unknown>;
}

function createdAgo(date: Date | string) {
  const ago = shortTimeAgo(date);
  return ago === "just now" ? ago : `${ago} ago`;
}

function openProfile(username: string) {
  router.push({ pathname: "/user/[username]", params: { username } });
}

export default function GroupScreen() {
  const { tag = "" } = useLocalSearchParams<{ tag: string }>();
  const { colors } = useTheme();
  const toast = useToast();
  const queryClient = useQueryClient();
  const { user } = useMe();
  const [inviteName, setInviteName] = useState("");
  const menu = useActionMenu();

  const groupQuery = useQuery({
    queryKey: qk.group(tag),
    queryFn: async ({ signal }) => {
      try {
        return await fetchGroup(tag, signal);
      } catch (err) {
        if (err instanceof ApiError && err.status === 404) return null;
        throw err;
      }
    },
  });
  const group = groupQuery.data ?? null;

  const viewerQuery = useQuery({
    queryKey: qk.groupViewer(tag),
    queryFn: ({ signal }) =>
      getJson<GroupViewerResponse>(
        `/api/groups/${encodeURIComponent(tag)}/viewer`,
        signal,
      ),
  });
  const relationship = viewerQuery.data?.relationship ?? null;
  const isOwner = relationship === "owner";
  const isMember = isOwner || relationship === "member";
  const equipped = !!group && user?.equippedGroupId === group.id;

  const members = useInfiniteQuery({
    queryKey: qk.groupMembers(tag),
    queryFn: ({ pageParam, signal }) =>
      getJson<GroupMembersResponse>(
        withQuery(`/api/groups/${encodeURIComponent(tag)}/members`, {
          cursor: pageParam,
        }),
        signal,
      ),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor,
    enabled: isMember,
  });

  const requests = useInfiniteQuery({
    queryKey: qk.groupRequests(tag),
    queryFn: ({ pageParam, signal }) =>
      getJson<GroupRequestsResponse>(
        withQuery(`/api/groups/${encodeURIComponent(tag)}/requests`, {
          cursor: pageParam,
        }),
        signal,
      ),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor,
    enabled: isOwner,
  });

  const memberRows = members.data?.pages.flatMap((p) => p.data) ?? [];
  const memberCount = group
    ? liveMemberCount(
        group.memberCount,
        memberRows.length,
        !!members.data && !members.hasNextPage,
      )
    : 0;
  const requestRows = requests.data?.pages.flatMap((p) => p.data) ?? [];
  const groupId = group?.id ?? "";

  // Membership changes wait for the new relationship before the buttons
  // re-enable, instead of flashing back to the old state.
  const refreshMembership = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: qk.group(tag) }),
      queryClient.invalidateQueries({ queryKey: qk.groups, exact: true }),
      queryClient.invalidateQueries({ queryKey: qk.me }),
    ]);

  // The group read is edge-cached, so a refetch right after joining or
  // leaving would show the old count. Shift it here instead.
  const shiftMemberCount = (delta: number) => {
    if (group) {
      patchGroup(queryClient, tag, {
        memberCount: Math.max(group.memberCount + delta, 0),
      });
    }
  };

  const onError = (err: Error) => {
    haptics.error();
    toast.show(err.message, "error");
  };

  const join = useMutation({
    mutationFn: async () =>
      (await run("requestToJoinGroupAction", { groupId })) as JoinResult,
    onSuccess: async (res) => {
      if (res.joined) {
        haptics.success();
        shiftMemberCount(1);
      }
      toast.show(res.joined ? "You're in!" : "Request sent.", "success");
      await refreshMembership();
    },
    onError,
  });

  const cancelRequest = useMutation({
    mutationFn: () => run("cancelJoinRequestAction", { groupId }),
    onSuccess: async () => {
      toast.show("Request withdrawn.", "success");
      await refreshMembership();
    },
    onError,
  });

  const respondInvite = useMutation({
    mutationFn: async (accept: boolean) => {
      await run("respondToInviteAction", { groupId, accept });
      return accept;
    },
    onSuccess: async (accept) => {
      if (accept) {
        haptics.success();
        shiftMemberCount(1);
      }
      toast.show(accept ? "You're in!" : "Invite declined.", "success");
      await refreshMembership();
    },
    onError,
  });

  const leave = useMutation({
    mutationFn: () => run("leaveGroupAction", { groupId }),
    onSuccess: async () => {
      toast.show("You left the group.", "success");
      shiftMemberCount(-1);
      // Leaving takes the tag off, and your public profile is edge-cached.
      if (user && user.equippedGroupId === groupId) {
        patchProfile(queryClient, user.username, () => ({ groupBadge: null }));
      }
      await refreshMembership();
    },
    onError,
  });

  const equip = useMutation({
    mutationFn: (next: string | null) =>
      run("equipGroupBadgeAction", { groupId: next }),
    onMutate: (next) => {
      haptics.light();
      const previous = queryClient.getQueryData<CurrentUserResponse>(qk.me);
      queryClient.setQueryData<CurrentUserResponse>(qk.me, (data) =>
        data?.user
          ? { ...data, user: { ...data.user, equippedGroupId: next } }
          : data,
      );
      return { previous };
    },
    onError: (err, _next, ctx) => {
      queryClient.setQueryData(qk.me, ctx?.previous);
      onError(err);
    },
    onSuccess: (_res, next) => {
      // Your public profile (/user/<you>) is a separate, edge-cached read, so
      // refetching it could bring back the old badge. Patch it in place.
      if (!user) return;
      patchProfile(queryClient, user.username, () => ({
        groupBadge:
          next && group
            ? {
                id: group.id,
                tag: group.tag,
                icon: group.icon,
                accent: group.accent,
              }
            : null,
      }));
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: qk.me });
    },
  });

  const invite = useMutation({
    mutationFn: (username: string) =>
      run("inviteToGroupAction", { groupId, username }),
    onSuccess: (res) => {
      haptics.success();
      toast.show(
        res.accepted ? "Added to the group." : "Invite sent.",
        "success",
      );
      setInviteName("");
      void queryClient.invalidateQueries({ queryKey: qk.group(tag) });
    },
    onError,
  });

  const respondRequest = useMutation({
    mutationFn: async (vars: { userId: string; accept: boolean }) => {
      await run("respondToJoinRequestAction", { groupId, ...vars });
      return vars;
    },
    onSuccess: ({ userId, accept }) => {
      if (accept) haptics.success();
      queryClient.setQueryData<
        InfiniteData<GroupRequestsResponse, string | null>
      >(qk.groupRequests(tag), (data) =>
        removeFromPages(data, (r: GroupRequestItem) => r.user.id === userId),
      );
      void queryClient.invalidateQueries({
        queryKey: qk.group(tag),
        exact: true,
      });
      void queryClient.invalidateQueries({ queryKey: qk.groupMembers(tag) });
    },
    onError,
  });

  const kick = useMutation({
    mutationFn: async (userId: string) => {
      await run("kickGroupMemberAction", { groupId, userId });
      return userId;
    },
    onSuccess: (userId) => {
      queryClient.setQueryData<
        InfiniteData<GroupMembersResponse, string | null>
      >(qk.groupMembers(tag), (data) =>
        removeFromPages(data, (m: GroupMemberItem) => m.user.id === userId),
      );
      void queryClient.invalidateQueries({
        queryKey: qk.group(tag),
        exact: true,
      });
      toast.show("Member removed.", "success");
    },
    onError,
  });

  const remove = useMutation({
    mutationFn: () => run("deleteGroupAction", { groupId }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: qk.groups });
      void queryClient.invalidateQueries({ queryKey: qk.me });
      toast.show("Group deleted.", "success");
      router.back();
    },
    onError,
  });

  const confirmLeave = () =>
    Alert.alert(
      "Leave this group?",
      "Your tag comes off, and you'll need a new invite or an approved request to rejoin.",
      [
        { text: "Cancel", style: "cancel" },
        { text: "Leave", style: "destructive", onPress: () => leave.mutate() },
      ],
    );

  const confirmDelete = () =>
    Alert.alert(
      "Delete this group?",
      `This removes the tag from all ${memberCount} members and can't be undone.`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete group",
          style: "destructive",
          onPress: () => remove.mutate(),
        },
      ],
    );

  const confirmKick = (member: GroupMemberItem) =>
    Alert.alert(
      `Remove @${member.user.username}?`,
      "They lose the group's tag and need a new invite to come back.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Remove",
          style: "destructive",
          onPress: () => kick.mutate(member.user.id),
        },
      ],
    );

  const openOwnerMenu = () =>
    menu.show({
      title: group?.name,
      actions: [
        {
          label: "Edit group",
          icon: { ios: "pencil", android: "edit" },
          onPress: () =>
            router.push({ pathname: "/groups/[tag]/edit", params: { tag } }),
        },
        {
          label: "Delete group",
          icon: { ios: "trash", android: "delete" },
          destructive: true,
          onPress: confirmDelete,
        },
      ],
    });

  const { refreshing, onRefresh } = usePullToRefresh(
    useCallback(
      () =>
        queryClient.invalidateQueries(
          { queryKey: qk.group(tag) },
          { throwOnError: true },
        ),
      [queryClient, tag],
    ),
  );

  const screenOptions = (
    <Stack.Screen
      options={{
        title: group?.name ?? tag,
        headerRight: isOwner
          ? () => (
              <IconButton
                icon={{ ios: "ellipsis.circle", android: "more_vert" }}
                accessibilityLabel="Manage group"
                onPress={openOwnerMenu}
              />
            )
          : undefined,
      }}
    />
  );

  if (groupQuery.isPending) {
    return (
      <>
        {screenOptions}
        <LoadingState />
      </>
    );
  }
  if (groupQuery.isError) {
    return (
      <>
        {screenOptions}
        <ErrorState
          message="Couldn't load this group."
          onRetry={() => void groupQuery.refetch()}
        />
      </>
    );
  }
  if (!group) {
    return (
      <>
        {screenOptions}
        <EmptyState
          icon={{ ios: "person.3", android: "groups" }}
          title="This group doesn't exist"
          body="It may have been deleted."
        />
      </>
    );
  }

  const accent = groupAccentColor(group.accent);
  const busy =
    join.isPending ||
    cancelRequest.isPending ||
    respondInvite.isPending ||
    leave.isPending;

  const header = (
    <View style={styles.header}>
      <View style={styles.hero}>
        <GroupGlyph icon={group.icon} accent={group.accent} size={72} />
        <View style={styles.heroText}>
          <View style={styles.nameLine}>
            <Text variant="title" numberOfLines={2} style={styles.shrink}>
              {group.name}
            </Text>
            <GroupTagChip tag={group.tag} />
          </View>
          <Text variant="small" tone="muted">
            {isOwner
              ? `${memberCount} of ${GROUP_MEMBER_CAP} members`
              : memberCountLabel(memberCount)}
          </Text>
          {group.creator ? (
            <Pressable
              accessibilityRole="link"
              onPress={() =>
                group.creator && openProfile(group.creator.username)
              }
            >
              <Text variant="caption" tone="muted">
                Created {createdAgo(group.createdAt)} by{" "}
                <Text
                  variant="caption"
                  style={{ color: accent ?? colors.foreground }}
                >
                  {group.creator.displayName ?? group.creator.username}
                </Text>
              </Text>
            </Pressable>
          ) : null}
        </View>
      </View>

      {group.description ? <Text selectable>{group.description}</Text> : null}

      {viewerQuery.isPending ? (
        <ActivityIndicator color={colors.mutedForeground} />
      ) : isMember ? (
        <View style={styles.buttons}>
          <Button
            title={equipped ? "Wearing tag" : "Wear tag"}
            icon={
              // The label says whether it's worn; no check mark.
              equipped
                ? { ios: "tag.fill", android: "sell" }
                : { ios: "tag", android: "sell" }
            }
            variant={equipped ? "secondary" : "primary"}
            accessibilityState={{ selected: equipped }}
            disabled={equip.isPending}
            onPress={() => equip.mutate(equipped ? null : group.id)}
            style={styles.flex}
          />
          {relationship === "member" ? (
            <Button
              title="Leave"
              variant="outline"
              disabled={busy}
              onPress={confirmLeave}
            />
          ) : null}
        </View>
      ) : (
        <View
          style={[
            styles.card,
            { borderColor: colors.border, backgroundColor: colors.muted },
          ]}
        >
          {relationship === "invited" ? (
            <>
              <Text>
                You've been invited to join. Your tag shows on everything you
                post.
              </Text>
              <View style={styles.buttons}>
                <Button
                  title="Accept invite"
                  disabled={busy}
                  loading={respondInvite.isPending && respondInvite.variables}
                  onPress={() => respondInvite.mutate(true)}
                  style={styles.flex}
                />
                <Button
                  title="Decline"
                  variant="outline"
                  disabled={busy}
                  onPress={() => respondInvite.mutate(false)}
                />
              </View>
            </>
          ) : relationship === "requested" ? (
            <>
              <Text tone="muted">
                Your request to join is waiting for the owner.
              </Text>
              <Button
                title="Withdraw request"
                fullWidth
                variant="outline"
                disabled={busy}
                loading={cancelRequest.isPending}
                onPress={() => cancelRequest.mutate()}
              />
            </>
          ) : (
            <>
              <Text tone="muted">
                Ask to join. The owner reviews each request. Joining is free.
              </Text>
              <Button
                title="Request to join"
                fullWidth
                disabled={busy || memberCount >= GROUP_MEMBER_CAP}
                loading={join.isPending}
                onPress={() => join.mutate()}
              />
              {memberCount >= GROUP_MEMBER_CAP ? (
                <Text variant="caption" tone="muted">
                  This group is full.
                </Text>
              ) : null}
            </>
          )}
        </View>
      )}

      {isOwner ? (
        <View style={styles.block}>
          <Text variant="label" tone="muted" accessibilityRole="header">
            Invite someone
          </Text>
          <View style={styles.inviteRow}>
            <View style={styles.flex}>
              <TextField
                value={inviteName}
                onChangeText={(t) => setInviteName(t.replace(/\s/g, ""))}
                placeholder="username"
                accessibilityLabel="Username to invite"
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete="off"
                spellCheck={false}
                maxLength={21}
                returnKeyType="send"
                editable={!invite.isPending}
                onSubmitEditing={() => {
                  const name = inviteUsername(inviteName);
                  if (name) invite.mutate(name);
                }}
              />
            </View>
            <Button
              title="Invite"
              loading={invite.isPending}
              disabled={!inviteUsername(inviteName)}
              onPress={() => invite.mutate(inviteUsername(inviteName))}
            />
          </View>
          <Text variant="caption" tone="muted">
            They get a notification to accept.
          </Text>
        </View>
      ) : null}

      {isOwner && requestRows.length > 0 ? (
        <View style={styles.block}>
          <Text variant="label" tone="muted" accessibilityRole="header">
            Requests ({requestRows.length}
            {requests.hasNextPage ? "+" : ""})
          </Text>
          {requestRows.map((r) => (
            <PersonRow
              key={r.id}
              person={r.user}
              inset={false}
              trailing={
                <View style={styles.actions}>
                  <IconButton
                    icon={{ ios: "checkmark", android: "check" }}
                    accessibilityLabel={`Approve @${r.user.username}`}
                    color={colors.primary}
                    disabled={respondRequest.isPending}
                    onPress={() =>
                      respondRequest.mutate({ userId: r.user.id, accept: true })
                    }
                  />
                  <IconButton
                    icon={{ ios: "xmark", android: "close" }}
                    accessibilityLabel={`Decline @${r.user.username}`}
                    color={colors.mutedForeground}
                    disabled={respondRequest.isPending}
                    onPress={() =>
                      respondRequest.mutate({
                        userId: r.user.id,
                        accept: false,
                      })
                    }
                  />
                </View>
              }
            />
          ))}
          {requests.hasNextPage ? (
            <Button
              title="Show more requests"
              fullWidth
              variant="ghost"
              size="sm"
              loading={requests.isFetchingNextPage}
              onPress={() => void requests.fetchNextPage()}
            />
          ) : null}
        </View>
      ) : null}

      <Text
        variant="label"
        tone="muted"
        accessibilityRole="header"
        style={styles.membersTitle}
      >
        Members
      </Text>
    </View>
  );

  return (
    // automaticOffset measures where the screen starts below the header.
    <KeyboardAvoidingView
      style={styles.flex}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
      automaticOffset
    >
      {screenOptions}
      {menu.sheet}
      <FlashList
        data={isMember ? memberRows : []}
        keyExtractor={(m) => m.id}
        contentInsetAdjustmentBehavior="automatic"
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        ListHeaderComponent={header}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={colors.mutedForeground}
          />
        }
        renderItem={({ item }) => (
          <PersonRow
            person={item.user}
            trailing={
              item.role === "owner" ? (
                <View
                  style={[styles.ownerChip, { borderColor: colors.border }]}
                >
                  <Text variant="caption" tone="muted">
                    Owner
                  </Text>
                </View>
              ) : isOwner && item.user.id !== user?.id ? (
                <IconButton
                  icon={{ ios: "person.badge.minus", android: "person_remove" }}
                  accessibilityLabel={`Remove @${item.user.username}`}
                  color={colors.mutedForeground}
                  disabled={kick.isPending}
                  onPress={() => confirmKick(item)}
                />
              ) : null
            }
          />
        )}
        ItemSeparatorComponent={() => (
          <View style={styles.separator}>
            <Separator />
          </View>
        )}
        onEndReached={() => {
          if (members.hasNextPage && !members.isFetchingNextPage) {
            void members.fetchNextPage();
          }
        }}
        onEndReachedThreshold={0.5}
        ListEmptyComponent={
          !isMember ? (
            <Text variant="small" tone="muted" style={styles.note}>
              Only members can see who's in this group.
            </Text>
          ) : members.isPending ? (
            <ActivityIndicator
              color={colors.mutedForeground}
              style={styles.note}
            />
          ) : members.isError ? (
            <ErrorState
              message="Couldn't load the members."
              onRetry={() => void members.refetch()}
            />
          ) : null
        }
        ListFooterComponent={
          members.isFetchingNextPage ? (
            <ActivityIndicator
              color={colors.mutedForeground}
              style={styles.note}
            />
          ) : (
            <View style={styles.bottom} />
          )
        }
      />
    </KeyboardAvoidingView>
  );
}

function PersonRow({
  person,
  trailing,
  inset = true,
}: {
  person: GroupMemberItem["user"];
  trailing?: ReactNode;
  /** False inside the already padded list header. */
  inset?: boolean;
}) {
  const name = person.displayName ?? person.username;
  return (
    <View style={[styles.person, !inset && styles.noInset]}>
      <Pressable
        accessibilityRole="link"
        accessibilityLabel={`${name}, @${person.username}`}
        onPress={() => openProfile(person.username)}
        style={({ pressed }) => [
          styles.personMain,
          pressed && { opacity: 0.6 },
        ]}
      >
        <Avatar uri={person.imageUrl} name={name} size={40} />
        <View style={styles.flex}>
          <Text variant="label" numberOfLines={1}>
            {name}
          </Text>
          <Text variant="caption" tone="muted" numberOfLines={1}>
            @{person.username}
          </Text>
        </View>
      </Pressable>
      {trailing}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  header: { paddingHorizontal: space.lg, paddingTop: space.md, gap: space.lg },
  hero: { flexDirection: "row", alignItems: "center", gap: space.lg },
  heroText: { flex: 1, gap: 2 },
  nameLine: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: space.sm,
  },
  shrink: { flexShrink: 1, fontFamily: fonts.bold },
  buttons: { flexDirection: "row", alignItems: "center", gap: space.sm },
  card: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.xl,
    padding: space.lg,
    gap: space.md,
  },
  block: { gap: space.sm },
  inviteRow: { flexDirection: "row", alignItems: "flex-start", gap: space.sm },
  actions: { flexDirection: "row", alignItems: "center" },
  membersTitle: { marginTop: space.sm, marginBottom: space.xs },
  person: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.sm,
    paddingVertical: space.sm,
    paddingHorizontal: space.lg,
  },
  personMain: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: space.md,
  },
  ownerChip: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.sm,
    paddingHorizontal: 6,
    paddingVertical: 1,
  },
  noInset: { paddingHorizontal: 0 },
  separator: { paddingLeft: space.lg + 40 + space.md },
  note: { padding: space.lg, textAlign: "center" },
  bottom: { height: space.xxl },
});
