import type { Attempt } from "@aili/schemas";
import { LearnerEvidence } from "@aili/schemas";
import { loadDecisions, loadEvidence, localCopyOwner, replaceLocalLearnerData, setLearnerSink, type Decision, type LearnerSink } from "@/lesson/methodLog";
import { scheduleReview } from "./progress";
import { browserClient } from "./supabase";

// Learner evidence and the method selector's decision log in the learner's account (V1 part 5).
// Signed in: what this device saved before is moved into the database once (then cleared here), and
// every new record is written there as it happens. The database's row-level security lets each learner
// write and read only their own rows. Signed out: the device keeps its own copy, as before.

type Db = NonNullable<ReturnType<typeof browserClient>>;

const evidenceRow = (a: Attempt) => ({ source: "observed", concept: a.concept, at: a.at, data: a });
const decisionRow = (d: Decision) => ({ at: d.at, lesson: d.lesson, unit: d.unit, concept: d.concept, method: d.method, rule: d.rule, why: d.why, played: d.played, outcome: d.outcome });

/** The database writes for a signed-in learner; failures keep the device's copy and say so in the console. */
export function databaseSink(db: Db): LearnerSink {
  const ids = new Map<string, PromiseLike<number | null>>();
  const key = (d: Decision) => `${d.lesson}|${d.unit}|${d.at}`;
  const warn = (what: string) => (r: { error: unknown }) => {
    if (r.error) console.warn(`[account] could not save ${what}; this device keeps it`);
  };
  return {
    session: (id, started) => void db.from("learning_sessions").insert({ id, started_at: started }).then(warn("the visit")),
    evidence: (a) => {
      void db.from("learner_evidence").insert(evidenceRow(a)).then(warn("an answer"));
      // Spaced review: the concept comes back tomorrow after a miss, later after a right answer.
      void scheduleReview(a.concept, a.correct === true);
    },
    decision: (d) => {
      const p = db.from("method_decisions").insert(decisionRow(d)).select("id").single().then((r: { data: { id: number } | null; error: unknown }) => (r.error || !r.data ? (warn("a method decision")(r), null) : r.data.id));
      ids.set(key(d), p);
    },
    outcome: (d) =>
      void ids.get(key(d))?.then((id) => {
        if (id !== null) void db.from("method_decisions").update({ outcome: d.outcome }).eq("id", id).then(warn("an outcome"));
      }),
  };
}

/**
 * Signed in: the device's own records (made while signed out) are moved into the account once; then the
 * device's copy becomes a mirror of the account's records (what the method selector reads), and new
 * records go to the account as they happen. A mirror of another account is cleared, never uploaded.
 * Returns how many records moved.
 */
export async function startLearnerSync(db: Db): Promise<{ moved: number } | null> {
  const { data } = await db.auth.getUser();
  const uid = data.user?.id;
  if (!uid) {
    setLearnerSink(null);
    return null;
  }
  let moved = 0;
  const owner = localCopyOwner();
  if (owner === null) {
    const evidence = loadEvidence().observed;
    const decisions = loadDecisions();
    if (evidence.length && !(await db.from("learner_evidence").insert(evidence.map(evidenceRow))).error) moved += evidence.length;
    if (decisions.length && !(await db.from("method_decisions").insert(decisions.map(decisionRow))).error) moved += decisions.length;
    // Not everything moved: keep the device's copy, and try again next time.
    if (moved !== evidence.length + decisions.length) return { moved };
  }
  const ev = await db.from("learner_evidence").select("data").eq("source", "observed").order("at");
  const dec = await db.from("method_decisions").select("at, lesson, unit, concept, method, rule, why, played, outcome").order("at");
  const ses = await db.from("learning_sessions").select("id, started_at").order("started_at");
  if (ev.error || dec.error || ses.error) return { moved };
  const evidence = LearnerEvidence.safeParse({ observed: (ev.data ?? []).map((r: { data: unknown }) => r.data), sessions: (ses.data ?? []).map((r: { id: string; started_at: string }) => ({ id: r.id, started: new Date(r.started_at).toISOString() })) });
  replaceLocalLearnerData(evidence.success ? evidence.data : null, (dec.data ?? []) as Decision[], uid);
  setLearnerSink(databaseSink(db));
  return { moved };
}

/** Signing out: the device's mirror of the account is cleared (a shared device keeps nothing of it). */
export function stopLearnerSync() {
  setLearnerSink(null);
  if (localCopyOwner() !== null) replaceLocalLearnerData(null, null, null);
}
