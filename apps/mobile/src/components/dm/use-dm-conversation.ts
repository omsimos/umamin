import NetInfo from "@react-native-community/netinfo";
import { useQueryClient } from "@tanstack/react-query";
import {
  PING_INTERVAL_MS,
  PONG_TIMEOUT_MS,
} from "@umamin/contracts/chat/constants";
import {
  type DmSendFrame,
  type DmState,
  dmReducer,
  findOutgoing,
  initialDmState,
  isTerminalStatus,
  lastPeerSeq,
} from "@umamin/contracts/dm/client-state";
import {
  CLOSE,
  DM_PROTOCOL_VERSION,
  type DmErrorCode,
  type DmFrame,
  type DmServerFrame,
  PING,
  PONG,
} from "@umamin/contracts/dm/protocol";
import type {
  DmReplyPreview,
  DmReportReason,
} from "@umamin/contracts/dm/types";
import {
  createReconnectingSocket,
  type ReconnectingSocket,
  type WebSocketCtor,
  type WebSocketLike,
} from "@umamin/contracts/realtime/socket";
import { randomUUID } from "expo-crypto";
import { useCallback, useEffect, useReducer, useRef } from "react";
import { AppState } from "react-native";
import { API_URL } from "@/lib/config";
import {
  closeOutcome,
  dmSocketUrl,
  FINAL_CLOSE_CODES,
} from "@/lib/dm/connection";
import { qk } from "@/lib/query-keys";
import { useAuth } from "@/providers/auth";

/** A peer's typing indicator clears after this long without a refresh. */
const TYPING_STALE_MS = 8_000;
/** A request the room never answers settles after this long. */
const REQUEST_TIMEOUT_MS = 10_000;

export type OpResult =
  | { ok: true }
  | { ok: false; code: DmErrorCode | "offline" };

// React Native's WebSocket takes a third argument with upgrade headers, which
// the DOM typing doesn't know about.
type NativeWebSocketCtor = new (
  url: string,
  protocols: string | string[] | null,
  options: { headers: Record<string, string> },
) => WebSocketLike;

/**
 * A WebSocket constructor that authenticates the upgrade with the session
 * token. The token is read on every connect, so a reconnect after sign-in
 * changes uses the current one.
 */
function authedWebSocket(getToken: () => string | null): WebSocketCtor {
  const Native = globalThis.WebSocket as unknown as NativeWebSocketCtor;
  function AuthedWebSocket(url: string): WebSocketLike {
    const token = getToken();
    const headers: Record<string, string> = {
      // The upgrade route rejects a cross-site Origin. Native sockets have
      // no page origin, so claim the API's own.
      origin: API_URL,
    };
    if (token) headers.authorization = `Bearer ${token}`;
    return new Native(url, null, { headers });
  }
  return AuthedWebSocket as unknown as WebSocketCtor;
}

export interface DmConversation {
  state: DmState;
  peerTyping: boolean;
  send: (text: string, replyTo: DmReplyPreview | null) => void;
  retry: (clientId: string) => void;
  react: (messageId: string, emoji: string) => Promise<OpResult>;
  unsend: (messageId: string) => Promise<OpResult>;
  report: (messageId: string, reason: DmReportReason) => Promise<OpResult>;
  setTyping: (on: boolean) => void;
  loadOlder: () => void;
  reconnectNow: () => void;
}

/**
 * One conversation's socket, ported from the website's useDmConversation. It
 * is open only while the app is in the foreground, so a backgrounded app reads
 * as offline to the peer and their messages arrive as pushes.
 */
export function useDmConversation(
  username: string,
  onError?: (code: DmErrorCode) => void,
): DmConversation {
  const { getToken } = useAuth();
  const queryClient = useQueryClient();
  const [state, dispatch] = useReducer(dmReducer, initialDmState);
  const socketRef = useRef<ReconnectingSocket | null>(null);
  const waiters = useRef(new Map<string, (r: OpResult) => void>());
  const readSent = useRef(0);
  // Op ids the room acknowledged with a stored message. `stateRef` lags a
  // render behind, so an error right after the ack is checked against this.
  const storedSends = useRef(new Set<string>());
  const onErrorRef = useRef(onError);
  useEffect(() => {
    onErrorRef.current = onError;
  });
  const stateRef = useRef(state);
  useEffect(() => {
    stateRef.current = state;
  });

  const sendFrame = useCallback((frame: DmFrame) => {
    return socketRef.current?.send(JSON.stringify(frame)) ?? false;
  }, []);

  // Background closes the socket; foreground opens a fresh one, which syncs
  // whatever arrived meanwhile.
  useEffect(() => {
    const sub = AppState.addEventListener("change", (next) => {
      if (next === "active") dispatch({ type: "resume" });
      else if (next === "background") dispatch({ type: "pause" });
    });
    return () => sub.remove();
  }, []);

  const live = !isTerminalStatus(state.status) && state.status !== "paused";

  useEffect(() => {
    if (!live) return;
    if (AppState.currentState === "background") {
      dispatch({ type: "pause" });
      return;
    }
    let tooMany = 0;
    const settle = (id: string, result: OpResult) => {
      waiters.current.get(id)?.(result);
      waiters.current.delete(id);
    };
    const stop = (status: "unavailable" | "busy" | "outdated") => {
      socketRef.current?.close();
      socketRef.current = null;
      dispatch({ type: "status", status });
    };

    const handle = (raw: string) => {
      let frame: DmServerFrame;
      try {
        frame = JSON.parse(raw) as DmServerFrame;
      } catch {
        return;
      }
      switch (frame.t) {
        case "sync":
          tooMany = 0;
          dispatch({
            type: "sync",
            messages: frame.messages,
            meta: frame.meta,
            hasMore: frame.hasMore,
          });
          // Sends still waiting on the server go out again. The room dedupes
          // on the op id, so a replay can't double-post.
          for (const m of stateRef.current.messages) {
            if (m.frame && m.delivery === "sending") {
              socketRef.current?.send(JSON.stringify(m.frame));
            }
          }
          return;
        case "msgs":
          dispatch({ type: "msgs", messages: frame.messages });
          return;
        case "history":
          dispatch({
            type: "history",
            messages: frame.messages,
            hasMore: frame.hasMore,
          });
          settle(frame.id, { ok: true });
          return;
        case "meta":
          dispatch({ type: "meta", meta: frame.meta });
          return;
        case "typing":
          dispatch({ type: "typing", on: frame.on, at: Date.now() });
          return;
        case "ack":
          if (frame.messageId) {
            storedSends.current.add(frame.id);
            dispatch({
              type: "acked",
              clientId: frame.id,
              messageId: frame.messageId,
            });
          }
          settle(frame.id, { ok: true });
          return;
        case "err":
          if (!frame.id) return;
          if (
            !storedSends.current.has(frame.id) &&
            findOutgoing(stateRef.current.messages, frame.id)?.delivery ===
              "sending"
          ) {
            dispatch({ type: "failed", clientId: frame.id });
            onErrorRef.current?.(frame.code);
          }
          settle(frame.id, { ok: false, code: frame.code });
      }
    };

    readSent.current = 0;
    socketRef.current = createReconnectingSocket({
      url: () => dmSocketUrl(API_URL, username),
      WebSocketImpl: authedWebSocket(getToken),
      keepalive: {
        ping: PING,
        pong: PONG,
        intervalMs: PING_INTERVAL_MS,
        timeoutMs: PONG_TIMEOUT_MS,
      },
      // A phone on a bad network shouldn't hammer the radio every 5 seconds.
      backoff: { baseMs: 500, maxMs: 15_000 },
      // AppState and NetInfo drive reconnects here, not window events.
      win: null,
      doc: null,
      isPermanentClose: (code) => FINAL_CLOSE_CODES.has(code),
      onOpen: (send) => {
        send(JSON.stringify({ t: "hi", v: DM_PROTOCOL_VERSION }));
      },
      onMessage: handle,
      onClose: (code, willReconnect) => {
        for (const id of [...waiters.current.keys()]) {
          settle(id, { ok: false, code: "offline" });
        }
        if (code === CLOSE.TOO_MANY) tooMany += 1;
        switch (closeOutcome(code, willReconnect, tooMany)) {
          case "busy":
            stop("busy");
            return;
          case "outdated":
            stop("outdated");
            return;
          case "signedOut":
            // /api/me answers 401 for a revoked session, which signs out.
            void queryClient.invalidateQueries({ queryKey: qk.me });
            stop("unavailable");
            return;
          case "unavailable":
            stop("unavailable");
            return;
          case "reconnect":
            dispatch({ type: "status", status: "reconnecting" });
        }
      },
    });

    const unsubscribeNet = NetInfo.addEventListener((net) => {
      if (net.isConnected) socketRef.current?.reconnectNow();
    });

    return () => {
      unsubscribeNet();
      // close() suppresses onClose, which is what normally settles these.
      // oxlint-disable-next-line react-hooks/exhaustive-deps -- the waiters map is meant to be read at teardown
      for (const id of [...waiters.current.keys()]) {
        settle(id, { ok: false, code: "offline" });
      }
      socketRef.current?.close();
      socketRef.current = null;
    };
  }, [username, live, getToken, queryClient]);

  // An open screen in the foreground reads what it shows.
  const peerSeq = lastPeerSeq(state.messages);
  useEffect(() => {
    if (state.status !== "open" || peerSeq <= readSent.current) return;
    if (AppState.currentState !== "active") return;
    if (sendFrame({ t: "read", upTo: String(peerSeq) })) {
      readSent.current = peerSeq;
    }
  }, [peerSeq, state.status, sendFrame]);

  // The peer's typing flag expires if its "off" never arrives.
  const [, forceTick] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    if (state.peerTypingAt === null) return;
    const t = setTimeout(forceTick, TYPING_STALE_MS);
    return () => clearTimeout(t);
  }, [state.peerTypingAt]);
  const peerTyping =
    state.peerTypingAt !== null &&
    Date.now() - state.peerTypingAt < TYPING_STALE_MS;

  const send = useCallback(
    (text: string, replyTo: DmReplyPreview | null) => {
      const frame: DmSendFrame = {
        t: "send",
        id: randomUUID(),
        text,
        ...(replyTo ? { replyTo: replyTo.id } : {}),
      };
      dispatch({ type: "send", frame, replyTo, at: Date.now() });
      // Offline: it stays "sending" and goes out with the next sync.
      sendFrame(frame);
    },
    [sendFrame],
  );

  const retry = useCallback(
    (clientId: string) => {
      const outgoing = findOutgoing(stateRef.current.messages, clientId);
      if (outgoing?.delivery !== "failed") return;
      dispatch({ type: "retry", clientId });
      sendFrame(outgoing.frame);
    },
    [sendFrame],
  );

  const request = useCallback(
    (frame: DmFrame & { id: string }): Promise<OpResult> => {
      if (!sendFrame(frame)) {
        return Promise.resolve({ ok: false, code: "offline" });
      }
      return new Promise((resolve) => {
        const timer = setTimeout(() => {
          waiters.current.delete(frame.id);
          resolve({ ok: false, code: "unavailable" });
        }, REQUEST_TIMEOUT_MS);
        waiters.current.set(frame.id, (r) => {
          clearTimeout(timer);
          resolve(r);
        });
      });
    },
    [sendFrame],
  );

  const react = useCallback(
    (messageId: string, emoji: string) =>
      request({ t: "react", id: randomUUID(), messageId, emoji }),
    [request],
  );

  const unsend = useCallback(
    (messageId: string) =>
      request({ t: "unsend", id: randomUUID(), messageId }),
    [request],
  );

  const report = useCallback(
    (messageId: string, reason: DmReportReason) =>
      request({ t: "report", id: randomUUID(), messageId, reason }),
    [request],
  );

  const setTyping = useCallback(
    (on: boolean) => {
      sendFrame({ t: "typing", on });
    },
    [sendFrame],
  );

  const loadOlder = useCallback(() => {
    const current = stateRef.current;
    const oldest = current.messages.find((m) => !m.id.startsWith("local:"));
    if (!oldest || current.loadingOlder || !current.hasMore) return;
    dispatch({ type: "loadOlder" });
    void request({ t: "history", id: randomUUID(), before: oldest.id }).then(
      (r) => {
        if (!r.ok) dispatch({ type: "loadOlderFailed" });
      },
    );
  }, [request]);

  const reconnectNow = useCallback(() => {
    socketRef.current?.reconnectNow();
  }, []);

  return {
    state,
    peerTyping,
    send,
    retry,
    react,
    unsend,
    report,
    setTyping,
    loadOlder,
    reconnectNow,
  };
}
