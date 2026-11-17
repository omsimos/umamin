// Every TanStack Query key in the app, so screens built separately invalidate
// each other correctly (a reply refreshes the inbox list, a new post the
// feed). Add a key here before using it.
export const qk = {
  me: ["me"] as const,
  feed: (sort: string) => ["feed", sort] as const,
  post: (id: string) => ["post", id] as const,
  postComments: (id: string) => ["post", id, "comments"] as const,
  userPosts: (username: string) => ["user", username, "posts"] as const,
  profile: (username: string) => ["user", username] as const,
  profileViewer: (username: string) => ["user", username, "viewer"] as const,
  notes: ["notes"] as const,
  currentNote: ["notes", "current"] as const,
  messages: (type: "received" | "sent") => ["messages", type] as const,
  thread: (messageId: string) => ["messages", "thread", messageId] as const,
  notifications: ["notifications"] as const,
  notificationBadge: ["notifications", "badge"] as const,
  dmThreads: ["dm", "threads"] as const,
  groups: ["groups"] as const,
  group: (tag: string) => ["groups", tag] as const,
  leaderboard: (tab: string) => ["leaderboard", tab] as const,
  blocked: ["settings", "blocked"] as const,
  muted: ["settings", "muted"] as const,
  flags: ["flags"] as const,
  dmPeer: (username: string) => ["dm", "peer", username] as const,
  dmUnread: ["dm", "unread"] as const,
  groupViewer: (tag: string) => ["groups", tag, "viewer"] as const,
  groupMembers: (tag: string) => ["groups", tag, "members"] as const,
  groupRequests: (tag: string) => ["groups", tag, "requests"] as const,
  // Under the tab's key so a pull-to-refresh on the leaderboard refreshes both.
  leaderboardRank: (tab: string) => ["leaderboard", tab, "me"] as const,
  // Under the profile's key, so refreshing a profile's counts refreshes these.
  followList: (username: string, tab: "followers" | "following") =>
    ["user", username, tab] as const,
};
