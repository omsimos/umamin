import { useQuery } from "@tanstack/react-query";
import type { NotificationBadgeResponse } from "@umamin/contracts/types";
import * as Notifications from "expo-notifications";
import { NativeTabs } from "expo-router/native-tabs";
import { useEffect } from "react";
import { useDmUnread } from "@/components/dm/use-dm-unread";
import { getJson } from "@/lib/api";
import { qk } from "@/lib/query-keys";
import { useTheme } from "@/theme/theme";

// Five tabs, the most Android's bottom navigation allows. Groups, the
// leaderboard and settings open from Profile; chats sit inside Inbox.
export default function TabsLayout() {
  const { colors } = useTheme();
  const unseen = useUnseenCount();
  // Conversations with an unread message. Anonymous messages already show in
  // Activity, so the Inbox badge only counts chats, like the website's nav.
  const unreadChats = useDmUnread();

  return (
    <NativeTabs tintColor={colors.primary}>
      <NativeTabs.Trigger name="feed">
        <NativeTabs.Trigger.Label>Feed</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="house.fill" md="home" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="notes">
        <NativeTabs.Trigger.Label>Notes</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="note.text" md="sticky_note_2" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="inbox">
        <NativeTabs.Trigger.Label>Inbox</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="tray.fill" md="inbox" />
        <NativeTabs.Trigger.Badge hidden={unreadChats === 0}>
          {unreadChats > 99 ? "99+" : String(unreadChats)}
        </NativeTabs.Trigger.Badge>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="notifications">
        <NativeTabs.Trigger.Label>Activity</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="bell.fill" md="notifications" />
        <NativeTabs.Trigger.Badge hidden={unseen === 0}>
          {unseen > 99 ? "99+" : String(unseen)}
        </NativeTabs.Trigger.Badge>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="profile">
        <NativeTabs.Trigger.Label>Profile</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon
          sf="person.crop.circle.fill"
          md="account_circle"
        />
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}

/**
 * Unseen notifications for the Activity badge. Refreshes when the app comes
 * back to the foreground, when a push arrives and when the tab marks them
 * seen. The app icon badge follows it.
 */
function useUnseenCount() {
  const { data } = useQuery({
    queryKey: qk.notificationBadge,
    queryFn: ({ signal }) =>
      getJson<NotificationBadgeResponse>("/api/notifications/badge", signal),
  });
  const unseen = data?.unseen ?? 0;

  useEffect(() => {
    if (data) void Notifications.setBadgeCountAsync(unseen).catch(() => {});
  }, [data, unseen]);

  return unseen;
}
