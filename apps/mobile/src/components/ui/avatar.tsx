import { Image } from "expo-image";
import { StyleSheet, View } from "react-native";
import { useTheme } from "@/theme/theme";
import { fonts } from "@/theme/tokens";
import { Text } from "./text";

export function Avatar({
  uri,
  name,
  size = 40,
  ring,
}: {
  uri?: string | null;
  // Display name or username, used for the initial when there's no photo and
  // for the accessibility label.
  name?: string | null;
  size?: number;
  // Draw a primary-colored ring, e.g. the Umamin+ avatar shine.
  ring?: boolean;
}) {
  const { colors } = useTheme();
  const initial =
    (name ?? "?").replace(/^@/, "").charAt(0).toUpperCase() || "?";
  const inner = ring ? size - 4 : size;

  return (
    <View
      accessibilityRole="image"
      accessibilityLabel={
        name ? `${name}'s profile picture` : "Profile picture"
      }
      style={[
        styles.outer,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          borderWidth: ring ? 2 : 0,
          borderColor: colors.primary,
        },
      ]}
    >
      {uri ? (
        <Image
          source={{ uri }}
          style={{ width: inner, height: inner, borderRadius: inner / 2 }}
          contentFit="cover"
          // The same few faces repeat down every list, so keep them decoded
          // in memory and don't fade one in again when it scrolls back.
          cachePolicy="memory-disk"
          transition={{ duration: 150, skipOnCacheHit: "all" }}
          recyclingKey={uri}
        />
      ) : (
        <View
          style={[
            styles.fallback,
            {
              width: inner,
              height: inner,
              borderRadius: inner / 2,
              backgroundColor: colors.muted,
            },
          ]}
        >
          <Text
            // The circle doesn't grow with the font scale, so the initial
            // can't either.
            maxFontSizeMultiplier={1}
            style={{
              fontFamily: fonts.semibold,
              fontSize: Math.round(inner * 0.42),
              lineHeight: Math.round(inner * 0.42 * 1.25),
              color: colors.mutedForeground,
            }}
          >
            {initial}
          </Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  outer: { alignItems: "center", justifyContent: "center", overflow: "hidden" },
  fallback: { alignItems: "center", justifyContent: "center" },
});
