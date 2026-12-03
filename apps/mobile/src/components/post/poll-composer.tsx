import {
  POLL_DURATION_LABELS,
  POLL_DURATIONS,
  POLL_MAX_OPTIONS,
  POLL_MIN_OPTIONS,
  POLL_OPTION_MAX_LENGTH,
  type PollDuration,
} from "@umamin/contracts/poll";
import { Pressable, StyleSheet, TextInput, View } from "react-native";
import { Button, IconButton, Text } from "@/components/ui";
import { useTheme } from "@/theme/theme";
import { fonts, radius, space } from "@/theme/tokens";

export type PollDraft = { options: string[]; duration: PollDuration };

/** Two to four options and how long the poll runs. The post text is the question. */
export function PollComposer({
  poll,
  onChange,
  onRemove,
}: {
  poll: PollDraft;
  onChange: (poll: PollDraft) => void;
  onRemove: () => void;
}) {
  const { colors } = useTheme();
  const setOption = (index: number, value: string) =>
    onChange({
      ...poll,
      options: poll.options.map((o, i) => (i === index ? value : o)),
    });

  return (
    <View style={[styles.box, { borderColor: colors.border }]}>
      <View style={styles.header}>
        <Text variant="label">Poll</Text>
        <Button
          title="Remove poll"
          variant="ghost"
          size="sm"
          onPress={onRemove}
        />
      </View>

      {poll.options.map((option, index) => (
        // Options have no identity while editing and never reorder.
        // oxlint-disable-next-line react/no-array-index-key -- see above
        <View key={index} style={styles.optionRow}>
          <TextInput
            value={option}
            onChangeText={(v) => setOption(index, v)}
            placeholder={`Option ${index + 1}`}
            placeholderTextColor={colors.mutedForeground}
            maxLength={POLL_OPTION_MAX_LENGTH}
            accessibilityLabel={`Poll option ${index + 1}`}
            returnKeyType="next"
            style={[
              styles.input,
              { color: colors.foreground, borderColor: colors.input },
            ]}
          />
          {poll.options.length > POLL_MIN_OPTIONS ? (
            <IconButton
              icon={{ ios: "xmark", android: "close" }}
              accessibilityLabel={`Remove option ${index + 1}`}
              size={32}
              color={colors.mutedForeground}
              onPress={() =>
                onChange({
                  ...poll,
                  options: poll.options.filter((_, i) => i !== index),
                })
              }
            />
          ) : null}
        </View>
      ))}

      {poll.options.length < POLL_MAX_OPTIONS ? (
        <Button
          title="Add option"
          variant="ghost"
          size="sm"
          icon={{ ios: "plus", android: "add" }}
          style={styles.start}
          onPress={() => onChange({ ...poll, options: [...poll.options, ""] })}
        />
      ) : null}

      <Text variant="caption" tone="muted">
        Poll length
      </Text>
      <View style={styles.chips} accessibilityRole="radiogroup">
        {POLL_DURATIONS.map((d) => {
          const selected = poll.duration === d;
          return (
            <Pressable
              key={d}
              accessibilityRole="radio"
              accessibilityState={{ selected }}
              onPress={() => onChange({ ...poll, duration: d })}
              style={[
                styles.chip,
                {
                  borderColor: selected ? colors.primary : colors.border,
                  backgroundColor: selected ? colors.primary : "transparent",
                },
              ]}
            >
              <Text
                variant="caption"
                style={{
                  color: selected
                    ? colors.primaryForeground
                    : colors.foreground,
                }}
              >
                {POLL_DURATION_LABELS[d]}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.xl,
    padding: space.md,
    gap: space.sm,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  optionRow: { flexDirection: "row", alignItems: "center", gap: space.xs },
  input: {
    flex: 1,
    minHeight: 40,
    fontFamily: fonts.regular,
    fontSize: 16,
    paddingHorizontal: space.md,
    borderRadius: radius.md,
    borderWidth: 1,
  },
  start: { alignSelf: "flex-start" },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: space.xs },
  chip: {
    minHeight: 32,
    justifyContent: "center",
    paddingHorizontal: space.md,
    borderRadius: radius.full,
    borderWidth: 1,
  },
});
