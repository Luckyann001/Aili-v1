"use client";

import { ContentBadge } from "@/components/ContentBadge";
import { useScene } from "@/scene/sceneStore";
import styles from "../learn.module.css";

// Every motion on stage is labelled (V1 stage director, Nov 2 2026): a drone run flying is simulated
// (the solver's numbers); a scripted animation says illustrative. Shown only while something moves.

export function MotionBadge() {
  const flying = useScene((s) => s.activeScene === "drone-altitude" && s.dronePlaying);
  const animating = useScene((s) => s.animating);
  const kind = flying ? "simulated" : animating ? (animating.motion === "simulated" ? "simulated" : "illustrative-motion") : null;
  if (!kind) return null;
  return (
    <div className={styles.motionBadge} data-motion={kind === "simulated" ? "simulated" : "illustrative"}>
      <ContentBadge kind={kind} />
    </div>
  );
}
