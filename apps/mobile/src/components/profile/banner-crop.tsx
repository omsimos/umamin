import { BANNER_ASPECT } from "@umamin/contracts/post-images";
import { Image } from "expo-image";
import { useMemo, useRef, useState } from "react";
import {
  Modal,
  PanResponder,
  StyleSheet,
  useWindowDimensions,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Button, Text } from "@/components/ui";
import { type CropRect, cropToAspect } from "@/lib/image-plan";
import type { PickedImage } from "@/lib/profile-media";
import { useTheme } from "@/theme/theme";
import { radius, space } from "@/theme/tokens";

/**
 * Frames a banner on iOS, where the photo picker can only crop squares. The
 * photo fills a 3:1 frame and dragging slides it along its long axis, the
 * same choice the website's crop dialog gives.
 */
export function BannerCropModal({
  image,
  onCancel,
  onConfirm,
}: {
  image: PickedImage | null;
  onCancel: () => void;
  onConfirm: (crop: CropRect) => void;
}) {
  return (
    <Modal
      visible={!!image}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onCancel}
    >
      {image ? (
        <CropBody image={image} onCancel={onCancel} onConfirm={onConfirm} />
      ) : null}
    </Modal>
  );
}

function CropBody({
  image,
  onCancel,
  onConfirm,
}: {
  image: PickedImage;
  onCancel: () => void;
  onConfirm: (crop: CropRect) => void;
}) {
  const { colors } = useTheme();
  const { width: windowW } = useWindowDimensions();
  const frameW = windowW - space.lg * 2;
  const frameH = frameW / BANNER_ASPECT;

  const scale = Math.max(frameW / image.width, frameH / image.height);
  const shownW = image.width * scale;
  const shownH = image.height * scale;
  const horizontal = image.width / image.height > BANNER_ASPECT;
  const overflow = horizontal ? shownW - frameW : shownH - frameH;

  const [position, setPosition] = useState(0.5);
  const start = useRef(0.5);
  const current = useRef(0.5);
  current.current = position;

  const responder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => overflow > 0,
        onMoveShouldSetPanResponder: () => overflow > 0,
        onPanResponderGrant: () => {
          start.current = current.current;
        },
        onPanResponderMove: (_e, g) => {
          const delta = (horizontal ? g.dx : g.dy) / overflow;
          setPosition(Math.min(1, Math.max(0, start.current - delta)));
        },
      }),
    [horizontal, overflow],
  );

  const offset = -position * overflow;

  return (
    <SafeAreaView style={[styles.fill, { backgroundColor: colors.background }]}>
      <View style={styles.header}>
        <Button title="Cancel" variant="ghost" size="sm" onPress={onCancel} />
        <Text variant="heading">Crop banner</Text>
        <Button
          title="Use"
          size="sm"
          onPress={() =>
            onConfirm(
              cropToAspect(image.width, image.height, BANNER_ASPECT, position),
            )
          }
        />
      </View>

      <View style={styles.body}>
        <View
          {...responder.panHandlers}
          accessible
          accessibilityRole="adjustable"
          accessibilityLabel="Banner position"
          accessibilityValue={{
            min: 0,
            max: 100,
            now: Math.round(position * 100),
          }}
          accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
          onAccessibilityAction={(e) => {
            const step = e.nativeEvent.actionName === "increment" ? 0.1 : -0.1;
            setPosition((p) => Math.min(1, Math.max(0, p + step)));
          }}
          style={[
            styles.frame,
            {
              width: frameW,
              height: frameH,
              borderColor: colors.primary,
              backgroundColor: colors.muted,
            },
          ]}
        >
          <Image
            source={{ uri: image.uri }}
            style={{
              position: "absolute",
              width: shownW,
              height: shownH,
              left: horizontal ? offset : (frameW - shownW) / 2,
              top: horizontal ? (frameH - shownH) / 2 : offset,
            }}
            contentFit="fill"
          />
        </View>
        <Text variant="small" tone="muted" style={styles.hint}>
          {overflow > 0
            ? "Drag to choose which part of the photo shows."
            : "This photo already fits the banner."}
        </Text>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
  },
  body: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: space.lg,
  },
  frame: {
    overflow: "hidden",
    borderRadius: radius.xl,
    borderWidth: 2,
  },
  hint: { textAlign: "center", paddingHorizontal: space.xl },
});
