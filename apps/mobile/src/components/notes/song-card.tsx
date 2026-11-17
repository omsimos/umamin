import {
  MUSIC_PROVIDER_LABEL,
  type MusicAttachment,
} from "@umamin/contracts/music";
import { Image } from "expo-image";
import * as WebBrowser from "expo-web-browser";
import { Pressable, StyleSheet, View } from "react-native";
import { Icon, Text } from "@/components/ui";
import { musicOpenUrl } from "@/lib/content-tokens";
import { useTheme } from "@/theme/theme";
import { radius, space } from "@/theme/tokens";

/**
 * A song attached to a note. The website embeds a player; the app shows the
 * cover and title and opens the track's page, where the person's music app
 * can take over.
 */
export function SongCard({ music }: { music: MusicAttachment }) {
  const { colors } = useTheme();
  const url = musicOpenUrl(music);
  if (!url) return null;
  const label = MUSIC_PROVIDER_LABEL[music.provider];
  const title = music.title || `A song on ${label}`;

  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={`${title}. Opens in ${label}.`}
      onPress={() => void WebBrowser.openBrowserAsync(url).catch(() => {})}
      style={({ pressed }) => [
        styles.card,
        {
          backgroundColor: colors.muted,
          borderColor: colors.border,
          opacity: pressed ? 0.8 : 1,
        },
      ]}
    >
      {music.thumbnail ? (
        <Image
          source={{ uri: music.thumbnail }}
          style={styles.art}
          contentFit="cover"
          transition={150}
          recyclingKey={music.thumbnail}
        />
      ) : (
        <View
          style={[
            styles.art,
            styles.fallback,
            { backgroundColor: colors.card },
          ]}
        >
          <Icon
            name={{ ios: "music.note", android: "music_note" }}
            size={22}
            color={colors.mutedForeground}
          />
        </View>
      )}
      <View style={styles.text}>
        <Text variant="label" numberOfLines={2}>
          {title}
        </Text>
        <Text variant="caption" tone="muted">
          {label}
        </Text>
      </View>
      <Icon
        name={{ ios: "play.circle.fill", android: "play_circle" }}
        size={28}
        color={colors.primary}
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
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
  },
  art: { width: 52, height: 52, borderRadius: radius.md },
  fallback: { alignItems: "center", justifyContent: "center" },
  text: { flex: 1, gap: 2 },
});
