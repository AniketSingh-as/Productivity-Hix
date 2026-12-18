import { type FormEvent, useEffect, useState } from "react";
import { ArrowRight, CheckCircle2, Clock } from "lucide-react";
import {
  getInactivityGapPrompt,
  skipPromptEvent,
  submitCheckIn,
} from "../api/client";

export interface InactivityViewProps {
  onComplete: () => void;
  onCancel: () => void;
  isStandalone?: boolean;
}

const AWAY_OPTIONS: ReadonlyArray<{ id: string | null; label: string }> = [
  { id: null, label: "No label (neutral note)" },
  { id: "break", label: "Break" },
  { id: "useful_not_productive", label: "Offscreen work / meeting" },
];

function formatGapWindow(startIso: string | null, endIso: string | null, durationMinutes: number | null): string | null {
  if (!startIso || !endIso) return null;
  const start = new Date(startIso);
  const end = new Date(endIso);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return null;
  const fmt = (d: Date) =>
    d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false });
  const durLabel = durationMinutes != null && durationMinutes > 0 ? ` (${durationMinutes} min)` : "";
  return `Detected browser pause: ${fmt(start)}–${fmt(end)}${durLabel}`;
}

export function InactivityView({ onComplete, onCancel, isStandalone }: InactivityViewProps) {
  const [selectedAssessment, setSelectedAssessment] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [gapPrompt, setGapPrompt] = useState<{
    gapStart: string | null;
    gapEnd: string | null;
    durationMinutes: number | null;
  } | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [offlineQueued, setOfflineQueued] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    getInactivityGapPrompt()
      .then(setGapPrompt)
      .catch(() => {});
  }, []);

  const notifyClose = () => {
    try {
      if (typeof window !== "undefined") {
        if (window.parent && window.parent !== window) {
          window.parent.postMessage({ type: "PRODUCTIVEHIX_CLOSE_MODAL" }, "*");
        }
        window.close();
      }
    } catch {
      // Ignore outside popup frame
    }
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const trimmedNote = note.trim();
    if (!trimmedNote && selectedAssessment === null) {
      setError("Write a quick note, choose a label, or select Skip.");
      return;
    }

    setSubmitting(true);
    setError(null);

    try {
      const res = await submitCheckIn({
        eventType: "AWAY_REVIEW",
        activityAssessment: selectedAssessment,
        note: trimmedNote || undefined,
        reasons: [],
        windowStart: gapPrompt?.gapStart ?? undefined,
        windowEnd: gapPrompt?.gapEnd ?? undefined,
        questionVersion: "v1",
        source: "extension_away_review",
      });

      setOfflineQueued(Boolean(res.queuedOffline));
      setSubmitted(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save away note.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleSkip = async () => {
    await skipPromptEvent();
    onCancel();
    if (isStandalone) {
      notifyClose();
    }
  };

  if (submitted) {
    return (
      <main className="content" style={{ justifyContent: "center", alignItems: "center", textAlign: "center" }}>
        <div
          style={{
            width: 44,
            height: 44,
            borderRadius: "50%",
            background: "var(--accent-subtle)",
            color: "var(--accent-primary)",
            display: "grid",
            placeItems: "center",
          }}
        >
          <CheckCircle2 size={22} aria-hidden="true" />
        </div>
        <h2 style={{ margin: "6px 0 4px", fontSize: 18 }}>Saved</h2>
        <p className="muted-label" style={{ margin: "0 0 12px" }}>
          {offlineQueued ? "Saved locally and queued for upload." : "Away note recorded."}
        </p>
        <button
          type="button"
          className="primary-button"
          onClick={() => {
            onComplete();
            if (isStandalone) {
              notifyClose();
            }
          }}
        >
          Continue
        </button>
      </main>
    );
  }

  const gapDescription = formatGapWindow(
    gapPrompt?.gapStart ?? null,
    gapPrompt?.gapEnd ?? null,
    gapPrompt?.durationMinutes ?? null,
  );

  return (
    <main className="content">
      <div className="view-header">
        <div>
          <span className="section-kicker">Away note</span>
          <h1 className="view-title">Welcome back</h1>
        </div>
      </div>

      <section className="hero-card" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        <div style={{ display: "flex", alignItems: "flex-start", gap: 8 }}>
          <Clock size={16} color="var(--accent-primary)" style={{ marginTop: 2, flexShrink: 0 }} aria-hidden="true" />
          <div>
            <p style={{ margin: 0, fontSize: 13, color: "var(--text-primary)" }}>
              {gapDescription ?? "Optionally note what you were doing while away."}
            </p>
            <span className="muted-label" style={{ fontSize: 12 }}>
              Leave unlabeled to record a neutral note without classifying your time.
            </span>
          </div>
        </div>

        <form onSubmit={(event) => void handleSubmit(event)} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <div>
            <span className="field-label">Optional label</span>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
              {AWAY_OPTIONS.map((option) => {
                const active = selectedAssessment === option.id;
                return (
                  <button
                    key={option.label}
                    type="button"
                    className={`filter-toggle ${active ? "active" : ""}`}
                    style={{ minHeight: 32, padding: "4px 10px" }}
                    onClick={() => {
                      setSelectedAssessment(option.id);
                      if (error) setError(null);
                    }}
                  >
                    {option.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label htmlFor="away-note-input" className="field-label">
              Note (optional)
            </label>
            <textarea
              id="away-note-input"
              rows={3}
              className="textarea-input"
              value={note}
              onChange={(event) => {
                setNote(event.target.value);
                if (error) setError(null);
              }}
              placeholder="Lunch, offline reading, call, or leave blank..."
              disabled={submitting}
            />
          </div>

          {error ? <div className="banner error">{error}</div> : null}

          <div style={{ display: "flex", gap: 8 }}>
            <button
              type="button"
              className="secondary-button"
              style={{ flex: 1 }}
              onClick={() => void handleSkip()}
              disabled={submitting}
            >
              Skip
            </button>
            <button
              type="submit"
              className="primary-button"
              style={{ flex: 1 }}
              disabled={submitting}
            >
              <span>{submitting ? "Saving..." : "Save note"}</span>
              <ArrowRight size={14} aria-hidden="true" />
            </button>
          </div>
        </form>
      </section>
    </main>
  );
}
