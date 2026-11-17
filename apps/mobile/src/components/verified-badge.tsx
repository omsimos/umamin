import { View } from "react-native";
import { Icon } from "@/components/ui";
import { VERIFIED_USERS } from "@/lib/config";
import { isVerifiedUser } from "@/lib/verified";
import { useTheme } from "@/theme/theme";

export function isVerified(username: string | null | undefined) {
  return isVerifiedUser(VERIFIED_USERS, username);
}

/**
 * The check beside a verified account's name (the website's pink
 * BadgeCheckIcon). Renders nothing for everyone else. Rows that set their own
 * accessibilityLabel hide this one, so they should say "verified" themselves.
 */
export function VerifiedBadge({
  username,
  size = 16,
}: {
  username: string | null | undefined;
  size?: number;
}) {
  const { colors } = useTheme();
  if (!isVerified(username)) return null;
  return (
    <View accessible accessibilityRole="image" accessibilityLabel="Verified">
      <Icon
        name={{ ios: "checkmark.seal.fill", android: "verified" }}
        size={size}
        color={colors.primary}
      />
    </View>
  );
}
