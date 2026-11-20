import {
  type InfiniteData,
  useMutation,
  useQueryClient,
} from "@tanstack/react-query";
import { MUSIC_PROVIDER_LABEL, parseMusicUrl } from "@umamin/contracts/music";
import type { StreakUpdate } from "@umamin/contracts/streak";
import type { NoteItem, NotesResponse } from "@umamin/contracts/types";
import { router, usePreventRemove } from "expo-router";
import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useComposerTopInset } from "@/components/composer-presentation";
import { useKeyboardInset } from "@/components/post/use-keyboard-visible";
import {
  StreakComposerStatus,
  useStreakToast,
} from "@/components/streak-status";
import { Text, TextField, useToast } from "@/components/ui";
import { actionError, callAction } from "@/lib/api";
import { upsertNote } from "@/lib/list-cache";
import { qk } from "@/lib/query-keys";
import { useMe } from "@/providers/auth";
import { useTheme } from "@/theme/theme";
import { fonts, radius, space } from "@/theme/tokens";

// The website's composer prompts.
const PROMPTS = [
  "currently overthinking about…",
  "confess something harmless",
  "drop a hot take",
  "say it into the void",
  "what's living in your head rent-free?",
];

// The server's cap (api/actions/note.ts); the counter shows near it.
const MAX_LENGTH = 500;
const COUNTER_VISIBLE_AT = 400;

type CreateNoteResult = {
  success?: boolean;
  note?: NoteItem | null;
  streakUpdate?: StreakUpdate | null;
};

type Input = { content: string; isAnonymous: boolean; musicUrl?: string };

export default function ComposeNoteScreen() {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const keyboardInset = useKeyboardInset();
  const topInset = useComposerTopInset();
  const { user: me } = useMe();
  const toast = useToast();
  const streakToast = useStreakToast();
  const queryClient = useQueryClient();
  const [content, setContent] = useState("");
  const [isAnonymous, setIsAnonymous] = useState(false);
  const [songLink, setSongLink] = useState("");
  const [done, setDone] = useState(false);
  const mounted = useRef(true);
  // Set on every mount: Strict Mode and Fast Refresh run the cleanup and then
  // mount again, and a ref left false kept the sheet open after a save.
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const [placeholder] = useState(
    () => PROMPTS[Math.floor(Math.random() * PROMPTS.length)],
  );

  const song = songLink.trim() ? parseMusicUrl(songLink) : null;
  const songInvalid = !!songLink.trim() && !song;
  const canSubmit =
    !!me && !songInvalid && (content.trim().length > 0 || !!song);

  const save = useMutation({
    mutationFn: async (input: Input) => {
      const res = await callAction<CreateNoteResult>("createNoteAction", input);
      const error = actionError(res);
      if (error) throw new Error(error);
      return res as CreateNoteResult;
    },
    // The sheet stays open until the save lands, so a failure keeps the
    // draft. The server's copy of the note then goes straight into both
    // caches.
    onSuccess: (res) => {
      const update = res.streakUpdate ?? null;
      const author = me && update ? { ...me, ...update } : me;
      if (res.note) {
        const note = res.note;
        queryClient.setQueryData(qk.currentNote, note);
        queryClient.setQueryData<InfiniteData<NotesResponse>>(qk.notes, (c) =>
          upsertNote(c, {
            ...note,
            user: note.isAnonymous ? undefined : author,
          }),
        );
      } else {
        void queryClient.invalidateQueries({ queryKey: qk.notes });
      }
      // The sheet may already be swiped away while the save was in flight.
      if (mounted.current) setDone(true);
      // Anonymous notes return no streak update, so they never tick it.
      streakToast("Note's out there.", update);
    },
    onError: (err) => {
      toast.show(err.message || "Couldn't share note.", "error");
    },
  });

  // Ask before a swipe, the back button or Cancel throws a draft away.
  const dirty = content.trim().length > 0 || songLink.trim().length > 0;
  usePreventRemove(dirty && !done, ({ repeat }) => {
    if (save.isPending) return;
    Alert.alert("Discard this note?", "Your draft will be lost.", [
      { text: "Keep editing", style: "cancel" },
      { text: "Discard", style: "destructive", onPress: repeat },
    ]);
  });

  // Leave from an effect, after the guard above has seen `done`.
  useEffect(() => {
    if (done) router.back();
  }, [done]);

  const submit = () => {
    if (!canSubmit || save.isPending) return;
    save.mutate({
      content: content.trim(),
      isAnonymous,
      musicUrl: song ? songLink.trim() : undefined,
    });
  };

  return (
    // KeyboardAvoidingView measures from the top of the sheet, not the
    // screen, so it leaves the bottom of a form sheet under the keyboard.
    <View style={[styles.flex, { paddingBottom: keyboardInset }]}>
      <View
        style={[
          styles.bar,
          { borderBottomColor: colors.border, paddingTop: space.xl + topInset },
        ]}
      >
        <Pressable
          accessibilityRole="button"
          hitSlop={8}
          onPress={() => router.back()}
          style={styles.side}
        >
          <Text variant="body" tone="muted">
            Cancel
          </Text>
        </Pressable>
        <Text variant="heading">New note</Text>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ disabled: !canSubmit }}
          disabled={!canSubmit || save.isPending}
          hitSlop={8}
          onPress={submit}
          style={[styles.side, styles.sideEnd]}
        >
          {save.isPending ? (
            <ActivityIndicator color={colors.primary} />
          ) : (
            <Text variant="bodyMedium" tone={canSubmit ? "primary" : "muted"}>
              Share
            </Text>
          )}
        </Pressable>
      </View>

      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingBottom: insets.bottom + space.xl },
        ]}
        keyboardShouldPersistTaps="handled"
      >
        <StreakComposerStatus anonymousNote={isAnonymous} />

        <View>
          <TextInput
            value={content}
            onChangeText={setContent}
            placeholder={placeholder}
            placeholderTextColor={colors.mutedForeground}
            selectionColor={colors.primary}
            maxLength={MAX_LENGTH}
            multiline
            autoFocus
            editable={!save.isPending}
            accessibilityLabel="Your note"
            style={[styles.input, { color: colors.foreground }]}
          />
          {content.length >= COUNTER_VISIBLE_AT ? (
            <Text variant="caption" tone="muted" style={styles.right}>
              {MAX_LENGTH - content.length} left
            </Text>
          ) : null}
        </View>

        <View
          style={[
            styles.row,
            { backgroundColor: colors.card, borderColor: colors.border },
          ]}
        >
          <View style={styles.flex}>
            <Text variant="bodyMedium">Post anonymously</Text>
            <Text variant="small" tone="muted">
              {isAnonymous
                ? "Posting as nobody. Anonymous notes don't count toward your streak."
                : `Posting as @${me?.username ?? ""}`}
            </Text>
          </View>
          <Switch
            accessibilityLabel="Post anonymously"
            value={isAnonymous}
            onValueChange={setIsAnonymous}
            trackColor={{ true: colors.primary }}
            // Same as the settings switches: a muted off track all but
            // vanished on the card, and Android tints the thumb otherwise.
            thumbColor={
              Platform.OS === "android"
                ? isAnonymous
                  ? "#ffffff"
                  : colors.mutedForeground
                : undefined
            }
          />
        </View>

        <TextField
          label="Song"
          value={songLink}
          onChangeText={setSongLink}
          placeholder="Paste a song link"
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          inputMode="url"
          error={
            songInvalid
              ? "That doesn't look like a supported song link."
              : undefined
          }
          hint={
            song
              ? `${MUSIC_PROVIDER_LABEL[song.provider]} song attached.`
              : "From Spotify, Apple Music, SoundCloud or YouTube Music."
          }
        />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  right: { textAlign: "right" },
  bar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: space.lg,
    paddingTop: space.xl,
    paddingBottom: space.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  // Equal widths on both sides keep the title centred while the spinner
  // stands in for Share.
  side: { minWidth: 72 },
  sideEnd: { alignItems: "flex-end" },
  content: { padding: space.lg, gap: space.lg },
  input: {
    fontFamily: fonts.medium,
    fontSize: 18,
    lineHeight: 25,
    minHeight: 120,
    textAlignVertical: "top",
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.md,
    padding: space.md,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
  },
});
