import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { formatContent, formatUsername } from "@umamin/contracts/format";
import type {
  PublicUserWithBadge,
  UserProfileResponse,
} from "@umamin/contracts/types";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { useHeaderHeight } from "expo-router/react-navigation";
import { useState } from "react";
import {
  Alert,
  KeyboardAvoidingView,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Bubble } from "@/components/inbox/bubble";
import { SendButton } from "@/components/inbox/send-button";
import { useShareLink } from "@/components/inbox/use-share-link";
import { useKeyboardVisible } from "@/components/post/use-keyboard-visible";
import {
  Avatar,
  Button,
  EmptyState,
  ErrorState,
  Icon,
  IconButton,
  LoadingState,
  Text,
  useToast,
} from "@/components/ui";
import { isVerified, VerifiedBadge } from "@/components/verified-badge";
import { ApiError, actionError, callAction, getJson } from "@/lib/api";
import { haptics } from "@/lib/haptics";
import { qk } from "@/lib/query-keys";
import { useAuth, useMe } from "@/providers/auth";
import { ProfileThemeProvider, useTheme } from "@/theme/theme";
import { fonts, radius, space } from "@/theme/tokens";

const MAX_LENGTH = 2000;
const COUNTER_VISIBLE_AT = 1800;

/**
 * The anonymous send page, /to/<username>. Works signed in or out like the
 * website. A note reply opens it with the note as `question`.
 */
export default function SendMessageScreen() {
  const params = useLocalSearchParams<{
    username: string;
    question?: string;
  }>();
  const username = formatUsername(String(params.username ?? ""));
  const shareLink = useShareLink();
  const { colors } = useTheme();

  const profile = useQuery({
    queryKey: qk.profile(username),
    queryFn: ({ signal }) =>
      getJson<UserProfileResponse>(`/api/public/user/${username}`, signal),
    enabled: !!username,
  });

  const header = (
    <Stack.Screen
      options={{
        title: "",
        // Matches the signed-in stack, which draws no line under the header.
        headerShadowVisible: false,
        headerRight: () => (
          <IconButton
            icon={{ ios: "square.and.arrow.up", android: "share" }}
            accessibilityLabel={`Share @${username}'s link`}
            color={colors.foreground}
            onPress={() => shareLink(username)}
          />
        ),
      }}
    />
  );

  if (profile.isPending) {
    return (
      <>
        {header}
        <LoadingState />
      </>
    );
  }

  if (!profile.data) {
    const missing =
      (profile.error instanceof ApiError && profile.error.status === 404) ||
      (profile.isSuccess && !profile.data);
    return (
      <>
        <Stack.Screen options={{ title: "", headerShadowVisible: false }} />
        {missing ? (
          <EmptyState
            icon={{
              ios: "person.crop.circle.badge.questionmark",
              android: "person_off",
            }}
            title="User not found"
            body="This user doesn't exist on Umamin."
          />
        ) : (
          <ErrorState
            message="Couldn't load this profile."
            onRetry={() => void profile.refetch()}
          />
        )}
      </>
    );
  }

  return (
    <ProfileThemeProvider user={profile.data}>
      {header}
      <SendForm
        user={profile.data}
        noteQuestion={
          typeof params.question === "string" && params.question.trim()
            ? params.question
            : null
        }
      />
    </ProfileThemeProvider>
  );
}

function SendForm({
  user,
  noteQuestion,
}: {
  user: PublicUserWithBadge;
  noteQuestion: string | null;
}) {
  const { colors } = useTheme();
  const { status } = useAuth();
  const { user: me } = useMe();
  const toast = useToast();
  const queryClient = useQueryClient();
  const shareLink = useShareLink();
  const headerHeight = useHeaderHeight();
  const insets = useSafeAreaInsets();
  const keyboardUp = useKeyboardVisible();
  const [draft, setDraft] = useState("");
  const [sent, setSent] = useState<string | null>(null);
  const [showSignupPrompt, setShowSignupPrompt] = useState(false);

  const signedIn = status === "signedIn";
  const isSelf = !!me && me.id === user.id;
  const question = noteQuestion ?? user.question ?? "";
  const name = user.displayName || user.username;

  const send = useMutation({
    mutationFn: async (content: string) => {
      const error = actionError(
        await callAction("sendMessageAction", {
          receiverId: user.id,
          question,
          content,
        }),
      );
      if (error) throw new Error(error);
      return content;
    },
    onSuccess: (content) => {
      haptics.success();
      setSent(formatContent(content));
      setDraft("");
      toast.show("Message sent.", "success");
      if (signedIn) {
        void queryClient.invalidateQueries({ queryKey: qk.messages("sent") });
      } else {
        setShowSignupPrompt(true);
      }
    },
    onError: (err) => {
      haptics.error();
      toast.show(err.message || "Couldn't send message.", "error");
    },
  });

  const submit = () => {
    const content = draft.trim();
    if (!content || send.isPending) return;
    if (signedIn) {
      send.mutate(content);
      return;
    }
    // The action accepts anonymous senders, so the warning has to come first.
    Alert.alert(
      "You're not signed in",
      "Messages you send won't be saved in your inbox, and you won't see their reply. Send it anyway?",
      [
        { text: "Back", style: "cancel" },
        { text: "Sign in", onPress: () => router.push("/login") },
        { text: "Send", onPress: () => send.mutate(content) },
      ],
    );
  };

  return (
    <KeyboardAvoidingView
      style={styles.flex}
      behavior="padding"
      // Android draws edge to edge too, so the header sits above this view
      // on both platforms and the offset applies to both.
      keyboardVerticalOffset={headerHeight}
    >
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
      >
        <Pressable
          accessibilityRole={signedIn ? "link" : undefined}
          accessibilityLabel={`${name}${isVerified(user.username) ? ", verified" : ""}, @${user.username}`}
          disabled={!signedIn}
          onPress={() =>
            router.push({
              pathname: "/user/[username]",
              params: { username: user.username },
            })
          }
          style={styles.profile}
        >
          <Avatar uri={user.imageUrl} name={name} size={72} />
          <View style={styles.nameLine}>
            <Text variant="title" style={[styles.center, styles.shrink]}>
              {name}
            </Text>
            <VerifiedBadge username={user.username} size={20} />
          </View>
          <Text variant="small" tone="muted">
            @{user.username}
          </Text>
        </Pressable>

        <View
          style={[
            styles.thread,
            { backgroundColor: colors.card, borderColor: colors.border },
          ]}
        >
          {noteQuestion ? (
            <Text variant="caption" tone="muted">
              Replying to their note
            </Text>
          ) : null}
          <Bubble side="incoming">{question}</Bubble>
          {sent ? <Bubble side="outgoing">{sent}</Bubble> : null}
        </View>

        {sent ? (
          <Button
            title="Send another"
            variant="ghost"
            size="sm"
            onPress={() => {
              setSent(null);
              setShowSignupPrompt(false);
            }}
          />
        ) : null}

        {showSignupPrompt ? (
          <View
            style={[
              styles.prompt,
              { backgroundColor: colors.card, borderColor: colors.border },
            ]}
          >
            <Text variant="bodyMedium">Want anonymous messages too?</Text>
            <Text variant="small" tone="muted">
              Create a profile to get your own link, then share it on your
              story.
            </Text>
            <Button
              title="Get your link"
              size="sm"
              onPress={() => router.push("/register")}
            />
          </View>
        ) : null}

        <View style={styles.encryption}>
          <Icon
            name={{ ios: "lock.fill", android: "lock" }}
            size={12}
            color={colors.mutedForeground}
          />
          <Text variant="caption" tone="muted">
            Messages are encrypted with AES-256
          </Text>
        </View>
      </ScrollView>

      <View
        style={[
          styles.composerBar,
          {
            borderTopColor: colors.border,
            backgroundColor: colors.background,
            // The keyboard covers the home indicator area while it's up.
            paddingBottom: keyboardUp
              ? space.sm
              : Math.max(insets.bottom, space.sm),
          },
        ]}
      >
        {isSelf ? (
          <View style={styles.notice}>
            <Text variant="small" tone="muted" style={styles.center}>
              This is your link. Share it so people can send you anonymous
              messages.
            </Text>
            <Button
              title="Share your link"
              size="sm"
              icon={{ ios: "link", android: "link" }}
              onPress={() => shareLink(user.username, { own: true })}
            />
          </View>
        ) : user.quietMode ? (
          <View style={styles.notice}>
            <Icon
              name={{ ios: "moon.fill", android: "bedtime" }}
              size={16}
              color={colors.mutedForeground}
            />
            <Text variant="small" tone="muted" style={styles.center}>
              {name} turned on quiet mode and isn't taking messages right now.
            </Text>
          </View>
        ) : (
          <>
            <View style={styles.composer}>
              <TextInput
                value={draft}
                onChangeText={setDraft}
                maxLength={MAX_LENGTH}
                multiline
                editable={!send.isPending}
                placeholder="Type your anonymous message"
                accessibilityLabel="Anonymous message"
                placeholderTextColor={colors.mutedForeground}
                selectionColor={colors.primary}
                style={[
                  styles.input,
                  { color: colors.foreground, backgroundColor: colors.muted },
                ]}
              />
              <SendButton
                disabled={!draft.trim()}
                pending={send.isPending}
                onPress={submit}
              />
            </View>
            {draft.length >= COUNTER_VISIBLE_AT ? (
              <Text variant="caption" tone="muted" style={styles.right}>
                {MAX_LENGTH - draft.length} left
              </Text>
            ) : null}
          </>
        )}
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: { textAlign: "center" },
  right: { textAlign: "right" },
  content: { padding: space.lg, gap: space.lg },
  profile: { alignItems: "center", gap: space.xs },
  nameLine: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: space.xs,
  },
  shrink: { flexShrink: 1 },
  thread: {
    padding: space.lg,
    paddingTop: space.md,
    borderRadius: radius.xl,
    borderWidth: StyleSheet.hairlineWidth,
  },
  prompt: {
    gap: space.sm,
    padding: space.lg,
    borderRadius: radius.xl,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: "flex-start",
  },
  encryption: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: space.xs,
  },
  composerBar: {
    paddingHorizontal: space.md,
    paddingTop: space.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
    gap: 2,
  },
  composer: { flexDirection: "row", alignItems: "flex-end", gap: space.sm },
  input: {
    flex: 1,
    fontFamily: fonts.regular,
    fontSize: 16,
    minHeight: 40,
    maxHeight: 120,
    paddingHorizontal: space.md,
    paddingTop: 10,
    paddingBottom: 10,
    borderRadius: radius.xl + 6,
  },
  notice: { alignItems: "center", gap: space.sm, paddingVertical: space.sm },
});
