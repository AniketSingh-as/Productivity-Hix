import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { learningAnswerSchema } from "./learning";

describe("Learning Answer Schema", () => {
  test("accepts typed answers with non-empty text", () => {
    const parsed = learningAnswerSchema.parse({
      questionId: "q1",
      answer: "A process has isolated memory.",
      evaluationMode: "typed",
      selfRating: "got_it",
      score: 1,
    });
    assert.equal(parsed.evaluationMode, "typed");
    assert.equal(parsed.answer, "A process has isolated memory.");
  });

  test("rejects empty typed answers to prevent synthetic filler", () => {
    assert.throws(() =>
      learningAnswerSchema.parse({
        questionId: "q1",
        answer: "   ",
        evaluationMode: "typed",
        score: 1,
      }),
    );
  });

  test("accepts silent recall without synthetic text when selfRating is supplied", () => {
    const parsed = learningAnswerSchema.parse({
      questionId: "q1",
      answer: null,
      evaluationMode: "silent",
      selfRating: "need_review",
      score: 0,
    });
    assert.equal(parsed.evaluationMode, "silent");
    assert.equal(parsed.answer, null);
    assert.equal(parsed.selfRating, "need_review");
  });

  test("accepts skipped question without answer or score", () => {
    const parsed = learningAnswerSchema.parse({
      questionId: "q1",
      evaluationMode: "skipped",
      skipped: true,
    });
    assert.equal(parsed.skipped, true);
    assert.equal(parsed.score, undefined);
  });
});
