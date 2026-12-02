import { useMutation, useQueryClient } from "@tanstack/react-query";
import { type MusicAttachment, parseMusicUrl } from "@umamin/contracts/music";
import { router, Stack } from "expo-router";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { FormScreen } from "@/components/auth/form-screen";
import { ProfileSongCard } from "@/components/profile/profile-song";
import { patchMe, patchProfile } from "@/components/profile/queries";
import {
  Button,
  ErrorState,
  LoadingState,
  Text,
  TextField,
  useToast,
} from "@/components/ui";
import { actionError, callAction } from "@/lib/api";
import { haptics } from "@/lib/haptics";
import { useMe } from "@/providers/auth";
import { space } from "@/theme/tokens";

// The website's SongAttachDialog wording.
const INVALID_LINK = "That doesn't look like a supported song link.";

export default function ProfileSongScreen() {
  const { user, isLoading, refetch } = useMe();
  const queryClient = useQueryClient();
  const toast = useToast();
  const [url, setUrl] = useState("");
  const [error, setError] = useState<string | null>(null);

  const update = useMutation({
    mutationFn: async (musicUrl: string | null) => {
      const res = await callAction<{
        success: true;
        music: MusicAttachment | null;
      }>("updateProfileMusicAction", musicUrl ? { musicUrl } : {});
      const err = actionError(res);
      if (err) throw new Error(err);
      return (res as { music: MusicAttachment | null }).music;
    },
    onSuccess: (music, musicUrl) => {
      patchMe(queryClient, () => ({ music }));
      if (user) patchProfile(queryClient, user.username, () => ({ music }));
      haptics.success();
      toast.show(
        musicUrl ? "Profile song updated." : "Profile song removed.",
        "success",
      );
      router.back();
    },
    onError: (err) => {
      haptics.error();
      setError(err.message || "Couldn't update your song.");
    },
  });

  if (isLoading && !user) return <LoadingState />;
  if (!user) return <ErrorState onRetry={() => void refetch()} />;

  const submit = () => {
    const trimmed = url.trim();
    if (!trimmed || !parseMusicUrl(trimmed)) {
      setError(INVALID_LINK);
      haptics.error();
      return;
    }
    setError(null);
    update.mutate(trimmed);
  };

  return (
    <>
      <Stack.Screen options={{ title: "Profile song" }} />
      <FormScreen>
        <Text variant="small" tone="muted">
          Pin a song from Spotify, Apple Music, SoundCloud or YouTube Music to
          your profile.
        </Text>

        {user.music ? (
          <View style={styles.current}>
            <Text variant="label" tone="muted">
              Pinned now
            </Text>
            <ProfileSongCard music={user.music} />
          </View>
        ) : null}

        <TextField
          label={user.music ? "New song link" : "Song link"}
          placeholder="https://open.spotify.com/track/..."
          value={url}
          onChangeText={(v) => {
            setUrl(v);
            if (error) setError(null);
          }}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          returnKeyType="done"
          onSubmitEditing={submit}
          maxLength={2048}
          error={error ?? undefined}
          editable={!update.isPending}
        />

        <Button
          title={user.music ? "Change song" : "Pin song"}
          loading={update.isPending && update.variables !== null}
          disabled={update.isPending || !url.trim()}
          onPress={submit}
          fullWidth
        />
        {user.music ? (
          <Button
            title="Remove song"
            variant="ghost"
            loading={update.isPending && update.variables === null}
            disabled={update.isPending}
            onPress={() => update.mutate(null)}
            fullWidth
          />
        ) : null}
      </FormScreen>
    </>
  );
}

const styles = StyleSheet.create({
  current: { gap: space.sm },
});
