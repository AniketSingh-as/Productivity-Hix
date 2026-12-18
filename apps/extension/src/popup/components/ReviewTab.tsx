import { useEffect, useState } from "react";
import type {
  LearningAssessment,
  LearningEvaluationMode,
  LearningSelfRating,
} from "@repo/types";
import { useMutation, useQueryClient, type UseQueryResult } from "@tanstack/react-query";
import { ArrowUpRight, CheckCircle2, Eye, RefreshCw } from "lucide-react";
import { apiClient } from "../../api/client";
import { openWebDestination, selectDueRecallQueue } from "../lib/today-selector";

export interface ReviewTabProps {
  webUrl: string;
  assessmentsQuery: UseQueryResult<LearningAssessment[]>;
}

export function ReviewTab({ webUrl, assessmentsQuery }: ReviewTabProps) {
  const queryClient = useQueryClient();
  const recallQueue = selectDueRecallQueue(assessmentsQuery.data, Date.now());
  const nextItem = recallQueue.nextItem;
  const activeQuestionId = nextItem?.question.id ?? null;

  const [draftAnswer, setDraftAnswer] = useState("");
  const [revealed, setRevealed] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  // Reset per-question draft and reveal state when the displayed question changes.
  useEffect(() => {
    setDraftAnswer("");
    setRevealed(false);
    setSubmitError(null);
  }, [activeQuestionId]);

  const submitAnswer = useMutation({
    mutationFn: (payload: {
      questionId: string;
      answer?: string | null;
      score?: number | null;
      evaluationMode: LearningEvaluationMode;
      selfRating?: LearningSelfRating | null;
      skipped?: boolean;
    }) => apiClient.submitLearningAnswer(payload),
    onSuccess: () => {
      setSubmitError(null);
      void queryClient.invalidateQueries({ queryKey: ["assessments"] });
    },
    onError: (err) => {
      setSubmitError(err instanceof Error ? err.message : "Could not save response. Try again.");
    },
  });

  const handleGrade = (rating: LearningSelfRating) => {
    if (!nextItem) return;
    const trimmed = draftAnswer.trim();
    const score = rating === "got_it" ? 1 : 0;
    if (trimmed.length > 0) {
      submitAnswer.mutate({
        questionId: nextItem.question.id,
        answer: trimmed,
        score,
        evaluationMode: "typed",
        selfRating: rating,
      });
    } else {
      submitAnswer.mutate({
        questionId: nextItem.question.id,
        answer: null,
        score,
        evaluationMode: "silent",
        selfRating: rating,
      });
    }
  };

  const handleSkip = () => {
    if (!nextItem) return;
    submitAnswer.mutate({
      questionId: nextItem.question.id,
      evaluationMode: "skipped",
      skipped: true,
    });
  };

  const hasLoaded = Array.isArray(assessmentsQuery.data);
  const hasTypedResponse = draftAnswer.trim().length > 0;

  return (
    <main className="content">
      <div className="view-header">
        <div>
          <h1 className="view-title">Recall</h1>
          <p className="view-subtitle">
            {assessmentsQuery.isLoading && !hasLoaded
              ? "Checking due questions..."
              : `${recallQueue.dueCount} ${recallQueue.dueCount === 1 ? "question" : "questions"} due`}
          </p>
        </div>
        <button
          type="button"
          className="text-button"
          onClick={() => openWebDestination(webUrl, "/learning")}
        >
          <span>Open Learning</span>
          <ArrowUpRight size={13} aria-hidden="true" />
        </button>
      </div>

      {assessmentsQuery.isError && !hasLoaded ? (
        <section className="surface-card" role="alert">
          <p style={{ margin: "0 0 10px", fontSize: 13, color: "var(--text-secondary)" }}>
            Could not load recall prompts.
          </p>
          <button
            type="button"
            className="secondary-button"
            onClick={() => void assessmentsQuery.refetch()}
          >
            <RefreshCw size={13} aria-hidden="true" />
            <span>Retry</span>
          </button>
        </section>
      ) : null}

      {assessmentsQuery.isLoading && !hasLoaded ? (
        <section className="surface-card" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <div className="skeleton" style={{ width: "40%" }} />
          <div className="skeleton" style={{ width: "90%", height: 20 }} />
          <div className="skeleton" style={{ width: "75%", height: 48 }} />
        </section>
      ) : nextItem ? (
        <section className="review-card" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
            <span className="section-kicker">{nextItem.assessment.topic}</span>
            <span className="muted-label">
              1 of {recallQueue.dueCount}
            </span>
          </div>

          <div className="flashcard-box">
            <div className="flashcard-question">{nextItem.question.prompt}</div>

            {revealed ? (
              <div className="flashcard-answer">
                <strong style={{ display: "block", fontSize: 12, color: "var(--text-muted)", marginBottom: 4 }}>
                  Reference answer
                </strong>
                {nextItem.question.expectedAnswer?.trim()
                  ? nextItem.question.expectedAnswer
                  : "No reference answer saved for this prompt."}
              </div>
            ) : null}
          </div>

          <div>
            <label htmlFor="recall-answer-draft" className="field-label">
              Your answer (optional)
            </label>
            <textarea
              id="recall-answer-draft"
              rows={3}
              className="textarea-input"
              value={draftAnswer}
              onChange={(event) => {
                setDraftAnswer(event.target.value);
                if (submitError) setSubmitError(null);
              }}
              placeholder="Write your answer or recall it silently."
              disabled={submitAnswer.isPending}
              style={{ resize: "vertical" }}
            />
          </div>

          {submitError ? <div className="banner error">{submitError}</div> : null}

          {!revealed ? (
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              <button
                type="button"
                className="primary-button full"
                onClick={() => setRevealed(true)}
                disabled={submitAnswer.isPending}
              >
                <Eye size={14} aria-hidden="true" />
                <span>Reveal answer</span>
              </button>
              <button
                type="button"
                className="ghost-button full"
                onClick={handleSkip}
                disabled={submitAnswer.isPending}
              >
                Skip question
              </button>
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              <span className="muted-label">
                {hasTypedResponse
                  ? "Saves your typed response and rating:"
                  : "Saves silent recall rating (no text recorded):"}
              </span>
              <div style={{ display: "flex", gap: 8 }}>
                <button
                  type="button"
                  className="secondary-button"
                  style={{ flex: 1 }}
                  onClick={() => handleGrade("need_review")}
                  disabled={submitAnswer.isPending}
                >
                  Need review
                </button>
                <button
                  type="button"
                  className="primary-button"
                  style={{ flex: 1 }}
                  onClick={() => handleGrade("got_it")}
                  disabled={submitAnswer.isPending}
                >
                  Got it
                </button>
              </div>
              <button
                type="button"
                className="ghost-button full"
                onClick={handleSkip}
                disabled={submitAnswer.isPending}
              >
                Skip question
              </button>
            </div>
          )}
        </section>
      ) : hasLoaded ? (
        <section
          className="review-card"
          style={{ textAlign: "center", padding: "24px 16px", display: "flex", flexDirection: "column", gap: 10, alignItems: "center" }}
        >
          <div
            style={{
              width: 38,
              height: 38,
              borderRadius: "50%",
              background: "var(--bg-active)",
              color: "var(--accent-primary)",
              display: "grid",
              placeItems: "center",
            }}
          >
            <CheckCircle2 size={18} aria-hidden="true" />
          </div>
          <div>
            <strong style={{ display: "block", fontSize: 15, color: "var(--text-primary)" }}>
              You&apos;re caught up
            </strong>
            <span className="muted-label">No recall prompts are due right now.</span>
          </div>
          <button
            type="button"
            className="secondary-button"
            onClick={() => openWebDestination(webUrl, "/learning")}
          >
            <span>Open Learning</span>
            <ArrowUpRight size={13} aria-hidden="true" />
          </button>
        </section>
      ) : null}
    </main>
  );
}
