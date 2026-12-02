import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  MAX_BLOCKED_WORD_LENGTH,
  MAX_BLOCKED_WORDS,
} from "@umamin/contracts/blocked-words";
import { Stack } from "expo-router";
import { useState } from "react";
import { Platform, StyleSheet, View } from "react-native";
import { KeyboardAvoidingView } from "react-native-keyboard-controller";
import { patchMe } from "@/components/profile/queries";
import { ListRow, ListScreen, ListSection } from "@/components/settings/list";
import {
  Button,
  ErrorState,
  IconButton,
  LoadingState,
  Text,
  TextField,
  useToast,
} from "@/components/ui";
import { actionError, callAction } from "@/lib/api";
import { haptics } from "@/lib/haptics";
import { useMe } from "@/providers/auth";
import { useTheme } from "@/theme/theme";
import { space } from "@/theme/tokens";

export default function BlockedWordsScreen() {
  const { user, isLoading, refetch } = useMe();
  const queryClient = useQueryClient();
  const toast = useToast();
  const { colors } = useTheme();
  const [draft, setDraft] = useState("");

  const update = useMutation({
    mutationFn: async (words: string[]) => {
      const res = await callAction<{ success: true; blockedWords: string[] }>(
        "updateBlockedWordsAction",
        { words },
      );
      const error = actionError(res);
      if (error || !("blockedWords" in res)) {
        throw new Error(error ?? "Couldn't update blocked words.");
      }
      return res.blockedWords;
    },
    onSuccess: (blockedWords) => {
      // The server trims and dedupes, so its list is the one to show.
      patchMe(queryClient, () => ({ blockedWords }));
    },
    onError: (err) => {
      haptics.error();
      toast.show(err.message, "error");
    },
  });

  if (isLoading && !user) return <LoadingState />;
  if (!user) return <ErrorState onRetry={() => void refetch()} />;

  const words = user.blockedWords ?? [];

  const add = () => {
    const word = draft.trim();
    if (!word) return;
    if (words.some((w) => w.toLowerCase() === word.toLowerCase())) {
      toast.show("Already in your list.", "error");
      return;
    }
    if (words.length >= MAX_BLOCKED_WORDS) {
      toast.show(`You can block up to ${MAX_BLOCKED_WORDS} words.`, "error");
      return;
    }
    update.mutate([...words, word], { onSuccess: () => setDraft("") });
  };

  return (
    <>
      <Stack.Screen options={{ title: "Blocked words" }} />
      {/* automaticOffset measures where the screen starts below the header,
          which React Native's KeyboardAvoidingView leaves to a fixed offset. */}
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        automaticOffset
      >
        <ListScreen>
          <View style={styles.form}>
            <Text variant="small" tone="muted">
              Messages with these words or phrases are discarded. Senders aren't
              told.
            </Text>
            <View style={styles.addRow}>
              <View style={styles.flex}>
                <TextField
                  accessibilityLabel="Word or phrase to block"
                  placeholder="Add a word or phrase"
                  value={draft}
                  onChangeText={setDraft}
                  maxLength={MAX_BLOCKED_WORD_LENGTH}
                  autoCapitalize="none"
                  autoCorrect={false}
                  returnKeyType="done"
                  onSubmitEditing={add}
                  editable={!update.isPending}
                />
              </View>
              <Button
                title="Add"
                variant="secondary"
                loading={update.isPending}
                disabled={!draft.trim()}
                onPress={add}
              />
            </View>
          </View>

          {words.length > 0 ? (
            <ListSection footer={`${words.length} of ${MAX_BLOCKED_WORDS}`}>
              {words.map((word) => (
                <ListRow
                  key={word}
                  label={word}
                  accessory={
                    <IconButton
                      icon={{ ios: "xmark.circle.fill", android: "cancel" }}
                      accessibilityLabel={`Remove ${word}`}
                      size={32}
                      color={colors.mutedForeground}
                      disabled={update.isPending}
                      onPress={() =>
                        update.mutate(words.filter((w) => w !== word))
                      }
                    />
                  }
                />
              ))}
            </ListSection>
          ) : (
            <Text variant="small" tone="muted" style={styles.empty}>
              No blocked words yet.
            </Text>
          )}
        </ListScreen>
      </KeyboardAvoidingView>
    </>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  form: { paddingHorizontal: space.lg, gap: space.md },
  addRow: { flexDirection: "row", alignItems: "flex-start", gap: space.sm },
  empty: { textAlign: "center" },
});
