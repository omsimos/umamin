import * as Application from "expo-application";
import { router, Stack } from "expo-router";
import { useState } from "react";
import { Alert, StyleSheet, View } from "react-native";
import { ListRow, ListScreen, ListSection } from "@/components/settings/list";
import { Avatar, Text } from "@/components/ui";
import { useAppearancePref } from "@/lib/appearance";
import { APPEARANCE_OPTIONS, type AppearancePref } from "@/lib/appearance-pref";
import { openSitePage } from "@/lib/links";
import { useGoogleSignOutHook } from "@/lib/social-auth";
import { useAuth, useMe } from "@/providers/auth";
import { space } from "@/theme/tokens";

const APPEARANCE_LABEL = Object.fromEntries(
  APPEARANCE_OPTIONS.map((o) => [o.value, o.label]),
) as Record<AppearancePref, string>;

function appVersion() {
  const version = Application.nativeApplicationVersion;
  const build = Application.nativeBuildVersion;
  if (!version) return "Unknown";
  return build ? `${version} (${build})` : version;
}

export default function SettingsScreen() {
  const { user } = useMe();
  const { signOut } = useAuth();
  const appearance = useAppearancePref();
  const [signingOut, setSigningOut] = useState(false);
  useGoogleSignOutHook();

  const confirmSignOut = () => {
    Alert.alert("Sign out?", undefined, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Sign out",
        style: "destructive",
        onPress: async () => {
          setSigningOut(true);
          await signOut();
        },
      },
    ]);
  };

  return (
    <>
      <Stack.Screen options={{ title: "Settings" }} />
      <ListScreen>
        {user ? (
          <View style={styles.identity}>
            <Avatar
              uri={user.imageUrl}
              name={user.displayName || user.username}
              size={48}
            />
            <View style={styles.flex}>
              <Text variant="bodyMedium" numberOfLines={1}>
                {user.displayName || user.username}
              </Text>
              <Text variant="small" tone="muted" numberOfLines={1}>
                @{user.username}
              </Text>
            </View>
          </View>
        ) : null}

        <ListSection>
          <ListRow
            label="Edit profile"
            icon={{ ios: "person.crop.circle", android: "account_circle" }}
            onPress={() => router.push("/settings/profile")}
          />
          <ListRow
            label="Notifications"
            icon={{ ios: "bell", android: "notifications" }}
            onPress={() => router.push("/settings/notifications")}
          />
          <ListRow
            label="Privacy"
            icon={{ ios: "hand.raised", android: "front_hand" }}
            onPress={() => router.push("/settings/privacy")}
          />
          <ListRow
            label="Appearance"
            icon={{ ios: "circle.lefthalf.filled", android: "contrast" }}
            value={APPEARANCE_LABEL[appearance]}
            onPress={() => router.push("/settings/appearance")}
          />
          <ListRow
            label="Account"
            icon={{ ios: "key", android: "key" }}
            onPress={() => router.push("/settings/account")}
          />
        </ListSection>

        <ListSection title="About">
          <ListRow label="Version" value={appVersion()} />
          <ListRow
            label="Terms of service"
            accessory="external"
            onPress={() => openSitePage("/terms")}
          />
          <ListRow
            label="Privacy policy"
            accessory="external"
            onPress={() => openSitePage("/privacy")}
          />
          <ListRow
            label="Child safety"
            accessory="external"
            onPress={() => openSitePage("/child-safety")}
          />
        </ListSection>

        <ListSection>
          <ListRow
            label="Sign out"
            destructive
            accessory="none"
            loading={signingOut}
            onPress={confirmSignOut}
          />
        </ListSection>
      </ListScreen>
    </>
  );
}

const styles = StyleSheet.create({
  identity: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.md,
    paddingHorizontal: space.xl,
  },
  flex: { flex: 1 },
});
