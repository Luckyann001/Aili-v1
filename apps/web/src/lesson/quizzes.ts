import { Quiz } from "@aili/schemas";
import drone from "../../../../content/robotics/quizzes/drone-pid.json";
import type { LessonId } from "./lessons";

// The quizzes before and after a lesson (V1 part 5), by lesson. A lesson without one has none.
export const QUIZZES: Partial<Record<LessonId, Quiz>> = { "drone-pid": Quiz.parse(drone) };
