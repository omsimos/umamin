import { EmptyState } from "@/components/ui";

// Placeholder. The DMs workstream replaces this with the Chats list; the
// Inbox tab renders it in its Chats segment.
export function ChatList() {
  return <EmptyState title="No chats yet" />;
}
