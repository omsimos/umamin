import type { QuotedPostData } from "@umamin/contracts/types";
import { router } from "expo-router";
import { Pressable, StyleSheet, View } from "react-native";
import { ContentCover } from "@/components/content-cover";
import { Avatar, Icon, Text } from "@/components/ui";
import { shortTimeAgo } from "@/lib/time";
import { useMeUser } from "@/providers/auth";
import { useTheme } from "@/theme/theme";
import { radius, space } from "@/theme/tokens";
import { PostImages } from "./post-images";

/**
 * The compact card inside a quote post. It has no actions of its own: the
 * whole card opens the quoted post. `post` is null when the quoted post was
 * deleted or its author is blocked. `linked` is off in the composer preview.
 */
export function QuotedPostCard({
  post,
  linked = true,
}: {
  post: QuotedPostData | null;
  linked?: boolean;
}) {
  const { colors } = useTheme();
  const user = useMeUser();
  const frame = [styles.card, { borderColor: colors.border }];

  if (!post) {
    return (
      <View style={frame}>
        <Text variant="small" tone="muted">
          This post is unavailable.
        </Text>
      </View>
    );
  }

  const name = post.author.displayName || post.author.username;
  const body = (
    <>
      <View style={styles.header}>
        <Avatar uri={post.author.imageUrl} name={name} size={20} />
        <Text variant="label" numberOfLines={1} style={styles.shrink}>
          {name}
        </Text>
        <Text
          variant="caption"
          tone="muted"
          numberOfLines={1}
          style={styles.shrink}
        >
          @{post.author.username} · {shortTimeAgo(post.createdAt)}
        </Text>
      </View>
      <ContentCover
        label={post.moderation}
        revealKey={`post:${post.id}`}
        isOwn={!!user && user.id === post.author.id}
        target={{ kind: "post", id: post.id }}
      >
        <View style={styles.gap}>
          {post.content ? (
            <Text variant="small" numberOfLines={4}>
              {post.content}
            </Text>
          ) : null}
          {/* Embeds stop at one level: a quoted poll is only a marker. */}
          {post.pollEndsAt ? (
            <View style={styles.pollMarker}>
              <Icon
                name={{ ios: "chart.bar", android: "bar_chart" }}
                size={16}
                color={colors.mutedForeground}
              />
              <Text variant="small" tone="muted">
                Poll
              </Text>
            </View>
          ) : null}
          {post.images?.length ? (
            <PostImages images={post.images} interactive={false} />
          ) : null}
        </View>
      </ContentCover>
    </>
  );

  if (!linked) return <View style={frame}>{body}</View>;

  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={`Quoted post by @${post.author.username}`}
      onPress={() =>
        router.push({ pathname: "/post/[id]", params: { id: post.id } })
      }
      style={({ pressed }) => [
        frame,
        pressed && { backgroundColor: colors.muted },
      ]}
    >
      {body}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.xl,
    padding: space.md,
    gap: space.sm,
  },
  header: { flexDirection: "row", alignItems: "center", gap: space.xs },
  shrink: { flexShrink: 1 },
  gap: { gap: space.sm },
  pollMarker: { flexDirection: "row", alignItems: "center", gap: space.xs },
});
