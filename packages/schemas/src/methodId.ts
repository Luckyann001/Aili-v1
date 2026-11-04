import { z } from "zod";

/** The six V1 teaching methods (docs/aili-vision.md, part 3; more come after the first beta). */
export const MethodId = z.enum(["worked-example", "predict-observe-explain", "analogy", "self-explanation", "error-analysis", "retrieval-teach-back"]);
export type MethodId = z.infer<typeof MethodId>;
