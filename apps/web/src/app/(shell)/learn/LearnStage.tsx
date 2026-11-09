"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { ContentBadge, LiveContentBadge } from "@/components/ContentBadge";
import { useDemoLabels, useDemoNote } from "@/turn/useDemoLabels";
import { FOUNDER_DEMO } from "@/turn/contentMode";
import { Button } from "@/components/Button";
import { MODELS } from "@/scene/models";
import { INCLUDE_DRAFTS, sceneShown } from "@/scene/visibility";
import { useScene } from "@/scene/sceneStore";
import { readCommand, type CommandScene } from "@aili/engine";
import { applyLearnerSetting, settingsOf } from "@/scene/handover";
import { MANIFESTS } from "@/scene/manifests";
import { browserClient } from "@/platform/supabase";
import { startLearnerSync } from "@/platform/learnerSync";
import { useAccount } from "@/platform/account";
import { markLesson, quizAttempts, saveQuiz, type QuizAttempt } from "@/platform/progress";
import { QUIZZES } from "@/lesson/quizzes";
import { QuizPanel } from "./QuizPanel";
import { useLearnUi, type SideView } from "@/state/learnUi";
import { saveConsent, setMuted, useMuted } from "@/voice/consent";
import { isBusy } from "@/voice/machine";
import type { RecognitionMode } from "@/voice/recognition";
import { cancelSpeech, isSpeechOutputSupported } from "@/voice/speech";
import { useVoice } from "@/voice/store";
import { useVoiceController } from "@/voice/useVoiceController";
import { useLesson } from "@/lesson/store";
import { useLessonPlayer } from "@/lesson/useLessonPlayer";
import { markLearnVisited } from "@/learn/visited";
import { FAKE_DIRECTOR } from "@/turn/flags";
import { useStageContent } from "@/turn/stageContent";
import { useDemoTurn } from "@/turn/useDemoTurn";
import { useLiveMode } from "@/turn/useLiveMode";
import { CaptionText } from "./CalcText";
import { CommandBar, type ChipOffer } from "./CommandBar";
import { EffortGauge } from "./scene/EffortGauge";
import { DroneLoopSteps } from "./scene/DroneLoopSteps";
import { MotionBadge } from "./scene/MotionBadge";
import { SceneMapping } from "./scene/SceneMapping";
import { CruiseOverlay } from "./scene/CruiseOverlay";
import { ConsentDialog } from "./ConsentDialog";
import { DemoControls, useDemoMode } from "./DemoControls";
import { IconTool } from "./IconTool";
import { LiveWelcome } from "./LiveWelcome";
import { PlaceholderBadge } from "./PlaceholderBadge";
import { Inspector } from "./scene/Inspector";
import { PartsMenu } from "./scene/PartsMenu";
import { ServoControls } from "./scene/ServoControls";
import { SceneFallback } from "./scene/SceneFallback";
import { SceneLabels } from "./scene/SceneLabels";
import { SceneViewport } from "./scene/SceneViewport";
import { ExplanationSpace } from "./scene/ExplanationSpace";
import { EquationLabels } from "./scene/EquationLabels";
import { SidePanel } from "./SidePanel";
import { VoiceButton, VoiceStatusLabel } from "./VoiceButton";
import { useDronePlayback } from "@/scene/useDronePlayback";
import { DEFAULT_LESSON, LESSONS, lessonFromSearch } from "@/lesson/lessons";
import { noteDemand } from "@/lesson/demand";
import { preparedReplyFor } from "@/lesson/preparedAnswers";
import styles from "./learn.module.css";

// Focus targets where Space already means something (typing, pressing, switching tabs).
const SPACE_OWNERS =
  'input, textarea, select, button, a[href], summary, [contenteditable=""], [contenteditable="true"], [role="tab"], [role="button"], [role="textbox"], [role="checkbox"], [role="switch"], [role="option"], [role="listbox"]';

// Learn stage (M1). Replies are a prepared demo line, badged "Prepared". On Lucky's laptop with live
// mode on (`npm run dev:live`, docs/m3-live-browser-plan.md), typed messages go to the live professor
// instead: demo mode A, a centred "What do you want to learn?" over the dimmed stage, no prepared
// lesson offered, and no stage badge until a turn puts a scene on stage.
const LIVE_NOTE = "Live AI: your message goes to a real AI model, on test-fixture content only.";
/**
 * A typed question is deliberate: it stops a running lesson (its open question closes; "Continue the
 * lesson" brings it back). Accidental presses (the mic, Space, Escape while it waits) do not (24 Oct 2026).
 */
function stopLessonForQuestion() {
  const l = useLesson.getState();
  if (l.status === "playing" || l.status === "awaiting") l.dispatch({ type: "stop" });
}

/**
 * Live mode with the drone put on stage by the testing button: the server never saw that, so a live turn
 * would answer about another scene. A prepared line says so; a live turn puts the drone up itself.
 */
export const DRONE_PLACEHOLDER = [
  "This is a prepared placeholder line, not a live answer.",
  "The testing button put this drone on stage, so Aili can't see it yet.",
  "Ask about the drone, for example how a drone holds its height, and Aili will put it on stage herself.",
];

export function LearnStage() {
  const side = useLearnUi((s) => s.side);
  const captionsOn = useLearnUi((s) => s.captionsOn);
  const toggleSide = useLearnUi((s) => s.toggleSide);
  const toggleCaptions = useLearnUi((s) => s.toggleCaptions);
  const caption = useVoice((s) => s.caption);
  const hint = useVoice((s) => s.hint);
  const error = useVoice((s) => s.error);
  const muted = useMuted();
  const demo = useDemoMode();
  const viewer = useScene((s) => s.viewer);
  const labelsOn = useScene((s) => s.labelsOn);
  const toggleLabels = useScene((s) => s.toggleLabels);
  const resetView = useScene((s) => s.resetView);
  const exploded = useScene((s) => s.exploded);
  const activeScene = useScene((s) => s.activeScene);
  const dissolve = useScene((s) => s.dissolve);
  // Founder demo mode: a live turn's published fixture scene shows without the drafts flag.
  const demoLabels = useDemoLabels();
  const demoNote = useDemoNote();
  const shown = sceneShown(activeScene) || demoLabels !== null;
  // The page is prerendered without the address: which lesson (and so which scene) is known only on the
  // client. Until then the stage shows no scene and no lesson chip, so neither lesson flashes the other's.
  const hydrated = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );
  const toggleExploded = useScene((s) => s.toggleExploded);
  const focusParts = useCallback(
    () => document.querySelector<HTMLButtonElement>('section[aria-label="Stage"] button[aria-haspopup="listbox"]')?.focus(),
    [],
  );
  const safeArea = useRef<HTMLDivElement | null>(null);

  // Lets Home offer "Pick up where you left off" (a flag in this browser only).
  useEffect(markLearnVisited, []);
  const labelEls = useRef(new Map<string, HTMLElement>());

  const [text, setText] = useState("");
  const [consentMode, setConsentMode] = useState<RecognitionMode | null>(null);
  const lastTrigger = useRef<HTMLButtonElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const focusInput = useCallback(() => inputRef.current?.focus(), []);
  const onTranscript = useCallback(
    (t: string) => {
      setText(t);
      focusInput();
    },
    [focusInput],
  );
  // Remember what opened the notice, so dismissing it puts focus back there.
  const consentOpener = useRef<HTMLElement | null>(null);
  const askConsent = useCallback((mode: RecognitionMode) => {
    consentOpener.current = document.activeElement as HTMLElement | null;
    setConsentMode(mode);
  }, []);
  const voice = useVoiceController({ onTranscript, onUnsupported: focusInput, askConsent });
  // Signed in (V1 part 5): this device's records move into the account once, and new ones go there.
  useEffect(() => {
    const db = browserClient();
    if (db) void startLearnerSync(db);
  }, []);
  // Learner commands (V1 part 4): "turn off D", "set Kp to 30", "make it heavier", typed or spoken into
  // the box, are read against the scene's learner controls first. Aili says what she heard, then applies
  // it (or says plainly why not); anything else goes on to the lesson or the professor as before.
  const withCommands = useCallback(
    (next: (t: string) => void) => (t: string) => {
      const s = useScene.getState();
      const cmd = readCommand(t, MANIFESTS[s.activeScene] as unknown as CommandScene, settingsOf(s.activeScene, s));
      if (!cmd) return next(t);
      const scene = s.activeScene;
      voice.say([cmd.say], () => {
        if (cmd.kind === "set" && useScene.getState().activeScene === scene) applyLearnerSetting(scene, cmd.param, cmd.value);
      }, { source: "prepared" });
    },
    [voice],
  );
  useLessonPlayer(voice);
  // The drone's runs play in real time from the solver's trace, whichever view is showing.
  useDronePlayback();
  // Live mode, from the server (null until it answers). It takes over the text box, so the
  // fake-director demo's case buttons are off (in live mode they would reach the real model).
  const live = useLiveMode();
  const [welcomeGone, setWelcomeGone] = useState(false);
  const scenePicked = useStageContent((s) => s.scenePicked);
  const wordsOnlyAnalogy = useStageContent((s) => s.wordsOnlyAnalogy);
  const wordsOnlyScene = useStageContent((s) => s.wordsOnlyScene);
  const settingsNote = useStageContent((s) => s.settingsNote);
  const showWelcome = live === true && !welcomeGone;
  // The bottom input takes over once the welcome has gone. Both boxes share inputRef, so this runs
  // after React has committed the swap (a frame callback could still find the welcome's input).
  useLayoutEffect(() => {
    if (welcomeGone) inputRef.current?.focus();
  }, [welcomeGone]);
  // Live mode: the stage is dimmed, with no badge or scene tools, until a turn picks a scene.
  const dimmed = live === true && !scenePicked;
  const sceneUi = shown && !dimmed && hydrated;
  // Fake-director demo (testing only): ?demo=1 in a build with both testing flags.
  const fakeDemo = demo && FAKE_DIRECTOR && live === false;
  const demoTurn = useDemoTurn(voice, live === true, setText);
  const lessonStatus = useLesson((s) => s.status);
  const lessonChoices = useLesson((s) => s.choices);
  const lessonRev = useLesson((s) => s.rev);
  // Which prepared lesson: `?lesson=drone-pid` for the drone (step 4), else the lever lesson.
  const lessonId = useSyncExternalStore(() => () => {}, () => lessonFromSearch(window.location.search), () => DEFAULT_LESSON);
  // Before Start, the stage shows the chosen lesson's own scene (before the first paint, so no other
  // scene flashes). Only while nothing else has put a scene up.
  useLayoutEffect(() => {
    const scene = useScene.getState();
    const start = LESSONS[lessonId].startScene;
    if (scene.activeScene !== start && !useStageContent.getState().scenePicked && useLesson.getState().status === "idle") scene.setScene(start);
  }, [lessonId]);
  const voicePrompt = useVoice((s) => s.prompt);
  const busy = isBusy(useVoice((s) => s.status));

  // Loads (and validates) the lesson on first use, then starts or continues it.
  // The quizzes before and after a lesson (V1 part 5), for a signed-in learner on a lesson that has one.
  const account = useAccount();
  const signedIn = typeof account === "object";
  const [quiz, setQuiz] = useState<{ phase: "before" | "after"; before?: QuizAttempt } | null>(null);
  const startLesson = useCallback(async (how: "start" | "resume") => {
    const l = useLesson.getState();
    if (!l.beats) {
      const { loadLesson } = await import("@/lesson/loadLesson");
      const loaded = loadLesson(lessonId);
      if ("errors" in loaded) {
        const drafts = !INCLUDE_DRAFTS;
        const text = drafts
          ? "This lesson isn't available yet: its scenes are drafts that haven't been expert-reviewed."
          : "This lesson couldn't load because its content didn't pass the checks.";
        useLesson.getState().setUnavailable(text);
        useVoice.getState().setHint({ text, kind: "info" });
        return;
      }
      useLesson.getState().setScript(loaded.beats, loaded.title, lessonId);
    }
    if (how === "start") useStageContent.getState().setFixture(false); // the lesson takes the stage
    // The drone lesson's explanations always show as text too: starting it turns Captions on (Lucky, 24 Oct 2026).
    if (how === "start" && lessonId === "drone-pid" && !useLearnUi.getState().captionsOn) useLearnUi.getState().toggleCaptions();
    useLesson.getState().dispatch({ type: how });
    if (how === "start") void markLesson(lessonId, "started");
  }, [lessonId]);
  const runLesson = useCallback(
    async (how: "start" | "resume") => {
      // Signed in, a lesson with a quiz, not answered yet: the quiz first (it shows what the lesson changes).
      if (how === "start" && signedIn && QUIZZES[lessonId]) {
        const done = await quizAttempts(lessonId);
        if (done && !done.before) return setQuiz({ phase: "before" });
      }
      await startLesson(how);
    },
    [lessonId, signedIn, startLesson],
  );
  // The lesson finished: marked so, and, signed in, the same quiz again (once).
  useEffect(() => {
    if (lessonStatus !== "done") return;
    void markLesson(lessonId, "finished");
    if (!signedIn || !QUIZZES[lessonId]) return;
    void quizAttempts(lessonId).then((done) => {
      if (done && !done.after) setQuiz({ phase: "after", before: done.before });
    });
  }, [lessonStatus, lessonId, signedIn]);

  // One open question at a time: the lesson's choices while it waits; otherwise Aili's quick
  // replies; otherwise an offer to start or continue the lesson (never in live mode; until the server
  // answers, the prepared page shows as usual, so a normal page load never shifts).
  const offer: ChipOffer | null =
    lessonStatus === "awaiting" && lessonChoices
      ? {
          group: "Suggested replies",
          items: lessonChoices,
          onPick: (id) => {
            useLesson.getState().dispatch({ type: "choose", rev: lessonRev, choice: id });
            // The drone lesson's "Tell me when it's ready": interest in a lesson that does not exist yet.
            if (lessonId === "drone-pid" && id === "tell-me") void noteDemand().then((text) => useVoice.getState().setHint({ text, kind: "info" }));
          },
        }
      : voicePrompt || busy || lessonStatus === "playing" || live === true || !hydrated
        ? null
        : lessonStatus === "stopped"
          ? { group: "Lesson", items: [{ id: "resume", label: "Continue the lesson" }], onPick: () => void runLesson("resume") }
          : { group: "Lesson", items: [{ id: "start", label: lessonStatus === "done" ? "Start the lesson again" : LESSONS[lessonId].startLabel }], onPick: () => void runLesson("start") };

  const open = (view: SideView, el: HTMLButtonElement) => {
    lastTrigger.current = el;
    toggleSide(view);
  };

  // Space starts/stops voice only when focus is not on something that uses Space itself.
  // Escape interrupts while Aili is busy (inside the text panel, Escape closes the panel instead).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as Element | null;
      if (document.querySelector("dialog[open]")) return;
      if (e.key === " " && !e.repeat && !t?.closest(SPACE_OWNERS)) {
        e.preventDefault();
        void voice.press();
      } else if (e.key === "Escape" && isBusy(useVoice.getState().status) && !t?.closest("aside")) {
        voice.interrupt();
      } else if (e.key === "Escape" && useScene.getState().inspectorOpen && !t?.closest("aside")) {
        // Escape closes the inspector (after interrupting Aili, which takes priority).
        useScene.getState().closeInspector();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [voice]);

  // Captions are announced to screen readers only when Aili's voice is not audible.
  const captionLive = muted || !isSpeechOutputSupported() ? "polite" : "off";

  return (
    <div className={styles.learn} data-side={side ?? "closed"} data-content-mode={FOUNDER_DEMO ? "founder-demo" : "standard"}>
      <h1 className={styles.srOnly}>Learn stage</h1>
      <section className={styles.stage} aria-label="Stage" data-dimmed={dimmed ? "" : undefined}>
        {shown && hydrated && <SceneViewport safeArea={safeArea} labels={labelEls} />}

        <div className={styles.stageTop}>
          <div className={styles.topRow}>
            <div className={styles.topLeft}>
              {sceneUi && <PlaceholderBadge />}
              {sceneUi && <PartsMenu />}
              {/* Testing only: a small button in the toolbar; opened, its panel drops over the stage. */}
              {demo && <DemoControls onPlay={() => voice.submit("demo")} onFakeTurn={fakeDemo ? (c) => void demoTurn.start(c, "") : undefined} />}
            </div>
            <div className={styles.sceneTools} role="group" aria-label="View">
              {sceneUi && <IconTool label="Labels" icon={<LabelIcon />} aria-pressed={labelsOn} onClick={toggleLabels} />}
              {sceneUi && MODELS[activeScene].explodable && (
                <IconTool label="Exploded view" icon={<ExplodeIcon />} aria-pressed={exploded} onClick={toggleExploded} />
              )}
              {sceneUi && <IconTool label="Reset view" icon={<ResetIcon />} onClick={resetView} />}
              <IconTool
                label="Explanation"
                icon={<TextIcon />}
                aria-expanded={side === "explanation"}
                aria-controls="learn-side"
                onClick={(e) => open("explanation", e.currentTarget)}
              />
            </div>
          </div>
          {sceneUi && activeScene === "servo-arm" && <ServoControls />}
        </div>


        {/* Safe area: the model is framed here and labels never leave it (so they can't cover controls). */}
        <div ref={safeArea} className={styles.scene} data-safe-area="" data-dissolve={dissolve ?? undefined}>
          {!hydrated ? null : !shown ? (
            // Production without the dev flag: draft scenes are hidden, and we say so plainly.
            <p className={styles.sceneLoading}>No expert-reviewed scene is available yet.</p>
          ) : (
            <>
              {/* The still picture shows at once; the 3D view replaces it in the same place when ready. */}
              {viewer === "loading" && <SceneFallback loading />}
              {viewer === "fallback" && <SceneFallback />}
              {viewer === "ready" && <SceneLabels labels={labelEls} />}
              {viewer === "ready" && <EquationLabels labels={labelEls} />}
              <Inspector onClosed={focusParts} />
              <EffortGauge />
              <div className={styles.stageNotes} data-column={activeScene === "drone-altitude" || activeScene === "servo-arm" ? "" : undefined}>
                <MotionBadge />
                <SceneMapping />
                <DroneLoopSteps />
              </div>
              <CruiseOverlay />
              <ExplanationSpace />
              {quiz && QUIZZES[lessonId] && (
                <QuizPanel
                  quiz={QUIZZES[lessonId]!}
                  phase={quiz.phase}
                  before={quiz.before}
                  onDone={(a) => {
                    void saveQuiz(lessonId, a);
                    setQuiz(null);
                    if (quiz.phase === "before") void startLesson("start");
                  }}
                  onSkip={() => {
                    setQuiz(null);
                    if (quiz.phase === "before") void startLesson("start");
                  }}
                />
              )}
            </>
          )}
        </div>

        {showWelcome && (
          <LiveWelcome
            note={demoNote ?? LIVE_NOTE}
            text={text}
            onText={setText}
            inputRef={inputRef}
            onSubmit={(t) => void demoTurn.start("valid", t)}
            onGone={() => setWelcomeGone(true)}
          />
        )}

        <div className={styles.overlay}>
          {(hint || error) && (
            <p className={styles.voiceMessage} data-kind={error ? "error" : hint!.kind} role={error || hint?.kind === "error" ? "alert" : undefined}>
              {error ?? hint!.text}
            </p>
          )}
          {captionsOn && caption && (
            <div className={styles.caption}>
              {caption.source === "live" ? (
                // A live answer on test-fixture content carries both labels.
                <span className={styles.captionBadges}>
                  <ContentBadge kind="live" />
                  <LiveContentBadge demo={demoLabels} />
                </span>
              ) : (
                <ContentBadge kind={caption.source === "fixture" ? "fixture" : caption.source === "answer" ? "prepared-answer" : "prepared"} />
              )}
              <p aria-live={captionLive}>{caption.parts ? <CaptionText parts={caption.parts} /> : caption.text}</p>
            </div>
          )}
          {/* The learner moved a slider since the professor's last numbers about the scene (polite status). */}
          {settingsNote && (
            <p className={styles.settingsNote} role="status" data-settings-note="">
              <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
                <path d="M2 4.5h7M12 4.5h2M2 11.5h2M7 11.5h7" />
                <circle cx="10.5" cy="4.5" r="1.6" />
                <circle cx="5.5" cy="11.5" r="1.6" />
              </svg>
              The professor&apos;s numbers use the settings from its last turn.
            </p>
          )}
          {/* Shown whether or not captions are on: the stage is not a picture of this analogy. */}
          {wordsOnlyAnalogy && (
            <p className={styles.analogyNote} data-analogy-note="">
              <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
                <path d="M2.5 4h9M2.5 7h9M2.5 10h5.5" />
              </svg>
              {wordsOnlyScene ? "Analogy in words only. Its picture is not on stage." : "Analogy in words only. No picture of this yet."}
              <span className={styles.srOnly}> ({wordsOnlyAnalogy.replace(/\s*\(test fixture\)$/, "")})</span>
            </p>
          )}
        </div>

        <div className={styles.stageBottom}>
          <div className={styles.stageGroup}>
            <Button variant="secondary" aria-pressed={captionsOn} onClick={toggleCaptions}>
              <CaptionIcon />
              <span className={styles.btnLabel}>Captions</span>
            </Button>
            <Button
              variant="secondary"
              aria-pressed={muted}
              onClick={() => {
                setMuted(!muted);
                if (!muted) cancelSpeech(); // captions keep running on their timers
              }}
            >
              <MuteIcon muted={muted} />
              <span className={styles.btnLabel}>Mute</span>
            </Button>
          </div>
          <div className={styles.voiceSlot}>
            <VoiceButton placement="stage" onPress={() => void voice.press()} />
            <VoiceStatusLabel />
          </div>
          <Button
            variant="secondary"
            aria-expanded={side === "library"}
            aria-controls="learn-side"
            onClick={(e) => open("library", e.currentTarget)}
          >
            <BookIcon />
            <span className={styles.btnLabel}>Library</span>
          </Button>
        </div>
      </section>

      {!showWelcome && (
      <CommandBar
        text={text}
        onText={setText}
        onSubmit={withCommands(
          live && activeScene === "drone-altitude" && useStageContent.getState().sceneId !== "fx-drone-altitude"
            ? // The drone came from the testing button, not a live turn: the server does not know it is on stage.
              () => void voice.say(DRONE_PLACEHOLDER, () => {})
            : live
            ? (t) => void demoTurn.start("valid", t) // the case is ignored by the live route
            : !fakeDemo && lessonId === "drone-pid" && INCLUDE_DRAFTS
            ? // The prepared drone lesson: typed questions get a prepared answer (or say plainly they need the live professor).
              (t) => {
                stopLessonForQuestion();
                const reply = preparedReplyFor(t);
                voice.say(reply.lines, () => {}, { chips: reply.chips, source: reply.matched ? "answer" : "prepared" });
              }
            : fakeDemo
              ? (t) => void demoTurn.start("valid", t)
              : (t) => {
                  stopLessonForQuestion();
                  voice.submit(t);
                },
        )}
        note={
          live
            ? (demoNote ?? LIVE_NOTE)
            : fakeDemo
              ? "Scripted reply: it does not respond to what you typed."
              : lessonId === "drone-pid" && INCLUDE_DRAFTS
                ? "Typed questions get prepared answers here; the live professor is off."
                : undefined
        }
        chipsSend={live === true || (!fakeDemo && lessonId === "drone-pid" && INCLUDE_DRAFTS)}
        onVoice={() => void voice.press()}
        inputRef={inputRef}
        offer={offer}
      />
      )}

      {side && <SidePanel view={side} returnFocusTo={lastTrigger} />}

      {consentMode && (
        <ConsentDialog
          mode={consentMode}
          onClose={(result) => {
            setConsentMode(null);
            if (result === "voice") {
              saveConsent("voice", consentMode);
              consentOpener.current?.focus();
              voice.startListening(consentMode);
            } else if (result === "text") {
              saveConsent("text", consentMode);
              focusInput();
            } else {
              consentOpener.current?.focus(); // dismissed: nothing saved
            }
          }}
        />
      )}
    </div>
  );
}

function TextIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
      <path d="M3 4h12M3 8h12M3 12h8" />
    </svg>
  );
}

function BookIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round">
      <path d="M2.5 3.5h5a1.5 1.5 0 0 1 1.5 1.5v10a1.5 1.5 0 0 0-1.5-1.5h-5zM15.5 3.5h-5A1.5 1.5 0 0 0 9 5v10a1.5 1.5 0 0 1 1.5-1.5h5z" />
    </svg>
  );
}

function CaptionIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 20 20" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6">
      <rect x="2.5" y="4.5" width="15" height="11" rx="2" />
      <path d="M8.5 8.6a1.8 1.8 0 1 0 0 2.8M14 8.6a1.8 1.8 0 1 0 0 2.8" strokeLinecap="round" />
    </svg>
  );
}

function MuteIcon({ muted }: { muted: boolean }) {
  return (
    <svg width="18" height="18" viewBox="0 0 20 20" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
      <path d="M3 7.5h3l4-3.5v12l-4-3.5H3z" />
      {muted ? <path d="M13.5 7.5l4 5M17.5 7.5l-4 5" /> : <path d="M13 7.5a3.5 3.5 0 0 1 0 5M15.5 5a7 7 0 0 1 0 10" />}
    </svg>
  );
}

function LabelIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 20 20" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round">
      <path d="M3 4.5h9l5 5.5-5 5.5H3z" />
      <circle cx="7" cy="10" r="1.3" />
    </svg>
  );
}

function ResetIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 20 20" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 10a6 6 0 1 0 2-4.5M4 3.5v3h3" />
    </svg>
  );
}

function ExplodeIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 20 20" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
      <rect x="6" y="2" width="8" height="3.5" rx="1" />
      <rect x="6" y="8.25" width="8" height="3.5" rx="1" />
      <rect x="6" y="14.5" width="8" height="3.5" rx="1" />
      <path d="M3 6.5v7M17 6.5v7" />
    </svg>
  );
}
