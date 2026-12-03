import type { MutedUser } from "@umamin/contracts/types";
import { Stack } from "expo-router";
import { AccountList } from "@/components/settings/account-list";
import { useToast } from "@/components/ui";
import { qk } from "@/lib/query-keys";

export default function MutedAccountsScreen() {
  const toast = useToast();
  return (
    <>
      <Stack.Screen options={{ title: "Muted accounts" }} />
      <AccountList<MutedUser>
        queryKey={qk.muted}
        path="/api/muted-users"
        listedAt={(user) => user.mutedAt}
        removeAction="unmuteUserAction"
        removeLabel="Unmute"
        pastTense="muted"
        emptyTitle="You haven't muted anyone"
        emptyBody="Muted accounts' posts and notes stay out of your feed. They aren't told."
        emptyIcon={{ ios: "speaker.slash", android: "volume_off" }}
        onRemoved={({ username }) =>
          toast.show(`Unmuted @${username}.`, "success")
        }
      />
    </>
  );
}
