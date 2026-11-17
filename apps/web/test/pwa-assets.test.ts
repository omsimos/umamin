import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { THEME_COLOR } from "@/components/theme-color";
import { appleSplashLinks } from "@/lib/seo";

// The installable surface is a set of files that reference each other by
// path and nothing type-checks the links: a renamed icon breaks install
// silently, a missing precache entry aborts the service worker install, and a
// mis-sized launch image is ignored by iOS without a word.
const ROOT = join(import.meta.dirname, "..");
const PUBLIC = join(ROOT, "public");

const read = (path: string) => readFileSync(join(ROOT, path), "utf8");
const publicFileExists = (url: string) => existsSync(join(PUBLIC, url));

const manifest = JSON.parse(read("public/manifest.webmanifest")) as {
  start_url: string;
  theme_color: string;
  background_color: string;
  icons: Array<{ src: string; sizes: string; purpose?: string }>;
  shortcuts: Array<{ url: string; icons: Array<{ src: string }> }>;
  screenshots: Array<{ src: string; sizes: string }>;
};

// PNG IHDR: width and height are the two big-endian u32s after the 16-byte
// signature + chunk header.
function pngSize(path: string): [number, number] {
  const buf = readFileSync(path);
  return [buf.readUInt32BE(16), buf.readUInt32BE(20)];
}

describe("web app manifest", () => {
  it("points every icon, shortcut icon and screenshot at a real file", () => {
    const srcs = [
      ...manifest.icons.map((i) => i.src),
      ...manifest.shortcuts.flatMap((s) => s.icons.map((i) => i.src)),
      ...manifest.screenshots.map((s) => s.src),
    ];
    expect(srcs.length).toBeGreaterThan(0);
    expect(srcs.filter((src) => !publicFileExists(src))).toEqual([]);
  });

  it("declares icon and screenshot sizes that match the PNG headers", () => {
    for (const asset of [...manifest.icons, ...manifest.screenshots]) {
      const [w, h] = pngSize(join(PUBLIC, asset.src));
      expect(`${asset.src} ${w}x${h}`).toBe(`${asset.src} ${asset.sizes}`);
    }
  });

  it("routes every shortcut to a registered path", () => {
    const routeTree = read("src/routeTree.gen.ts");
    for (const { url } of manifest.shortcuts) {
      expect(routeTree, `no route for shortcut ${url}`).toContain(`'${url}'`);
    }
  });

  it("uses the app's dark background for the splash and chrome tint", () => {
    // A different value shows as a seam between the OS splash / status bar
    // and the first paint; the iOS launch images are generated from the same
    // token (store-assets/splash-gen.py).
    expect(manifest.theme_color).toBe(THEME_COLOR.dark);
    expect(manifest.background_color).toBe(THEME_COLOR.dark);
  });
});

describe("service worker", () => {
  const sw = read("public/sw.js");

  it("precaches only files that exist (a missing one aborts install)", () => {
    const list = sw.match(/const PRECACHE_URLS = \[([^\]]+)\]/)?.[1];
    expect(list).toBeTruthy();
    const urls = [...(list ?? "").matchAll(/"([^"]+)"/g)].map((m) => m[1]);
    // The named OFFLINE_URL constant is spliced in by reference.
    const offline = sw.match(/const OFFLINE_URL = "([^"]+)"/)?.[1];
    expect(offline).toBeTruthy();
    const all = [offline as string, ...urls];
    expect(all.filter((u) => !publicFileExists(u))).toEqual([]);
  });

  it("never caches the manifest start_url (offline launch gets offline.html)", () => {
    // A cached start_url would be private HTML kept for the shared device;
    // keeping it off the allowlist sends an offline launch of the installed
    // app to offline.html instead of the browser's error page.
    const paths = sw.match(
      /const CACHEABLE_NAVIGATION_PATHS = new Set\(\[([^\]]+)\]\)/,
    )?.[1];
    const list = [...(paths ?? "").matchAll(/"([^"]+)"/g)].map((m) => m[1]);
    expect(list.length).toBeGreaterThan(0);
    expect(list).not.toContain(manifest.start_url);
  });
});

describe("iOS launch images", () => {
  it("ships a correctly sized PNG for every declared device", () => {
    expect(appleSplashLinks.length).toBeGreaterThan(0);
    for (const link of appleSplashLinks) {
      const file = join(PUBLIC, link.href);
      expect(existsSync(file), `missing ${link.href}`).toBe(true);
      const [w, h] = pngSize(file);
      expect(`${link.href} ${w}x${h}`).toBe(
        `${link.href} ${link.href
          .match(/(\d+)-(\d+)\.png$/)
          ?.slice(1)
          .join("x")}`,
      );
    }
  });
});

// iOS universal links. Apple reads `components` top to bottom and stops at the
// first match, so an exclude listed after a broader include never applies.
describe("apple-app-site-association", () => {
  const aasa = JSON.parse(
    read("public/.well-known/apple-app-site-association"),
  ) as {
    applinks: {
      details: Array<{
        appIDs: string[];
        components: Array<{ "/": string; exclude?: boolean }>;
      }>;
    };
  };
  const [detail] = aasa.applinks.details;
  const components = detail?.components ?? [];

  const firstMatch = (path: string) =>
    components.find((c) => {
      const pattern = c["/"]
        .replace(/[.+^${}()|[\]\\]/g, "\\$&")
        .replace(/\*/g, ".*")
        .replace(/\?/g, ".");
      return new RegExp(`^${pattern}$`).test(path);
    });

  it("names the same app id as the Android package", () => {
    const assetlinks = JSON.parse(
      read("public/.well-known/assetlinks.json"),
    ) as Array<{ target: { package_name: string } }>;
    const pkg = assetlinks[0]?.target.package_name;
    expect(detail?.appIDs).toHaveLength(1);
    expect(detail?.appIDs[0]?.split(".").slice(1).join(".")).toBe(pkg);
  });

  it.each([
    "/to/alice",
    "/user/alice",
    "/post/abc",
    "/inbox",
    "/inbox/abc",
    "/inbox/chats/alice",
    "/groups",
    "/groups/ABCD",
    "/notifications",
    "/leaderboard",
  ])("opens %s in the app", (path) => {
    const match = firstMatch(path);
    expect(match).toBeDefined();
    expect(match?.exclude).not.toBe(true);
  });

  it.each(["/chat", "/chat/abc", "/feed", "/login"])(
    "leaves %s on the web",
    (path) => {
      expect(firstMatch(path)?.exclude ?? true).toBe(true);
    },
  );

  it("is served as JSON", () => {
    expect(read("public/_headers")).toMatch(
      /^\/\.well-known\/apple-app-site-association\n\s+Content-Type: application\/json$/m,
    );
  });
});
