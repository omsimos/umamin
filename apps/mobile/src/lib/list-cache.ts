import type { InfiniteData } from "@tanstack/react-query";
import type {
  MessagesResponse,
  MessageWithReceiver,
  NoteItem,
  NotesResponse,
} from "@umamin/contracts/types";

// Cache edits for the inbox and notes lists, ported from apps/web
// lib/query-cache.ts so optimistic updates behave the same on both.

type Messages = InfiniteData<MessagesResponse> | undefined;
type Notes = InfiniteData<NotesResponse> | undefined;

/** Patch one message in place; returning null removes it. */
export function patchMessage(
  previous: Messages,
  messageId: string,
  updater: (message: MessageWithReceiver) => MessageWithReceiver | null,
): Messages {
  if (!previous) return previous;
  return {
    ...previous,
    pages: previous.pages.map((page) => ({
      ...page,
      messages: page.messages.flatMap((message) => {
        if (message.id !== messageId) return [message];
        const next = updater(message);
        return next ? [next] : [];
      }),
    })),
  };
}

/** Patch one note in place; returning null removes it. */
export function patchNote(
  previous: Notes,
  noteId: string,
  updater: (note: NoteItem) => NoteItem | null,
): Notes {
  if (!previous) return previous;
  return {
    ...previous,
    pages: previous.pages.map((page) => ({
      ...page,
      data: page.data.flatMap((note) => {
        if (note.id !== noteId) return [note];
        const next = updater(note);
        return next ? [next] : [];
      }),
    })),
  };
}

/** Put a note at the top of the first page, dropping any older copy of it. */
export function upsertNote(previous: Notes, note: NoteItem): Notes {
  if (!previous || previous.pages.length === 0) {
    return { pageParams: [null], pages: [{ data: [note], nextCursor: null }] };
  }
  const [first, ...rest] = previous.pages;
  return {
    ...previous,
    pages: [
      { ...first, data: [note, ...first.data.filter((n) => n.id !== note.id)] },
      ...rest.map((page) => ({
        ...page,
        data: page.data.filter((n) => n.id !== note.id),
      })),
    ],
  };
}

/** Flattens cursor pages and drops ids repeated across page boundaries. */
export function uniqueById<T extends { id: string }>(pages: T[][]): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const page of pages) {
    for (const item of page) {
      if (seen.has(item.id)) continue;
      seen.add(item.id);
      out.push(item);
    }
  }
  return out;
}
