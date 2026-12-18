import type {
  LearningAssessment,
  LearningEvaluationMode,
  LearningSelfRating,
} from "@repo/types";
import { averageRecallScore } from "@repo/analytics";
import { getDb } from "../../lib/prisma";

type AnswerRow = {
  answer: string | null;
  score: number | null;
  evaluationMode?: string | null;
  selfRating?: string | null;
  skipped?: boolean | null;
  answeredAt?: Date | null;
};

function serializeAssessment(row: {
  id: string;
  userId: string;
  topic: string;
  scheduledAt: Date;
  completedAt: Date | null;
  score: number | null;
  questions: Array<{
    id: string;
    assessmentId: string;
    prompt: string;
    expectedAnswer: string | null;
    answer: AnswerRow | null;
  }>;
}): LearningAssessment {
  return {
    id: row.id,
    userId: row.userId,
    topic: row.topic,
    scheduledAt: row.scheduledAt.toISOString(),
    completedAt: row.completedAt?.toISOString() ?? null,
    score: row.score,
    questions: row.questions.map((question) => ({
      id: question.id,
      assessmentId: question.assessmentId,
      prompt: question.prompt,
      expectedAnswer: question.expectedAnswer,
      answer: question.answer?.answer ?? null,
      score: question.answer?.score ?? null,
      evaluationMode: (question.answer?.evaluationMode as LearningEvaluationMode | null) ?? null,
      selfRating: (question.answer?.selfRating as LearningSelfRating | null) ?? null,
      skipped: Boolean(question.answer?.skipped),
      answeredAt: question.answer?.answeredAt?.toISOString() ?? null,
    })),
  };
}

export async function listAssessments(userId: string) {
  const rows = await getDb().learningAssessment.findMany({
    where: { userId },
    include: { questions: { include: { answer: true } } },
    orderBy: { scheduledAt: "asc" },
  });
  return rows.map(serializeAssessment);
}

export async function createAssessment(
  userId: string,
  input: {
    topic: string;
    scheduledAt?: Date;
    questions: Array<{ prompt: string; expectedAnswer?: string | null }>;
  },
) {
  const row = await getDb().learningAssessment.create({
    data: {
      userId,
      topic: input.topic,
      scheduledAt: input.scheduledAt ?? new Date(),
      questions: { create: input.questions },
    },
    include: { questions: { include: { answer: true } } },
  });
  return serializeAssessment(row);
}

export async function answerQuestion(
  userId: string,
  questionId: string,
  input: {
    answer?: string | null;
    score?: number | null;
    evaluationMode?: LearningEvaluationMode;
    selfRating?: LearningSelfRating | null;
    skipped?: boolean;
  },
) {
  const question = await getDb().learningQuestion.findFirst({
    where: { id: questionId, assessment: { userId } },
  });
  if (!question) {
    const err = new Error("Learning question not found") as Error & { statusCode?: number };
    err.statusCode = 404;
    throw err;
  }

  const evaluationMode: LearningEvaluationMode =
    input.evaluationMode ?? (input.skipped ? "skipped" : "typed");
  const isSkipped = evaluationMode === "skipped" || Boolean(input.skipped);

  const persistedAnswer =
    evaluationMode === "typed" && typeof input.answer === "string" && input.answer.trim().length > 0
      ? input.answer.trim()
      : null;

  const persistedSelfRating: LearningSelfRating | null = isSkipped
    ? null
    : (input.selfRating ??
      (input.score === 1 ? "got_it" : input.score === 0 ? "need_review" : null));

  const persistedScore: number | null = isSkipped
    ? null
    : input.score !== undefined && input.score !== null
      ? input.score
      : persistedSelfRating === "got_it"
        ? 1
        : persistedSelfRating === "need_review"
          ? 0
          : null;

  const answerData = {
    answer: persistedAnswer,
    evaluationMode,
    selfRating: persistedSelfRating,
    skipped: isSkipped,
    score: persistedScore,
  };

  const answer = await getDb().learningAnswer.upsert({
    where: { questionId },
    update: answerData,
    create: { questionId, ...answerData },
  });

  const questions = await getDb().learningQuestion.findMany({
    where: { assessmentId: question.assessmentId },
    include: { answer: true },
  });

  const allQuestionsHandled = questions.length > 0 && questions.every((item) => item.answer !== null);
  const scoredValues = questions
    .filter((item) => item.answer && !item.answer.skipped)
    .map((item) => item.answer?.score ?? null);
  const hasAnyScored = scoredValues.some((s) => s !== null);
  const score = hasAnyScored ? averageRecallScore(scoredValues) : null;

  await getDb().learningAssessment.update({
    where: { id: question.assessmentId },
    data: {
      score,
      completedAt: allQuestionsHandled ? new Date() : null,
    },
  });

  return { answer, score, completed: allQuestionsHandled };
}
