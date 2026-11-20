import type { ProTheme } from "@umamin/contracts/pro";
import type { StreakTier } from "@umamin/contracts/streak";

// Converted from the OKLCH tokens in packages/ui/src/styles/globals.css
// (`:root` and `.dark`), because React Native has no OKLCH. The light primary
// is outside sRGB and clips to #ff00a9, which is also what browsers render.
// Update both files together.
export const palette = {
  light: {
    background: "#ffffff",
    foreground: "#09090b",
    card: "#ffffff",
    cardForeground: "#09090b",
    primary: "#ff00a9",
    primaryForeground: "#fff1f2",
    secondary: "#f4f4f5",
    secondaryForeground: "#18181b",
    muted: "#f4f4f5",
    mutedForeground: "#71717b",
    accent: "#f4f4f5",
    accentForeground: "#18181b",
    destructive: "#e7000b",
    border: "#e4e4e7",
    input: "#e4e4e7",
    ring: "#ff00a9",
  },
  dark: {
    background: "#111113",
    foreground: "#fafafa",
    card: "#18181b",
    cardForeground: "#fafafa",
    primary: "#db0091",
    primaryForeground: "#fff1f2",
    secondary: "#27272a",
    secondaryForeground: "#fafafa",
    muted: "#27272a",
    mutedForeground: "#9f9fa9",
    accent: "#27272a",
    accentForeground: "#fafafa",
    destructive: "#ff6467",
    border: "rgba(255, 255, 255, 0.1)",
    input: "rgba(255, 255, 255, 0.15)",
    ring: "#ff00a9",
  },
} as const;

export type Colors = { [K in keyof (typeof palette)["light"]]: string };

// The Pro profile themes from globals.css (.profile-theme-*). Like the
// website, a theme only recolors primary inside that person's profile and
// send page.
export const proThemePalette: Record<
  ProTheme,
  {
    light: [primary: string, onPrimary: string];
    dark: [primary: string, onPrimary: string];
  }
> = {
  ocean: { light: ["#0072d5", "#f8f8f8"], dark: ["#2c90e8", "#f8f8f8"] },
  forest: { light: ["#008a48", "#f8f8f8"], dark: ["#00a159", "#f8f8f8"] },
  ember: { light: ["#d84a00", "#f8f8f8"], dark: ["#e86518", "#f8f8f8"] },
  orchid: { light: ["#913fd5", "#f8f8f8"], dark: ["#ab6aea", "#f8f8f8"] },
  gold: { light: ["#cd9c1f", "#312100"], dark: ["#e0af3b", "#312100"] },
  mono: { light: ["#222222", "#f8f8f8"], dark: ["#dedede", "#161616"] },
};

// The streak bolt per tier, the Tailwind 4 colors apps/web's
// components/streak.tsx uses (amber, orange, red, violet 500). streakTier()
// from @umamin/contracts/streak picks the tier.
export const streakColors: Record<StreakTier, string> = {
  base: "#fe9a00",
  week: "#ff6900",
  month: "#fb2c36",
  quarter: "#8e51ff",
};

export const radius = { sm: 6, md: 8, lg: 10, xl: 14, full: 999 } as const;
export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;

// Loaded in the root layout. Geist for all text, Archivo for display type,
// matching apps/web. The website widens Archivo to 112%, so the app ships
// static cuts at that width (assets/fonts/README.md).
export const fonts = {
  regular: "Geist_400Regular",
  medium: "Geist_500Medium",
  semibold: "Geist_600SemiBold",
  bold: "Geist_700Bold",
  mono: "GeistMono_400Regular",
  display: "ArchivoExpanded-ExtraBold",
  /** The "umamin" wordmark, bold like the website's. */
  wordmark: "ArchivoExpanded-Bold",
  /** Note text, which the website sets in its display face. */
  note: "ArchivoExpanded-Regular",
} as const;
