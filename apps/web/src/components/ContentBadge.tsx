import { contentLabel, type LabelledItem } from "@aili/schemas/labels";
import styles from "./ContentBadge.module.css";

/** Prepared vs live vs AI-composed content must always be visibly labelled (CLAUDE.md, honesty rules). */
export type ContentKind = "prepared" | "prepared-answer" | "live" | "illustrative" | "fixture" | "fixture-content" | "demo-reviewed" | "demo-unreviewed" | "simulated" | "illustrative-motion";

const LABEL: Record<ContentKind, string> = {
  prepared: "Prepared",
  // A typed question matched to a prepared answer (the drone lesson, 24 Oct 2026): draft content.
  "prepared-answer": "Prepared answer · not reviewed",
  live: "Live AI",
  illustrative: "Illustrative",
  fixture: "Test fixture",
  "fixture-content": "Test fixture content",
  // The founder demo mode (npm run dev:demo): beside "Live AI", what the lesson content is.
  "demo-reviewed": "Founder-reviewed demo content",
  "demo-unreviewed": "Demo content, not reviewed",
  // What is moving on stage (V1 stage director): every motion is one or the other.
  simulated: "Simulated · from the solver",
  "illustrative-motion": "Illustrative motion · not a simulation",
};

const DESCRIPTION: Record<ContentKind, string> = {
  prepared: "Prepared content, written in advance. Not a live AI response.",
  "prepared-answer": "A prepared answer, written in advance as draft content and not reviewed yet. Not a live AI response; its numbers come from your last run.",
  live: "Live response from a real AI model. It can be wrong; its numbers come from Aili's calculators.",
  illustrative: "Illustrative. No verified model.",
  fixture: "Test fixture: a scripted fake-director turn for testing. Not a live AI response.",
  "fixture-content": "Uses test-fixture content made for testing, not expert-reviewed library content.",
  "demo-reviewed": "Narration is live AI; the lesson content is prepared and reviewed by the founder, not an expert reviewer.",
  "demo-unreviewed": "Narration is live AI; the lesson content is prepared and not reviewed yet.",
  simulated: "This motion is driven by Aili's tested solver: its numbers are calculated.",
  "illustrative-motion": "A scripted animation to show the idea. It is not calculated and its motion is not a measurement.",
};

/**
 * `item` is required for "illustrative": its text then comes from the item's own fidelity,
 * provenance and review record (contentLabel), never a fixed "AI-composed".
 */
export function ContentBadge({ kind, item }: { kind: ContentKind; item?: LabelledItem }) {
  const derived = kind === "illustrative" && item ? contentLabel(item) : null;
  const label = derived?.label ?? LABEL[kind];
  const description = derived?.detail ?? DESCRIPTION[kind];
  return (
    <span className={`${styles.badge} ${styles[kind] ?? ""}`} title={description}>
      <BadgeIcon kind={kind} />
      <span>{label}</span>
      <span className={styles.srOnly}>: {description}</span>
    </span>
  );
}

// Distinct shapes: square (prepared, fixed script), filled circle (live), dashed circle
// (illustrative), flask (test fixture, and test-fixture content under a live answer).
function BadgeIcon({ kind }: { kind: ContentKind }) {
  const p = { width: 14, height: 14, viewBox: "0 0 14 14", "aria-hidden": true, stroke: "currentColor", strokeWidth: 1.6 } as const;
  // Prepared, and the founder demo's prepared content (the words say whether it was reviewed).
  if (kind === "prepared" || kind === "prepared-answer" || kind === "demo-reviewed" || kind === "demo-unreviewed")
    return (
      <svg {...p} fill="none">
        <rect x="2" y="2" width="10" height="10" rx="1.5" />
        <path d="M4.5 5.5h5M4.5 8.5h3.5" />
      </svg>
    );
  if (kind === "fixture" || kind === "fixture-content") return <FlaskIcon />;
  // Simulated: a plotted curve (the solver's trace).
  if (kind === "simulated")
    return (
      <svg {...p} fill="none">
        <path d="M1.5 11.5c2-7 3.5-7 5 0s3-7 5.5-2" />
      </svg>
    );
  if (kind === "live")
    return (
      <svg {...p} fill="currentColor">
        <circle cx="7" cy="7" r="4.5" />
      </svg>
    );
  return (
    <svg {...p} fill="none" strokeDasharray="2.2 1.8">
      <circle cx="7" cy="7" r="5" />
    </svg>
  );
}

/**
 * Beside "Live AI": what the lesson content is. Test-fixture content, or in the founder demo mode
 * (npm run dev:demo) the demo content's review state, from the manifests the turn put on stage.
 */
export function LiveContentBadge({ demo }: { demo: { reviewed: boolean } | null }) {
  return <ContentBadge kind={demo ? (demo.reviewed ? "demo-reviewed" : "demo-unreviewed") : "fixture-content"} />;
}

/** Test fixture: a laboratory flask, outline only. */
export function FlaskIcon({ size = 14 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 14 14" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" strokeLinecap="round">
      <path d="M5.5 1.5h3M6 1.5v3.8L2.6 11a1 1 0 0 0 .9 1.5h7a1 1 0 0 0 .9-1.5L8 5.3V1.5" />
      <path d="M4.2 8.8h5.6" />
    </svg>
  );
}
