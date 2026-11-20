import {
  GROUP_ACCENTS,
  GROUP_DESCRIPTION_MAX_LENGTH,
  GROUP_ICONS,
  GROUP_NAME_MAX_LENGTH,
  GROUP_TAG_LENGTH,
  type GroupAccent,
  type GroupIcon,
} from "@umamin/contracts/group";
import { usePreventRemove } from "expo-router";
import { useState } from "react";
import {
  Alert,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  COMPOSER_PRESENTATION,
  useComposerTopInset,
} from "@/components/composer-presentation";
import { useKeyboardInset } from "@/components/post/use-keyboard-visible";
import { Button, Icon, Text, TextField } from "@/components/ui";
import {
  GROUP_ACCENT_COLORS,
  GROUP_ICON_SYMBOLS,
  sanitizeTagInput,
} from "@/lib/groups";
import { haptics } from "@/lib/haptics";
import { useTheme } from "@/theme/theme";
import { fonts, radius, space } from "@/theme/tokens";
import { GroupGlyph } from "./group-glyph";

/** Create and edit open as a native form sheet. Android draws no header in
 *  a sheet, so the form renders its own title row. */
export const GROUP_SHEET_OPTIONS = COMPOSER_PRESENTATION;

export type GroupFormValues = {
  name: string;
  description: string;
  tag: string;
  icon: GroupIcon;
  accent: GroupAccent | null;
};

/**
 * The create and edit form. The tag is editable only when creating, because
 * the server never changes it afterwards.
 */
export function GroupForm({
  title,
  subtitle,
  initial,
  tagEditable,
  submitLabel,
  submitting,
  saved = false,
  error,
  onSubmit,
  onCancel,
}: {
  title: string;
  subtitle: string;
  initial: GroupFormValues;
  tagEditable: boolean;
  submitLabel: string;
  submitting: boolean;
  // Set once the save landed, so closing the sheet doesn't ask to discard.
  saved?: boolean;
  error: string | null;
  onSubmit: (values: GroupFormValues) => void;
  onCancel: () => void;
}) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const [values, setValues] = useState(initial);
  // The values the sheet opened with; an edit screen's `initial` is rebuilt
  // on every render.
  const [start] = useState(initial);
  const dirty = JSON.stringify(values) !== JSON.stringify(start);
  const keyboardInset = useKeyboardInset();
  const topInset = useComposerTopInset();

  // Ask before a swipe, the back button or Cancel throws the changes away.
  usePreventRemove(dirty && !saved, ({ repeat }) => {
    if (submitting) return;
    Alert.alert("Discard your changes?", undefined, [
      { text: "Keep editing", style: "cancel" },
      { text: "Discard", style: "destructive", onPress: repeat },
    ]);
  });
  const set = <K extends keyof GroupFormValues>(
    key: K,
    value: GroupFormValues[K],
  ) => setValues((v) => ({ ...v, [key]: value }));

  const tagValid = /^[A-Z0-9]{4}$/.test(values.tag);
  const canSubmit = !submitting && values.name.trim().length > 0 && tagValid;

  return (
    <ScrollView
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="interactive"
      // iOS moves the content above the keyboard itself. Android doesn't, and
      // the sheet runs to the bottom edge, so it pads by the keyboard height.
      automaticallyAdjustKeyboardInsets
      contentContainerStyle={[
        styles.content,
        {
          paddingTop: space.lg + topInset,
          paddingBottom:
            insets.bottom +
            space.xl +
            (Platform.OS === "android" ? keyboardInset : 0),
        },
      ]}
    >
      <View style={styles.titleRow}>
        <Button title="Cancel" variant="ghost" size="sm" onPress={onCancel} />
        <Text variant="heading" accessibilityRole="header">
          {title}
        </Text>
        <View style={styles.titleSpacer} />
      </View>

      <View style={styles.preview}>
        <GroupGlyph icon={values.icon} accent={values.accent} size={64} />
        <Text variant="small" tone="muted" style={styles.center}>
          {subtitle}
        </Text>
      </View>

      <TextField
        label="Name"
        value={values.name}
        onChangeText={(t) => set("name", t)}
        maxLength={GROUP_NAME_MAX_LENGTH}
        showCounter
        placeholder="The Bros"
        autoComplete="off"
        editable={!submitting}
      />

      {tagEditable ? (
        <TextField
          label="Tag"
          value={values.tag}
          onChangeText={(t) => set("tag", sanitizeTagInput(t))}
          maxLength={GROUP_TAG_LENGTH}
          placeholder="BROS"
          autoCapitalize="characters"
          autoCorrect={false}
          autoComplete="off"
          spellCheck={false}
          editable={!submitting}
          hint="4 letters or numbers. It shows next to your name and can't be changed later."
          style={{ fontFamily: fonts.mono, letterSpacing: 4 }}
        />
      ) : (
        <View style={styles.field}>
          <Text variant="label" tone="muted">
            Tag
          </Text>
          <Text style={{ fontFamily: fonts.mono, letterSpacing: 4 }}>
            {values.tag}
          </Text>
          <Text variant="caption" tone="muted">
            A group's tag can't be changed.
          </Text>
        </View>
      )}

      <TextField
        label="Description (optional)"
        value={values.description}
        onChangeText={(t) => set("description", t)}
        maxLength={GROUP_DESCRIPTION_MAX_LENGTH}
        showCounter
        multiline
        placeholder="What's this group about?"
        editable={!submitting}
      />

      <View style={styles.field}>
        <Text variant="label" tone="muted">
          Icon
        </Text>
        <View style={styles.grid} accessibilityRole="radiogroup">
          {GROUP_ICONS.map((icon) => {
            const picked = values.icon === icon;
            return (
              <Pressable
                key={icon}
                accessibilityRole="radio"
                accessibilityLabel={icon.replace("-", " ")}
                accessibilityState={{ selected: picked }}
                disabled={submitting}
                onPress={() => {
                  haptics.tap();
                  set("icon", icon);
                }}
                style={[
                  styles.iconCell,
                  {
                    backgroundColor: picked ? colors.secondary : "transparent",
                    borderColor: picked ? colors.ring : colors.border,
                  },
                ]}
              >
                <Icon
                  name={GROUP_ICON_SYMBOLS[icon]}
                  size={22}
                  color={
                    picked
                      ? (values.accent && GROUP_ACCENT_COLORS[values.accent]) ||
                        colors.foreground
                      : colors.mutedForeground
                  }
                />
              </Pressable>
            );
          })}
        </View>
      </View>

      <View style={styles.field}>
        <Text variant="label" tone="muted">
          Color
        </Text>
        <View style={styles.swatches} accessibilityRole="radiogroup">
          <Pressable
            accessibilityRole="radio"
            accessibilityLabel="No color"
            accessibilityState={{ selected: values.accent === null }}
            disabled={submitting}
            onPress={() => set("accent", null)}
            style={[
              styles.swatch,
              {
                backgroundColor: colors.muted,
                borderColor:
                  values.accent === null ? colors.ring : "transparent",
              },
            ]}
          >
            <Icon
              name={{ ios: "nosign", android: "block" }}
              size={16}
              color={colors.mutedForeground}
            />
          </Pressable>
          {GROUP_ACCENTS.map((accent) => (
            <Pressable
              key={accent}
              accessibilityRole="radio"
              accessibilityLabel={
                accent.charAt(0).toUpperCase() + accent.slice(1)
              }
              accessibilityState={{ selected: values.accent === accent }}
              disabled={submitting}
              onPress={() => {
                haptics.tap();
                set("accent", accent);
              }}
              style={[
                styles.swatch,
                {
                  borderColor:
                    values.accent === accent ? colors.ring : "transparent",
                },
              ]}
            >
              <View
                style={[
                  styles.swatchFill,
                  { backgroundColor: GROUP_ACCENT_COLORS[accent] },
                ]}
              />
            </Pressable>
          ))}
        </View>
      </View>

      {error ? (
        <Text
          variant="small"
          tone="destructive"
          accessibilityLiveRegion="polite"
        >
          {error}
        </Text>
      ) : null}

      <Button
        title={submitLabel}
        loading={submitting}
        disabled={!canSubmit}
        fullWidth
        size="lg"
        onPress={() => onSubmit(values)}
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: space.lg, gap: space.lg },
  titleRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  titleSpacer: { width: 72 },
  preview: { alignItems: "center", gap: space.sm },
  center: { textAlign: "center" },
  field: { gap: space.xs },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: space.sm },
  iconCell: {
    width: 44,
    height: 44,
    borderRadius: radius.lg,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  swatches: { flexDirection: "row", flexWrap: "wrap", gap: space.sm },
  swatch: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
  },
  swatchFill: { width: 28, height: 28, borderRadius: 14 },
});
