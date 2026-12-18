import { z } from "zod";

export const learningEvaluationModeSchema = z.enum(["typed", "silent", "skipped"]);
export const learningSelfRatingSchema = z.enum(["need_review", "got_it"]);

export const learningAssessmentCreateSchema = z.object({
  topic: z.string().trim().min(1).max(200),
  scheduledAt: z.coerce.date().optional(),
  questions: z
    .array(
      z.object({
        prompt: z.string().trim().min(1).max(1000),
        expectedAnswer: z.string().trim().max(2000).nullable().optional(),
      }),
    )
    .min(1)
    .max(20),
});

export const learningAnswerSchema = z
  .object({
    questionId: z.string().min(1),
    answer: z.string().trim().max(2000).nullable().optional(),
    score: z.number().min(0).max(1).nullable().optional(),
    evaluationMode: learningEvaluationModeSchema.optional(),
    selfRating: learningSelfRatingSchema.nullable().optional(),
    skipped: z.boolean().optional(),
  })
  .superRefine((val, ctx) => {
    const mode = val.evaluationMode ?? (val.skipped ? "skipped" : "typed");
    if (mode === "typed") {
      if (typeof val.answer !== "string" || val.answer.trim().length === 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["answer"],
          message: "Typed recall answers must contain your actual response.",
        });
      }
    }
    if (mode === "silent") {
      if (!val.selfRating && val.score == null) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["selfRating"],
          message: "Silent recall requires choosing whether you got it or need review.",
        });
      }
    }
  });
