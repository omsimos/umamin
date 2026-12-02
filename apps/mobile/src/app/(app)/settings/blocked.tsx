import { useQueryClient } from "@tanstack/react-query";
import type { BlockedUser } from "@umamin/contracts/types";
import { Stack } from "expo-router";
import { AccountList } from "@/components/settings/account-list";
import { useToast } from "@/components/ui";
import { qk } from "@/lib/query-keys";

export default function BlockedAccountsScreen() {
  const queryClient = useQueryClient();
  const toast = useToast();
  return (
    <>
      <Stack.Screen options={{ title: "Blocked accounts" }} />
      <AccountList<BlockedUser>
        queryKey={qk.blocked}
        path="/api/blocked-users"
        listedAt={(user) => user.blockedAt}
        removeAction="unblockUserAction"
        removeLabel="Unblock"
        pastTense="blocked"
        emptyTitle="You haven't blocked anyone"
        emptyBody="Blocked accounts can't follow you or send you messages."
        emptyIcon={{ ios: "nosign", android: "block" }}
        onRemoved={({ username }) => {
          void queryClient.invalidateQueries({ queryKey: qk.dmThreads });
          void queryClient.invalidateQueries({
            queryKey: qk.profile(username),
          });
          toast.show(`Unblocked @${username}.`, "success");
        }}
      />
    </>
  );
}
