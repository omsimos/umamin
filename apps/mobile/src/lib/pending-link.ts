// A link tapped while signed out, held until sign-in so the person lands
// where they were going instead of on the feed. In memory only: a link from
// before the app was killed isn't worth resurrecting.
let pending: string | null = null;

export function setPendingLink(route: string) {
  pending = route;
}

export function takePendingLink(): string | null {
  const route = pending;
  pending = null;
  return route;
}
