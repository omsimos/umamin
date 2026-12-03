/**
 * Whether the app should confirm a copy with its own toast. Android 13 (API
 * 33) and later shows a system preview of whatever was copied, so a toast that
 * only says "copied" repeats it. A toast that adds an instruction still shows.
 */
export function showsCopyToast(
  os: string,
  version: number | string,
  addsInstruction = false,
): boolean {
  if (addsInstruction) return true;
  return !(os === "android" && Number(version) >= 33);
}
