import type { GroupBadgeData } from "@umamin/contracts/types";
import { router } from "expo-router";
import { type AccessibilityActionEvent, Pressable, View } from "react-native";
import { Icon, Text } from "@/components/ui";
import { groupAccentColor, groupIconSymbol } from "@/lib/groups";
import { useTheme } from "@/theme/theme";
import { radius } from "@/theme/tokens";

export function openGroup(tag: string) {
  router.push({ pathname: "/groups/[tag]", params: { tag } });
}

const OPEN_GROUP = "openGroup";

/**
 * For a row that is itself a link (an author row, a leaderboard entry). A
 * screen reader focuses the row as one element, so the badge inside it can't
 * be reached on its own; this offers it as a custom action instead.
 */
export function groupBadgeA11y(badge: GroupBadgeData | null | undefined) {
  if (!badge) return {};
  return {
    accessibilityActions: [
      { name: OPEN_GROUP, label: `Open the ${badge.tag} group` },
    ],
    onAccessibilityAction: (event: AccessibilityActionEvent) => {
      if (event.nativeEvent.actionName === OPEN_GROUP) openGroup(badge.tag);
    },
  };
}

/**
 * The nameplate group tag (apps/web components/group-badge.tsx): a muted
 * chip with the group's icon in its accent color. Tapping it opens the
 * group, even when the chip sits inside a pressable row, because the inner
 * press wins. An unknown icon or accent falls back instead of breaking.
 */
export function GroupBadge({
  badge,
  size = "sm",
  linked = true,
}: {
  badge: GroupBadgeData | null | undefined;
  size?: "sm" | "md";
  linked?: boolean;
}) {
  const { colors } = useTheme();
  if (!badge) return null;

  const md = size === "md";
  const chipStyle = {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 3,
    paddingHorizontal: md ? 6 : 5,
    paddingVertical: md ? 2 : 1,
    borderRadius: radius.sm,
    backgroundColor: colors.muted,
  };
  const content = (
    <>
      <Icon
        name={groupIconSymbol(badge.icon)}
        size={md ? 12 : 10}
        color={groupAccentColor(badge.accent) ?? colors.mutedForeground}
      />
      <Text variant="caption" tone="muted" style={{ fontSize: md ? 11 : 10 }}>
        {badge.tag}
      </Text>
    </>
  );

  if (!linked) return <View style={chipStyle}>{content}</View>;

  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={`${badge.tag} group`}
      hitSlop={6}
      onPress={() => openGroup(badge.tag)}
      style={({ pressed }) => [chipStyle, pressed && { opacity: 0.6 }]}
    >
      {content}
    </Pressable>
  );
}
