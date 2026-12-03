import { describe, expect, it } from "vitest";
import { isVerifiedUser, parseVerifiedUsers } from "./verified";

describe("parseVerifiedUsers", () => {
  it("reads the production list", () => {
    expect([...parseVerifiedUsers("josh,umamin,hyamero")]).toEqual([
      "josh",
      "umamin",
      "hyamero",
    ]);
  });

  it("trims spaces, drops empty entries and a leading @", () => {
    expect([...parseVerifiedUsers(" josh , ,@umamin,, ")]).toEqual([
      "josh",
      "umamin",
    ]);
  });

  it("is empty when the variable is unset or blank", () => {
    expect(parseVerifiedUsers(undefined).size).toBe(0);
    expect(parseVerifiedUsers(null).size).toBe(0);
    expect(parseVerifiedUsers("").size).toBe(0);
    expect(parseVerifiedUsers(" , ").size).toBe(0);
  });
});

describe("isVerifiedUser", () => {
  const verified = parseVerifiedUsers("Josh, umamin");

  it("matches regardless of case on either side", () => {
    expect(isVerifiedUser(verified, "josh")).toBe(true);
    expect(isVerifiedUser(verified, "UMAMIN")).toBe(true);
  });

  it("needs a whole-name match", () => {
    expect(isVerifiedUser(verified, "jo")).toBe(false);
    expect(isVerifiedUser(verified, "joshxfi")).toBe(false);
  });

  it("is false without a username or with an empty list", () => {
    expect(isVerifiedUser(verified, undefined)).toBe(false);
    expect(isVerifiedUser(verified, "")).toBe(false);
    expect(isVerifiedUser(parseVerifiedUsers(""), "josh")).toBe(false);
  });
});
