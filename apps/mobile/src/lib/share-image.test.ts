import { describe, expect, it } from "vitest";
import { createAssetGate, displayLink, isHiddenByCover } from "./share-image";

describe("isHiddenByCover", () => {
  const base = { isOwn: false, revealed: false, hideDrama: undefined };

  it("shows unlabeled content", () => {
    expect(isHiddenByCover({ ...base, label: null })).toBe(false);
    expect(isHiddenByCover({ ...base, label: undefined })).toBe(false);
  });

  it("hides severe and scam content until revealed", () => {
    expect(isHiddenByCover({ ...base, label: "severe" })).toBe(true);
    expect(isHiddenByCover({ ...base, label: "scam" })).toBe(true);
    expect(isHiddenByCover({ ...base, label: "severe", revealed: true })).toBe(
      false,
    );
  });

  it("never hides the author's own content", () => {
    expect(isHiddenByCover({ ...base, label: "severe", isOwn: true })).toBe(
      false,
    );
  });

  it("folds drama unless the viewer turned the setting off", () => {
    expect(isHiddenByCover({ ...base, label: "drama" })).toBe(true);
    expect(isHiddenByCover({ ...base, label: "drama", hideDrama: true })).toBe(
      true,
    );
    expect(isHiddenByCover({ ...base, label: "drama", hideDrama: false })).toBe(
      false,
    );
  });

  it("covers drama in private messages whatever the setting", () => {
    expect(
      isHiddenByCover({
        ...base,
        label: "drama",
        hideDrama: false,
        coverDrama: true,
      }),
    ).toBe(true);
  });
});

describe("displayLink", () => {
  it("drops the scheme, www and a trailing slash", () => {
    expect(displayLink("https://www.umamin.link/post/abc")).toBe(
      "umamin.link/post/abc",
    );
    expect(displayLink("https://dev.umamin.link/to/josh/")).toBe(
      "dev.umamin.link/to/josh",
    );
  });
});

describe("createAssetGate", () => {
  const settled = async (gate: ReturnType<typeof createAssetGate>) => {
    let done = false;
    void gate.ready.then(() => {
      done = true;
    });
    await Promise.resolve();
    await Promise.resolve();
    return done;
  };

  it("opens only after every hold is released", async () => {
    const gate = createAssetGate();
    const layout = gate.hold();
    const image = gate.hold();
    layout();
    expect(await settled(gate)).toBe(false);
    image();
    expect(await settled(gate)).toBe(true);
  });

  it("ignores a second release of the same hold", async () => {
    const gate = createAssetGate();
    const layout = gate.hold();
    const image = gate.hold();
    image();
    image();
    expect(gate.isOpen()).toBe(false);
    expect(await settled(gate)).toBe(false);
    layout();
    expect(gate.isOpen()).toBe(true);
  });

  it("doesn't reopen or count holds taken after it opened", () => {
    const gate = createAssetGate();
    gate.hold()();
    expect(gate.isOpen()).toBe(true);
    const late = gate.hold();
    late();
    expect(gate.isOpen()).toBe(true);
  });
});
