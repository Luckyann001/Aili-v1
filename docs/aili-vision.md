# Aili Vision

Nov 2, 2026 · @lucky

## What Aili is

Aili is an interactive environment where you **learn, build and connect**: a personal AI professor teaches you how things work, you test every idea in simulation, you build your own projects, and you share the work with other people doing the same.

**In one line:** an AI professor that teaches robotics and helps you build robots, starting with robotics, then any complex system you can simulate and check.

| Part | What it means for the learner |
| --- | --- |
| **Learn** | A one-to-one professor that talks with you, reads how you're doing and changes its teaching to suit you |
| **Understand** | 3D scenes, animations, analogies and simulations you can inspect, adjust and test |
| **Build** | A workbench where understanding turns into your own design, with tests |
| **Connect** | Other learners and makers to share with, get feedback from and build with |

The value is in how the parts feed each other: knowledge becomes experiment, experiment becomes understanding, understanding becomes creation, and creation becomes collaboration.

## The problem and who it's for

Learners can follow explanations of technical subjects but can't see how the systems behave, so they pass exams or copy tutorials without understanding. Chat assistants explain fluently but can make up numbers, and courses don't respond to the learner.

**Founder's insight:** understanding comes from predicting, being wrong and seeing why. Learners need to test ideas, not just read answers, and every number they see must be checked.

**Evidence so far:** the founder's own experience teaching herself machine learning, and 30 learner interviews (robotics, aerospace, medical and self-taught learners in Nairobi).

**Who it's for, in the order we'll test them:**

| Group | Their need | Why it matters for the business |
| --- | --- | --- |
| Engineering students | Pass and truly understand control, dynamics and robotics courses | Urgent, recurring need |
| Universities without enough labs | A virtual robotics lab with a professor | Institutions can pay; the founder has sold to schools before |
| Makers and hobbyists | Know why their robot settings work | Passionate, good word of mouth |
| Self-learners | Teach themselves technical subjects | Large, but harder to monetise |

The beta's job is to find which group needs Aili most urgently and will pay.

## How Aili teaches

Aili adapts its teaching to **evidence of how the learner is doing**, never to a declared "learning style". It chooses from teaching methods with good research behind them, and the learner can always experiment.

**The full loop:** predict → try → observe → explain → experiment → apply → build → share.

**Teaching methods the professor chooses from**

| Method | When Aili uses it |
| --- | --- |
| Worked examples | True beginners; predicting too early can overwhelm them |
| Faded examples | Once the learner follows worked examples |
| Predict, observe, explain | The learner has some basis to guess from |
| Analogies, concrete before abstract | Confused, or the idea feels too abstract |
| Self-explanation | Correct answers that might be guesses |
| Socratic questioning | Confident but wrong, or ready to be pushed |
| Retrieval practice | Start of a session; checking it stuck |
| Spaced review | Days after a lesson, before forgetting |
| Interleaving | Masters one problem type but can't choose a method |
| Teach-back | End of a topic |
| Error analysis | Repeats the same mistake |
| Project-based | The learner's goal is building |
| Mastery before moving on | Always, for prerequisites |

**The method selector**

- **Signals it observes:** correct or wrong predictions, repeated mistakes, time taken, hints asked for, confidence, frustration, and the learner's goal (exam, build, curiosity).
- **Starts with simple rules:** beginner → worked example; two wrong answers on one idea → switch method; fast and correct → transfer challenge; returning after days → retrieval question first.
- **Remembers what works** for each learner, and keeps checking that it still helps.

**Learners always experiment.** Every lesson has moments where the professor hands over control ("try it yourself"), and the learner can change the simulation at any time by voice or touch ("make the drone heavier", "turn off D"). The professor then explains what the learner's own experiment showed.

## Creativity and innovation

Aili is also a creative partner. When a learner brings an idea of their own, Aili works through it with them in five steps:

1. **Understand it first:** ask what the idea is for and how the learner pictures it working, before judging or adding anything.
2. **Connect it:** link it to the real principles behind it, to existing machines that do something similar, and to research, and add Aili's own suggestions.
3. **Check it against facts:** numbers from tested solvers, claims with sources, and a simulation the learner can run.
4. **Improve it together:** change a constraint, borrow from another field, combine it with another idea, or go back to first principles.
5. **Build and share it:** turn it into a design on the workbench and share it with others.

**Rules**

- **Every statement is labelled** as *fact* (checked: a solver's number or a cited source), *idea* (a suggestion to try) or *speculation* (possible but unchecked).
- **The learner's idea stays theirs.** Aili's contributions are marked as Aili's, so it is always clear who thought of what.
- **No false encouragement.** If the facts say an idea will not work as it stands, Aili says so plainly, explains why, and helps find what might.

**When:** in V1, creative moments are part of each module's project (for example, designing a reward that teaches the simulated robot a new skill in Module 3). The full idea partner comes with the workbench in 2027.

## The environment

The flow is **landing page → environment → workbench**, and the environment is voice-first: a one-to-one conversation with the professor around a single 3D stage.

**Landing page:** what Aili is, a short demo, and "Join the beta".

**Environment:** after sign-in, Aili greets the learner by voice and asks what they want to learn or build. A simple map of modules shows progress and what to review today.

**Voice-first, not voice-only**

- Conversation by voice from the start; the screen stays simple: the stage, one large microphone button, captions and a few controls.
- Captions are always on, and a small keyboard icon allows typing, for deaf or hard-of-hearing learners, noisy rooms and misheard words.
- Speech recognition must be checked early on technical terms and spoken commands ("turn off D"). English only; the audience is global, with a focus on North America.
- Each learner has spending limits, because live voice costs more and mobile data isn't free.

**The stage director: the stage as a film set**

The professor doesn't create motion. It calls for shots from a library of reviewed building blocks, timed to what it says.

- **Cues:** each spoken sentence can carry stage directions (play an animation, move the camera, highlight a part, run the simulation). Cues fire when the matching words are spoken; if the learner interrupts, the stage pauses with the voice.
- **Named animations and camera shots** are listed in each scene's manifest; the professor can only call names that exist.
- **Two kinds of motion, always labelled:** *simulated* (driven by the solver, real numbers) and *illustrative* (an explanatory animation).
- **Transitions:** dissolve with mapping (analogy to real object) and return exactly where you were; side by side and picture in picture come after the first beta.
- **Linked highlights:** an analogy's mapping table links its parts to the real object's, so pointing at one lights up the other.
- **Personal, but checked:** scenes, animations, solvers and facts are fixed and reviewed; the method, order, pace and wording are personal. The validator checks every cue.

**Workbench:** reached from inside a module when the learner reaches its project. Learners design, simulate and test their own robot, then share it.

## The intelligence

Aili does not train its own model now. It builds an intelligence system: a swappable AI model at the centre, using checked tools, a cited library, reviewed scenes and memory of each learner.

&#91;embedded content: Aili's intelligence architecture\]

The orchestrator decides whether a moment needs an explanation, a calculation, a simulation or a scene, and the validator checks every result before the learner sees it.

**Model strategy**

- **Now:** use the most capable affordable model through one interface; models are set in config, so switching takes a day.
- **"Training" Aili now means** growing the library, solvers and scenes, which is also the moat.
- **Later (2027):** with thousands of consented, reviewed teaching sessions, fine-tune a smaller open model for Aili's teaching style, if it cuts cost per learner, enables offline use or protects data.
- **Self-host** only when steady traffic makes it cheaper than hosted models.
- **Books:** use only licensed or openly licensed material; many free courses are non-commercial.
- **Learner data:** used for training only with permission, kept separate from live data.

## Community

Aili adds human connection around **shared work and shared discovery**, not a social feed. The AI helps people work together; it never replaces them.

- **Project rooms:** each project has its workspace, files, simulations, discussion and version history; learners invite others to build with them.
- **Challenges and peer review:** weekly challenges, sharing results, critiquing designs and explaining ideas to each other.
- **Shared AI sessions:** several people working with the same professor, simulation and project.
- **Mentors and experts:** reviewers and experienced builders who answer hard questions.
- **Evidence over popularity:** claims need evidence, contributions keep attribution, and shared knowledge keeps its sources.

**How it starts:** a WhatsApp or Discord group for beta learners, with weekly challenges and the founder answering questions. What people actually share there decides which community features get built into Aili.

## Principles that never change

1. **Every engineering number comes from a tested solver.** The AI never types one; the validator blocks it.
2. **Honest labels everywhere:** prepared or live, simulated or illustrative, draft, founder-reviewed or expert-verified, and "frontier: changing fast" where the field is moving.
3. **Nothing reaches learners unreviewed.** AI can draft content; people review and publish it.
4. **Teach to evidence, not style.** Methods change with how the learner is doing.
5. **Learners always experiment.** Every lesson hands over control.
6. **Check after every explanation**, then apply it to a new case.
7. **No flattery.** The professor holds a correct answer when pushed and admits what it doesn't know.
8. **Respect learners' data:** permission before training, minimum personal data.
9. **Accessible by design:** captions, keyboard option, reduced motion, works on a mid-range Android phone.

## Roadmap and what Aili owns

Robotics is the wedge because every number can be checked by a solver; the same loop can later teach any system that can be simulated and checked.

1. **V1 (Nov 2026–Mar 2027):** three deep robotics modules (feedback control and PID; torque, motors and actuators; how robots learn), voice-first environment, stage director, staged beta. Detailed in the separate V1 plan.
2. **2027:** the full workbench, community features inside Aili, more robotics modules, school and university pilots.
3. **Later:** new subjects (electronics, energy systems, physiology), and possibly Aili's own fine-tuned model.

| Aili builds and owns | Aili borrows or swaps |
| --- | --- |
| Teaching loop, method selector, stage director | AI models and inference |
| Validated scenes, animations, analogies, solvers | 3D renderer, physics engines |
| Learner, experiment and project state | Databases, sign-in, storage |
| Benchmarks and evaluation | Search and embedding tools |
| Consented teaching data, project and community history | Standard engineering libraries |

If a better AI model appears, Aili adopts it in a day; its checked lessons, scenes and community stay its own.
