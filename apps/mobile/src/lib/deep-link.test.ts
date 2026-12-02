import { describe, expect, it } from "vitest";
import {
  appRouteForUrl,
  notificationPath,
  routeNeedsSession,
  systemLinkRoute,
} from "./deep-link";

describe("appRouteForUrl", () => {
  it("keeps paths the app has screens for", () => {
    expect(appRouteForUrl("/inbox/abc123")).toBe("/inbox/abc123");
    expect(appRouteForUrl("/user/josh")).toBe("/user/josh");
    expect(appRouteForUrl("/post/p_1")).toBe("/post/p_1");
    expect(appRouteForUrl("/groups/devs")).toBe("/groups/devs");
    expect(appRouteForUrl("/to/josh")).toBe("/to/josh");
    expect(appRouteForUrl("/notifications")).toBe("/notifications");
    expect(appRouteForUrl("/notes")).toBe("/notes");
    expect(appRouteForUrl("/settings")).toBe("/settings");
    expect(appRouteForUrl("/inbox/chats/josh")).toBe("/inbox/chats/josh");
  });

  it("opens the groups list, and a removed group chat's group", () => {
    expect(appRouteForUrl("/groups")).toBe("/groups");
    expect(appRouteForUrl("/groups/devs/chat")).toBe("/groups/devs");
    expect(appRouteForUrl("/groups/devs/members")).toBe("/notifications");
  });

  it("keeps a known inbox tab and drops an unknown one", () => {
    expect(appRouteForUrl("/inbox?tab=sent")).toBe("/inbox?tab=sent");
    expect(appRouteForUrl("/inbox?tab=chats")).toBe("/inbox?tab=chats");
    expect(appRouteForUrl("/inbox?tab=evil")).toBe("/inbox");
    expect(appRouteForUrl("/inbox")).toBe("/inbox");
  });

  it("ignores Umamin Chat", () => {
    expect(appRouteForUrl("/chat")).toBeNull();
    expect(appRouteForUrl("/chat/session")).toBeNull();
    expect(appRouteForUrl("https://www.umamin.link/chat")).toBeNull();
  });

  it("sends unknown paths to the Activity tab", () => {
    expect(appRouteForUrl("/tiers")).toBe("/notifications");
    expect(appRouteForUrl("/")).toBe("/notifications");
    expect(appRouteForUrl("")).toBe("/notifications");
    expect(appRouteForUrl(undefined)).toBe("/notifications");
    expect(appRouteForUrl("/user/a/b")).toBe("/notifications");
  });

  it("reads full site URLs and the app scheme", () => {
    expect(appRouteForUrl("https://www.umamin.link/inbox/xyz")).toBe(
      "/inbox/xyz",
    );
    expect(appRouteForUrl("https://dev.umamin.link/post/42?ref=1#top")).toBe(
      "/post/42",
    );
    expect(appRouteForUrl("umamin://inbox/xyz")).toBe("/inbox/xyz");
  });

  it("refuses other hosts and malformed segments", () => {
    expect(appRouteForUrl("https://evil.example/inbox/xyz")).toBe(
      "/notifications",
    );
    expect(appRouteForUrl("javascript:alert(1)")).toBe("/notifications");
    expect(appRouteForUrl("/inbox/..%2Fsettings")).toBe("/notifications");
    expect(appRouteForUrl("/user/has space")).toBe("/notifications");
  });

  it("strips the @ from profile handles", () => {
    expect(appRouteForUrl("/user/@josh")).toBe("/user/josh");
    expect(appRouteForUrl("/user/%40josh")).toBe("/user/josh");
  });

  it("tolerates trailing and doubled slashes", () => {
    expect(appRouteForUrl("/inbox/abc/")).toBe("/inbox/abc");
    expect(appRouteForUrl("//inbox//abc")).toBe("/inbox/abc");
  });
});

describe("notificationPath", () => {
  const actor = {
    id: "u1",
    username: "josh",
    displayName: null,
    imageUrl: null,
  };

  it("opens the post for activity on it", () => {
    expect(
      notificationPath({ type: "like", targetId: "p1", actor: null }),
    ).toBe("/post/p1");
    expect(
      notificationPath({ type: "vote", targetId: "p2", actor: null }),
    ).toBe("/post/p2");
  });

  it("opens the follower's profile, or nothing when the account is gone", () => {
    expect(notificationPath({ type: "follow", targetId: "", actor })).toBe(
      "/user/josh",
    );
    expect(
      notificationPath({ type: "follow", targetId: "", actor: null }),
    ).toBeNull();
  });

  it("opens the conversation for replies and thread follow-ups", () => {
    expect(notificationPath({ type: "reply", targetId: "m1", actor })).toBe(
      "/inbox/m1",
    );
    expect(notificationPath({ type: "reply", targetId: "", actor })).toBe(
      "/inbox?tab=sent",
    );
    expect(
      notificationPath({ type: "thread", targetId: "m2", actor: null }),
    ).toBe("/inbox/m2");
    expect(
      notificationPath({ type: "message", targetId: "", actor: null }),
    ).toBe("/inbox");
  });
});

describe("systemLinkRoute", () => {
  it("maps universal links and the app scheme", () => {
    expect(systemLinkRoute("https://www.umamin.app/post/42")).toBe("/post/42");
    expect(systemLinkRoute("https://www.umamin.link/post/42")).toBe("/post/42");
    expect(systemLinkRoute("https://umamin.link/groups/devs/chat")).toBe(
      "/groups/devs",
    );
    expect(systemLinkRoute("umamin://user/josh")).toBe("/user/josh");
  });

  it("stays put for Umamin Chat", () => {
    expect(systemLinkRoute("https://www.umamin.link/chat")).toBeNull();
  });

  // A plain launch reaches +native-intent as the app's root URL. It used to
  // fall through to the Activity tab.
  it("opens the Feed for a launch with no link", () => {
    expect(systemLinkRoute("umamin:///")).toBe("/feed");
    expect(systemLinkRoute("umamin://")).toBe("/feed");
    expect(systemLinkRoute("https://www.umamin.link/")).toBe("/feed");
  });

  // The dev client and sign-in providers open the app with their own URLs.
  it("leaves every other URL alone", () => {
    expect(
      systemLinkRoute(
        "exp+umamin://expo-development-client/?url=http%3A%2F%2F192.168.1.2%3A8081",
      ),
    ).toBeUndefined();
    expect(systemLinkRoute("https://evil.example/post/42")).toBeUndefined();
    expect(systemLinkRoute("/post/42")).toBeUndefined();
  });
});

describe("routeNeedsSession", () => {
  it("lets only the send page open signed out", () => {
    expect(routeNeedsSession("/to/josh")).toBe(false);
    expect(routeNeedsSession("/post/42")).toBe(true);
    expect(routeNeedsSession("/inbox")).toBe(true);
  });
});
