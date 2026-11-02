// The stage's clocks (V1 stage director, slice 3: pause and resume). An animation reads time from a
// clock, not from performance.now(), so a lesson can freeze its own motion when the learner interrupts
// and carry on from the same point on Continue. The learner's own motion (a Run, a button) uses the
// real clock and never waits on a paused lesson.

export interface StageClock {
  /** Milliseconds, standing still while paused. */
  now(): number;
  paused(): boolean;
  /** Resolves once `ms` of this clock's time has passed (paused time does not count). */
  wait(ms: number): Promise<void>;
}

const POLL_MS = 50;

export const REAL_CLOCK: StageClock = {
  now: () => performance.now(),
  paused: () => false,
  wait: (ms) => new Promise((done) => setTimeout(done, ms)),
};

export interface PausableClock extends StageClock {
  pause(): void;
  resume(): void;
}

export function createClock(real: () => number = () => performance.now()): PausableClock {
  let pausedAt: number | null = null;
  let offset = 0;
  const clock: PausableClock = {
    now: () => (pausedAt ?? real()) - offset,
    paused: () => pausedAt !== null,
    pause: () => {
      if (pausedAt === null) pausedAt = real();
    },
    resume: () => {
      if (pausedAt === null) return;
      offset += real() - pausedAt;
      pausedAt = null;
    },
    wait: (ms) =>
      new Promise((done) => {
        const until = clock.now() + ms;
        const check = () => (clock.now() >= until ? done() : setTimeout(check, POLL_MS));
        check();
      }),
  };
  return clock;
}

/** The prepared lesson's clock: paused while the lesson is stopped mid-sentence, resumed on Continue. */
export const lessonClock = createClock();
