import { router, Stack } from "expo-router";
import * as Sharing from "expo-sharing";
import {
  type ComponentRef,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
} from "react-native";
import { captureRef } from "react-native-view-shot";
import { copyLink } from "@/components/profile/share";
import {
  CARD_H,
  CARD_W,
  ProfileShareCard,
} from "@/components/profile/share-card";
import {
  Button,
  ErrorState,
  LoadingState,
  Text,
  useToast,
} from "@/components/ui";
import { sendLinkUrl } from "@/lib/profile";
import { useMe } from "@/providers/auth";
import { radius, space } from "@/theme/tokens";

// Don't hold the Share button forever on a remote image that never answers.
const IMAGE_WAIT_MS = 4000;

export default function ShareCardScreen() {
  const { user, isLoading, error, refetch } = useMe();
  const toast = useToast();
  const { width, height } = useWindowDimensions();
  const cardRef = useRef<ComponentRef<typeof View>>(null);
  const [sharing, setSharing] = useState(false);

  const images = user
    ? Number(!!user.imageUrl) + Number(!!user.bannerImageUrl)
    : 0;
  const [settled, setSettled] = useState(0);
  const [timedOut, setTimedOut] = useState(false);
  const ready = settled >= images || timedOut;

  useEffect(() => {
    const t = setTimeout(() => setTimedOut(true), IMAGE_WAIT_MS);
    return () => clearTimeout(t);
  }, []);

  const onImageSettled = useCallback(() => setSettled((n) => n + 1), []);

  const cardWidth = Math.min(width - space.xl * 2, (height * 0.58 * 9) / 16);

  const share = async () => {
    if (!cardRef.current || sharing) return;
    setSharing(true);
    try {
      const uri = await captureRef(cardRef, {
        format: "png",
        width: CARD_W,
        height: CARD_H,
        result: "tmpfile",
      });
      await Sharing.shareAsync(uri, {
        mimeType: "image/png",
        UTI: "public.png",
        dialogTitle: "Share your card",
      });
    } catch {
      toast.show("Couldn't make the image. Try again.", "error");
    } finally {
      setSharing(false);
    }
  };

  return (
    <>
      <Stack.Screen
        options={{
          title: "Your profile card",
          headerRight: () => (
            <Button
              title="Done"
              variant="ghost"
              size="sm"
              onPress={() => router.back()}
            />
          ),
        }}
      />
      {isLoading ? (
        <LoadingState />
      ) : error || !user ? (
        <ErrorState onRetry={() => void refetch()} />
      ) : (
        <ScrollView
          contentContainerStyle={styles.content}
          contentInsetAdjustmentBehavior="automatic"
        >
          <Text variant="small" tone="muted" style={styles.center}>
            Post it to your story, then copy your link and add it with a link
            sticker.
          </Text>
          <View style={styles.cardShadow}>
            <ProfileShareCard
              ref={cardRef}
              user={user}
              width={cardWidth}
              onImageSettled={onImageSettled}
            />
          </View>
          <View style={styles.buttons}>
            <Button
              title="Share"
              icon={{ ios: "square.and.arrow.up", android: "share" }}
              loading={sharing || !ready}
              onPress={() => void share()}
              style={styles.flex}
            />
            <Button
              title="Copy link"
              variant="outline"
              icon={{ ios: "link", android: "link" }}
              onPress={() =>
                void copyLink(
                  sendLinkUrl(user.username),
                  toast,
                  "Link copied. Add it with a link sticker.",
                )
              }
              style={styles.flex}
            />
          </View>
        </ScrollView>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  content: {
    padding: space.xl,
    gap: space.lg,
    alignItems: "center",
  },
  center: { textAlign: "center" },
  cardShadow: { borderRadius: radius.xl, overflow: "hidden" },
  buttons: { flexDirection: "row", gap: space.md, alignSelf: "stretch" },
  flex: { flex: 1 },
});
