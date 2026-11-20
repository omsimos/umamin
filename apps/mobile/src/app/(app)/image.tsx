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
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { scheduleOnRN } from "react-native-worklets";
import { IconButton } from "@/components/ui";

const MAX_SCALE = 4;
const DISMISS_DISTANCE = 120;
const DISMISS_VELOCITY = 900;
const SPRING = { damping: 20, stiffness: 220 };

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
    scale.value = withSpring(1, SPRING);
    savedScale.value = 1;
    x.value = withSpring(0, SPRING);
    y.value = withSpring(0, SPRING);
    savedX.value = 0;
    savedY.value = 0;
  };

  const pinch = usePinchGesture({
    onUpdate: (e) => {
      "worklet";
      scale.value = Math.min(
        MAX_SCALE * 1.2,
        Math.max(0.8, savedScale.value * e.scale),
      );
    },
    onDeactivate: () => {
      "worklet";
      if (scale.value <= 1) {
        reset();
        return;
      }
      const clamped = Math.min(MAX_SCALE, scale.value);
      scale.value = withSpring(clamped, SPRING);
      savedScale.value = clamped;
    },
  });

  const pan = usePanGesture({
    // Two fingers belong to the pinch; one finger pans or dismisses.
    maxPointers: 1,
    onUpdate: (e) => {
      "worklet";
      if (savedScale.value > 1) {
        x.value = savedX.value + e.translationX;
        y.value = savedY.value + e.translationY;
      } else {
        drag.value = Math.max(0, e.translationY);
      }
    },
    onDeactivate: (e) => {
      "worklet";
      if (savedScale.value > 1) {
        // Keep at least part of the image on screen.
        const maxX = (fitted.width * savedScale.value - fitted.width) / 2;
        const maxY = Math.max(
          0,
          (fitted.height * savedScale.value - screen.height) / 2,
        );
        const nextX = Math.min(maxX, Math.max(-maxX, x.value));
        const nextY = Math.min(maxY, Math.max(-maxY, y.value));
        x.value = withSpring(nextX, SPRING);
        y.value = withSpring(nextY, SPRING);
        savedX.value = nextX;
        savedY.value = nextY;
        return;
      }
      if (drag.value > DISMISS_DISTANCE || e.velocityY > DISMISS_VELOCITY) {
        drag.value = withTiming(screen.height, { duration: 180 });
        scheduleOnRN(close);
        return;
      }
      drag.value = withSpring(0, SPRING);
    },
  });

  const doubleTap = useTapGesture({
    numberOfTaps: 2,
    // A moving finger isn't a tap. Without a limit, a quick flick down
    // counted as the first tap, and the exclusive pan below never ran.
    maxDistance: 20,
    onActivate: () => {
      "worklet";
      if (savedScale.value > 1) {
        reset();
      } else {
        scale.value = withSpring(2.5, SPRING);
        savedScale.value = 2.5;
      }
    },
  });

  const gesture = useExclusiveGestures(
    doubleTap,
    useSimultaneousGestures(pinch, pan),
  );

  const imageStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: x.value },
      { translateY: y.value + drag.value },
      {
        scale:
          scale.value *
          interpolate(drag.value, [0, screen.height], [1, 0.7], "clamp"),
      },
    ],
  }));

  const backdropStyle = useAnimatedStyle(() => ({
    opacity: interpolate(drag.value, [0, screen.height / 2], [1, 0], "clamp"),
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
              transition={150}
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
