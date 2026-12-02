/**
 * Parses the comma-separated verified-user list (the website's
 * VITE_VERIFIED_USERS). Usernames are compared lowercased and trimmed, so a
 * stray space or capital in the env value can't hide someone's badge.
 */
export function parseVerifiedUsers(
  raw: string | null | undefined,
): ReadonlySet<string> {
  const names = new Set<string>();
  for (const part of (raw ?? "").split(",")) {
    const name = part.trim().replace(/^@/, "").toLowerCase();
    if (name) names.add(name);
  }
  return names;
}

export function isVerifiedUser(
  verified: ReadonlySet<string>,
  username: string | null | undefined,
): boolean {
  if (!username) return false;
  return verified.has(username.trim().toLowerCase());
}
