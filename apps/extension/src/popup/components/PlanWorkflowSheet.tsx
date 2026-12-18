import { type FormEvent, useEffect, useRef, useState } from "react";
import { Calendar, Plus, Trash2, X } from "lucide-react";

export interface PlanWorkflowSheetProps {
  title: string;
  subtitle: string;
  date: string;
  initialGoals?: Array<{ id?: string; title: string }>;
  onSave: (goals: Array<{ id?: string; title: string; order: number }>) => Promise<void> | void;
  onClose: () => void;
}

export function PlanWorkflowSheet({
  title,
  subtitle,
  initialGoals = [],
  onSave,
  onClose,
}: PlanWorkflowSheetProps) {
  const [draftGoals, setDraftGoals] = useState<Array<{ id?: string; title: string }>>(
    initialGoals.length > 0 ? initialGoals : [{ title: "" }],
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const lastInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    lastInputRef.current?.focus();
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !saving) {
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose, saving]);

  const addGoal = () => {
    setDraftGoals((prev) => [...prev, { title: "" }]);
    window.setTimeout(() => {
      lastInputRef.current?.focus();
    }, 0);
  };

  const updateGoal = (index: number, value: string) => {
    setDraftGoals((prev) => prev.map((goal, idx) => (idx === index ? { ...goal, title: value } : goal)));
  };

  const removeGoal = (index: number) => {
    setDraftGoals((prev) => prev.filter((_, idx) => idx !== index));
  };

  const handleSave = async (event: FormEvent) => {
    event.preventDefault();
    const cleaned = draftGoals
      .map((goal) => ({ ...goal, title: goal.title.trim() }))
      .filter((goal) => goal.title.length > 0)
      .map((goal, index) => ({
        id: goal.id,
        title: goal.title,
        order: index,
      }));

    if (cleaned.length === 0) {
      setError("Enter at least one goal before saving.");
      return;
    }

    setSaving(true);
    setError(null);
    try {
      await onSave(cleaned);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save plan.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="plan-sheet-title">
      <div className="modal-card">
        <div className="section-heading">
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <div className="setting-icon">
              <Calendar size={15} />
            </div>
            <div>
              <h3 id="plan-sheet-title" style={{ margin: 0, fontSize: 16, fontWeight: 600 }}>
                {title}
              </h3>
              <span className="muted-label">{subtitle}</span>
            </div>
          </div>
          <button
            type="button"
            className="icon-button"
            onClick={onClose}
            disabled={saving}
            aria-label="Close plan dialog"
          >
            <X size={15} />
          </button>
        </div>

        <form onSubmit={handleSave} style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <label className="field-label" style={{ marginBottom: 0 }}>
              Daily goals
            </label>
            <span className="muted-label">1–3 recommended</span>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            {draftGoals.map((goal, idx) => (
              <div key={goal.id ?? `draft-${idx}`} style={{ display: "flex", gap: 6, alignItems: "center" }}>
                <span
                  style={{
                    fontSize: 12,
                    fontVariantNumeric: "tabular-nums",
                    color: "var(--accent-primary)",
                    background: "var(--accent-subtle)",
                    padding: "5px 8px",
                    borderRadius: 6,
                    fontWeight: 600,
                  }}
                >
                  {(idx + 1).toString().padStart(2, "0")}
                </span>
                <input
                  ref={idx === draftGoals.length - 1 ? lastInputRef : null}
                  type="text"
                  className="text-input"
                  value={goal.title}
                  onChange={(event) => updateGoal(idx, event.target.value)}
                  placeholder={`Goal ${idx + 1} title`}
                  aria-label={`Goal ${idx + 1}`}
                />
                {draftGoals.length > 1 ? (
                  <button
                    type="button"
                    className="icon-button"
                    onClick={() => removeGoal(idx)}
                    aria-label={`Remove goal ${idx + 1}`}
                  >
                    <Trash2 size={14} />
                  </button>
                ) : null}
              </div>
            ))}
          </div>

          {error ? <div className="banner error">{error}</div> : null}

          <button type="button" className="ghost-button" onClick={addGoal} style={{ alignSelf: "flex-start" }}>
            <Plus size={14} />
            <span>Add another goal</span>
          </button>

          <div style={{ display: "flex", gap: 8, marginTop: 4 }}>
            <button type="button" className="secondary-button" style={{ flex: 1 }} onClick={onClose} disabled={saving}>
              Cancel
            </button>
            <button type="submit" className="primary-button" style={{ flex: 1 }} disabled={saving}>
              {saving ? "Saving..." : "Save plan"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
