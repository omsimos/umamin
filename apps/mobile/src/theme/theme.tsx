import { activeProTheme } from "@umamin/contracts/pro";
import { createContext, type ReactNode, use, useMemo } from "react";
import { useColorScheme } from "react-native";
// Applies the saved Appearance setting before anything renders.
import "@/lib/appearance";
import { type Colors, palette, proThemePalette } from "./tokens";

export type Theme = { scheme: "light" | "dark"; colors: Colors };

const ThemeContext = createContext<Theme | null>(null);

function baseTheme(scheme: "light" | "dark"): Theme {
  return { scheme, colors: { ...palette[scheme] } };
}

/**
 * Follows the system light/dark setting, like the website's default, unless
 * Settings > Appearance overrides it (through Appearance.setColorScheme).
 */
export function ThemeProvider({ children }: { children: ReactNode }) {
  const scheme = useColorScheme() === "dark" ? "dark" : "light";
  const theme = useMemo(() => baseTheme(scheme), [scheme]);
  return <ThemeContext value={theme}>{children}</ThemeContext>;
}

/**
 * Recolors primary for one person's Pro profile theme, the same scope as the
 * website's .profile-theme-* wrapper. Pass the profile user (its
 * `profileTheme` and `proUntil`); an expired Pro falls back to the brand
 * colors.
 */
export function ProfileThemeProvider({
  user,
  children,
}: {
  user: Parameters<typeof activeProTheme>[0];
  children: ReactNode;
}) {
  const parent = useTheme();
  const active = activeProTheme(user);
  const theme = useMemo(() => {
    if (!active) return parent;
    const [primary, onPrimary] = proThemePalette[active][parent.scheme];
    return {
      ...parent,
      colors: {
        ...parent.colors,
        primary,
        primaryForeground: onPrimary,
        ring: primary,
      },
    };
  }, [parent, active]);
  return <ThemeContext value={theme}>{children}</ThemeContext>;
}

export function useTheme(): Theme {
  const theme = use(ThemeContext);
  if (!theme) throw new Error("useTheme must be used inside ThemeProvider");
  return theme;
}
