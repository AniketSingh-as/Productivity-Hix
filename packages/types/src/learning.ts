export type LearningEvaluationMode = "typed" | "silent" | "skipped";
export type LearningSelfRating = "need_review" | "got_it";

export type LearningQuestion = {
  id: string;
  assessmentId: string;
  prompt: string;
  answer: string | null;
  expectedAnswer: string | null;
  score: number | null;
  evaluationMode?: LearningEvaluationMode | null;
  selfRating?: LearningSelfRating | null;
  skipped?: boolean;
  answeredAt?: string | null;
};

export type LearningAssessment = {
  id: string;
  userId: string;
  topic: string;
  scheduledAt: string;
  completedAt: string | null;
  score: number | null;
  questions: LearningQuestion[];
};
