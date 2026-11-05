import { z } from "zod";
import { ConceptId } from "./base";
import { KebabId } from "./scene";

// Platform basics (V1 part 5): the module map, the short quiz before and after a lesson, and spaced
// review. Content is versioned JSON in git (CLAUDE.md); the learner's own answers live in the database.

/** One question of the quiz a learner answers before a lesson and again after it. */
export const QuizQuestion = z
  .object({
    id: KebabId,
    concept: ConceptId,
    text: z.string().min(1),
    choices: z.array(z.object({ id: KebabId, label: z.string().min(1) }).strict()).min(3).max(5),
    correct: KebabId,
    /** Shown after the AFTER quiz only, so the BEFORE quiz never teaches the answer. */
    explain: z.string().min(1),
  })
  .strict()
  .refine((q) => q.choices.some((c) => c.id === q.correct), "the correct answer is one of the choices")
  .refine((q) => q.choices.some((c) => c.id === "not-sure"), "every question offers Not sure");

export const Quiz = z.object({ lesson: KebabId, questions: z.array(QuizQuestion).min(3).max(6) }).strict();
export type Quiz = z.infer<typeof Quiz>;

/** A lesson on the module map: one Aili has (a prepared lesson) or one still to come. */
export const MapLesson = z
  .object({
    n: z.number().int().positive(),
    title: z.string().min(1),
    /** The prepared lesson that teaches it, when one exists. */
    lesson: KebabId.optional(),
    concepts: z.array(ConceptId).default([]),
  })
  .strict();

export const ModuleMap = z
  .object({
    modules: z.array(z.object({ id: KebabId, n: z.number().int().positive(), title: z.string().min(1), lessons: z.array(MapLesson).min(1) }).strict()).min(1),
  })
  .strict();
export type ModuleMap = z.infer<typeof ModuleMap>;
