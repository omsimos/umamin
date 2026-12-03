import { type ComponentRef, type Ref, useState } from "react";
import { StyleSheet, TextInput, type TextInputProps, View } from "react-native";
import { useTheme } from "@/theme/theme";
import { fonts, radius, space } from "@/theme/tokens";
import { Text } from "./text";

export type TextFieldProps = TextInputProps & {
  label?: string;
  error?: string;
  hint?: string;
  // Shows "used / max" once the text is within 20% of the limit, like the
  // website's character counters (CHANGELOG 7.4.0).
  showCounter?: boolean;
  ref?: Ref<ComponentRef<typeof TextInput>>;
};

export function TextField({
  ref,
  label,
  error,
  hint,
  showCounter,
  maxLength,
  value,
  multiline,
  style,
  onFocus,
  onBlur,
  ...rest
}: TextFieldProps) {
  const { colors } = useTheme();
  const [focused, setFocused] = useState(false);
  const used = value?.length ?? 0;
  const nearLimit = !!maxLength && showCounter && used >= maxLength * 0.8;

  return (
    <View style={styles.wrap}>
      {label ? (
        <Text variant="label" tone="muted">
          {label}
        </Text>
      ) : null}
      <TextInput
        ref={ref}
        value={value}
        maxLength={maxLength}
        multiline={multiline}
        placeholderTextColor={colors.mutedForeground}
        selectionColor={colors.primary}
        onFocus={(e) => {
          setFocused(true);
          onFocus?.(e);
        }}
        onBlur={(e) => {
          setFocused(false);
          onBlur?.(e);
        }}
        style={[
          styles.input,
          multiline && styles.multiline,
          {
            color: colors.foreground,
            backgroundColor: colors.background,
            borderColor: error
              ? colors.destructive
              : focused
                ? colors.ring
                : colors.input,
          },
          style,
        ]}
        {...rest}
      />
      {error || hint || nearLimit ? (
        <View style={styles.footer}>
          <Text
            variant="caption"
            tone={error ? "destructive" : "muted"}
            style={styles.flex}
          >
            {error ?? hint ?? ""}
          </Text>
          {nearLimit ? (
            <Text
              variant="caption"
              tone={used >= (maxLength ?? 0) ? "destructive" : "muted"}
            >
              {used}/{maxLength}
            </Text>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.xs },
  input: {
    fontFamily: fonts.regular,
    // 16px keeps iOS from zooming and matches the website's composer fix.
    fontSize: 16,
    minHeight: 44,
    paddingHorizontal: space.md,
    paddingVertical: space.sm + 2,
    borderRadius: radius.lg,
    borderCurve: "continuous",
    borderWidth: 1,
  },
  multiline: { minHeight: 96, textAlignVertical: "top" },
  footer: { flexDirection: "row", gap: space.sm },
  flex: { flex: 1 },
});
