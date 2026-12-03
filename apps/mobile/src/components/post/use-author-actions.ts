import { useQueryClient } from "@tanstack/react-query";
import type { UserProfileViewerResponse } from "@umamin/contracts/types";
import { useCallback } from "react";
import { Alert } from "react-native";
import { useToast } from "@/components/ui";
import { actionError, callAction } from "@/lib/api";
import { qk } from "@/lib/query-keys";
import { dropAuthorEverywhere } from "./cache";

type Author = { id: string; username: string };

/**
 * Block and mute from a post or comment menu, with the website's wording
 * (block-user-dialog.tsx, use-mute-user.ts).
 */
export function useAuthorActions() {
  const queryClient = useQueryClient();
  const toast = useToast();

  // The profile viewer read is the one place that knows whether an author is
  // muted; it's only in the cache once their profile has been opened.
  const isMuted = useCallback(
    (username: string) =>
      queryClient.getQueryData<UserProfileViewerResponse>(
        qk.profileViewer(username),
      )?.isMuted === true,
    [queryClient],
  );

  const block = useCallback(
    (author: Author, onBlocked?: () => void) => {
      Alert.alert(
        `Block @${author.username}?`,
        "You won't see their posts, notes, or comments, and you won't receive each other's messages. You can unblock them anytime from Settings.",
        [
          { text: "Cancel", style: "cancel" },
          {
            text: "Block",
            style: "destructive",
            onPress: async () => {
              const error = actionError(
                await callAction("blockUserAction", { userId: author.id }),
              );
              if (error) {
                toast.show(error, "error");
                return;
              }
              toast.show("User blocked.", "success");
              dropAuthorEverywhere(queryClient, author.id);
              void queryClient.invalidateQueries({ queryKey: qk.blocked });
              void queryClient.invalidateQueries({
                queryKey: qk.profile(author.username),
              });
              onBlocked?.();
            },
          },
        ],
      );
    },
    [queryClient, toast],
  );

  const setMuted = useCallback(
    async (author: Author, mute: boolean) => {
      const error = actionError(
        await callAction(mute ? "muteUserAction" : "unmuteUserAction", {
          userId: author.id,
        }),
      );
      if (error) {
        toast.show(error, "error");
        return;
      }
      toast.show(
        mute
          ? `Muted @${author.username}. They won't be notified.`
          : `Unmuted @${author.username}.`,
        "success",
      );
      // The feed overlay hides muted authors; their own profile still shows
      // their posts, so refetch rather than dropping rows here.
      void queryClient.invalidateQueries({
        predicate: (q) => q.queryKey[0] === "feed" || q.queryKey[0] === "post",
      });
      void queryClient.invalidateQueries({ queryKey: qk.notes });
      void queryClient.invalidateQueries({ queryKey: qk.muted });
      void queryClient.invalidateQueries({
        queryKey: qk.profileViewer(author.username),
      });
    },
    [queryClient, toast],
  );

  return { block, setMuted, isMuted };
}
