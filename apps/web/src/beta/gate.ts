// The beta site's password check (V1 part 5). On only where the server has AILI_BETA_PASSWORD_SHA256
// (the SHA-256 of the beta password, set in the host's settings; never committed, printed or logged).
// Unset, as in development and the test builds, the site is open. Web Crypto only, so it runs anywhere.

export const BETA_COOKIE = "aili-beta";
/** Pages a visitor without the cookie may still reach: the password page and its check, and static files. */
export const OPEN_PATHS = [/^\/beta(?:\/|$)/, /^\/api\/beta$/, /^\/_next\//, /^\/assets\//, /^\/logo\//, /^\/icon\.svg$/, /^\/favicon\.ico$/];

const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
export const sha256 = async (s: string) => hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)));

/** The cookie's value for this password hash: not the hash itself, so the cookie never reveals it. */
export const cookieValue = (passwordHash: string) => sha256(`aili-beta-v1:${passwordHash}`);

/** Compares two hex strings in constant time (no early exit on the first differing character). */
export function sameHex(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export const passwordOk = async (password: string, passwordHash: string) => sameHex(await sha256(password), passwordHash.toLowerCase());

export type GateDecision = { kind: "pass" } | { kind: "redirect"; to: string } | { kind: "deny" };

/** What the proxy does with a request: pass it, send a page to /beta, or refuse an API call. */
export async function gate(path: string, search: string, cookie: string | undefined, passwordHash: string | undefined): Promise<GateDecision> {
  if (!passwordHash) return { kind: "pass" };
  if (OPEN_PATHS.some((r) => r.test(path))) return { kind: "pass" };
  if (cookie && sameHex(cookie, await cookieValue(passwordHash.toLowerCase()))) return { kind: "pass" };
  if (path.startsWith("/api/")) return { kind: "deny" };
  return { kind: "redirect", to: `/beta?next=${encodeURIComponent(path + search)}` };
}
