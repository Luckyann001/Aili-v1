import { describe, expect, it } from "vitest";
import { SceneManifest } from "./scene";

// The stage director's manifest fields (V1, Nov 2 2026): every animation says whether its motion is
// simulated or illustrative, and camera shots and overlays are named and point at the scene's own parts.

const base = {
  id: "test-scene",
  title: "A test scene",
  teaches: ["ctl.feedback-loop"],
  level: "L1",
  fidelity: "illustrative",
  version: "0.1.0",
  review_status: "draft",
  provenance: "authored",
  parts: [
    { id: "body", name: "Body" },
    { id: "rotor-1", name: "Rotor" },
  ],
};
const issues = (extra: object) => {
  const r = SceneManifest.safeParse({ ...base, ...extra });
  return r.success ? [] : r.error.issues.map((i) => i.message);
};

describe("scene manifest: motion labels, camera shots, overlays", () => {
  it("an animation must say simulated or illustrative", () => {
    expect(issues({ animations: [{ id: "spin", description: "The rotors spin." }] }).length).toBeGreaterThan(0);
    expect(issues({ animations: [{ id: "spin", description: "The rotors spin.", motion: "animated" }] }).length).toBeGreaterThan(0);
    expect(issues({ animations: [{ id: "spin", description: "The rotors spin.", motion: "illustrative" }] })).toEqual([]);
  });

  it("camera shots and overlays default to none and are named", () => {
    const s = SceneManifest.parse(base);
    expect(s.camera_shots).toEqual([]);
    expect(s.overlays).toEqual([]);
    expect(issues({ camera_shots: [{ id: "Close Up", description: "x", frame: ["body"], view: "front" }] }).length).toBeGreaterThan(0);
  });

  it("a camera shot frames this scene's own parts, from a named direction", () => {
    expect(issues({ camera_shots: [{ id: "rotor-close", description: "The rotor, close up.", frame: ["rotor-1"], view: "three-quarter" }] })).toEqual([]);
    expect(issues({ camera_shots: [{ id: "rotor-close", description: "x", frame: ["rotor-9"], view: "front" }] })).toEqual([
      'test-scene: camera shot "rotor-close" frames "rotor-9", which is not one of this scene\'s parts',
    ]);
    expect(issues({ camera_shots: [{ id: "rotor-close", description: "x", frame: [], view: "front" }] }).length).toBeGreaterThan(0);
    expect(issues({ camera_shots: [{ id: "free", description: "x", frame: ["body"], view: "front", position: [1, 2, 3] }] }).length).toBeGreaterThan(0);
  });

  it("an overlay is pinned only to this scene's own parts; duplicate IDs are refused", () => {
    expect(issues({ overlays: [{ id: "gap-bracket", description: "The gap to the target.", anchors: ["body"] }] })).toEqual([]);
    expect(issues({ overlays: [{ id: "gap-bracket", description: "x", anchors: ["tail"] }] })).toEqual([
      'test-scene: overlay "gap-bracket" is pinned to "tail", which is not one of this scene\'s parts',
    ]);
    const dup = { id: "wide", description: "x", frame: ["body"], view: "front" };
    expect(issues({ camera_shots: [dup, dup] })).toEqual(['test-scene: duplicate camera shot ID "wide"']);
  });
});
