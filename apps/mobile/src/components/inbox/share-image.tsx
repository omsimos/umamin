import { StyleSheet, View } from "react-native";
import { ShareCardFrame } from "@/components/share-image";
import { Text } from "@/components/ui";
import { PUBLIC_SITE_URL } from "@/lib/config";
import { useTheme } from "@/theme/theme";
import { radius, space } from "@/theme/tokens";

export { OffscreenShareCard, useShareImage } from "@/components/share-image";

/** The image a received message shares as: the question, the message, the link. */
export function MessageShareCard({
  question,
  content,
  username,
}: {
  question: string;
  content: string;
  username?: string;
}) {
  const { colors } = useTheme();
  return (
    <ShareCardFrame
      link={username ? `${PUBLIC_SITE_URL}/to/${username}` : null}
    >
      <Text variant="heading" style={styles.center}>
        {question}
      </Text>
      <View style={[styles.body, { backgroundColor: colors.muted }]}>
        <Text variant="body">{content}</Text>
      </View>
    </ShareCardFrame>
  );
}

const styles = StyleSheet.create({
  center: { textAlign: "center" },
  body: { padding: space.lg, borderRadius: radius.lg },
});
