import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  GROUP_ACCENTS,
  GROUP_ICONS,
  type GroupAccent,
  type GroupIcon,
  updateGroupSchema,
} from "@umamin/contracts/group";
import type { GroupPageData } from "@umamin/contracts/types";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import {
  GROUP_SHEET_OPTIONS,
  GroupForm,
  type GroupFormValues,
} from "@/components/groups/group-form";
import { fetchGroup, patchGroup } from "@/components/groups/queries";
import { ErrorState, LoadingState, useToast } from "@/components/ui";
import { actionError, callAction } from "@/lib/api";
import { haptics } from "@/lib/haptics";
import { qk } from "@/lib/query-keys";

function toFormValues(group: GroupPageData): GroupFormValues {
  return {
    name: group.name,
    description: group.description ?? "",
    tag: group.tag,
    // Allowlist drift: keep the form valid if the server sends something new.
    icon: (GROUP_ICONS as readonly string[]).includes(group.icon)
      ? (group.icon as GroupIcon)
      : GROUP_ICONS[0],
    accent: (GROUP_ACCENTS as readonly string[]).includes(group.accent ?? "")
      ? (group.accent as GroupAccent)
      : null,
  };
}

/** Owner-only edit. The server allows two edits a day and says so when the
 *  limit is hit. */
export default function EditGroupScreen() {
  const { tag = "" } = useLocalSearchParams<{ tag: string }>();
  const queryClient = useQueryClient();
  const toast = useToast();
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const group = useQuery({
    queryKey: qk.group(tag),
    queryFn: ({ signal }) => fetchGroup(tag, signal),
  });

  async function submit(values: GroupFormValues) {
    if (!group.data) return;
    const input = {
      groupId: group.data.id,
      name: values.name,
      description: values.description,
      icon: values.icon,
      accent: values.accent,
    };
    const parsed = updateGroupSchema.safeParse(input);
    if (!parsed.success) {
      setError(
        parsed.error.issues[0]?.message ?? "Check the form and try again.",
      );
      return;
    }
    setError(null);
    setSubmitting(true);
    const message = actionError(await callAction("updateGroupAction", input));
    setSubmitting(false);
    if (message) {
      haptics.error();
      setError(message);
      return;
    }
    haptics.success();
    // The group read is edge-cached, so a refetch could show the old name
    // and description. Patch it, then refresh the hub's cards.
    patchGroup(queryClient, tag, {
      name: values.name.trim(),
      description: values.description.trim() || null,
      icon: values.icon,
      accent: values.accent,
    });
    void queryClient.invalidateQueries({ queryKey: qk.groups, exact: true });
    toast.show("Group updated.", "success");
    setSaved(true);
  }

  // Leave from an effect, after the form's discard guard has seen `saved`.
  useEffect(() => {
    if (saved) router.back();
  }, [saved]);

  return (
    <>
      <Stack.Screen options={GROUP_SHEET_OPTIONS} />
      {group.isPending ? (
        <LoadingState />
      ) : !group.data ? (
        <ErrorState
          message="Couldn't load this group."
          onRetry={() => void group.refetch()}
        />
      ) : (
        <GroupForm
          title="Edit group"
          subtitle="You can edit a group twice a day."
          initial={toFormValues(group.data)}
          tagEditable={false}
          submitLabel="Save changes"
          submitting={submitting}
          saved={saved}
          error={error}
          onSubmit={(v) => void submit(v)}
          onCancel={() => router.back()}
        />
      )}
    </>
  );
}
