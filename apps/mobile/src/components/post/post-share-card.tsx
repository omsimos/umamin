import type { PostData, PostImageDisplay } from "@umamin/contracts/types";
import { Image } from "expo-image";
import { StyleSheet, View } from "react-native";
import { AuthorRow } from "@/components/author-row";
import { ShareCardFrame, useShareAssetHold } from "@/components/share-image";
import { PUBLIC_SITE_URL } from "@/lib/config";
import { postImageUri, singleImageRatio } from "@/lib/post-images";
import { useTheme } from "@/theme/theme";
import { radius, space } from "@/theme/tokens";
import { PollCard } from "./poll-card";
import { PostBody } from "./post-body";
import { QuotedPostCard } from "./quoted-post-card";

/**
 * The image a post shares as: what the website's Save image captures from the
 * post card (author, text, poll, images, quote), without the action row.
 * Only build it once the post is uncovered for the viewer.
 */
export function PostShareCard({ post }: { post: PostData }) {
  return (
    <ShareCardFrame link={`${PUBLIC_SITE_URL}/post/${post.id}`}>
      <AuthorRow author={post.author} createdAt={post.createdAt} disabled />
      <View style={styles.content}>
        {post.content ? (
          <PostBody
            content={post.content}
            plainLinks={post.moderation === "scam"}
          />
        ) : null}
        {post.poll ? <PollCard postId={post.id} poll={post.poll} /> : null}
        {post.images?.length ? <ShareImages images={post.images} /> : null}
        {post.quotedPostId ? (
          <QuotedPostCard post={post.quotedPost ?? null} linked={false} />
        ) : null}
      </View>
    </ShareCardFrame>
  );
}

/** One image at its own shape, or up to four in a two-column grid. */
function ShareImages({ images }: { images: PostImageDisplay[] }) {
  const { colors } = useTheme();
  const shown = images.slice(0, 4);
  const frame = [styles.frame, { borderColor: colors.border }];

  if (shown.length === 1) {
    const image = shown[0];
    return (
      <View
        style={[
          frame,
          { aspectRatio: singleImageRatio(image.width, image.height) },
        ]}
      >
        <ShareImage image={image} />
      </View>
    );
  }

  return (
    <View style={[frame, styles.grid]}>
      {shown.map((image, i) => (
        <View
          key={image.key || i}
          style={[
            styles.tile,
            // An odd one out spans the last row.
            shown.length === 3 && i === 2 ? styles.wide : styles.half,
            { backgroundColor: colors.muted },
          ]}
        >
          <ShareImage image={image} />
        </View>
      ))}
    </View>
  );
}

function ShareImage({ image }: { image: PostImageDisplay }) {
  const settled = useShareAssetHold();
  return (
    <Image
      source={{ uri: postImageUri(image) }}
      style={StyleSheet.absoluteFill}
      contentFit="cover"
      // No fade: the capture runs right after load and would catch it half way.
      transition={0}
      onLoad={settled}
      onError={settled}
      accessibilityIgnoresInvertColors
    />
  );
}

const styles = StyleSheet.create({
  content: { gap: space.md },
  frame: {
    width: "100%",
    overflow: "hidden",
    borderRadius: radius.xl,
    borderWidth: StyleSheet.hairlineWidth,
  },
  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    rowGap: 4,
  },
  tile: { overflow: "hidden", aspectRatio: 1 },
  half: { width: "49%" },
  wide: { width: "100%", aspectRatio: 2 },
});
