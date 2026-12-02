import { Image } from "expo-image";
import { router, useLocalSearchParams } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { StyleSheet, useWindowDimensions, View } from "react-native";
import {
  GestureDetector,
  useExclusiveGestures,
  usePanGesture,
  usePinchGesture,
  useSimultaneousGestures,
  useTapGesture,
} from "react-native-gesture-handler";
import Animated, {
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { scheduleOnRN } from "react-native-worklets";
import { IconButton } from "@/components/ui";

const MAX_SCALE = 4;
const DISMISS_DISTANCE = 120;
const DISMISS_VELOCITY = 900;
const SPRING = { damping: 20, stiffness: 220 };
// The swipe-down springs take the finger's velocity, so a dropped swipe
// snaps back from the speed it had and a flick leaves as fast as it was
// thrown. The dismiss never springs back past the edge.
const SNAP_BACK = { duration: 400, dampingRatio: 0.8 };
const DISMISS = { duration: 300, dampingRatio: 1, overshootClamping: true };

function close() {
  if (router.canGoBack()) router.back();
}

/**
 * Full-screen image viewer: pinch or double-tap to zoom, drag to look around
 * while zoomed, swipe down to close. Opened with `?uri=` (plus the image's
 * `width` and `height` so it lays out before it loads).
 */
export default function ImageViewer() {
  const params = useLocalSearchParams<{
    uri: string;
    width?: string;
    height?: string;
  }>();
  const insets = useSafeAreaInsets();
  const screen = useWindowDimensions();
  const ratio =
    Number(params.width) > 0 && Number(params.height) > 0
      ? Number(params.width) / Number(params.height)
      : 1;
  const fitted =
    screen.width / ratio <= screen.height
      ? { width: screen.width, height: screen.width / ratio }
      : { width: screen.height * ratio, height: screen.height };

  const scale = useSharedValue(1);
  const savedScale = useSharedValue(1);
  const x = useSharedValue(0);
  const y = useSharedValue(0);
  const savedX = useSharedValue(0);
  const savedY = useSharedValue(0);
  // Vertical drag while not zoomed, which fades the backdrop and dismisses.
  const drag = useSharedValue(0);

  const reset = () => {
    "worklet";
    scale.set(withSpring(1, SPRING));
    savedScale.set(1);
    x.set(withSpring(0, SPRING));
    y.set(withSpring(0, SPRING));
    savedX.set(0);
    savedY.set(0);
  };

  const pinch = usePinchGesture({
    onUpdate: (e) => {
      "worklet";
      scale.set(
        Math.min(MAX_SCALE * 1.2, Math.max(0.8, savedScale.get() * e.scale)),
      );
    },
    onDeactivate: () => {
      "worklet";
      if (scale.get() <= 1) {
        reset();
        return;
      }
      const clamped = Math.min(MAX_SCALE, scale.get());
      scale.set(withSpring(clamped, SPRING));
      savedScale.set(clamped);
    },
  });

  const pan = usePanGesture({
    // Two fingers belong to the pinch; one finger pans or dismisses.
    maxPointers: 1,
    onUpdate: (e) => {
      "worklet";
      if (savedScale.get() > 1) {
        x.set(savedX.get() + e.translationX);
        y.set(savedY.get() + e.translationY);
      } else {
        drag.set(Math.max(0, e.translationY));
      }
    },
    onDeactivate: (e) => {
      "worklet";
      if (savedScale.get() > 1) {
        // Keep at least part of the image on screen.
        const maxX = (fitted.width * savedScale.get() - fitted.width) / 2;
        const maxY = Math.max(
          0,
          (fitted.height * savedScale.get() - screen.height) / 2,
        );
        const nextX = Math.min(maxX, Math.max(-maxX, x.get()));
        const nextY = Math.min(maxY, Math.max(-maxY, y.get()));
        x.set(withSpring(nextX, SPRING));
        y.set(withSpring(nextY, SPRING));
        savedX.set(nextX);
        savedY.set(nextY);
        return;
      }
      if (drag.get() > DISMISS_DISTANCE || e.velocityY > DISMISS_VELOCITY) {
        // A long slow drag can end moving up a little; don't let that dip
        // the image before it leaves.
        const velocity = Math.max(0, e.velocityY);
        // Close once the image is off screen. Closing at release froze it
        // mid-flight under the screen's fade, so the flick's speed never
        // showed. A touch that catches it first cancels the close.
        drag.set(
          withSpring(screen.height, { ...DISMISS, velocity }, (finished) => {
            "worklet";
            if (finished) scheduleOnRN(close);
          }),
        );
        return;
      }
      drag.set(withSpring(0, { ...SNAP_BACK, velocity: e.velocityY }));
    },
  });

  const doubleTap = useTapGesture({
    numberOfTaps: 2,
    // A moving finger isn't a tap. Without a limit, a quick flick down
    // counted as the first tap, and the exclusive pan below never ran.
    maxDistance: 20,
    onActivate: () => {
      "worklet";
      if (savedScale.get() > 1) {
        reset();
      } else {
        scale.set(withSpring(2.5, SPRING));
        savedScale.set(2.5);
      }
    },
  });

  const gesture = useExclusiveGestures(
    doubleTap,
    useSimultaneousGestures(pinch, pan),
  );

  const imageStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: x.get() },
      { translateY: y.get() + drag.get() },
      {
        scale:
          scale.get() *
          interpolate(drag.get(), [0, screen.height], [1, 0.7], "clamp"),
      },
    ],
  }));

  const backdropStyle = useAnimatedStyle(() => ({
    opacity: interpolate(drag.get(), [0, screen.height / 2], [1, 0], "clamp"),
  }));

  return (
    <View style={styles.root}>
      <StatusBar style="light" />
      <Animated.View
        style={[StyleSheet.absoluteFill, styles.backdrop, backdropStyle]}
      />
      <GestureDetector gesture={gesture}>
        <View style={styles.stage} accessible accessibilityRole="image">
          <Animated.View style={[fitted, imageStyle]}>
            <Image
              source={{ uri: params.uri }}
              style={StyleSheet.absoluteFill}
              contentFit="contain"
              // Opened from a post, the image is already cached: show it at
              // once instead of fading in.
              transition={{ duration: 150, skipOnCacheHit: "all" }}
              accessibilityIgnoresInvertColors
            />
          </Animated.View>
        </View>
      </GestureDetector>
      <Animated.View
        style={[styles.close, { top: insets.top + 8 }, backdropStyle]}
      >
        <IconButton
          icon={{ ios: "xmark", android: "close" }}
          accessibilityLabel="Close image"
          color="#ffffff"
          onPress={close}
          style={styles.closeButton}
        />
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  // The viewer stays black in both themes, like the system photo viewer.
  backdrop: { backgroundColor: "#000000" },
  stage: { flex: 1, alignItems: "center", justifyContent: "center" },
  close: { position: "absolute", right: 12 },
  closeButton: { backgroundColor: "rgba(255,255,255,0.15)" },
});
