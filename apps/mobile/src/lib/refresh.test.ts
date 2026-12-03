import { QueryClient, QueryObserver } from "@tanstack/react-query";
import { afterEach, describe, expect, it } from "vitest";
import { refreshFailed, type RefreshOutcome } from "./refresh";

const clients: QueryClient[] = [];

function client() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  clients.push(qc);
  return qc;
}

afterEach(() => {
  for (const qc of clients.splice(0)) qc.clear();
});

/** A cached query whose next fetch succeeds or fails, like a pull after a load. */
async function loadedObserver(qc: QueryClient, key: string, failNext: boolean) {
  let calls = 0;
  const observer = new QueryObserver(qc, {
    queryKey: [key],
    queryFn: async () => {
      calls += 1;
      if (calls > 1 && failNext) throw new Error("500");
      return { n: calls };
    },
  });
  const unsubscribe = observer.subscribe(() => {});
  await observer.refetch();
  return { observer, unsubscribe };
}

async function settle(run: Promise<unknown>): Promise<RefreshOutcome> {
  try {
    return { kind: "settled", value: await run };
  } catch (error) {
    return { kind: "threw", error };
  }
}

describe("refreshFailed with real refetches", () => {
  it("stays quiet when a refetch succeeds", async () => {
    const { observer, unsubscribe } = await loadedObserver(
      client(),
      "a",
      false,
    );
    expect(refreshFailed(await settle(observer.refetch()), true)).toBe(false);
    unsubscribe();
  });

  it("reports a refetch that failed but kept the old data", async () => {
    const { observer, unsubscribe } = await loadedObserver(client(), "a", true);
    const result = await observer.refetch();
    // The case that used to look like success: data is still there.
    expect(result.data).toEqual({ n: 1 });
    expect(refreshFailed({ kind: "settled", value: result }, true)).toBe(true);
    unsubscribe();
  });

  it("reports one failure among several refetches", async () => {
    const qc = client();
    const ok = await loadedObserver(qc, "ok", false);
    const bad = await loadedObserver(qc, "bad", true);
    const outcome = await settle(
      Promise.all([ok.observer.refetch(), bad.observer.refetch(), undefined]),
    );
    expect(refreshFailed(outcome, true)).toBe(true);
    ok.unsubscribe();
    bad.unsubscribe();
  });

  it("reports refetchQueries when one query fails and throwOnError is set", async () => {
    const qc = client();
    const ok = await loadedObserver(qc, "ok", false);
    const bad = await loadedObserver(qc, "bad", true);
    const outcome = await settle(
      qc.refetchQueries({ type: "active" }, { throwOnError: true }),
    );
    expect(outcome.kind).toBe("threw");
    expect(refreshFailed(outcome, true)).toBe(true);
    ok.unsubscribe();
    bad.unsubscribe();
  });

  it("reports query states when refetchQueries resolved but one query errored", async () => {
    const qc = client();
    const ok = await loadedObserver(qc, "ok", false);
    const bad = await loadedObserver(qc, "bad", true);
    // Without throwOnError the promise resolves even though "bad" failed.
    await expect(qc.refetchQueries({ type: "active" })).resolves.toBe(
      undefined,
    );
    const states = qc
      .getQueryCache()
      .findAll({ type: "active" })
      .map((q) => q.state);
    expect(refreshFailed({ kind: "settled", value: states }, true)).toBe(true);
    ok.unsubscribe();
    bad.unsubscribe();
  });

  it("ignores a fetch that was cancelled", async () => {
    const qc = client();
    const pending = settle(
      qc.fetchQuery({
        queryKey: ["slow"],
        queryFn: () => new Promise(() => {}),
      }),
    );
    await qc.cancelQueries({ queryKey: ["slow"] });
    const outcome = await pending;
    expect(outcome.kind).toBe("threw");
    expect(refreshFailed(outcome, true)).toBe(false);
  });
});

describe("refreshFailed", () => {
  const failed = { kind: "settled", value: { isError: true } } as const;

  it("stays quiet offline, where the banner explains it", () => {
    expect(refreshFailed(failed, false)).toBe(false);
    expect(refreshFailed({ kind: "threw", error: new Error("x") }, false)).toBe(
      false,
    );
    expect(refreshFailed({ kind: "offline" }, true)).toBe(false);
  });

  it("treats a refresh that resolves with nothing as success", () => {
    expect(refreshFailed({ kind: "settled", value: undefined }, true)).toBe(
      false,
    );
    expect(
      refreshFailed({ kind: "settled", value: [undefined, undefined] }, true),
    ).toBe(false);
  });

  it("reports an ordinary error that was thrown", () => {
    expect(refreshFailed({ kind: "threw", error: new Error("x") }, true)).toBe(
      true,
    );
  });
});
