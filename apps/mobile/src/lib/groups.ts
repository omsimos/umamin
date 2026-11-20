import type { InfiniteData } from "@tanstack/react-query";
import {
  GROUP_TAG_LENGTH,
  type GroupAccent,
  type GroupIcon,
} from "@umamin/contracts/group";
import type { IconName } from "@/components/ui/icon";

/**
 * The SF Symbol and Material Symbol for each group icon. The website draws
 * them with lucide; these are the closest native glyphs.
 */
export const GROUP_ICON_SYMBOLS: Record<GroupIcon, IconName> = {
  anchor: { ios: "sailboat.fill", android: "anchor" },
  atom: { ios: "atom", android: "science" },
  bot: { ios: "cpu", android: "smart_toy" },
  bug: { ios: "ladybug.fill", android: "bug_report" },
  cat: { ios: "cat.fill", android: "pets" },
  cloud: { ios: "cloud.fill", android: "cloud" },
  coffee: { ios: "cup.and.saucer.fill", android: "coffee" },
  crown: { ios: "crown.fill", android: "crown" },
  dog: { ios: "dog.fill", android: "sound_detection_dog_barking" },
  flame: { ios: "flame.fill", android: "local_fire_department" },
  gamepad: { ios: "gamecontroller.fill", android: "sports_esports" },
  gem: { ios: "diamond.fill", android: "diamond" },
  ghost: { ios: "theatermasks.fill", android: "domino_mask" },
  glasses: { ios: "eyeglasses", android: "eyeglasses" },
  "grad-cap": { ios: "graduationcap.fill", android: "school" },
  heart: { ios: "heart.fill", android: "favorite" },
  leaf: { ios: "leaf.fill", android: "eco" },
  mic: { ios: "mic.fill", android: "mic" },
  moon: { ios: "moon.fill", android: "dark_mode" },
  music: { ios: "music.note", android: "music_note" },
  pencil: { ios: "pencil", android: "edit" },
  pizza: { ios: "fork.knife", android: "local_pizza" },
  rocket: { ios: "airplane", android: "rocket_launch" },
  shield: { ios: "shield.fill", android: "shield" },
  skull: { ios: "exclamationmark.octagon.fill", android: "skull" },
  snowflake: { ios: "snowflake", android: "ac_unit" },
  sparkles: { ios: "sparkles", android: "auto_awesome" },
  star: { ios: "star.fill", android: "star" },
  sun: { ios: "sun.max.fill", android: "light_mode" },
  swords: { ios: "figure.fencing", android: "swords" },
  trophy: { ios: "trophy.fill", android: "trophy" },
  zap: { ios: "bolt.fill", android: "bolt" },
};

const FALLBACK_SYMBOL: IconName = { ios: "person.3.fill", android: "groups" };

/** An unknown icon (allowlist drift) falls back to a generic group glyph. */
export function groupIconSymbol(icon: string): IconName {
  return GROUP_ICON_SYMBOLS[icon as GroupIcon] ?? FALLBACK_SYMBOL;
}

// The Tailwind 500 shades the website's GROUP_ACCENT_CLASSES use.
export const GROUP_ACCENT_COLORS: Record<GroupAccent, string> = {
  rose: "#ff2056",
  amber: "#fe9a00",
  emerald: "#00bc7d",
  sky: "#00a6f4",
  violet: "#8e51ff",
  pink: "#f6339a",
};

/** The accent tint, or null for none or an unknown one (render untinted). */
export function groupAccentColor(accent: string | null): string | null {
  if (!accent) return null;
  return GROUP_ACCENT_COLORS[accent as GroupAccent] ?? null;
}

/** Keeps a tag field to 4 uppercase letters or numbers as the user types. */
export function sanitizeTagInput(raw: string): string {
  return raw
    .replace(/[^a-zA-Z0-9]/g, "")
    .toUpperCase()
    .slice(0, GROUP_TAG_LENGTH);
}

export function memberCountLabel(count: number): string {
  return `${count} ${count === 1 ? "member" : "members"}`;
}

/** Drops matching rows from every page of a cached infinite list. */
export function removeFromPages<
  Page extends { data: unknown[]; nextCursor: string | null },
  Param,
>(
  data: InfiniteData<Page, Param> | undefined,
  drop: (row: Page["data"][number]) => boolean,
): InfiniteData<Page, Param> | undefined {
  if (!data) return data;
  return {
    ...data,
    pages: data.pages.map((page) => ({
      ...page,
      data: page.data.filter((row) => !drop(row)),
    })),
  };
}

/** "@josh" or "josh" from the invite field, as a bare username. */
export function inviteUsername(raw: string): string {
  return raw.trim().replace(/^@+/, "").trim();
}

/**
 * The member count to show. The group read is edge-cached for a couple of
 * minutes, but the member list is not, so once the whole list is loaded its
 * length is the fresher number. A partly loaded list can only raise it.
 */
export function liveMemberCount(
  cached: number,
  loaded: number,
  listComplete: boolean,
): number {
  return listComplete ? loaded : Math.max(cached, loaded);
}
