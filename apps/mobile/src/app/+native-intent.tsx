import { routeNeedsSession, systemLinkRoute } from "@/lib/deep-link";
import { setPendingLink } from "@/lib/pending-link";
import { loadSession } from "@/lib/token-store";

// Every URL the system opens the app with passes through here: universal
// links, the umamin:// scheme, and also the dev client's and sign-in
// providers' own URLs, which must go through unchanged.
export async function redirectSystemPath({
  path,
}: {
  path: string;
  initial: boolean;
}): Promise<string | null> {
  try {
    const route = systemLinkRoute(path);
    if (route === undefined) return path;
    if (route === null) return null;
    // A signed-out tap would hit the auth gate and lose its target. Keep it
    // and open it once they sign in.
    if (routeNeedsSession(route) && !(await loadSession())) {
      setPendingLink(route);
      return "/";
    }
    return route;
  } catch {
    // Throwing here can crash the app on launch.
    return path;
  }
}
