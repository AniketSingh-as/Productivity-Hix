import { useEffect, useState } from "react";
import type { DailyGoal, GoalOutcome } from "@repo/types";
import { CheckCircle2, X } from "lucide-react";

export interface OutcomeWorkflowSheetProps {
  goals: DailyGoal[];
  onSaveOutcome: (goalId: string, outcome: GoalOutcome | null) => Promise<void> | void;
  onClose: () => void;
}

const OUTCOMES: ReadonlyArray<{ id: GoalOutcome; label: string; desc: string }> = [
  { id: "ACHIEVED", label: "Achieved", desc: "Finished what was planned for this goal." },
  {
    id: "PARTIALLY_ACHIEVED",
    label: "Partially achieved",
    desc: "Moved it forward with work remaining.",
  },
  { id: "NOT_ACHIEVED", label: "Not achieved", desc: "Did not finish this goal today." },
  { id: "NOT_ASSESSED", label: "Not assessed", desc: "Leave outcome unrecorded for now." },
];

export function OutcomeWorkflowSheet({ goals, onSaveOutcome, onClose }: OutcomeWorkflowSheetProps) {
  const [selectedGoalId, setSelectedGoalId] = useState(goals[0]?.id ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const currentGoal = goals.find((goal) => goal.id === selectedGoalId) ?? goals[0];

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !saving) {
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose, saving]);

  const handleSelectOutcome = async (outcome: GoalOutcome) => {
    if (!currentGoal) return;
    setSaving(true);
    setError(null);
    try {
      await onSaveOutcome(currentGoal.id, outcome);
      const nextUnassessed = goals.find((goal) => goal.id !== currentGoal.id && !goal.outcome);
      if (nextUnassessed) {
        setSelectedGoalId(nextUnassessed.id);
      } else {
        onClose();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save goal outcome.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="outcome-sheet-title">
      <div className="modal-card">
        <div className="section-heading">
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <div className="setting-icon">
              <CheckCircle2 size={15} />
            </div>
            <div>
              <h3 id="outcome-sheet-title" style={{ margin: 0, fontSize: 16, fontWeight: 600 }}>
                Review daily goals
              </h3>
              <span className="muted-label">Record outcomes honestly</span>
            </div>
          </div>
          <button
            type="button"
            className="icon-button"
            onClick={onClose}
            disabled={saving}
            aria-label="Close goal review dialog"
          >
            <X size={15} />
          </button>
        </div>

        {goals.length > 1 ? (
          <div style={{ display: "flex", gap: 6, overflowX: "auto", paddingBottom: 2 }}>
            {goals.map((goal, idx) => (
              <button
                key={goal.id}
                type="button"
                onClick={() => setSelectedGoalId(goal.id)}
                className={`filter-toggle ${goal.id === currentGoal?.id ? "active" : ""}`}
                style={{ whiteSpace: "nowrap", minHeight: 30, padding: "4px 10px" }}
              >
                Goal {idx + 1}
              </button>
            ))}
          </div>
        ) : null}

        <p style={{ margin: 0, fontSize: 13, color: "var(--text-secondary)" }}>
          Goal: <strong style={{ color: "var(--text-primary)" }}>{currentGoal?.title || "Daily goal"}</strong>
        </p>

        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          {OUTCOMES.map((item) => {
            const isSelected = currentGoal?.outcome === item.id;
            return (
              <button
                key={item.id}
                type="button"
                disabled={saving}
                onClick={() => handleSelectOutcome(item.id)}
                className={`filter-toggle ${isSelected ? "active" : ""}`}
                style={{
                  justifyContent: "flex-start",
                  textAlign: "left",
                  flexDirection: "column",
                  alignItems: "flex-start",
                  gap: 2,
                  padding: "10px 12px",
                }}
              >
                <strong style={{ fontSize: 13, color: "var(--text-primary)" }}>{item.label}</strong>
                <span style={{ fontSize: 12, color: "var(--text-muted)", fontWeight: 400 }}>{item.desc}</span>
              </button>
            );
          })}
        </div>

        {error ? <div className="banner error">{error}</div> : null}

        <button type="button" className="secondary-button full" onClick={onClose} disabled={saving}>
          Done
        </button>
      </div>
    </div>
  );
}
