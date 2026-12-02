/** The Appearance setting. "system" follows the phone's light or dark mode. */
export type AppearancePref = "system" | "light" | "dark";

export const APPEARANCE_OPTIONS: { value: AppearancePref; label: string }[] = [
  { value: "system", label: "System" },
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
];

/** A stored value, falling back to "system" for anything unknown or missing. */
export function parseAppearancePref(
  raw: string | null | undefined,
): AppearancePref {
  return raw === "light" || raw === "dark" ? raw : "system";
}

/** What Appearance.setColorScheme takes: "auto" drops the app's override. */
export function colorSchemeOverride(
  pref: AppearancePref,
): "light" | "dark" | "auto" {
  return pref === "system" ? "auto" : pref;
}
