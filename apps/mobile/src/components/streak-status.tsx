import { useQueryClient } from "@tanstack/react-query";
import { streakToast, type StreakUpdate } from "@umamin/contracts/streak";
import { useCallback } from "react";
import { useToast } from "@/components/ui";
import { qk } from "@/lib/query-keys";

/**
 * The streak line in the post and note composers: the current streak, the
 * "last day to keep it going" reminder, and the restore offer the day after a
 * missed day (restoreStreakAction, 3 a month).
 *
 * Placeholder until the feed workstream builds it; both composers render it.
 */
export function StreakComposerStatus() {
  return null;
}

/**
 * Shows a save's success toast with the streak count and tier milestone
 * (streakToast from contracts), and refreshes /api/me so every bolt updates.
 * Call it with the `streakUpdate` a post or note save returns.
 */
export function useStreakToast() {
  const toast = useToast();
  const queryClient = useQueryClient();
  return useCallback(
    (message: string, update?: StreakUpdate | null) => {
      toast.show(streakToast(message, update), "success");
      if (update) void queryClient.invalidateQueries({ queryKey: qk.me });
    },
    [toast, queryClient],
  );
}
