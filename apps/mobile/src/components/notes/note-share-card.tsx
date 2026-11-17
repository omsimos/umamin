import type { FeedAuthorWithBadge, NoteItem } from "@umamin/contracts/types";
import { StyleSheet, View } from "react-native";
import { AuthorRow } from "@/components/author-row";
import { ShareCardFrame } from "@/components/share-image";
import { Icon, Text } from "@/components/ui";
import { PUBLIC_SITE_URL } from "@/lib/config";
import { useTheme } from "@/theme/theme";
import { fonts, space } from "@/theme/tokens";
import { RichText } from "./rich-text";

/**
 * The image a note shares as: its author and text. The song is left out, as
 * on the website, where the player can't be captured. Only build it once the
 * note is uncovered for the viewer.
 */
export function NoteShareCard({
  note,
  author,
}: {
  note: NoteItem;
  // null for an anonymous note, which then carries no link back to anyone.
  author: FeedAuthorWithBadge | null;
}) {
  const { colors } = useTheme();
  return (
    <ShareCardFrame
      link={author ? `${PUBLIC_SITE_URL}/to/${author.username}` : null}
    >
      {author ? (
        <AuthorRow author={author} createdAt={note.updatedAt} disabled />
      ) : (
        <View style={styles.anonRow}>
          <View style={[styles.anonAvatar, { backgroundColor: colors.muted }]}>
            <Icon
              name={{ ios: "theatermasks.fill", android: "domino_mask" }}
              size={18}
              color={colors.mutedForeground}
            />
          </View>
          <Text variant="label" tone="muted">
            anonymous
          </Text>
        </View>
      )}
      <RichText
        content={note.content}
        style={styles.noteText}
        plainLinks={note.moderation === "scam"}
      />
    </ShareCardFrame>
  );
}

const styles = StyleSheet.create({
  anonRow: { flexDirection: "row", alignItems: "center", gap: space.sm },
  anonAvatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
  },
  // The note card's text style.
  noteText: { fontFamily: fonts.medium, fontSize: 18, lineHeight: 25 },
});
