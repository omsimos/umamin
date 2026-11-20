import { useEffect } from "react";
import { StyleSheet, View, type ViewStyle } from "react-native";
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from "react-native-reanimated";
import { useTheme } from "@/theme/theme";
import { radius, space } from "@/theme/tokens";

/** The shape of the content a list is waiting for. */
export type SkeletonShape = "post" | "row" | "card";

const COUNT: Record<SkeletonShape, number> = { post: 4, row: 8, card: 4 };

function Block({ style }: { style: ViewStyle }) {
  const { colors } = useTheme();
  return (
    <View
      style={[
        { backgroundColor: colors.muted, borderRadius: radius.sm },
        style,
      ]}
    />
  );
}

function Lines({ widths }: { widths: `${number}%`[] }) {
  return (
    <View style={styles.lines}>
      {/* Widths are distinct within each placeholder. */}
      {widths.map((width) => (
        <Block key={width} style={{ width, height: 12 }} />
      ))}
    </View>
  );
}

function PostSkeleton() {
  return (
    <View style={styles.post}>
      <View style={styles.author}>
        <Block style={styles.avatar} />
        <Lines widths={["40%", "25%"]} />
      </View>
      <Lines widths={["95%", "88%", "60%"]} />
    </View>
  );
}

function RowSkeleton() {
  return (
    <View style={styles.row}>
      <Block style={styles.avatar} />
      <Lines widths={["70%", "35%"]} />
    </View>
  );
}

function CardSkeleton() {
  const { colors } = useTheme();
  return (
    <View
      style={[
        styles.card,
        { borderColor: colors.border, backgroundColor: colors.card },
      ]}
    >
      <Lines widths={["30%", "90%", "75%"]} />
    </View>
  );
}

/**
 * Placeholder rows in the shape of what's loading, instead of a lone
 * spinner. One slow pulse drives them all; it holds still when the system
 * asks for reduced motion.
 */
export function Skeleton({ shape }: { shape: SkeletonShape }) {
  const reduceMotion = useReducedMotion();
  const opacity = useSharedValue(1);

  useEffect(() => {
    if (reduceMotion) return;
    opacity.set(
      withRepeat(
        withTiming(0.45, { duration: 900, easing: Easing.inOut(Easing.ease) }),
        -1,
        true,
      ),
    );
    return () => cancelAnimation(opacity);
  }, [opacity, reduceMotion]);

  const pulse = useAnimatedStyle(() => ({ opacity: opacity.get() }));
  const Item =
    shape === "post"
      ? PostSkeleton
      : shape === "row"
        ? RowSkeleton
        : CardSkeleton;

  return (
    <Animated.View
      accessible
      accessibilityLabel="Loading"
      accessibilityRole="progressbar"
      style={[shape === "card" ? styles.cards : null, pulse]}
    >
      {Array.from({ length: COUNT[shape] }, (_, i) => (
        <Item key={i} />
      ))}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  lines: { flex: 1, gap: space.sm },
  avatar: { width: 40, height: 40, borderRadius: radius.full },
  author: { flexDirection: "row", alignItems: "center", gap: space.md },
  post: { padding: space.lg, gap: space.md },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.md,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
  },
  cards: { gap: space.md },
  card: {
    padding: space.lg,
    borderRadius: radius.xl,
    borderCurve: "continuous",
    borderWidth: StyleSheet.hairlineWidth,
  },
});
