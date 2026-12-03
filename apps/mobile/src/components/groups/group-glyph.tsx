import { View } from "react-native";
import { Icon, Text } from "@/components/ui";
import { groupAccentColor, groupIconSymbol } from "@/lib/groups";
import { useTheme } from "@/theme/theme";
import { fonts, radius } from "@/theme/tokens";

/** A group's icon on a muted tile, tinted with its accent color. */
export function GroupGlyph({
  icon,
  accent,
  size = 40,
}: {
  icon: string;
  accent: string | null;
  size?: number;
}) {
  const { colors } = useTheme();
  return (
    <View
      accessible={false}
      style={{
        width: size,
        height: size,
        borderRadius: size >= 56 ? radius.xl : radius.md,
        backgroundColor: colors.muted,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Icon
        name={groupIconSymbol(icon)}
        size={Math.round(size * 0.5)}
        color={groupAccentColor(accent) ?? colors.mutedForeground}
      />
    </View>
  );
}

/** The 4-character tag chip next to a group's name. */
export function GroupTagChip({ tag }: { tag: string }) {
  const { colors } = useTheme();
  return (
    <View
      style={{
        paddingHorizontal: 6,
        paddingVertical: 1,
        borderRadius: radius.sm,
        backgroundColor: colors.secondary,
      }}
    >
      <Text
        variant="caption"
        accessibilityLabel={`Tag ${tag.split("").join(" ")}`}
        style={{ fontFamily: fonts.mono, letterSpacing: 1 }}
      >
        {tag}
      </Text>
    </View>
  );
}
