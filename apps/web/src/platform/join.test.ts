import { describe, expect, it, vi } from "vitest";
import { join, JOIN_SAY, type JoinDeps } from "./join";

// Invite-code sign-up (V1 part 5): the code first, then the account, then the code is spent.

const good = { code: "beta-one", email: "Ada@Example.test", password: "a long enough one" };
function deps(o: Partial<JoinDeps> = {}): JoinDeps {
  return { codeUsable: vi.fn(async () => true), createUser: vi.fn(async () => ({ id: "u1" })), joinWithInvite: vi.fn(async () => true), deleteUser: vi.fn(async () => {}), ...o };
}

describe("joining with an invite code", () => {
  it("a good code: the account is made (email lower-cased), the code spent (upper-cased)", async () => {
    const d = deps();
    expect(await join(good, d)).toEqual({ status: 200, say: JOIN_SAY.ok });
    expect(d.createUser).toHaveBeenCalledWith("ada@example.test", "a long enough one");
    expect(d.joinWithInvite).toHaveBeenCalledWith("u1", "BETA-ONE");
  });
  it("a bad or used-up code: no account is made", async () => {
    const d = deps({ codeUsable: vi.fn(async () => false) });
    expect(await join(good, d)).toEqual({ status: 400, say: JOIN_SAY.code });
    expect(d.createUser).not.toHaveBeenCalled();
  });
  it("the code is spent by someone else meanwhile: the new account is removed again", async () => {
    const d = deps({ joinWithInvite: vi.fn(async () => false) });
    expect(await join(good, d)).toEqual({ status: 400, say: JOIN_SAY.code });
    expect(d.deleteUser).toHaveBeenCalledWith("u1");
  });
  it("an email with an account already: says to log in", async () => {
    expect(await join(good, deps({ createUser: vi.fn(async () => null) }))).toEqual({ status: 409, say: JOIN_SAY.taken });
  });
  it("bad input (a short password, a bad email, extra fields): refused before anything is checked", async () => {
    const d = deps();
    for (const b of [{ ...good, password: "short" }, { ...good, email: "nope" }, { ...good, admin: true }, null]) expect((await join(b, d)).status).toBe(400);
    expect(d.codeUsable).not.toHaveBeenCalled();
  });
});
