import {
  resolveAffectedDatesForOverride,
  resolveAffectedDatesForRuleChange,
} from "@repo/types";

/**
 * Transactional helper to record rule revision and mark days STALE with a
 * coalesced timeline_work row for global rules or catalog exceptions.
 * Invariant: Never deletes historical activity blocks.
 */
export async function emitGlobalRuleChangedTx(
  tx: any,
  params: {
    userId: string;
    correlationId: string;
  },
): Promise<void> {
  const now = new Date();
  const pref = await tx.userPreference?.findUnique?.({
    where: { userId: params.userId },
    select: { timezone: true },
  });
  const timezone = pref?.timezone || "UTC";

  const affectedDates = resolveAffectedDatesForRuleChange({
    timezone,
    referenceDate: now,
  });

  for (const localDate of affectedDates) {
    const dayState = await tx.timelineDayState.upsert({
      where: { userId_localDate: { userId: params.userId, localDate } },
      create: {
        userId: params.userId,
        localDate,
        currentObservationRevision: 0,
        currentRuleRevision: 1,
        status: "STALE",
      },
      update: {
        currentRuleRevision: { increment: 1 },
        status: "STALE",
        updatedAt: now,
      },
    });

    await tx.timelineWork.upsert({
      where: { userId_localDate: { userId: params.userId, localDate } },
      create: {
        userId: params.userId,
        localDate,
        status: "PENDING",
        requestedObservationRevision: dayState.currentObservationRevision,
        requestedRuleRevision: dayState.currentRuleRevision,
        attempts: 0,
        maxAttempts: 5,
        availableAt: now,
      },
      update: {
        status: "PENDING",
        requestedObservationRevision: dayState.currentObservationRevision,
        requestedRuleRevision: dayState.currentRuleRevision,
        attempts: 0,
        maxAttempts: 5,
        availableAt: now,
        claimedBy: null,
        claimExpiresAt: null,
        lastError: null,
        updatedAt: now,
      },
    });

    void params.correlationId;
  }
}

/**
 * Transactional helper to record rule revision and mark days STALE with a
 * coalesced timeline_work row for targeted window overrides, task links, and gap explanations.
 */
export async function emitOverrideRuleChangedTx(
  tx: any,
  params: {
    userId: string;
    correlationId: string;
    start?: Date | string | null;
    end?: Date | string | null;
  },
): Promise<void> {
  const now = new Date();
  const pref = await tx.userPreference?.findUnique?.({
    where: { userId: params.userId },
    select: { timezone: true },
  });
  const timezone = pref?.timezone || "UTC";

  const rawStart = params.start ? new Date(params.start) : now;
  const rawEnd = params.end ? new Date(params.end) : now;
  const start = isNaN(rawStart.getTime()) ? now : rawStart;
  const end = isNaN(rawEnd.getTime()) ? now : rawEnd;

  const affected = resolveAffectedDatesForOverride({
    start,
    end,
    timezone,
  });

  for (const { localDate } of affected) {
    const dayState = await tx.timelineDayState.upsert({
      where: { userId_localDate: { userId: params.userId, localDate } },
      create: {
        userId: params.userId,
        localDate,
        currentObservationRevision: 0,
        currentRuleRevision: 1,
        status: "STALE",
      },
      update: {
        currentRuleRevision: { increment: 1 },
        status: "STALE",
        updatedAt: now,
      },
    });

    await tx.timelineWork.upsert({
      where: { userId_localDate: { userId: params.userId, localDate } },
      create: {
        userId: params.userId,
        localDate,
        status: "PENDING",
        requestedObservationRevision: dayState.currentObservationRevision,
        requestedRuleRevision: dayState.currentRuleRevision,
        attempts: 0,
        maxAttempts: 5,
        availableAt: now,
      },
      update: {
        status: "PENDING",
        requestedObservationRevision: dayState.currentObservationRevision,
        requestedRuleRevision: dayState.currentRuleRevision,
        attempts: 0,
        maxAttempts: 5,
        availableAt: now,
        claimedBy: null,
        claimExpiresAt: null,
        lastError: null,
        updatedAt: now,
      },
    });

    void params.correlationId;
  }
}
