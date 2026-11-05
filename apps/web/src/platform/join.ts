import { z } from "zod";

// POST /api/join (V1 part 5): an invited learner makes their account. Public sign-up is off, so this
// is the only way in: the code is checked first, then the account is made, then the code is spent
// (join_with_invite). If spending it fails (someone used it a moment earlier), the new account is
// removed again. The answers never say whether an email already has an account beyond what is needed.

export const JoinBody = z
  .object({
    code: z.string().trim().min(6).max(32).regex(/^[A-Za-z0-9-]+$/),
    email: z.string().trim().email().max(254),
    password: z.string().min(10, "at least 10 characters").max(200),
  })
  .strict();

export interface JoinDeps {
  /** Whether the code exists with a use left (checked before an account is made). */
  codeUsable(code: string): Promise<boolean>;
  /** Makes the account (email confirmed: the invite stands for it); null if the email is taken. */
  createUser(email: string, password: string): Promise<{ id: string } | null>;
  joinWithInvite(userId: string, code: string): Promise<boolean>;
  deleteUser(userId: string): Promise<void>;
}

export const JOIN_SAY = {
  bad: "Check the invite code, your email and a password of at least 10 characters.",
  code: "That invite code didn't work. Check it, or ask for a new one.",
  taken: "There's already an account with this email. Log in instead.",
  ok: "Your account is ready.",
} as const;

export async function join(raw: unknown, deps: JoinDeps): Promise<{ status: number; say: string }> {
  const p = JoinBody.safeParse(raw);
  if (!p.success) return { status: 400, say: JOIN_SAY.bad };
  const code = p.data.code.toUpperCase();
  if (!(await deps.codeUsable(code))) return { status: 400, say: JOIN_SAY.code };
  const user = await deps.createUser(p.data.email.toLowerCase(), p.data.password);
  if (!user) return { status: 409, say: JOIN_SAY.taken };
  if (!(await deps.joinWithInvite(user.id, code))) {
    await deps.deleteUser(user.id);
    return { status: 400, say: JOIN_SAY.code };
  }
  return { status: 200, say: JOIN_SAY.ok };
}
