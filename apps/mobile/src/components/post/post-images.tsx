import type { PostImageDisplay } from "@umamin/contracts/types";
import { Image } from "expo-image";
import { router } from "expo-router";
import { Pressable, StyleSheet, View } from "react-native";
import { postImageUri, singleImageRatio } from "@/lib/post-images";
import { useTheme } from "@/theme/theme";
import { radius } from "@/theme/tokens";

/**
 * A post's images: one at its own (clamped) shape, two side by side, three as
 * a tall tile and two stacked, four in a grid, like the website's feed. A tap
 * opens the full-screen viewer unless `interactive` is off (inside a quote
 * card, which opens the quoted post instead).
 */
export function PostImages({
  images,
  interactive = true,
}: {
  images: PostImageDisplay[];
  interactive?: boolean;
}) {
  const { colors } = useTheme();
  const shown = images.slice(0, 4);
  const count = shown.length;
  if (count === 0) return null;

  const open = (image: PostImageDisplay) =>
    router.push({
      pathname: "/image",
      params: {
        uri: postImageUri(image),
        width: String(image.width),
        height: String(image.height),
      },
    });

  const tile = (image: PostImageDisplay, i: number, style?: object) => {
    const img = (
      <Image
        source={{ uri: postImageUri(image) }}
        style={StyleSheet.absoluteFill}
        contentFit="cover"
        // Fade in on the first download only, not on every scroll back.
        transition={{ duration: 150, skipOnCacheHit: "all" }}
        recyclingKey={image.key}
        accessibilityIgnoresInvertColors
      />
    );
    const tileStyle = [styles.tile, { backgroundColor: colors.muted }, style];
    if (!interactive) {
      return (
        <View key={image.key || i} style={tileStyle}>
          {img}
        </View>
      );
    }
    return (
      <Pressable
        key={image.key || i}
        accessibilityRole="imagebutton"
        accessibilityLabel={`View image ${i + 1} of ${count}`}
        onPress={() => open(image)}
        style={tileStyle}
      >
        {img}
      </Pressable>
    );
  };

  const frame = [styles.frame, { borderColor: colors.border }];

  if (count === 1) {
    const image = shown[0];
    return (
      <View
        style={[
          frame,
          { aspectRatio: singleImageRatio(image.width, image.height) },
        ]}
      >
        {tile(image, 0, styles.fill)}
      </View>
    );
  }

  if (count === 2) {
    return (
      <View style={[frame, styles.row, { aspectRatio: 7 / 4 }]}>
        {shown.map((image, i) => tile(image, i, styles.fill))}
      </View>
    );
  }

  return (
    <View style={[frame, styles.row, { aspectRatio: 3 / 2 }]}>
      <View style={[styles.fill, styles.column]}>
        {tile(shown[0], 0, styles.fill)}
        {count === 4 ? tile(shown[2], 2, styles.fill) : null}
      </View>
      <View style={[styles.fill, styles.column]}>
        {tile(shown[1], 1, styles.fill)}
        {tile(shown[count === 4 ? 3 : 2], count === 4 ? 3 : 2, styles.fill)}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  frame: {
    width: "100%",
    overflow: "hidden",
    borderRadius: radius.xl,
    borderWidth: StyleSheet.hairlineWidth,
  },
  row: { flexDirection: "row", gap: 2 },
  column: { gap: 2 },
  fill: { flex: 1 },
  tile: { overflow: "hidden" },
});
