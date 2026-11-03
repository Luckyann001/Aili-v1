import { beforeEach, describe, expect, it, vi } from "vitest";
import { ANIMATIONS } from "./animations";
import { cameraShot, mappingBetween, motionOf, playAnimation, showOverlay } from "./cues";
import { MANIFESTS } from "./manifests";
import { useScene } from "./sceneStore";

// The stage director's cues on the page (V1, Nov 2 2026): named shots and overlays from the manifest of
// the scene on stage, and every animation labelled while it moves.

describe("stage director cues on the page", () => {
  beforeEach(() => {
    useScene.getState().setScene("lever-analogy");
    useScene.getState().setScene("drone-altitude");
  });

  it("every animation in every scene the page shows is labelled, and animation IDs are unique across scenes", () => {
    const all = Object.values(MANIFESTS).flatMap((m) => m.animations.map((a) => a.id));
    expect(new Set(all).size).toBe(all.length);
    for (const id of all) expect(["simulated", "illustrative"], id).toContain(motionOf(id));
  });

  it("a camera shot is looked up on the scene on stage and moves the camera; a new scene or Reset view clears it", () => {
    const token = useScene.getState().cameraToken;
    expect(cameraShot("height-sensor")).toBe(true);
    expect(useScene.getState().shot).toEqual({ id: "height-sensor", frame: ["sensor-altitude", "body", "rotor-1", "rotor-2", "rotor-3", "rotor-4"], view: "front" });
    expect(useScene.getState().cameraToken).toBe(token + 1);
    useScene.getState().resetView();
    expect(useScene.getState().shot).toBeNull();
    cameraShot("whole-drone");
    useScene.getState().setScene("cruise-control-hill");
    expect(useScene.getState().shot).toBeNull();
    expect(cameraShot("road-and-hill")).toBe(true);
  });

  it("a name the scene on stage does not have is refused and said in the console, never silent", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(cameraShot("road-and-hill")).toBe(false);
    expect(showOverlay("gap-bracket")).toBe(false);
    expect(warn).toHaveBeenCalledTimes(2);
    warn.mockRestore();
    expect(useScene.getState().shot).toBeNull();
    expect(useScene.getState().overlays).toEqual([]);
  });

  it("an overlay shows once and goes with the scene", () => {
    showOverlay("loop-steps");
    showOverlay("loop-steps");
    expect(useScene.getState().overlays).toEqual(["loop-steps"]);
    useScene.getState().setScene("cruise-control-hill");
    expect(useScene.getState().overlays).toEqual([]);
  });

  it("return to the saved scene (V1 slice 4): exactly as it was left, and the scene left is saved in turn", () => {
    const s = useScene.getState();
    s.setDroneSetting("kp_n_per_m", 30);
    s.highlight("payload-camera");
    cameraShot("whole-drone");
    showOverlay("loop-steps");
    s.setScene("cruise-control-hill");
    expect(useScene.getState().saved?.scene).toBe("drone-altitude");
    expect(useScene.getState().returnScene()).toBe(true);
    const back = useScene.getState();
    expect(back.activeScene).toBe("drone-altitude");
    expect(back.drone.settings.kp_n_per_m).toBe(30);
    expect(back.selectedId).toBe("payload-camera");
    expect(back.shot?.id).toBe("whole-drone");
    expect(back.overlays).toEqual(["loop-steps"]);
    expect(back.saved?.scene).toBe("cruise-control-hill");
  });

  it("the mapping a dissolve shows comes from the handover, by part name (V1 slice 5)", () => {
    expect(mappingBetween("lever-analogy", "base-joint-arm")).toEqual([
      { from: "Hand (grip)", to: "Servo body" },
      { from: "Ruler", to: "Arm" },
      { from: "Weight", to: "End weight" },
    ]);
    expect(mappingBetween("bag-hold", "servo-arm").map((m) => m.from)).toEqual(["Bag", "Shoulder", "Arm"]);
    expect(mappingBetween("drone-altitude", "lever-analogy")).toEqual([]);
  });

  it("a playing animation carries its label until it ends", async () => {
    // The real animation needs a browser; a stand-in under its name ends when told to.
    const real = ANIMATIONS["feedback-loop"]!;
    let end = () => {};
    ANIMATIONS["feedback-loop"] = () => new Promise<void>((done) => (end = done));
    try {
      const p = playAnimation("feedback-loop", () => true);
      expect(useScene.getState().animating).toEqual({ id: "feedback-loop", motion: "illustrative" });
      end();
      await p;
      expect(useScene.getState().animating).toBeNull();
    } finally {
      ANIMATIONS["feedback-loop"] = real;
    }
  });
});
