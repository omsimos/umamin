// Umamin Pro. It was sold as a one-time purchase that set user.proUntil, and
// is no longer sold. The helpers below only read an existing horizon: anyone
// whose proUntil is still in the future keeps the badge and profile theme.

export const PRO_REQUIRED_ERROR = "This perk needs an active Umamin Pro.";

// Profile theme tokens — a fixed, curated palette (never arbitrary CSS; the
// stored value is validated against this list on write AND on render). Each
// token maps to a scoped CSS-variable class in globals.css that recolors the
// primary/ring tokens on the wearer's profile and /to pages; the class map
// lives in components/pro-flair.tsx.
export const PRO_THEMES = [
  "ocean",
  "forest",
  "ember",
  "orchid",
  "gold",
  "mono",
] as const;
export type ProTheme = (typeof PRO_THEMES)[number];

/**
 * The theme to render for a profile, or null. Entitlement is re-checked here
 * (not just at write time): the stored preference survives a Pro lapse but
 * renders nothing until renewal — the equippedGroupId dangling-ref pattern.
 * Unknown stored tokens also resolve to null.
 */
export function activeProTheme(
  user?: {
    proUntil?: Date | string | null;
    profileTheme?: string | null;
  } | null,
  now: number = Date.now(),
): ProTheme | null {
  if (!hasUmaminPro(user?.proUntil, now)) return null;
  const theme = user?.profileTheme;
  return theme && (PRO_THEMES as readonly string[]).includes(theme)
    ? (theme as ProTheme)
    : null;
}

/**
 * Whether a Pro horizon is still in the future. Mirrors hasUmaminPlus: a
 * client-side gate only — anything Pro actually protects must re-check
 * server-side against the user row.
 */
export function hasUmaminPro(
  proUntil?: Date | string | null,
  now: number = Date.now(),
): boolean {
  if (!proUntil) return false;

  const until = new Date(proUntil);
  if (Number.isNaN(until.getTime())) return false;

  return until.getTime() > now;
}
