import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { SpeechConfig } from "@aili/schemas";
import { blindLabels, label, listeningPage, sampleEstimate, scorePhrase, usd, voicePlan, type VoiceItem } from "./voiceBakeoff";

// The blind voice pick and the term check (V1 part 2), without any service.

const config = SpeechConfig.parse(JSON.parse(readFileSync(new URL("../../../config/speech.json", import.meta.url), "utf8")));
const passages = JSON.parse(readFileSync(new URL("../../../content/voice/passages.json", import.meta.url), "utf8")).passages;
const withVoices = (): VoiceItem[] => config.candidates.tts.flatMap((c) => ["v1", "v2", "v3"].map((voice) => ({ candidate: c, voice })));
let seed = 1;
const random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

describe("blind voice pick", () => {
  it("with no voice IDs listed yet, nothing would be generated, and it says which providers are missing", () => {
    expect(voicePlan(config)).toEqual({ voices: [], missing: config.candidates.tts.map((c) => c.provider) });
  });

  it("estimates the cost of 5 passages × 3 voices × 3 providers from the configured prices: well under the cap", () => {
    const e = sampleEstimate(withVoices(), passages);
    expect(e.charsPerVoice).toBeGreaterThan(500);
    expect(e.total).toBeLessThan(config.sample_cap_micro_usd);
    expect(Object.keys(e.byProvider)).toEqual(config.candidates.tts.map((c) => c.provider));
    expect(usd(e.total)).toMatch(/^\$0\.\d+$/);
  });

  it("labels are letters in a random order; the page names no provider or voice", () => {
    const key = blindLabels(withVoices(), random);
    expect(key.map((k) => k.label)).toEqual(["A", "B", "C", "D", "E", "F", "G", "H", "I"]);
    expect(key.map((k) => k.provider)).not.toEqual(withVoices().map((v) => v.candidate.provider)); // shuffled
    const page = listeningPage(passages, key.map((k) => k.label), (l, p) => `${l}-${p}.mp3`, random);
    // No provider, model or voice name, in any case.
    const names = config.candidates.tts.flatMap((c) => [c.provider, c.model]);
    for (const name of [...names, "v1", "v2", "v3"]) expect(page.toLowerCase()).not.toContain(name.toLowerCase());
    expect(page).toContain('src="A-p-gap.mp3"');
    expect(page).toContain("Copy my picks");
    expect(label(26)).toBe("AA");
  });
});

describe("term check scoring", () => {
  it("a phrase passes when every required word is heard; alternatives count; punctuation and case are ignored", () => {
    expect(scorePhrase({ id: "x", text: "Set Kp to thirty.", must_hear: ["kp", "thirty|30"] }, "Set KP to 30.")).toEqual({ pass: true, missed: [] });
    expect(scorePhrase({ id: "x", text: "Turn off D.", must_hear: ["turn", "off", "d"] }, "turn of the")).toEqual({ pass: false, missed: ["off", "d"] });
    expect(scorePhrase({ id: "x", text: "", must_hear: ["pid|p i d"] }, "turn on P I D")).toEqual({ pass: true, missed: [] });
  });
});
