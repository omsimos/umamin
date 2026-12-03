// Client-safe feature-flag surface. Values are resolved in the Worker
// (server-lib/flags.ts) and read here through /api/flags — posthog-js never
// evaluates a flag, so nothing depends on the lazily-loaded SDK.

/**
 * Turns classifier labels on: covers severe posts, comments and notes, collapses
 * drama for viewers who hide it, and down-ranks both in Hot. It is a GLOBAL
 * switch, resolved with no viewer, because the label is baked into shared
 * cached pages and the Hot list. Off means shadow mode: content is still
 * classified and stored, nothing changes for users. The opt-in private message
 * filter does not depend on it (the receiver chose it).
 */
export const FLAG_CONTENT_MODERATION = "content-moderation";

/**
 * Umamin Chat on this app (/chat, the Durable Object rooms). A GLOBAL switch
 * resolved with no viewer, like content moderation: chat is anonymous, so
 * there is no stable viewer to bucket. It gates the routes and the socket
 * upgrades, so it doubles as a kill switch.
 */
export const FLAG_UMAMIN_CHAT = "umamin-chat";

/**
 * Direct messages (the Chats tab in /inbox, the DmRoom Durable Objects). A
 * GLOBAL switch resolved with no viewer: a conversation has two people, and a
 * per-viewer rollout would let one side message someone who can't open it.
 */
export const FLAG_UMAMIN_DM = "umamin-dm";
