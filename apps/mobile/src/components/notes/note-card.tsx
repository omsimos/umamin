import {
  type InfiniteData,
  useMutation,
  useQueryClient,
} from "@tanstack/react-query";
import type { NoteItem, NotesResponse } from "@umamin/contracts/types";
import { router } from "expo-router";
import { Alert, Pressable, StyleSheet, View } from "react-native";
import { AuthorRow } from "@/components/author-row";
import { ContentCover } from "@/components/content-cover";
import { type MenuAction, useActionMenu } from "@/components/post/action-menu";
import { useReport } from "@/components/report";
import {
  useIsHiddenByCover,
  useShareImageOnDemand,
} from "@/components/share-image";
import { Icon, IconButton, Text, useToast } from "@/components/ui";
import { actionError, callAction } from "@/lib/api";
import { haptics } from "@/lib/haptics";
import { patchNote } from "@/lib/list-cache";
import { qk } from "@/lib/query-keys";
import { shortTimeAgo } from "@/lib/time";
import { useMe } from "@/providers/auth";
import { useTheme } from "@/theme/theme";
import { fonts, radius, space, streakColors } from "@/theme/tokens";
import { NoteShareCard } from "./note-share-card";
import { RichText } from "./rich-text";
import { SongCard } from "./song-card";

// The website's reaction flame is orange-500, the same orange as the week
// streak tier.
export const FLAME = streakColors.week;

type ReactionResult = {
  success?: boolean;
  alreadyReacted?: boolean;
  alreadyRemoved?: boolean;
  count?: number;
};

function findNote(data: InfiniteData<NotesResponse> | undefined, id: string) {
  for (const page of data?.pages ?? []) {
    const hit = page.data.find((n) => n.id === id);
    if (hit) return hit;
  }
  return undefined;
}

// Per note id rather than per component: FlashList hands a card to another
// note while a request may still be running.
const inflight = new Set<string>();
const confirmed = new Map<string, { on: boolean; count: number }>();

/**
 * Optimistic reaction toggle. Taps flip the cached note at once; one request
 * per note runs at a time and the loop catches up to the last tap, so quick
 * double taps settle on what the person sees.
 */
function useReaction(note: NoteItem) {
  const queryClient = useQueryClient();
  const toast = useToast();

  return () => {
    const id = note.id;
    const write = (on: boolean, count: number) =>
      queryClient.setQueryData<InfiniteData<NotesResponse>>(qk.notes, (c) =>
        patchNote(c, id, (n) => ({
          ...n,
          isReacted: on,
          reactionCount: Math.max(0, count),
        })),
      );

    const pump = async () => {
      if (inflight.has(id)) return;
      inflight.add(id);
      try {
        for (;;) {
          const current = findNote(
            queryClient.getQueryData<InfiniteData<NotesResponse>>(qk.notes),
            id,
          );
          const settled = confirmed.get(id);
          if (!current || !settled) break;
          const want = current.isReacted === true;
          if (want === settled.on) break;
          const res = await callAction<ReactionResult>(
            want ? "addNoteReactionAction" : "removeNoteReactionAction",
            { noteId: id },
          );
          const error = actionError(res);
          if (error) {
            write(settled.on, settled.count);
            toast.show(error, "error");
            break;
          }
          const noop = "alreadyReacted" in res || "alreadyRemoved" in res;
          if (noop && typeof res.count === "number") {
            // The edge was already in that state: the server's count wins.
            confirmed.set(id, { on: want, count: res.count });
            write(want, res.count);
          } else {
            confirmed.set(id, { on: want, count: current.reactionCount ?? 0 });
          }
        }
      } finally {
        inflight.delete(id);
      }
    };

    // A just-composed note has a placeholder id until the server swap lands.
    if (id.startsWith("optimistic-")) return;
    if (!inflight.has(id)) {
      confirmed.set(id, {
        on: note.isReacted === true,
        count: note.reactionCount ?? 0,
      });
    }
    const next = !(note.isReacted === true);
    if (next) haptics.light();
    write(next, (note.reactionCount ?? 0) + (next ? 1 : -1));
    void pump();
  };
}

function useNoteSafety(note: NoteItem) {
  const queryClient = useQueryClient();
  const toast = useToast();

  // Callbacks read the target from the mutation's input, not the props: the
  // card may show a different note by the time the request returns.
  type Target = { noteId: string; userId: string; username: string };

  const refreshAfter = (t: Target) => {
    void queryClient.invalidateQueries({ queryKey: qk.notes });
    void queryClient.invalidateQueries({ queryKey: ["feed"] });
    void queryClient.invalidateQueries({
      queryKey: qk.profileViewer(t.username),
    });
  };

  const mute = useMutation({
    mutationFn: async (t: Target) => {
      const error = actionError(
        await callAction("muteUserAction", { userId: t.userId }),
      );
      if (error) throw new Error(error);
    },
    onSuccess: (_res, t) => {
      refreshAfter(t);
      void queryClient.invalidateQueries({ queryKey: qk.muted });
      toast.show(`Muted @${t.username}. They won't be notified.`, "success");
    },
    onError: (err) => toast.show(err.message || "Couldn't mute user.", "error"),
  });

  const block = useMutation({
    mutationFn: async (t: Target) => {
      const error = actionError(
        await callAction("blockUserAction", { userId: t.userId }),
      );
      if (error) throw new Error(error);
    },
    onSuccess: (_res, t) => {
      // Drop their note now; the refetch confirms it.
      queryClient.setQueryData<InfiniteData<NotesResponse>>(qk.notes, (c) =>
        patchNote(c, t.noteId, () => null),
      );
      refreshAfter(t);
      void queryClient.invalidateQueries({ queryKey: qk.blocked });
      toast.show("User blocked.", "success");
    },
    onError: (err) =>
      toast.show(err.message || "Couldn't block user.", "error"),
  });

  const target = (): Target | null =>
    note.user
      ? {
          noteId: note.id,
          userId: note.user.id,
          username: note.user.username,
        }
      : null;

  const confirmBlock = () => {
    const t = target();
    if (!t) return;
    Alert.alert(
      `Block @${t.username}?`,
      "You won't see their posts, notes, or comments, and you won't receive each other's messages. You can unblock them anytime from Settings.",
      [
        { text: "Cancel", style: "cancel" },
        { text: "Block", style: "destructive", onPress: () => block.mutate(t) },
      ],
    );
  };

  return {
    mute: () => {
      const t = target();
      if (t) mute.mutate(t);
    },
    confirmBlock,
  };
}

export function NoteCard({
  note,
  ownNoteId,
}: {
  note: NoteItem;
  // The viewer's own note id, the only way to recognise an anonymous one.
  ownNoteId?: string | null;
}) {
  const { colors } = useTheme();
  const { user: me } = useMe();
  const toggleReaction = useReaction(note);
  const { mute, confirmBlock } = useNoteSafety(note);
  const shareImage = useShareImageOnDemand();
  const isHiddenByCover = useIsHiddenByCover();
  const actionMenu = useActionMenu();
  const report = useReport(actionMenu.show);

  const author = note.user;
  const anonymous = note.isAnonymous || !author;
  const isOwn = (!!me && author?.id === me.id) || note.id === ownNoteId;
  const reacted = note.isReacted === true;
  const count = note.reactionCount ?? 0;
  const canReply =
    !anonymous && !isOwn && !author?.quietMode && !!note.content.trim();

  const replyAnonymously = () => {
    if (!author) return;
    router.push({
      pathname: "/to/[username]",
      params: { username: author.username, question: note.content },
    });
  };

  const openMenu = () => {
    const actions: MenuAction[] = [];
    if (canReply) {
      actions.push({
        label: "Reply anonymously",
        icon: { ios: "arrowshape.turn.up.left", android: "reply" },
        onPress: replyAnonymously,
      });
    }
    // Checked as the menu opens, so a note revealed a moment ago qualifies.
    const shareable =
      !!note.content.trim() &&
      !shareImage.busy &&
      !isHiddenByCover({
        label: note.moderation,
        revealKey: `note:${note.id}`,
        isOwn,
      });
    if (shareable) {
      actions.push({
        label: "Share as image",
        icon: { ios: "photo", android: "image" },
        onPress: () =>
          void shareImage.share(
            <NoteShareCard note={note} author={anonymous ? null : author} />,
            "Share note",
          ),
      });
    }
    actions.push({
      label: "Report",
      icon: { ios: "flag", android: "flag" },
      onPress: () => report({ kind: "note", id: note.id }),
    });
    if (!anonymous && author) {
      actions.push({
        label: `Mute @${author.username}`,
        icon: { ios: "speaker.slash", android: "volume_off" },
        onPress: mute,
      });
      actions.push({
        label: `Block @${author.username}`,
        icon: { ios: "nosign", android: "block" },
        destructive: true,
        onPress: confirmBlock,
      });
    }
    // The same sheet the post menu uses; an Android alert holds only three
    // buttons and pushed the rest behind a "More" step.
    actionMenu.show({ actions });
  };

  // Like the website's card header: a reply button when they take messages,
  // a muted icon when they turned on quiet mode, then the menu.
  const menu = isOwn ? null : (
    <View style={styles.trailing}>
      {canReply ? (
        <IconButton
          icon={{ ios: "bubble.left", android: "chat_bubble" }}
          accessibilityLabel={`Reply anonymously to @${author?.username}`}
          size={32}
          color={colors.mutedForeground}
          onPress={replyAnonymously}
        />
      ) : !anonymous && author?.quietMode ? (
        <View
          accessible
          accessibilityLabel={`@${author.username} isn't taking messages`}
          style={styles.quiet}
        >
          <Icon
            name={{ ios: "moon.fill", android: "bedtime" }}
            size={18}
            color={colors.mutedForeground}
          />
        </View>
      ) : null}
      <IconButton
        icon={{ ios: "ellipsis", android: "more_horiz" }}
        accessibilityLabel="Note options"
        size={32}
        color={colors.mutedForeground}
        onPress={openMenu}
      />
    </View>
  );

  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: colors.card,
          borderColor: colors.border,
          borderStyle: anonymous ? "dashed" : "solid",
        },
      ]}
    >
      {anonymous ? (
        <View style={styles.anonRow}>
          <View style={[styles.anonAvatar, { backgroundColor: colors.muted }]}>
            <Icon
              name={{ ios: "theatermasks.fill", android: "domino_mask" }}
              size={18}
              color={colors.mutedForeground}
            />
          </View>
          <View style={styles.flex}>
            <Text variant="label" tone="muted">
              anonymous
            </Text>
            <Text variant="caption" tone="muted" numberOfLines={1}>
              {shortTimeAgo(note.updatedAt)}
            </Text>
          </View>
          {menu}
        </View>
      ) : (
        <AuthorRow author={author} createdAt={note.updatedAt} trailing={menu} />
      )}

      <ContentCover
        label={note.moderation}
        revealKey={`note:${note.id}`}
        isOwn={isOwn}
        noun="note"
        target={{ kind: "note", id: note.id }}
      >
        <View style={styles.body}>
          {note.content ? (
            <RichText
              content={note.content}
              style={styles.noteText}
              plainLinks={note.moderation === "scam"}
            />
          ) : null}
          {note.music ? <SongCard music={note.music} /> : null}
        </View>
      </ContentCover>

      <Pressable
        accessibilityRole="button"
        accessibilityState={{ selected: reacted }}
        accessibilityLabel={`${reacted ? "Remove reaction" : "React to this note"}. ${count} ${count === 1 ? "reaction" : "reactions"}.`}
        hitSlop={8}
        onPress={toggleReaction}
        style={styles.reaction}
      >
        <Icon
          name={{
            ios: reacted ? "flame.fill" : "flame",
            android: "local_fire_department",
          }}
          size={20}
          color={reacted ? FLAME : colors.mutedForeground}
        />
        <Text
          variant="small"
          style={{
            color: reacted ? FLAME : colors.mutedForeground,
            fontVariant: ["tabular-nums"],
          }}
        >
          {count}
        </Text>
      </Pressable>
      {shareImage.host}
      {actionMenu.sheet}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: space.md,
    padding: space.lg,
    borderRadius: radius.xl,
    borderWidth: 1,
  },
  flex: { flex: 1 },
  trailing: { flexDirection: "row", alignItems: "center", gap: space.xs },
  quiet: {
    width: 32,
    height: 32,
    alignItems: "center",
    justifyContent: "center",
  },
  anonRow: { flexDirection: "row", alignItems: "center", gap: space.sm },
  anonAvatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
  },
  body: { gap: space.md },
  // The website sets notes larger than posts, in its display face; the app
  // loads Archivo only at 800, so notes use Geist medium instead.
  noteText: { fontFamily: fonts.medium, fontSize: 18, lineHeight: 25 },
  reaction: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.xs,
    alignSelf: "flex-start",
    minHeight: 32,
  },
});
