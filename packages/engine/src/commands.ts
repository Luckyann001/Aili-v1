import type { LearnerControl } from "@aili/schemas";
import { clampToParam, type StageParam, type StageSettings } from "./stage";

// Learner commands (V1 part 4, learner experiments): "turn off D", "set Kp to 30", "make it heavier",
// by voice or typing, read against the scene's learner controls and its settings' bounds. A pure
// function: the page says what it heard (`heard`), then applies the value, or says plainly why not.

/** A scene as its manifest file has it: the page passes the raw JSON, so the lists may be absent. */
export interface CommandScene {
  params: ReadonlyArray<StageParam & { label?: string; unit?: string }>;
  learner_controls?: readonly LearnerControl[];
  presets?: ReadonlyArray<{ id: string; values: Record<string, number> }>;
}

export type Command =
  | { kind: "set"; param: string; value: number; heard: string; say: string }
  | { kind: "refuse"; param: string; heard: string; say: string };

const WORDS: Record<string, number> = { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90, hundred: 100, half: 0.5 };

/** A spoken or typed number: digits ("0.5", "30"), or words ("thirty", "twenty five", "half"). */
export function readNumber(s: string): number | null {
  const t = s.trim().replace(/,/g, "");
  if (/^-?\d+(\.\d+)?$/.test(t)) return Number(t);
  const parts = t.split(/[\s-]+/).filter((w) => w !== "and" && w !== "point");
  if (!parts.length || !parts.every((w) => w in WORDS)) return null;
  if (t.includes("point")) {
    const [whole, frac] = t.split("point").map((x) => x.trim());
    const w = whole ? readNumber(whole) : 0;
    const f = frac?.split(/\s+/).map((x) => WORDS[x]);
    if (w === null || !f?.length || f.some((x) => x === undefined || x > 9)) return null;
    return Number(`${w}.${f.join("")}`);
  }
  return parts.reduce((n, w) => (w === "hundred" ? (n || 1) * 100 : n + WORDS[w]!), 0);
}

const clean = (s: string) => s.toLowerCase().replace(/[.!?]+$/g, "").replace(/[^a-z0-9.\s-]/g, " ").replace(/\s+/g, " ").trim();
const nameOf = (p: CommandScene["params"][number]) => p.label ?? p.id;
const fmt = (v: number) => String(Number(v.toFixed(3)));

function setTo(scene: CommandScene, c: LearnerControl, value: number, heard: string): Command {
  const p = scene.params.find((x) => x.id === c.param)!;
  const unit = p.unit ? ` ${p.unit}` : "";
  if (value < p.min || value > p.max) return { kind: "refuse", param: p.id, heard, say: `I heard "${heard}". ${nameOf(p)} goes from ${fmt(p.min)} to ${fmt(p.max)}${unit}, so I can't set it to ${fmt(value)}.` };
  const v = clampToParam(p, value);
  return { kind: "set", param: p.id, value: v, heard, say: `I heard "${heard}". Setting ${nameOf(p)} to ${fmt(v)}${unit}.` };
}

/** Reads one command against the scene's learner controls; null when the text is not a command. */
export function readCommand(text: string, scene: CommandScene, settings: StageSettings): Command | null {
  const t = clean(text);
  const heard = t;
  for (const c of scene.learner_controls ?? []) {
    const p = scene.params.find((x) => x.id === c.param);
    if (!p) continue;
    const names = [...c.names, ...(c.switch?.names ?? [])].sort((a, b) => b.length - a.length).map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
    const any = names.join("|");
    // "set Kp to 30", "put the target at 2.5", "change wind to three"
    const set = new RegExp(`^(?:please )?(?:set|make|put|change|turn) (?:the )?(?:${any})(?: gain)? (?:to|at|=|up to|down to) (.+)$`).exec(t);
    if (set) {
      const v = readNumber(set[1]!.replace(/ (?:newtons?|metres?|meters?|kilograms?|kg|n|m|seconds?)(?: per .*)?$/, ""));
      if (v !== null) return setTo(scene, c, v, heard);
    }
    // "turn off D", "switch on the integral", "D off"
    if (c.switch) {
      const sw = c.switch.names.map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|");
      const m = new RegExp(`^(?:please )?(?:turn|switch) (on|off) (?:the )?(?:${sw})(?: term| gain)?$|^(?:turn |switch )?(?:the )?(?:${sw})(?: term| gain)? (on|off)$`).exec(t);
      if (m) {
        const on = (m[1] ?? m[2]) === "on";
        const onValue = scene.presets?.find((x) => x.id === c.switch!.on_preset)?.values[c.param];
        if (on && onValue === undefined) continue;
        return setTo(scene, c, on ? onValue! : 0, heard);
      }
    }
    // "make it heavier", "a bit windier"
    if (c.nudge) {
      const more = c.nudge.more.some((w) => new RegExp(`^(?:please )?(?:make it |a (?:bit|little) )?${w}$`).test(t));
      const less = c.nudge.less.some((w) => new RegExp(`^(?:please )?(?:make it |a (?:bit|little) )?${w}$`).test(t));
      if (more || less) return setTo(scene, c, (settings[c.param] ?? p.default ?? p.min) + (more ? c.nudge.by : -c.nudge.by), heard);
    }
  }
  return null;
}
