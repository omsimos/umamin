import type { ReactElement } from "react";
import { EmptyState } from "@/components/ui";

export type PostListProps = {
  // A cursor-paginated read that returns `{ posts, nextCursor }`-style pages,
  // e.g. the feed or one user's posts.
  path: string;
  queryKey: readonly unknown[];
  ListHeaderComponent?: ReactElement;
  emptyTitle?: string;
};

// Placeholder. The feed workstream replaces this with the real list; the
// profile screen renders it for a user's posts.
export function PostList({ emptyTitle = "No posts yet" }: PostListProps) {
  return <EmptyState title={emptyTitle} />;
}
