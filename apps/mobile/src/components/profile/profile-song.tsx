import {
  MUSIC_PROVIDER_LABEL,
  type MusicAttachment,
  musicSourceUrl,
} from "@umamin/contracts/music";
import { Image } from "expo-image";
import * as WebBrowser from "expo-web-browser";
import { Pressable, StyleSheet, View } from "react-native";
import { Icon, Text } from "@/components/ui";
import { useTheme } from "@/theme/theme";
import { radius, space } from "@/theme/tokens";

/**
 * A pinned song. The app doesn't embed players; tapping opens the song on its
 * platform in the in-app browser.
 */
export function ProfileSongCard({ music }: { music: MusicAttachment }) {
  const { colors } = useTheme();
  const provider = MUSIC_PROVIDER_LABEL[music.provider];
  const url = musicSourceUrl(music);
  const title = music.title?.trim() || `A song on ${provider}`;

  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={`${title}, on ${provider}. Opens the song.`}
      disabled={!url}
      onPress={() => {
        if (url) void WebBrowser.openBrowserAsync(url).catch(() => undefined);
      }}
      style={({ pressed }) => [
        styles.card,
        {
          borderColor: colors.border,
          backgroundColor: colors.card,
          opacity: pressed ? 0.7 : 1,
        },
      ]}
    >
      {music.thumbnail ? (
        <Image
          source={{ uri: music.thumbnail }}
          style={styles.art}
          contentFit="cover"
          accessibilityIgnoresInvertColors
        />
      ) : (
        <View style={[styles.art, { backgroundColor: colors.muted }]}>
          <Icon
            name={{ ios: "music.note", android: "music_note" }}
            size={20}
            color={colors.mutedForeground}
          />
        </View>
      )}
      <View style={styles.text}>
        <Text variant="label" numberOfLines={1}>
          {title}
        </Text>
        <Text variant="caption" tone="muted">
          {provider}
        </Text>
      </View>
      <Icon
        name={{ ios: "arrow.up.right", android: "open_in_new" }}
        size={16}
        color={colors.mutedForeground}
      />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.md,
    padding: space.sm,
    paddingRight: space.md,
    borderRadius: radius.xl,
    borderWidth: StyleSheet.hairlineWidth,
  },
  art: {
    width: 48,
    height: 48,
    borderRadius: radius.md,
    alignItems: "center",
    justifyContent: "center",
  },
  text: { flex: 1, gap: 2 },
});
