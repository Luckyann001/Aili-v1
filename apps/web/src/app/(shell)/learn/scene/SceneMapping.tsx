"use client";

import { useScene } from "@/scene/sceneStore";
import styles from "../learn.module.css";

// After a dissolve (V1 slice 5): how the two pictures' parts map, from the human-written handover. It
// stays until the scene changes again. Words and arrows, never colour alone.

export function SceneMapping() {
  const mapping = useScene((s) => s.mapping);
  if (!mapping) return null;
  return (
    <section className={styles.sceneMapping} aria-label="How the two pictures map" data-mapping="">
      <ul>
        {mapping.map((m) => (
          <li key={`${m.from}-${m.to}`}>
            {m.from} <span aria-hidden="true">→</span>
            <span className={styles.srOnly}> is </span> {m.to}
          </li>
        ))}
      </ul>
    </section>
  );
}
