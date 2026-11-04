import { describe, test } from "node:test";
import assert from "node:assert/strict";
import type { InsightOutput } from "@repo/types";
import { assertEnvelopeHasNoRawTelemetry, buildInsightEnvelope } from "./envelope";

function sampleInsight(): InsightOutput {
  return {
    inputs: [{ patternId: "p-1", role: "primary" }],
    personalElements: [
      { kind: "reflection", recordId: "r-1" },
      { kind: "outcome", recordId: "g-1" },
    ],
    claim: "Late starts co-occur with low reported focus.",
    claimLevel: "co-occurrence",
    alternatives: ["Mornings differ for other reasons."],
    doesNotEstablish: ["Whether one observation caused another."],
    evidenceRefs: [
      {
        occasionId: "occ-1",
        date: "2026-09-20",
        window: { start: "2026-09-20T09:00:00.000Z", end: "2026-09-20T10:00:00.000Z" },
        blockIds: ["b-1"],
        sessionIds: ["s-1"],
        taskIds: ["t-1"],
        reportIds: ["r-1"],
      },
    ],
    status: "DETECTED",
    window: { start: "2026-09-15T00:00:00.000Z", end: "2026-09-29T00:00:00.000Z" },
    reliability: null,
    headline: "Late starts, low focus",
    supportingLine: "Late starts co-occur with low reported focus.",
    hypothesis: {
      adjustment: "Start earlier.",
      intendedBenefit: "Calmer mornings.",
      potentialCost: "Less evening time.",
      reviewAfter: "One week.",
    },
  };
}

describe("insight AI envelope (Phase 6)", () => {
  test("carries analytical summaries, never raw identifiers or rows", () => {
    const envelope = buildInsightEnvelope(sampleInsight());
    assert.strictEqual(envelope.version, "insight-envelope-v1");
    assert.ok(envelope.claim.includes("Late starts"));
    assert.deepEqual(envelope.patternIds, ["p-1"]);
    assert.deepEqual(envelope.personalElementKinds, ["outcome", "reflection"]);
    assert.strictEqual(envelope.evidenceOccasionCount, 1);
    assert.strictEqual(envelope.evidenceDayCount, 1);
    assert.doesNotThrow(() => assertEnvelopeHasNoRawTelemetry(envelope));
  });

  test("fails closed on claim-less input", () => {
    assert.throws(() => buildInsightEnvelope({ ...sampleInsight(), claim: "  " }), /without a claim/);
  });

  test("guard catches a leaking envelope", () => {
    assert.throws(() =>
      assertEnvelopeHasNoRawTelemetry({ blockIds: ["b-1"], claim: "x" })
    , /blockIds/);
  });
});
