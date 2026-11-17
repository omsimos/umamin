import { type Href, router } from "expo-router";
import { StyleSheet, View } from "react-native";
import { ListRow } from "@/components/settings/list";
import { Button, Icon, type IconName, Text, useToast } from "@/components/ui";
import { sendLinkUrl } from "@/lib/profile";
import { useTheme } from "@/theme/theme";
import { radius, space } from "@/theme/tokens";
import { copyLink, shareLink } from "./share";

/** Your anonymous link with Copy and Share, and the story card. */
export function YourLinkCard({ username }: { username: string }) {
  const { colors } = useTheme();
  const toast = useToast();
  const url = sendLinkUrl(username);
  const display = url.replace(/^https:\/\/(www\.)?/, "");

  return (
    <View
      style={[
        styles.card,
        { borderColor: colors.border, backgroundColor: colors.card },
      ]}
    >
      <View style={styles.linkLine}>
        <Icon
          name={{ ios: "link", android: "link" }}
          size={16}
          color={colors.primary}
        />
        <View style={styles.flex}>
          <Text variant="caption" tone="muted">
            Your anonymous link
          </Text>
          <Text variant="label" numberOfLines={1} selectable>
            {display}
          </Text>
        </View>
      </View>
      <View style={styles.buttons}>
        <Button
          title="Copy link"
          size="sm"
          variant="secondary"
          icon={{ ios: "doc.on.doc", android: "content_copy" }}
          onPress={() => void copyLink(url, toast)}
          style={styles.flex}
        />
        <Button
          title="Share"
          size="sm"
          variant="secondary"
          icon={{ ios: "square.and.arrow.up", android: "share" }}
          onPress={() => void shareLink(url)}
          style={styles.flex}
        />
      </View>
      <Button
        title="Share your card"
        size="sm"
        variant="outline"
        icon={{ ios: "person.text.rectangle", android: "badge" }}
        onPress={() => router.push("/profile/share-card")}
      />
    </View>
  );
}

const SHORTCUTS: { label: string; href: Href; icon: IconName }[] = [
  {
    label: "Groups",
    href: "/groups",
    icon: { ios: "person.3", android: "groups" },
  },
  {
    label: "Leaderboard",
    href: "/leaderboard",
    icon: { ios: "trophy", android: "trophy" },
  },
  {
    label: "Settings",
    href: "/settings",
    icon: { ios: "gearshape", android: "settings" },
  },
];

/** Groups, the leaderboard and settings have no tab of their own. */
export function ProfileShortcuts() {
  const { colors } = useTheme();
  return (
    <View
      style={[
        styles.shortcuts,
        { borderColor: colors.border, backgroundColor: colors.card },
      ]}
    >
      {SHORTCUTS.map((item, i) => (
        <View key={item.label}>
          {i > 0 ? (
            <View
              style={[styles.divider, { backgroundColor: colors.border }]}
            />
          ) : null}
          <ListRow
            label={item.label}
            icon={item.icon}
            onPress={() => router.push(item.href)}
          />
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: space.md,
    padding: space.md,
    borderRadius: radius.xl,
    borderWidth: StyleSheet.hairlineWidth,
  },
  linkLine: { flexDirection: "row", alignItems: "center", gap: space.md },
  buttons: { flexDirection: "row", gap: space.sm },
  flex: { flex: 1 },
  shortcuts: {
    borderRadius: radius.xl,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: "hidden",
  },
  divider: { height: StyleSheet.hairlineWidth, marginLeft: space.lg },
});
