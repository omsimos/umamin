import { useMutation, useQueryClient } from "@tanstack/react-query";
import type {
  CurrentUserResponse,
  PublicUserWithBadge,
  UserProfileViewerResponse,
} from "@umamin/contracts/types";
import { dropAuthorEverywhere } from "@/components/post/cache";
import { useToast } from "@/components/ui";
import { actionError, callAction } from "@/lib/api";
import { isFollowListKey } from "@/lib/follow-list";
import { haptics } from "@/lib/haptics";
import { relationshipPatch } from "@/lib/profile";
import { qk } from "@/lib/query-keys";
import { patchMe, patchProfile, patchViewer } from "./queries";

type Target = { id: string; username: string };

type Snapshot = {
  profile?: PublicUserWithBadge;
  viewer?: UserProfileViewerResponse;
  me?: CurrentUserResponse;
};

/**
 * Follow, block and mute for one profile, applied to the caches before the
 * server answers and rolled back if it fails, like the website's profile.
 */
export function useRelationship(target: Target) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const { username } = target;

  const snapshot = async (): Promise<Snapshot> => {
    // An in-flight refetch would land after the patch and undo it.
    await Promise.all([
      queryClient.cancelQueries({
        queryKey: qk.profile(username),
        exact: true,
      }),
      queryClient.cancelQueries({ queryKey: qk.profileViewer(username) }),
      queryClient.cancelQueries({ queryKey: qk.me }),
    ]);
    return {
      profile: queryClient.getQueryData(qk.profile(username)),
      viewer: queryClient.getQueryData(qk.profileViewer(username)),
      me: queryClient.getQueryData(qk.me),
    };
  };

  const restore = (snap: Snapshot | undefined) => {
    if (!snap) return;
    queryClient.setQueryData(qk.profile(username), snap.profile);
    queryClient.setQueryData(qk.profileViewer(username), snap.viewer);
    queryClient.setQueryData(qk.me, snap.me);
  };

  const applyPatch = (
    snap: Snapshot,
    change: Parameters<typeof relationshipPatch>[1],
  ) => {
    const next = relationshipPatch(
      {
        followerCount: snap.profile?.followerCount ?? 0,
        isFollowing: snap.viewer?.isFollowing ?? false,
      },
      change,
    );
    patchProfile(queryClient, username, () => ({
      followerCount: next.followerCount,
    }));
    patchViewer(queryClient, username, {
      isFollowing: next.isFollowing,
      ...(change === "block" ? { isBlocked: true } : {}),
      ...(change === "unblock" ? { isBlocked: false } : {}),
    });
    if (next.followingDelta) {
      patchMe(queryClient, (me) => ({
        followingCount: Math.max(me.followingCount + next.followingDelta, 0),
      }));
    }
  };

  // A no-op answer ("already following") means the pre-tap cache was stale,
  // so refetch the real counts instead of trusting the patch.
  const refreshCounts = () => {
    void queryClient.invalidateQueries({ queryKey: qk.profile(username) });
    void queryClient.invalidateQueries({ queryKey: qk.me });
  };

  // Follows add or drop rows in this profile's followers, the viewer's
  // following and any list showing either of them with a Follow button.
  const refreshFollowLists = () =>
    void queryClient.invalidateQueries({
      predicate: (q) => isFollowListKey(q.queryKey),
    });

  const follow = useMutation({
    mutationFn: async (following: boolean) => {
      const res = await callAction<{
        success: true;
        alreadyFollowing?: boolean;
        alreadyRemoved?: boolean;
      }>(following ? "unfollowUserAction" : "followUserAction", {
        userId: target.id,
      });
      const error = actionError(res);
      if (error) throw new Error(error);
      return res as { alreadyFollowing?: boolean; alreadyRemoved?: boolean };
    },
    onMutate: async (following) => {
      const snap = await snapshot();
      applyPatch(snap, following ? "unfollow" : "follow");
      return snap;
    },
    onError: (err, _following, snap) => {
      restore(snap);
      haptics.error();
      toast.show(err.message || "Couldn't update follow.", "error");
    },
    onSuccess: (res) => {
      if (res.alreadyFollowing || res.alreadyRemoved) refreshCounts();
      // Following is half of what a DM needs.
      void queryClient.invalidateQueries({ queryKey: qk.dmThreads });
      void queryClient.invalidateQueries({ queryKey: qk.feed("following") });
      refreshFollowLists();
    },
  });

  const block = useMutation({
    mutationFn: async (blocked: boolean) => {
      const res = await callAction<{
        success: true;
        alreadyBlocked?: boolean;
        alreadyRemoved?: boolean;
      }>(blocked ? "unblockUserAction" : "blockUserAction", {
        userId: target.id,
      });
      const error = actionError(res);
      if (error) throw new Error(error);
      return res as { alreadyBlocked?: boolean; alreadyRemoved?: boolean };
    },
    onMutate: async (blocked) => {
      const snap = await snapshot();
      applyPatch(snap, blocked ? "unblock" : "block");
      return snap;
    },
    onError: (err, _blocked, snap) => {
      restore(snap);
      haptics.error();
      toast.show(err.message || "Couldn't update block.", "error");
    },
    onSuccess: (res, blocked) => {
      if (res.alreadyBlocked || res.alreadyRemoved) refreshCounts();
      void queryClient.invalidateQueries({ queryKey: qk.blocked });
      void queryClient.invalidateQueries({ queryKey: qk.dmThreads });
      // A block removes the follows both ways, so their follow of you goes
      // too, and blocked accounts drop out of every follow list.
      void queryClient.invalidateQueries({ queryKey: qk.me });
      refreshFollowLists();
      if (blocked) {
        // Their posts and notes come back on refetch, as after an unblock in
        // Settings.
        void queryClient.invalidateQueries({ queryKey: ["feed"] });
        void queryClient.invalidateQueries({ queryKey: qk.notes });
        void queryClient.invalidateQueries({ queryKey: ["post"] });
      } else {
        // Same as a block from a post menu. This also refetches the feed
        // (Following included) and notes.
        dropAuthorEverywhere(queryClient, target.id);
        // The server filters a blocked sender out of the inbox.
        void queryClient.invalidateQueries({
          queryKey: qk.messages("received"),
        });
      }
      toast.show(blocked ? "Unblocked." : `Blocked @${username}.`, "success");
    },
  });

  const mute = useMutation({
    mutationFn: async (muted: boolean) => {
      const res = await callAction(
        muted ? "unmuteUserAction" : "muteUserAction",
        { userId: target.id },
      );
      const error = actionError(res);
      if (error) throw new Error(error);
    },
    onMutate: async (muted) => {
      await queryClient.cancelQueries({ queryKey: qk.profileViewer(username) });
      const viewer = queryClient.getQueryData<UserProfileViewerResponse>(
        qk.profileViewer(username),
      );
      patchViewer(queryClient, username, { isMuted: !muted });
      return viewer;
    },
    onError: (err, _muted, viewer) => {
      queryClient.setQueryData(qk.profileViewer(username), viewer);
      haptics.error();
      toast.show(err.message || "Couldn't update mute.", "error");
    },
    onSuccess: (_res, muted) => {
      // Lists drop or bring back their posts and notes on refetch.
      void queryClient.invalidateQueries({ queryKey: ["feed"] });
      void queryClient.invalidateQueries({ queryKey: qk.notes });
      void queryClient.invalidateQueries({ queryKey: ["post"] });
      void queryClient.invalidateQueries({ queryKey: qk.muted });
      toast.show(
        muted
          ? `Unmuted @${username}.`
          : `Muted @${username}. They won't be notified.`,
        "success",
      );
    },
  });

  return { follow, block, mute };
}
