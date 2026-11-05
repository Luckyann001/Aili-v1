import { beforeEach, describe, expect, it } from "vitest";

// Moving learner evidence and the decision log into the account (V1 part 5), against a fake database.

const store = new Map<string, string>();
(globalThis as unknown as { window: unknown }).window = { localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) }, addEventListener() {}, removeEventListener() {} };

type Row = Record<string, unknown>;
function fakeDb(uid: string | null, tables: Record<string, Row[]> = {}) {
  const t = (n: string) => (tables[n] ??= []);
  const done = (data: unknown) => Promise.resolve({ data, error: null });
  const db = {
    tables,
    auth: { getUser: async () => ({ data: { user: uid ? { id: uid } : null } }) },
    from: (name: string) => ({
      insert: (rows: Row | Row[]) => {
        const list = Array.isArray(rows) ? rows : [rows];
        list.forEach((r, i) => t(name).push({ id: t(name).length + i + 1, ...r }));
        const p = done(null);
        return Object.assign(p, { select: () => ({ single: () => done({ id: t(name).length }) }) });
      },
      select: () => ({ eq: () => ({ order: () => done(t(name)) }), order: () => done(t(name)) }),
      update: () => ({ eq: () => done(null) }),
    }),
  };
  return db;
}

const attempt = { source: "observed", at: "2026-11-05T10:00:00.000Z", concept: "ctl.proportional", kind: "prediction", correct: true, ms_to_answer: 4000, hints: 0, session: "v1" };

describe("learner data in the account", () => {
  beforeEach(() => store.clear());

  it("signed in for the first time: the device's own records move in once, then the copy mirrors the account", async () => {
    const { startLearnerSync } = await import("./learnerSync");
    const m = await import("@/lesson/methodLog");
    store.set(m.EVIDENCE_KEY, JSON.stringify({ observed: [attempt], said: [], inferred: [], sessions: [] }));
    const db = fakeDb("user-1");
    // The fake hands back the evidence rows' own data, as the real select("data") would.
    expect(await startLearnerSync(db as never)).toEqual({ moved: 1 });
    expect(db.tables.learner_evidence).toHaveLength(1);
    expect(m.localCopyOwner()).toBe("user-1");
    // Again (the same account): nothing is uploaded twice.
    await startLearnerSync(db as never);
    expect(db.tables.learner_evidence).toHaveLength(1);
  });

  it("a mirror of another account is cleared, never uploaded into this one", async () => {
    const { startLearnerSync } = await import("./learnerSync");
    const m = await import("@/lesson/methodLog");
    m.replaceLocalLearnerData({ observed: [attempt as never], said: [], inferred: [], sessions: [] }, [], "user-1");
    const db = fakeDb("user-2");
    expect(await startLearnerSync(db as never)).toEqual({ moved: 0 });
    expect(db.tables.learner_evidence ?? []).toHaveLength(0);
    expect(m.localCopyOwner()).toBe("user-2");
  });

  it("signed out: nothing is sent; signing out clears an account's mirror from the device", async () => {
    const { startLearnerSync, stopLearnerSync } = await import("./learnerSync");
    const m = await import("@/lesson/methodLog");
    expect(await startLearnerSync(fakeDb(null) as never)).toBeNull();
    m.replaceLocalLearnerData({ observed: [], said: [], inferred: [], sessions: [] }, [], "user-1");
    stopLearnerSync();
    expect(m.localCopyOwner()).toBeNull();
    expect(store.has(m.EVIDENCE_KEY)).toBe(false);
  });
});
