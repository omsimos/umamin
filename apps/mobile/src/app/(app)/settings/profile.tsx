import { useMutation, useQueryClient } from "@tanstack/react-query";
import { hasPlusFeatures } from "@umamin/contracts/plus";
import {
  type CurrentUserData,
  generalSettingsSchema,
} from "@umamin/contracts/types";
import { Image } from "expo-image";
import { router, Stack, usePreventRemove } from "expo-router";
import { useHeaderHeight } from "expo-router/react-navigation";
import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import { useActionMenu } from "@/components/post/action-menu";
import { patchMe } from "@/components/profile/queries";
import { useProfileMedia } from "@/components/profile/use-profile-media";
import { ListRow, ListSection } from "@/components/settings/list";
import {
  Avatar,
  Button,
  ErrorState,
  Icon,
  LoadingState,
  TextField,
  useToast,
} from "@/components/ui";
import { actionError, callAction } from "@/lib/api";
import { haptics } from "@/lib/haptics";
import { fieldErrors } from "@/lib/native-auth";
import {
  collapseSpaces,
  type GeneralSettings,
  settingsChanged,
} from "@/lib/profile";
import { qk } from "@/lib/query-keys";
import { useMe } from "@/providers/auth";
import { useTheme } from "@/theme/theme";
import { radius, space } from "@/theme/tokens";

export default function EditProfileScreen() {
  const { user, isLoading, refetch } = useMe();
  if (isLoading && !user) return <LoadingState />;
  if (!user) return <ErrorState onRetry={() => void refetch()} />;
  // Keyed so the form starts over from the saved values after a save that
  // changed the username.
  return <EditProfileForm key={user.id} user={user} />;
}

function EditProfileForm({ user }: { user: CurrentUserData }) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const { colors } = useTheme();
  const media = useProfileMedia(user.username);
  const headerHeight = useHeaderHeight();
  const menu = useActionMenu();
  const [done, setDone] = useState(false);
  const [values, setValues] = useState<GeneralSettings>({
    displayName: user.displayName ?? "",
    username: user.username,
    question: user.question,
    bio: user.bio ?? "",
  });
  const [errors, setErrors] = useState<
    Partial<Record<keyof GeneralSettings, string>>
  >({});
  // The website only lets accounts with a linked sign-in method rename
  // themselves.
  const canRename = user.accounts.length > 0;

  const set = (field: keyof GeneralSettings, value: string) => {
    setValues((prev) => ({ ...prev, [field]: collapseSpaces(value) }));
    if (errors[field]) setErrors((prev) => ({ ...prev, [field]: undefined }));
  };

  const save = useMutation({
    mutationFn: async (next: GeneralSettings) => {
      const res = await callAction<{
        success: true;
        user: Partial<GeneralSettings>;
      }>("generalSettingsAction", next);
      const error = actionError(res);
      if (error) throw new Error(error);
      return { ...next, ...(res as { user: Partial<GeneralSettings> }).user };
    },
    onSuccess: (saved) => {
      const oldName = user.username;
      patchMe(queryClient, () => ({
        displayName: saved.displayName || null,
        username: saved.username,
        question: saved.question,
        bio: saved.bio,
      }));
      queryClient.removeQueries({ queryKey: qk.profile(oldName) });
      if (saved.username && saved.username !== oldName) {
        queryClient.removeQueries({ queryKey: qk.profile(saved.username) });
      }
      haptics.success();
      toast.show("Profile updated.", "success");
      setDone(true);
    },
    onError: (err) => {
      haptics.error();
      toast.show(err.message || "Couldn't update your profile.", "error");
    },
  });

  const submit = () => {
    const parsed = generalSettingsSchema.safeParse({
      ...values,
      username: values.username.toLowerCase(),
    });
    if (!parsed.success) {
      setErrors(fieldErrors<keyof GeneralSettings>(parsed.error.issues));
      haptics.error();
      return;
    }
    setErrors({});
    if (!settingsChanged(parsed.data, user)) {
      toast.show("No changes to save.");
      return;
    }
    save.mutate(parsed.data);
  };

  // Ask before the back button or a swipe throws unsaved edits away.
  const dirty = settingsChanged(values, user);
  usePreventRemove(dirty && !done, ({ repeat }) => {
    if (save.isPending) return;
    Alert.alert(
      "Discard changes?",
      "Your edits to your profile won't be saved.",
      [
        { text: "Keep editing", style: "cancel" },
        { text: "Discard", style: "destructive", onPress: repeat },
      ],
    );
  });

  // Leave from an effect, after the guard above has seen `done`.
  useEffect(() => {
    if (done) router.back();
  }, [done]);

  const photoMenu = () =>
    menu.show({
      title: "Profile photo",
      actions: [
        {
          label: user.imageUrl ? "Choose a new photo" : "Choose a photo",
          icon: { ios: "photo", android: "image" },
          onPress: () => void media.change("avatar"),
        },
        ...(user.imageUrl
          ? [
              {
                label: "Remove photo",
                icon: { ios: "trash", android: "delete" },
                destructive: true,
                onPress: () => media.remove("avatar"),
              } as const,
            ]
          : []),
      ],
    });

  const bannerMenu = () =>
    menu.show({
      title: "Banner",
      actions: [
        {
          label: user.bannerImageUrl ? "Choose a new banner" : "Add a banner",
          icon: { ios: "photo", android: "image" },
          onPress: () => void media.change("banner"),
        },
        ...(user.bannerImageUrl
          ? [
              {
                label: "Remove banner",
                icon: { ios: "trash", android: "delete" },
                destructive: true,
                onPress: () => media.remove("banner"),
              } as const,
            ]
          : []),
      ],
    });

  return (
    <>
      <Stack.Screen
        options={{
          title: "Edit profile",
          headerRight: () => (
            <Button
              title="Save"
              size="sm"
              variant="ghost"
              loading={save.isPending}
              onPress={submit}
            />
          ),
        }}
      />
      {media.cropModal}
      {menu.sheet}
      <KeyboardAvoidingView
        style={styles.flex}
        // Android draws edge to edge, so the window no longer resizes for the
        // keyboard and the bio field ended up under it.
        behavior="padding"
        keyboardVerticalOffset={Platform.OS === "android" ? headerHeight : 0}
      >
        <ScrollView
          contentInsetAdjustmentBehavior="automatic"
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          contentContainerStyle={styles.content}
        >
          <View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={
                user.bannerImageUrl ? "Change banner" : "Add a banner"
              }
              onPress={bannerMenu}
              disabled={!!media.busy}
              style={[styles.banner, { backgroundColor: colors.muted }]}
            >
              {user.bannerImageUrl ? (
                <Image
                  source={{ uri: user.bannerImageUrl }}
                  style={StyleSheet.absoluteFill}
                  contentFit="cover"
                />
              ) : null}
              <View
                style={[
                  styles.mediaBadge,
                  { backgroundColor: `${colors.background}cc` },
                ]}
              >
                {media.busy === "banner" ? (
                  <ActivityIndicator color={colors.foreground} />
                ) : (
                  <Icon
                    name={{ ios: "camera.fill", android: "photo_camera" }}
                    size={18}
                  />
                )}
              </View>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Change profile photo"
              onPress={photoMenu}
              disabled={!!media.busy}
              style={[styles.avatar, { backgroundColor: colors.background }]}
            >
              <Avatar
                uri={user.imageUrl}
                name={user.displayName || user.username}
                size={84}
                ring={hasPlusFeatures(user)}
              />
              {media.busy === "avatar" ? (
                <View
                  style={[
                    styles.avatarBusy,
                    { backgroundColor: `${colors.background}b3` },
                  ]}
                >
                  <ActivityIndicator color={colors.foreground} />
                </View>
              ) : null}
            </Pressable>
          </View>

          <View style={styles.fields}>
            <TextField
              label="Display name"
              placeholder="Umamin"
              value={values.displayName}
              onChangeText={(v) => set("displayName", v)}
              maxLength={20}
              showCounter
              error={errors.displayName}
              editable={!save.isPending}
            />
            <TextField
              label="Username"
              placeholder="umamin"
              value={values.username}
              onChangeText={(v) => set("username", v.toLowerCase())}
              autoCapitalize="none"
              autoCorrect={false}
              maxLength={20}
              showCounter
              error={errors.username}
              editable={canRename && !save.isPending}
              hint={
                canRename
                  ? "Your old username becomes free for anyone to take."
                  : // Sign in with Apple only exists on iOS.
                    `Connect a ${Platform.OS === "ios" ? "Google or Apple" : "Google"} account in Account settings to change your username.`
              }
            />
            <TextField
              label="Custom message"
              placeholder="Send me an anonymous message!"
              value={values.question}
              onChangeText={(v) => set("question", v)}
              multiline
              maxLength={150}
              showCounter
              error={errors.question}
              hint="Shown above the message box on your link."
              editable={!save.isPending}
            />
            <TextField
              label="Bio"
              placeholder="Tell us a little bit about yourself"
              value={values.bio}
              onChangeText={(v) => set("bio", v)}
              multiline
              maxLength={150}
              showCounter
              error={errors.bio}
              editable={!save.isPending}
            />
          </View>

          <ListSection title="Profile song">
            <ListRow
              label={user.music ? "Change song" : "Pin a song"}
              value={user.music?.title ?? undefined}
              icon={{ ios: "music.note", android: "music_note" }}
              onPress={() => router.push("/settings/song")}
            />
          </ListSection>
        </ScrollView>
      </KeyboardAvoidingView>
    </>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: { paddingVertical: space.lg, gap: space.xl },
  banner: {
    marginHorizontal: space.lg,
    aspectRatio: 3,
    borderRadius: radius.xl,
    overflow: "hidden",
    alignItems: "flex-end",
    justifyContent: "flex-start",
  },
  mediaBadge: {
    margin: space.sm,
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
  },
  avatar: {
    marginTop: -42,
    marginLeft: space.lg + space.md,
    alignSelf: "flex-start",
    padding: 4,
    borderRadius: 50,
  },
  avatarBusy: {
    ...StyleSheet.absoluteFill,
    margin: 4,
    borderRadius: 42,
    alignItems: "center",
    justifyContent: "center",
  },
  fields: { paddingHorizontal: space.lg, gap: space.lg },
});
