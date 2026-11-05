import { NextResponse, type NextRequest } from "next/server";
import { BETA_COOKIE, gate } from "./beta/gate";

// The beta site's password check (V1 part 5): see beta/gate.ts. Off unless AILI_BETA_PASSWORD_SHA256 is set.
export async function proxy(request: NextRequest) {
  const d = await gate(request.nextUrl.pathname, request.nextUrl.search, request.cookies.get(BETA_COOKIE)?.value, process.env.AILI_BETA_PASSWORD_SHA256);
  if (d.kind === "pass") return NextResponse.next();
  if (d.kind === "deny") return NextResponse.json({ error: "This beta site needs its password." }, { status: 401 });
  return NextResponse.redirect(new URL(d.to, request.url));
}
