import { ANIMATIONS } from "./animations";
import { MANIFESTS } from "./manifests";
import { useScene, type CameraShot, type MotionKind, type ShotView } from "./sceneStore";
import { REAL_CLOCK, type StageClock } from "./stageClock";
import { cssDurationMs } from "@/design/duration";
import type { SceneId } from "./models";

// The stage director's cues on the page (V1, Nov 2 2026): animations with their motion label, named
// camera shots and named overlays, all looked up in the manifest of the scene on stage. The validator
// has already checked the names; a name the page does not know is said in the console, never silent.

type AnyManifest = {
  parts?: ReadonlyArray<{ id: string; name: string }>;
  handover?: ReadonlyArray<{ to: string; parts?: ReadonlyArray<{ from: string; to: string }> }>;
  animations?: ReadonlyArray<{ id: string; motion: MotionKind }>;
  camera_shots?: ReadonlyArray<{ id: string; frame: readonly string[]; view: ShotView }>;
  overlays?: ReadonlyArray<{ id: string }>;
};
const onStage = (): AnyManifest => MANIFESTS[useScene.getState().activeScene] as AnyManifest;

/** Directions towards the camera for each named view (y up, the scene's +z towards the viewer). */
export const SHOT_DIRS: Record<ShotView, [number, number, number]> = {
  front: [0, 0.18, 1],
  side: [1, 0.18, 0],
  // Not straight down: the orbit controls need a direction off the vertical.
  top: [0, 1, 0.3],
  "three-quarter": [0.7, 0.45, 0.7],
};

/** An animation's motion label, from any scene's manifest (animation IDs are unique across scenes). */
export function motionOf(animation: string): MotionKind | null {
  for (const m of Object.values(MANIFESTS) as AnyManifest[]) {
    const a = m.animations?.find((x) => x.id === animation);
    if (a) return a.motion;
  }
  return null;
}

/**
 * Plays a named animation with its label on stage while it moves. Resolves when it ends (at once for a
 * name the page does not have). `isCurrent` turns false when the line it belongs to was interrupted.
 */
export async function playAnimation(id: string, isCurrent: () => boolean, clock?: StageClock): Promise<void> {
  const play = ANIMATIONS[id];
  if (!play) {
    console.warn(`[stage] the page has no animation "${id}"`);
    return;
  }
  const s = useScene.getState();
  s.setAnimating({ id, motion: motionOf(id) ?? "illustrative" });
  try {
    await play(isCurrent, clock);
  } finally {
    if (useScene.getState().animating?.id === id) useScene.getState().setAnimating(null);
  }
}

/** Moves the camera to a named shot of the scene on stage. */
export function cameraShot(id: string): boolean {
  const shot = onStage().camera_shots?.find((c) => c.id === id);
  if (!shot) {
    console.warn(`[stage] the scene on stage has no camera shot "${id}"`);
    return false;
  }
  useScene.getState().setShot({ id: shot.id, frame: shot.frame, view: shot.view } satisfies CameraShot);
  return true;
}

/** Shows a named overlay of the scene on stage. */
export function showOverlay(id: string): boolean {
  if (!onStage().overlays?.some((o) => o.id === id)) {
    console.warn(`[stage] the scene on stage has no overlay "${id}"`);
    return false;
  }
  useScene.getState().showOverlay(id);
  return true;
}

/** The mapping between two scenes' parts, by name, from the human-written handover (empty if none). */
export function mappingBetween(from: SceneId, to: SceneId): Array<{ from: string; to: string }> {
  const a = MANIFESTS[from] as AnyManifest;
  const b = MANIFESTS[to] as AnyManifest;
  const h = a.handover?.find((x) => x.to === to);
  const name = (m: AnyManifest, id: string) => m.parts?.find((p) => p.id === id)?.name ?? id;
  return (h?.parts ?? []).map((p) => ({ from: name(a, p.from), to: name(b, p.to) }));
}

/**
 * A dissolve (V1 slice 5): the stage fades out, `change` puts the new scene up, the stage fades back in,
 * and the mapping between the two pictures' parts is shown. Half the spatial duration each way; under
 * reduced motion a cut with the mapping. A paused clock holds it where it is.
 */
export async function dissolveTo(change: () => void, from: SceneId, to: SceneId, clock: StageClock = REAL_CLOCK): Promise<void> {
  const mapping = mappingBetween(from, to);
  const ms = cssDurationMs(getComputedStyle(document.documentElement).getPropertyValue("--aili-duration-spatial"));
  const s = useScene.getState();
  if (ms > 0) {
    s.setDissolve({ dissolve: "out" });
    await clock.wait(ms / 2);
  }
  change();
  useScene.getState().setDissolve({ dissolve: ms > 0 ? "in" : null, mapping: mapping.length ? mapping : null });
  if (ms > 0) {
    await clock.wait(ms / 2);
    if (useScene.getState().dissolve === "in") useScene.getState().setDissolve({ dissolve: null });
  }
}
