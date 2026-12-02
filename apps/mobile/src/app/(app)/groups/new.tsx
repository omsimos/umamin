import { useQueryClient } from "@tanstack/react-query";
import {
  createGroupSchema,
  GROUP_ICONS,
  OWNED_GROUPS_CAP,
} from "@umamin/contracts/group";
import { hasPlusFeatures } from "@umamin/contracts/plus";
import { router, Stack } from "expo-router";
import { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  GROUP_SHEET_OPTIONS,
  GroupForm,
  type GroupFormValues,
} from "@/components/groups/group-form";
import { Button, Icon, LoadingState, Text, useToast } from "@/components/ui";
import { actionError, callAction } from "@/lib/api";
import { haptics } from "@/lib/haptics";
import { qk } from "@/lib/query-keys";
import { useMe } from "@/providers/auth";
import { useTheme } from "@/theme/theme";
import { space } from "@/theme/tokens";

type CreateGroupResult = {
  success: true;
  group: { id: string; tag: string };
};

const EMPTY: GroupFormValues = {
  name: "",
  description: "",
  tag: "",
  icon: GROUP_ICONS[0],
  accent: null,
};

export default function CreateGroupScreen() {
  const { user, isPending } = useMe();
  const queryClient = useQueryClient();
  const toast = useToast();
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [createdTag, setCreatedTag] = useState<string | null>(null);

  async function submit(values: GroupFormValues) {
    // The first schema message gives instant feedback; the server
    // re-validates the raw values.
    const parsed = createGroupSchema.safeParse(values);
    if (!parsed.success) {
      setError(
        parsed.error.issues[0]?.message ?? "Check the form and try again.",
      );
      return;
    }
    setError(null);
    setSubmitting(true);
    const res = await callAction<CreateGroupResult>(
      "createGroupAction",
      values,
    );
    setSubmitting(false);
    const message = actionError(res);
    if (message || !("group" in res)) {
      haptics.error();
      setError(message ?? "Couldn't create the group. Try again.");
      return;
    }
    haptics.success();
    void queryClient.invalidateQueries({ queryKey: qk.groups });
    // Creating equips the new group's tag.
    void queryClient.invalidateQueries({ queryKey: qk.me });
    toast.show("Group created.", "success");
    setCreatedTag(res.group.tag);
  }

  // Leave from an effect, after the form's discard guard has seen `saved`.
  useEffect(() => {
    if (!createdTag) return;
    router.back();
    router.push({ pathname: "/groups/[tag]", params: { tag: createdTag } });
  }, [createdTag]);

  if (isPending) {
    return (
      <>
        <Stack.Screen options={GROUP_SHEET_OPTIONS} />
        <LoadingState />
      </>
    );
  }

  if (!hasPlusFeatures(user)) {
    return (
      <>
        <Stack.Screen options={GROUP_SHEET_OPTIONS} />
        <PlusLocked />
      </>
    );
  }

  return (
    <>
      <Stack.Screen options={GROUP_SHEET_OPTIONS} />
      <GroupForm
        title="Create a group"
        subtitle={`Pick a name and a 4-character tag. You can own ${OWNED_GROUPS_CAP} group.`}
        initial={EMPTY}
        tagEditable
        submitLabel="Create group"
        submitting={submitting}
        saved={!!createdTag}
        error={error}
        onSubmit={(v) => void submit(v)}
        onCancel={() => router.back()}
      />
    </>
  );
}

function PlusLocked() {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.locked, { paddingBottom: insets.bottom + space.xl }]}>
      <Icon
        name={{ ios: "sparkles", android: "auto_awesome" }}
        size={36}
        color={colors.primary}
      />
      <Text variant="title" accessibilityRole="header" style={styles.center}>
        Creating a group is an Umamin+ perk
      </Text>
      <Text tone="muted" style={styles.center}>
        Umamin+ unlocks on its own once your account is a year old. Until then,
        you can join groups you're invited to and wear their tag.
      </Text>
      <Button title="Got it" variant="outline" onPress={() => router.back()} />
    </View>
  );
}

const styles = StyleSheet.create({
  locked: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: space.lg,
    padding: space.xl,
  },
  center: { textAlign: "center" },
});
