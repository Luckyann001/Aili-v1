import { BETA_COOKIE, cookieValue, passwordOk } from "../../../beta/gate";

// POST /api/beta: checks the beta password and sets the site's cookie (V1 part 5). 404 when no password is set.
export async function POST(request: Request) {
  const hash = process.env.AILI_BETA_PASSWORD_SHA256;
  if (!hash) return Response.json({ error: "no beta password on this site" }, { status: 404 });
  const form = await request.formData().catch(() => null);
  const password = String(form?.get("password") ?? "");
  const next = String(form?.get("next") ?? "/home");
  const safeNext = next.startsWith("/") && !next.startsWith("//") ? next : "/home";
  if (!password || !(await passwordOk(password, hash))) return Response.redirect(new URL(`/beta?wrong=1&next=${encodeURIComponent(safeNext)}`, request.url), 303);
  const res = Response.redirect(new URL(safeNext, request.url), 303);
  const headers = new Headers(res.headers);
  headers.append("set-cookie", `${BETA_COOKIE}=${await cookieValue(hash.toLowerCase())}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${60 * 60 * 24 * 30}`);
  return new Response(null, { status: 303, headers });
}
