import { describe, expect, it, vi } from "vitest";
import { createClock } from "./stageClock";

// The lesson's clock (V1 slice 3): stands still while paused, so a frozen animation carries on from
// the same point.

describe("stage clock", () => {
  it("does not count paused time", () => {
    let t = 1000;
    const c = createClock(() => t);
    expect(c.now()).toBe(1000);
    t = 1500;
    c.pause();
    t = 4000;
    expect(c.now()).toBe(1500);
    expect(c.paused()).toBe(true);
    c.resume();
    expect(c.now()).toBe(1500);
    t = 4200;
    expect(c.now()).toBe(1700);
  });

  it("wait() does not finish while paused", async () => {
    vi.useFakeTimers();
    let t = 0;
    const c = createClock(() => t);
    const done = vi.fn();
    void c.wait(300).then(done);
    t = 200;
    await vi.advanceTimersByTimeAsync(200);
    c.pause();
    t = 5000;
    await vi.advanceTimersByTimeAsync(1000);
    expect(done).not.toHaveBeenCalled();
    c.resume();
    t = 5150;
    await vi.advanceTimersByTimeAsync(200);
    expect(done).toHaveBeenCalled();
    vi.useRealTimers();
  });
});
