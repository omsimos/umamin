import { Children, Fragment, isValidElement, type ReactNode } from "react";
import {
  ActivityIndicator,
  Platform,
  Pressable,
  ScrollView,
  type ScrollViewProps,
  StyleSheet,
  Switch,
  View,
} from "react-native";
import { Icon, type IconName, Text } from "@/components/ui";
import { useTheme } from "@/theme/theme";
import { radius, space } from "@/theme/tokens";

/**
 * Grouped lists in the style of the system Settings app: rounded sections on
 * a tinted background on iOS, flat sections with dividers on Android.
 */
export function ListScreen({
  children,
  ...rest
}: ScrollViewProps & { children: ReactNode }) {
  const { colors, scheme } = useTheme();
  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      keyboardShouldPersistTaps="handled"
      {...rest}
      style={[
        {
          backgroundColor:
            Platform.OS === "ios" && scheme === "light"
              ? colors.muted
              : colors.background,
        },
        rest.style,
      ]}
      contentContainerStyle={[styles.screen, rest.contentContainerStyle]}
    >
      {children}
    </ScrollView>
  );
}

export function ListSection({
  title,
  footer,
  children,
}: {
  title?: string;
  footer?: string;
  children: ReactNode;
}) {
  const { colors, scheme } = useTheme();
  const rows = Children.toArray(children).filter(isValidElement);
  if (rows.length === 0) return null;
  return (
    <View style={styles.section}>
      {title ? (
        <Text
          variant="caption"
          tone="muted"
          accessibilityRole="header"
          style={styles.sectionTitle}
        >
          {title}
        </Text>
      ) : null}
      <View
        style={[
          styles.group,
          {
            backgroundColor:
              scheme === "light" && Platform.OS === "ios"
                ? colors.background
                : colors.card,
            borderColor: colors.border,
          },
        ]}
      >
        {rows.map((row, i) => (
          <Fragment key={row.key ?? i}>
            {i > 0 ? (
              <View
                style={[styles.divider, { backgroundColor: colors.border }]}
              />
            ) : null}
            {row}
          </Fragment>
        ))}
      </View>
      {footer ? (
        <Text variant="caption" tone="muted" style={styles.sectionFooter}>
          {footer}
        </Text>
      ) : null}
    </View>
  );
}

export function ListRow({
  label,
  description,
  value,
  icon,
  onPress,
  destructive,
  loading,
  disabled,
  accessory = onPress ? "chevron" : "none",
  accessibilityLabel,
}: {
  label: string;
  description?: string;
  value?: string;
  icon?: IconName;
  onPress?: () => void;
  destructive?: boolean;
  loading?: boolean;
  disabled?: boolean;
  accessory?: "chevron" | "external" | "none" | ReactNode;
  accessibilityLabel?: string;
}) {
  const { colors } = useTheme();
  const tint = destructive ? colors.destructive : colors.foreground;

  const trailing =
    accessory === "chevron" ? (
      <Icon
        name={{ ios: "chevron.right", android: "chevron_right" }}
        size={14}
        color={colors.mutedForeground}
      />
    ) : accessory === "external" ? (
      <Icon
        name={{ ios: "arrow.up.right", android: "open_in_new" }}
        size={14}
        color={colors.mutedForeground}
      />
    ) : accessory === "none" ? null : (
      accessory
    );

  return (
    <Pressable
      accessibilityRole={onPress ? "button" : undefined}
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled: !!disabled, busy: !!loading }}
      disabled={!onPress || disabled || loading}
      onPress={onPress}
      style={({ pressed }) => [
        styles.row,
        { opacity: disabled ? 0.5 : 1 },
        pressed && { backgroundColor: colors.accent },
      ]}
    >
      {icon ? <Icon name={icon} size={20} color={tint} /> : null}
      <View style={styles.rowText}>
        <Text variant="body" style={{ color: tint }}>
          {label}
        </Text>
        {description ? (
          <Text variant="caption" tone="muted">
            {description}
          </Text>
        ) : null}
      </View>
      {value ? (
        <Text
          variant="small"
          tone="muted"
          numberOfLines={1}
          style={styles.value}
        >
          {value}
        </Text>
      ) : null}
      {loading ? (
        <ActivityIndicator color={colors.mutedForeground} />
      ) : (
        trailing
      )}
    </Pressable>
  );
}

export function SwitchRow({
  label,
  description,
  icon,
  value,
  onValueChange,
  disabled,
}: {
  label: string;
  description?: string;
  icon?: IconName;
  value: boolean;
  onValueChange: (next: boolean) => void;
  disabled?: boolean;
}) {
  const { colors } = useTheme();
  return (
    <View style={styles.row}>
      {icon ? <Icon name={icon} size={20} /> : null}
      <View style={styles.rowText}>
        <Text variant="body">{label}</Text>
        {description ? (
          <Text variant="caption" tone="muted">
            {description}
          </Text>
        ) : null}
      </View>
      <Switch
        accessibilityLabel={label}
        accessibilityHint={description}
        value={value}
        onValueChange={onValueChange}
        disabled={disabled}
        trackColor={{ true: colors.primary }}
        // Android tints the thumb with the system accent, which clashed with
        // the pink track. iOS keeps its white thumb.
        thumbColor={
          Platform.OS === "android"
            ? value
              ? "#ffffff"
              : colors.mutedForeground
            : undefined
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { paddingVertical: space.lg, gap: space.xl },
  section: { gap: space.sm },
  sectionTitle: { paddingHorizontal: space.xl },
  sectionFooter: { paddingHorizontal: space.xl },
  group: {
    marginHorizontal: space.lg,
    borderRadius: radius.xl,
    borderWidth: Platform.OS === "ios" ? 0 : StyleSheet.hairlineWidth,
    overflow: "hidden",
  },
  divider: { height: StyleSheet.hairlineWidth, marginLeft: space.lg },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.md,
    minHeight: 48,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
  },
  rowText: { flex: 1, gap: 2 },
  value: { maxWidth: "45%" },
});
