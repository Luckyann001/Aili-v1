import { join } from "../../../platform/join";
import { serviceDeps } from "../../../platform/supabaseServer";

// POST /api/join: an invited learner makes their account (V1 part 5). 404 when accounts are off.
export async function POST(request: Request) {
  const deps = serviceDeps();
  if (!deps) return Response.json({ say: "Accounts aren't on for this site yet." }, { status: 404 });
  const r = await join(await request.json().catch(() => null), deps);
  return Response.json({ say: r.say }, { status: r.status });
}
