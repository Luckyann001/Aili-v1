import { describe, expect, it } from "vitest";
import { cookieValue, gate, passwordOk, sha256 } from "./gate";

// The beta site's password check (V1 part 5).

describe("the beta password check", () => {
  it("is off without a password hash: everything passes (development, test builds)", async () => {
    expect(await gate("/learn", "", undefined, undefined)).toEqual({ kind: "pass" });
  });
  it("with one: pages go to /beta (keeping where they were going), API calls are refused, the password page stays open", async () => {
    const h = await sha256("correct horse battery");
    expect(await gate("/learn", "?lesson=lever", undefined, h)).toEqual({ kind: "redirect", to: "/beta?next=%2Flearn%3Flesson%3Dlever" });
    expect(await gate("/api/turn", "", undefined, h)).toEqual({ kind: "deny" });
    expect(await gate("/beta", "", undefined, h)).toEqual({ kind: "pass" });
    expect(await gate("/api/beta", "", undefined, h)).toEqual({ kind: "pass" });
    expect(await gate("/_next/static/x.js", "", undefined, h)).toEqual({ kind: "pass" });
  });
  it("the right password passes; the cookie it sets lets the learner in, and is not the hash itself", async () => {
    const h = await sha256("correct horse battery");
    expect(await passwordOk("correct horse battery", h)).toBe(true);
    expect(await passwordOk("wrong", h)).toBe(false);
    const c = await cookieValue(h);
    expect(c).not.toBe(h);
    expect(await gate("/learn", "", c, h)).toEqual({ kind: "pass" });
    expect(await gate("/learn", "", "f".repeat(64), h)).toMatchObject({ kind: "redirect" });
  });
});
