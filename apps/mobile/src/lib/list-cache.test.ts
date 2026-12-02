import type { InfiniteData } from "@tanstack/react-query";
import type {
  MessagesResponse,
  MessageWithReceiver,
  NoteItem,
  NotesResponse,
} from "@umamin/contracts/types";
import { describe, expect, it } from "vitest";
import { patchMessage, patchNote, uniqueById, upsertNote } from "./list-cache";

const msg = (id: string) => ({ id, content: id }) as MessageWithReceiver;
const note = (id: string) => ({ id, content: id }) as NoteItem;

const messages: InfiniteData<MessagesResponse> = {
  pageParams: [null, "c1"],
  pages: [
    { messages: [msg("a"), msg("b")], nextCursor: "c1" },
    { messages: [msg("c")], nextCursor: null },
  ],
};

const notes: InfiniteData<NotesResponse> = {
  pageParams: [null, "c1"],
  pages: [
    { data: [note("a"), note("b")], nextCursor: "c1" },
    { data: [note("c")], nextCursor: null },
  ],
};

describe("patchMessage", () => {
  it("updates the matching message on any page", () => {
    const next = patchMessage(messages, "c", (m) => ({ ...m, content: "x" }));
    expect(next?.pages[1]?.messages[0]?.content).toBe("x");
    expect(next?.pages[0]?.messages.map((m) => m.content)).toEqual(["a", "b"]);
  });

  it("removes the message when the updater returns null", () => {
    const next = patchMessage(messages, "a", () => null);
    expect(next?.pages[0]?.messages.map((m) => m.id)).toEqual(["b"]);
  });

  it("leaves an empty cache alone", () => {
    expect(patchMessage(undefined, "a", () => null)).toBeUndefined();
  });
});

describe("notes cache", () => {
  it("moves a re-saved note to the top without duplicating it", () => {
    const next = upsertNote(notes, { ...note("c"), content: "new" });
    expect(next?.pages[0]?.data.map((n) => n.id)).toEqual(["c", "a", "b"]);
    expect(next?.pages[1]?.data).toEqual([]);
  });

  it("seeds an empty cache", () => {
    expect(upsertNote(undefined, note("a"))?.pages[0]?.data).toHaveLength(1);
  });

  it("removes a cleared note", () => {
    const next = patchNote(notes, "b", () => null);
    expect(next?.pages[0]?.data.map((n) => n.id)).toEqual(["a"]);
  });
});

describe("uniqueById", () => {
  it("drops an item repeated across a page boundary", () => {
    expect(
      uniqueById([
        [note("a"), note("b")],
        [note("b"), note("c")],
      ]).map((n) => n.id),
    ).toEqual(["a", "b", "c"]);
  });
});
