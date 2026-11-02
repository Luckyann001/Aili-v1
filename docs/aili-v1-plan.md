# Aili V1 Plan: Before and During the Beta

Nov 2, 2026 · @lucky

V1 delivers three deep robotics modules in a voice-first environment. On 15 December 2026 the first beta learners get whatever is finished.

**Decisions (Lucky, Nov 2 2026)**

- **Audience:** global, with a focus on North America. **English only.**
- **Build order:** stage director core → voice → method selector (6 templates) → learner experiments → platform basics → Module 1 lessons in order (1, 2, 3 …). On 15 December the first beta learners get whatever is finished. **Only complete, deep lessons ship; never a half-built lesson.** Everything else (side by side, picture in picture, linked highlights, share link, more method templates, the lesson 8 code sandbox, later lessons) continues after that, in the same order.
- **Online for the beta:** accounts, the waitlist and the live AI key, behind a hard monthly spending cap on Lucky's provider key (start at $50, in `config/ai.json`). Ask Lucky before creating any account or paid plan (Supabase, Vercel, speech providers) and before any migration.
- **Learner settings:** the page sends the learner's own scene settings with each turn, bounded by the manifest and validated on the server.
- **Mastery** = two correct transfer answers in separate sessions.
- **Anatomy label:** an Anatomy SVG used directly is labelled "Illustrative · AI-generated · founder-reviewed" once Lucky has reviewed it.
- **One-week transfer question:** asked in Aili on the learner's next visit; reminders through the beta group chat, or by email with consent.
- **Recorded sessions:** text transcripts only, opt-in, kept 90 days, deleted on request.
- **Data protection:** questions for Kenya (where Lucky operates), the US and Canada, including a minimum age, are in `docs/data-protection-questions.md`; answer them before the beta.

## Goal and the staged beta

V1 proves that Aili's way of teaching (adaptive methods, hands-on experiments and checked numbers) helps learners understand robotics more deeply than videos or chatbots. Every module learners see must be deep, so the beta opens in stages.

| Stage | When | Learners | What they get |
| --- | --- | --- | --- |
| 1a | 15 December 2026 | First 10 | Landing page, accounts, voice-first environment, and the **Module 1 lessons that are finished** (complete and deep) |
| 1b | By 31 December 2026 | 20–30 | More Module 1 lessons as they are finished, with fixes from the first 10 |
| 2 | January 2027 | 20–30 | **Module 2** (torque and actuators), **Module 3** lessons 1–3 |
| 3 | February–March 2027 | All beta | Rest of **Module 3**, the **workbench** |

Growing from 10 to 20–30 learners by 31 December keeps the promise in the YC and SPC applications, while every module learners see stays deep. The current servo and drone lessons become the starting points of Modules 2 and 1. See the Aili Vision doc for the principles every lesson follows.

## Module 1: Feedback control and PID

Nine lessons of about 15–25 minutes each, from "why robots need feedback" to writing PID as code, ending with a drone-tuning project. Every lesson has at least one experiment the learner runs.

| # | Lesson | The learner experiments by… | Scenes, animations, analogies |
| --- | --- | --- | --- |
| 1 | Open loop versus closed loop | Flying the drone with fixed thrust, then with feedback, in wind | Drone stand; analogy: driving with eyes closed |
| 2 | P and steady-state error | Raising Kp and the mass; watching the gap (built today) | Gap bracket, thrust gauge; analogy: cruise control on a hill |
| 3 | D and damping | Adding D to stop the bounce; too much D makes it sluggish | P/I/D bars; slow-motion replay |
| 4 | I and integral windup | Holding the drone down, releasing it, comparing with and without anti-windup | I-bar "memory" animation |
| 5 | Tuning methods | Tuning by hand, then by step response, then Ziegler–Nichols, against the clock | Step-response plot; tuning checklist overlay |
| 6 | Sensor noise and filtering | Adding sensor noise; seeing D amplify it; adding a filter | Rangefinder close-up; noisy versus filtered signal |
| 7 | Loops inside loops | Tuning a tilt loop inside the height loop; changing update rates | Drone anatomy: flight controller, IMU, motors (Anatomy draft) |
| 8 | From simulation to code | Editing about 10 lines of PID code and running them on the simulated drone | Code panel linked to the stage |
| 9 | **Project** | Passing wind, payload and noise challenges with their own tuning | Challenge mode with Pass/Warn/Fail checks |

**Solvers needed:** the 1D altitude solver (built), plus an open-loop mode, sensor noise with a seeded random generator, a first-order filter, step-response metrics, and a simple two-loop (tilt and height) model. All with tests, as for the current solver.

**Teaching methods mapped:** worked example (lesson 1 for beginners), predict-observe-explain (2–4), error analysis (4, 6), interleaving (5), Socratic questioning (7), project-based (8–9), teach-back and spaced review across the module.

## Module 2: Torque, motors and actuators

Eight lessons that take the learner from "why reach makes holding harder" to choosing real motors for an arm. Today's servo lesson becomes lesson 1, made deeper.

| # | Lesson | The learner experiments by… | Scenes, animations, analogies |
| --- | --- | --- | --- |
| 1 | Force and moment | Moving a load along an arm and changing the force angle | Servo arm; analogy: holding a bag at arm's length |
| 2 | Torque on a multi-joint arm | Adding a second joint and the arm's own weight; finding the worst pose | Two-link arm with torque arrows per joint |
| 3 | Inside a servo | Taking a servo apart; following the signal from command to motion | Servo anatomy: motor, gear train, potentiometer, board (Anatomy draft) |
| 4 | Gear ratios | Changing ratios; trading speed for torque; adding efficiency losses | Animated gear train; analogy: bicycle gears |
| 5 | Motor curves | Loading a motor towards stall; watching current and heat rise | DC motor anatomy; torque–speed curve |
| 6 | Dynamics and inertia | Making the arm move faster; seeing the extra torque needed | Arm with motion trail; acceleration readout |
| 7 | Sizing an actuator | Choosing a motor and gearbox from a catalogue table with safety margins | Catalogue panel; Pass/Warn/Fail checks |
| 8 | **Project** | Choosing motors for a two-joint arm that lifts a given load | Workbench preview: arm design and checks |

**Solvers needed:** static torque (built), multi-joint statics, gear-train ratios with efficiency, a DC motor model (torque–speed, current, simple heating), and arm dynamics with inertia. Motor catalogue values must come from real datasheets, with sources, or be clearly labelled "example motor".

## Module 3: How robots learn

Robot learning within robotics, not a general AI/ML course. **Prepared training runs by default; live training in the browser is optional.** Seven lessons on how robots learn skills instead of being hand-tuned, from trial and error in simulation to today's robot foundation models. Lessons 1–4 are hands-on with small simulations (prepared runs, optionally trained live in the browser); lessons 5–6 are discussion and evidence, every claim sourced and labelled *frontier: changing fast*.

| # | Lesson | The learner experiments by… | Scenes, animations, analogies |
| --- | --- | --- | --- |
| 1 | Hand-designed versus learned control | Comparing their tuned PID drone with a learned controller on the same task | Side-by-side stages; analogy: learning to ride a bicycle |
| 2 | Reinforcement learning basics | Watching a robot learn to balance a pole: reward, trial, policy, episodes | Cart-pole scene; learning curve; episode replay |
| 3 | Reward design | Changing the reward and watching the robot learn to "cheat" it | Same scene; before/after replays |
| 4 | Simulation to reality | Training in one simulation, testing in changed ones (mass, friction); adding domain randomisation | Several varied copies of the scene |
| 5 | Learning from demonstrations | Steering the robot to record demonstrations, then seeing a policy copy them | Teleoperation view; demonstration replay |
| 6 | Robot foundation models | Exploring how models that see, read and act are trained, and what data they need (sourced) | Illustrative diagrams; library readings |
| 7 | **Project** | Designing a reward that teaches the simulated robot a new skill | Challenge mode with learning-curve checks |

**Learning simulations:** small, fast and seeded so results repeat; results are precomputed and labelled "prepared run" by default; live training, where offered, runs in seconds to a couple of minutes on a mid-range phone. Learning curves and success rates come from the simulation, never from the AI.

**Sources:** lessons 5–6 need current, verified sources (research papers and company announcements), checked at the time of writing and dated.

## Engine and platform work

The stage director and voice-first environment come first, because every lesson in all three modules depends on them.

**1. Stage director**

- Cues attached to spoken sentences: play animation, camera shot, highlight part, run simulation, show overlay.
- Named animations and camera shots in each scene's manifest; the validator rejects any name that doesn't exist.
- Timing from the voice's word or sentence timestamps; the stage pauses when the learner interrupts.
- Transitions: dissolve with mapping and return to the saved scene state now; side by side and picture in picture after the first beta.
- Linked highlights through analogy mapping tables (after the first beta).
- Motion always labelled *simulated* or *illustrative*.

**2. Voice-first environment**

- Speech in and speech out from the start, with AI voices from paid providers behind config; captions always on; keyboard icon for typing; the browser's own speech as the fallback, then text.
- **Text-to-speech:** the voice must sound natural, clear and accurate, with word timings for the cue scheduler. Shortlist ElevenLabs, Cartesia and OpenAI: generate the same 5 lesson passages (with numbers and terms such as "derivative", "Kp", "newton-metres") with 2–3 voices from each, labelled A, B, C … without names, on a page Lucky listens to and picks from blind (naturalness, clarity, correct pronunciation); then check cost and timing support.
- **Speech-to-text:** an accurate English streaming service (consider Deepgram, OpenAI and AssemblyAI); a small check that it recognises our technical terms and commands ("turn off D", "make it heavier"), with key-term prompting where available.
- **Caching:** every prepared line is synthesized once and cached; only live replies are synthesized per learner.
- Spending limits per learner and per day; graceful fallback if voice fails.

**3. Method selector**

- Signals: predictions, repeated mistakes, time, hints, confidence, frustration, goal.
- Simple rules first (see the Vision doc); each lesson has a template per method.
- Records which methods helped each learner.

**4. Learners always experiment**

- Every scene manifest lists the parameters learners may change, with bounds and units.
- Every lesson has at least one "try it yourself" moment, and learners can change the simulation at any time by voice or touch.

**5. Platform**

- Landing page with demo and "Join the beta".
- Accounts and sign-in (Supabase), invite codes.
- Dashboard: module map, progress, "review today" (spaced review).
- Saved workspace: experiments, runs, notes, share link.
- Library with verified readings per lesson.
- Feedback buttons and "report a problem".
- Measurement: quiz before and after each lesson; the transfer question a week later, asked in Aili on the next visit (reminders through the group chat, or email with consent).
- Hosting online for the beta (invite codes, waitlist), with the hard monthly cap on the provider key and per-learner daily limits.

## Content pipeline: from Anatomy draft to library

The Anatomy skill drafts each machine, the founder checks it against sources, Claude Code turns it into a library scene wired to Aili's solvers, and nothing is published without review.

**What Anatomy is good and not good for.** It draws convincing, detailed machines quickly, but it invents each design fresh, every run differs, it uses its own simulation numbers, and it outputs 2.5D SVG, not Aili's 3D format. So its output is a **draft**, never the published scene.

**The steps for each machine**

1. **Brief:** a short checklist of what the scene must show correctly (parts, how they connect, the behaviour), written from cited sources such as MIT OpenCourseWare or a datasheet.
2. **Anatomy draft:** run in the separate `~/anatomy-drafts` folder, never in the Aili repo. One figure per machine, not per lesson.
3. **Founder check:** compare the draft with the brief; mark what's wrong, missing or invented.
4. **Build the library scene:** Claude Code rebuilds it in Aili's 3D format with named parts, named animations, camera shots, the parameters learners may change, and links to Aili's solvers. Anatomy's own numbers are never copied.
   - Exception: a static anatomy illustration (no numbers, no simulation) may use the Anatomy SVG directly, labelled *Illustrative*.
5. **Automated checks:** size budget, part names, units, animation names, solver tests, phone performance.
6. **Founder review:** the founder reviews the scene in a lesson; the label becomes *founder-reviewed*.
7. **Expert review:** a robotics reviewer checks physics and safety; the label becomes *verified*.
8. **Publish** to the scene library, where the professor can use it.

**Machines to draft for V1** (about 10 figures)

| Module | Machines |
| --- | --- |
| 1 | Quadcopter internals (flight controller, IMU, motors, rangefinder) |
| 2 | Servo internals; gear train; DC motor; two-link arm |
| 3 | Cart-pole robot; a simple legged or wheeled robot; a teleoperation setup |
| Analogies | Car on a hill; bicycle gears |

**Cost:** one Anatomy figure took about two hours of agent time and can use a whole Pro usage window. Run drafts overnight or when Claude Code isn't needed for Aili, about two or three per week.

## Timeline

The engine comes first (stage director core, voice, method selector, learner experiments, platform basics), then the Module 1 lessons in order. On 15 December the first learners get the lessons that are finished, and the group grows to 20–30 by the end of the month.

&#91;embedded content: Aili V1 timeline\]

Module 1 in three weeks is tight. Whatever is finished on 15 December ships, and the rest follows in order; a lesson ships only when it is complete and deep, so nobody gets a shallow lesson. Anatomy drafts and reviews run alongside, two or three figures a week.

## Beta: who to invite and what to measure

The beta answers one question: **which learners need Aili most urgently, and does it help them understand more than they would otherwise?**

**Who to invite (20–30 in total)**

- Robotics learners already interviewed (some of the 30).
- Engineering students currently taking control, dynamics or robotics courses.
- Makers and hobbyists who build drones or robots.
- A few self-learners.
- **At least one lecturer**, to judge whether Aili could be used in class.

**What to measure**

| Question | How |
| --- | --- |
| Do they understand more? | Short quiz before and after each lesson; mastery = two correct transfer answers in separate sessions |
| Does it last? | A transfer question on a new case, one week later |
| Do they come back? | Returns without reminders, lessons finished |
| Which methods help whom? | Method selector records, compared with quiz results |
| What confuses them? | Feedback buttons, recorded sessions (text transcripts only, opt-in, kept 90 days), group chat |
| Would they pay? | Short survey and price test at the end of Module 1 |
| Could a university use it? | Interview with the lecturer(s) |

**Community:** a WhatsApp or Discord group from day one, with weekly challenges and the founder answering questions.

## First Claude Code prompt

Export both docs as Markdown, save them in the repo as `docs/aili-vision.md` and `docs/aili-v1-plan.md` (lowercase names), commit them on a new branch, then paste this in plan mode.

```text
We are starting Aili V1. Read CLAUDE.md, docs/aili-vision.md, docs/aili-v1-plan.md, docs/lesson-drone-pid.md and docs/drone-pid-plan.md, and the parts of the codebase you need (stage, scene registry and manifests, director/validator, voice and captions, lesson runner, prepared answers, solvers).

Do not write code yet. Propose a plan for the engine work in the V1 plan, section "Engine and platform work", in this order:
1. Stage director: cues attached to spoken sentences (animation, camera shot, highlight, run, overlay); named animations and camera shots in scene manifests, validated; timing from voice timestamps; pause on interruption; transitions (dissolve with mapping, side by side, picture in picture, return to saved scene state); linked highlights through analogy mapping tables; every motion labelled simulated or illustrative.
2. Voice-first: speech in and out from the start, captions always on, a keyboard option, spending limits, fallback if voice fails. Propose speech-to-text and text-to-speech options with cost per minute, word-timestamp support and how we test technical terms.
3. Method selector: signals, first rules, one template per teaching method, and what we record.
4. Learner experiments: manifest fields for learner-adjustable parameters, and how a learner changes the simulation by voice or touch at any time.
5. Platform basics: landing page, accounts with invite codes, dashboard with spaced review, saved workspace, measurement quizzes, password-protected hosting with cost limits.

For each part: what is reused from today's code, what is new, the files it touches, tests, and an estimate in sessions. Then list doc conflicts with older docs, and anything in the V1 plan you think is wrong, too big or unclear. Keep the current drone and servo lessons working. Then stop and wait for my approval.
```

After the engine, each Module 1 lesson gets its own prompt, built on the engine: solver work first, then scenes, then the lesson script.

## Risks and open questions

| Risk | What we do about it |
| --- | --- |
| Module 1 takes longer than three weeks | On 15 December ship only the finished lessons; the rest follow in order |
| Claude Code usage limits slow the build | One step per session; run Anatomy drafts overnight; consider a higher plan if funded |
| Voice costs too much per learner | Daily limits per learner; measure cost per lesson in dry runs before inviting anyone |
| Speech recognition mishears terms or commands | Check technical terms and commands with key-term prompting; keyboard option; the professor repeats what it heard before acting |
| Live AI key online costs too much | Hard monthly cap on the provider key ($50 to start, in config); per-learner daily limits; global kill switch |
| No expert reviewer yet | Contact two or three robotics lecturers in November; until then, label lessons founder-reviewed only |
| Module 3 sources go out of date | Date every source; recheck before each stage |
| Anatomy drafts contain invented parts | Founder check against the brief; never copy its numbers |

**Open questions for the founder**

- [ ] Which voice to use (blind listening page) and which speech-to-text service (term check)
- [ ] The data-protection questions in `docs/data-protection-questions.md`
- [ ] Price to test at the end of Module 1
- [ ] Who the first expert reviewer will be
- [ ] Whether the beta uses WhatsApp or Discord for the group
