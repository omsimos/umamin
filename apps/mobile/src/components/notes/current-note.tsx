import {
  type InfiniteData,
  useMutation,
  useQueryClient,
} from "@tanstack/react-query";
import type { NoteItem, NotesResponse } from "@umamin/contracts/types";
import { router } from "expo-router";
import {
  ActionSheetIOS,
  Alert,
  Platform,
  Pressable,
  StyleSheet,
  View,
} from "react-native";
import { ContentCover } from "@/components/content-cover";
import { Icon, IconButton, Text, useToast } from "@/components/ui";
import { actionError, callAction } from "@/lib/api";
import { patchNote } from "@/lib/list-cache";
import { qk } from "@/lib/query-keys";
import { shortTimeAgo } from "@/lib/time";
import { useTheme } from "@/theme/theme";
import { fonts, radius, space } from "@/theme/tokens";
import { FLAME } from "./note-card";
import { RichText } from "./rich-text";
import { SongCard } from "./song-card";

/** The top of the Notes tab: your note with a way to clear it, or a prompt. */
export function CurrentNote({ note }: { note: NoteItem | null | undefined }) {
  const { colors } = useTheme();
  const toast = useToast();
  const queryClient = useQueryClient();

  const clear = useMutation({
    mutationFn: async () => {
      const error = actionError(await callAction("clearNoteAction", {}));
      if (error) throw new Error(error);
    },
    onSuccess: () => {
      queryClient.setQueryData(qk.currentNote, null);
      if (note) {
        queryClient.setQueryData<InfiniteData<NotesResponse>>(qk.notes, (c) =>
          patchNote(c, note.id, () => null),
        );
      }
      toast.show("Gone like it never happened.", "success");
    },
    onError: (err) =>
      toast.show(err.message || "Couldn't clear note.", "error"),
  });

  const compose = () => router.push("/compose-note");

  if (!note || (!note.content && !note.music)) {
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Write a note"
        onPress={compose}
        style={({ pressed }) => [
          styles.prompt,
          {
            backgroundColor: colors.card,
            borderColor: colors.border,
            opacity: pressed ? 0.8 : 1,
          },
        ]}
      >
        <Icon
          name={{ ios: "square.and.pencil", android: "edit_square" }}
          size={22}
          color={colors.primary}
        />
        <View style={styles.flex}>
          <Text variant="bodyMedium">Got a thought?</Text>
          <Text variant="small" tone="muted">
            Leave a note. Everyone sees it until you replace or clear it.
          </Text>
        </View>
      </Pressable>
    );
  }

  const confirmClear = () =>
    Alert.alert(
      "Clear your note?",
      "It disappears from the notes feed for everyone. This can't be undone.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Clear note",
          style: "destructive",
          onPress: () => clear.mutate(),
        },
      ],
    );

  const openMenu = () => {
    if (Platform.OS === "ios") {
      ActionSheetIOS.showActionSheetWithOptions(
        {
          options: ["Write a new note", "Clear note", "Cancel"],
          destructiveButtonIndex: 1,
          cancelButtonIndex: 2,
        },
        (index) => {
          if (index === 0) compose();
          if (index === 1) confirmClear();
        },
      );
      return;
    }
    Alert.alert(
      "Your note",
      undefined,
      [
        { text: "Write a new note", onPress: compose },
        { text: "Clear note", style: "destructive", onPress: confirmClear },
      ],
      { cancelable: true },
    );
  };

  const reactions = note.reactionCount ?? 0;

  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: colors.card,
          borderColor: colors.border,
          borderStyle: note.isAnonymous ? "dashed" : "solid",
          opacity: clear.isPending ? 0.5 : 1,
        },
      ]}
    >
      <View style={styles.header}>
        <View style={[styles.badge, { backgroundColor: colors.muted }]}>
          <Icon
            name={{
              ios: note.isAnonymous ? "theatermasks" : "person.fill",
              android: note.isAnonymous ? "domino_mask" : "person",
            }}
            size={12}
            color={colors.mutedForeground}
          />
          <Text variant="caption" tone="muted">
            Your {note.isAnonymous ? "anonymous" : "shared"} note
          </Text>
        </View>
        <Text variant="caption" tone="muted" style={styles.flexEnd}>
          {shortTimeAgo(note.updatedAt)}
        </Text>
        <IconButton
          icon={{ ios: "ellipsis", android: "more_horiz" }}
          accessibilityLabel="Your note options"
          size={32}
          color={colors.mutedForeground}
          disabled={clear.isPending}
          onPress={openMenu}
        />
      </View>

      <ContentCover
        label={note.moderation}
        revealKey={`note:${note.id}`}
        isOwn
        noun="note"
        target={{ kind: "note", id: note.id }}
      >
        <View style={styles.body}>
          {note.content ? (
            <RichText content={note.content} style={styles.noteText} />
          ) : null}
          {note.music ? <SongCard music={note.music} /> : null}
        </View>
      </ContentCover>

      {reactions > 0 ? (
        <View style={styles.reactions}>
          <Icon
            name={{ ios: "flame.fill", android: "whatshot" }}
            size={14}
            color={FLAME}
          />
          <Text variant="small" style={{ color: FLAME }}>
            {reactions === 1
              ? "1 stranger reacted to this"
              : `${reactions} strangers reacted to this`}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  flexEnd: { flex: 1, textAlign: "right" },
  prompt: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.md,
    padding: space.lg,
    borderRadius: radius.xl,
    borderWidth: StyleSheet.hairlineWidth,
  },
  card: {
    gap: space.md,
    padding: space.lg,
    borderRadius: radius.xl,
    borderWidth: 1,
  },
  header: { flexDirection: "row", alignItems: "center", gap: space.sm },
  badge: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.xs,
    paddingHorizontal: space.sm,
    paddingVertical: 3,
    borderRadius: radius.full,
  },
  body: { gap: space.md },
  noteText: { fontFamily: fonts.medium, fontSize: 18, lineHeight: 25 },
  reactions: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: space.xs,
  },
});
