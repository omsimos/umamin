import type { UiDmMessage } from "@umamin/contracts/dm/client-state";

const isLocal = (m: UiDmMessage) => m.id.startsWith("local:");

/** The newest server message id, or 0 when there is none yet. */
export function newestSeq(messages: UiDmMessage[]): number {
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    const m = messages[i];
    if (m && !isLocal(m)) return Number(m.id);
  }
  return 0;
}

/**
 * Peer messages newer than `sinceSeq`: what the "new messages" pill counts
 * while the reader is scrolled up. My own sends never count.
 */
export function newPeerMessages(
  messages: UiDmMessage[],
  sinceSeq: number,
): number {
  let n = 0;
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    const m = messages[i];
    if (!m || isLocal(m)) continue;
    if (Number(m.id) <= sinceSeq) break;
    if (!m.mine) n += 1;
  }
  return n;
}

/** True when this message starts a new run of one side's messages, which
 *  gets more space above it. */
export function startsRun(messages: UiDmMessage[], index: number): boolean {
  const prev = messages[index - 1];
  return !prev || prev.mine !== messages[index]?.mine;
}

/** The two reactions on a bubble, collapsed when both sides picked the same. */
export function reactionLabel(
  message: Pick<UiDmMessage, "myReaction" | "theirReaction">,
): string | null {
  const { myReaction: mine, theirReaction: theirs } = message;
  if (mine && theirs) return mine === theirs ? `${mine} 2` : `${mine}${theirs}`;
  return mine ?? theirs ?? null;
}
