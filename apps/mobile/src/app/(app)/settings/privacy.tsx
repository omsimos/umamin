import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { CurrentUserData } from "@umamin/contracts/types";
import { router, Stack } from "expo-router";
import { patchMe, patchProfile, useFlags } from "@/components/profile/queries";
import {
  ListRow,
  ListScreen,
  ListSection,
  SwitchRow,
} from "@/components/settings/list";
import { ErrorState, LoadingState, useToast } from "@/components/ui";
import { actionError, callAction } from "@/lib/api";
import { haptics } from "@/lib/haptics";
import { qk } from "@/lib/query-keys";
import { useMe } from "@/providers/auth";

type ToggleField =
  | "quietMode"
  | "messageFilter"
  | "hideDrama"
  | "leaderboardHidden";

const ACTION: Record<ToggleField, string> = {
  quietMode: "toggleQuietModeAction",
  messageFilter: "toggleMessageFilterAction",
  hideDrama: "toggleHideDramaAction",
  leaderboardHidden: "toggleLeaderboardHiddenAction",
};

// The website's toast after each switch, keyed by the new value.
const DONE: Record<ToggleField, [on: string, off: string]> = {
  quietMode: ["Quiet mode turned on.", "Quiet mode turned off."],
  messageFilter: ["Message filter turned on.", "Message filter turned off."],
  hideDrama: ["Disputes will be folded.", "Disputes will show in full."],
  leaderboardHidden: [
    "You're hidden from leaderboards.",
    "You're back on leaderboards.",
  ],
};

/**
 * Each action flips the value on the server and answers with the result, so
 * the switch moves at once and settles on whatever the server says.
 */
function useToggle(user: CurrentUserData | undefined) {
  const queryClient = useQueryClient();
  const toast = useToast();

  return useMutation({
    mutationFn: async (field: ToggleField) => {
      const res = await callAction<Partial<Record<ToggleField, boolean>>>(
        ACTION[field],
      );
      const error = actionError(res);
      if (error) throw new Error(error);
      const value = (res as Partial<Record<ToggleField, boolean>>)[field];
      return { field, value };
    },
    onMutate: (field) => {
      const previous = user?.[field];
      patchMe(queryClient, (me) => ({ [field]: !me[field] }));
      return previous;
    },
    onError: (err, field, previous) => {
      patchMe(queryClient, () => ({ [field]: previous }));
      haptics.error();
      toast.show(err.message || "Couldn't update this setting.", "error");
    },
    onSuccess: ({ field, value }) => {
      if (typeof value === "boolean") {
        patchMe(queryClient, () => ({ [field]: value }));
        if (field === "quietMode" && user) {
          patchProfile(queryClient, user.username, () => ({
            quietMode: value,
          }));
        }
        const [on, off] = DONE[field];
        toast.show(value ? on : off, "success");
      }
      if (field === "messageFilter") {
        // The inbox labels follow the setting.
        void queryClient.invalidateQueries({
          queryKey: qk.messages("received"),
        });
      }
      if (field === "leaderboardHidden") {
        void queryClient.invalidateQueries({ queryKey: ["leaderboard"] });
      }
      if (field === "hideDrama") {
        void queryClient.invalidateQueries({ queryKey: ["feed"] });
        void queryClient.invalidateQueries({ queryKey: qk.notes });
      }
    },
  });
}

export default function PrivacyScreen() {
  const { user, isLoading, refetch } = useMe();
  const flags = useFlags();
  const toggle = useToggle(user);

  if (isLoading && !user) return <LoadingState />;
  if (!user) return <ErrorState onRetry={() => void refetch()} />;

  const pending = toggle.isPending ? toggle.variables : null;
  // Same switch as the website: these only show while content moderation is
  // on, since Uma does the folding and covering.
  const moderation = flags.data?.contentModeration === true;
  const words = user.blockedWords?.length ?? 0;

  return (
    <>
      <Stack.Screen options={{ title: "Privacy" }} />
      <ListScreen>
        <ListSection>
          <SwitchRow
            label="Quiet mode"
            description="Pause new anonymous messages for now."
            icon={{ ios: "moon", android: "bedtime" }}
            value={user.quietMode}
            disabled={pending === "quietMode"}
            onValueChange={() => toggle.mutate("quietMode")}
          />
          <SwitchRow
            label="Show me on leaderboards"
            description="List your aura and best streak on the leaderboard. Changes can take about 15 minutes to show."
            icon={{ ios: "trophy", android: "trophy" }}
            value={!user.leaderboardHidden}
            disabled={pending === "leaderboardHidden"}
            onValueChange={() => toggle.mutate("leaderboardHidden")}
          />
        </ListSection>

        {moderation ? (
          <ListSection title="Uma">
            <SwitchRow
              label="Filter hurtful messages"
              description="Uma checks new anonymous messages and covers the ones that look hurtful or like scams. They still arrive, and you can open any of them."
              icon={{ ios: "shield", android: "shield" }}
              value={user.messageFilter}
              disabled={pending === "messageFilter"}
              onValueChange={() => toggle.mutate("messageFilter")}
            />
            <SwitchRow
              label="Hide disputes"
              description="Uma folds posts that look like callouts, indirects, gossip or fights. Turn this off to see them in full."
              icon={{ ios: "eye.slash", android: "visibility_off" }}
              value={user.hideDrama}
              disabled={pending === "hideDrama"}
              onValueChange={() => toggle.mutate("hideDrama")}
            />
          </ListSection>
        ) : null}

        <ListSection
          title="Messages"
          footer="Messages with these words or phrases are discarded. Senders aren't told."
        >
          <ListRow
            label="Blocked words"
            value={words ? String(words) : undefined}
            icon={{ ios: "text.badge.xmark", android: "block" }}
            onPress={() => router.push("/settings/blocked-words")}
          />
        </ListSection>

        <ListSection title="Accounts">
          <ListRow
            label="Muted accounts"
            icon={{ ios: "speaker.slash", android: "volume_off" }}
            onPress={() => router.push("/settings/muted")}
          />
          <ListRow
            label="Blocked accounts"
            icon={{ ios: "nosign", android: "block" }}
            onPress={() => router.push("/settings/blocked")}
          />
        </ListSection>
      </ListScreen>
    </>
  );
}
