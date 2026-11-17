import { hasUmaminPro } from "./pro";

/**
 * Umamin+ — perks (avatar shine, polls, group creation) unlocked once an
 * account is over a year old. Client-side gate only; mutations re-check
 * server-side.
 */
export function hasUmaminPlus(createdAt?: Date | string | null) {
  if (!createdAt) return false;

  const createdDate = new Date(createdAt);
  if (Number.isNaN(createdDate.getTime())) return false;

  const oneYearAgo = new Date();
  oneYearAgo.setFullYear(oneYearAgo.getFullYear() - 1);

  return createdDate <= oneYearAgo;
}

/**
 * Plus standing — account age OR an active Pro, since Pro includes everything
 * in Plus. Drives both the functional perks (polls, group creation) and the
 * avatar shine, so the two can never disagree about who counts as Plus.
 * Client-side gate only; mutations re-check via server-lib/content.ts
 * hasPlusPerks.
 */
export function hasPlusFeatures(
  user?: {
    createdAt?: Date | string | null;
    proUntil?: Date | string | null;
  } | null,
) {
  return hasUmaminPlus(user?.createdAt) || hasUmaminPro(user?.proUntil);
}
