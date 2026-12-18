"use client";

import React, { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { getAuthMe, getBrowserDevUserId, isAuthError } from "@shared/api/client";

export function AccountSection() {
  const queryClient = useQueryClient();
  const [signedOutBanner, setSignedOutBanner] = useState(false);

  const authMeQuery = useQuery({
    queryKey: ["auth", "me"] as const,
    queryFn: getAuthMe,
    staleTime: 60_000,
    retry: false,
  });

  const isDevMode = Boolean(getBrowserDevUserId());
  const data = authMeQuery.data;
  const displayName = data?.user.displayName?.trim() || "Account";

  const handleSignOutAndClear = async () => {
    await queryClient.cancelQueries();
    queryClient.clear();

    if (typeof window !== "undefined") {
      try {
        const keysToDelete: string[] = [];
        for (let i = 0; i < window.localStorage.length; i += 1) {
          const key = window.localStorage.key(i);
          if (!key) continue;
          // Preserve browser-only theme while clearing account/user caches
          if (key === "theme") continue;
          if (key.startsWith("phix:") || key.startsWith("productivehix:")) {
            keysToDelete.push(key);
          }
        }
        for (const key of keysToDelete) {
          window.localStorage.removeItem(key);
        }
      } catch {
        // Ignore storage restriction errors
      }
    }

    setSignedOutBanner(true);
  };

  return (
    <div className="space-y-8">
      <section aria-labelledby="settings-account-heading" className="space-y-1">
        <h2
          id="settings-account-heading"
          className="text-[20px] font-semibold tracking-tight text-text-primary pb-3 border-b border-border-subtle"
        >
          Account
        </h2>

        {authMeQuery.isError ? (
          <div
            role="alert"
            className="my-4 rounded-[8px] border border-[var(--color-danger)]/30 bg-[var(--color-danger-subtle)] p-4 flex items-center justify-between gap-3 text-[13px]"
          >
            <span className="text-[var(--color-danger)]">
              {isAuthError(authMeQuery.error)
                ? "Not signed in to an active account session."
                : "Could not verify account identity."}
            </span>
            <button
              type="button"
              onClick={() => void authMeQuery.refetch()}
              className="px-3 py-1 rounded-[6px] border border-border-default bg-bg-card text-text-primary font-medium"
            >
              Retry
            </button>
          </div>
        ) : (
          <div className="divide-y divide-border-subtle">
            <div className="py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <div className="space-y-1">
                <span className="text-[15px] font-medium text-text-primary block">
                  Identity
                </span>
                <p className="text-[13px] text-text-secondary">
                  {authMeQuery.isLoading
                    ? "Checking signed-in account…"
                    : data
                    ? `Signed in as ${displayName}`
                    : "Account identity"}
                </p>
              </div>
              {data?.user.id && (
                <span className="text-[12px] font-mono text-text-muted shrink-0">
                  ID {data.user.id.slice(0, 8)}
                </span>
              )}
            </div>

            <div className="py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <div className="space-y-1">
                <span className="text-[15px] font-medium text-text-primary block">
                  Session mode
                </span>
                <p className="text-[13px] text-text-secondary">
                  {isDevMode
                    ? "Development header identity active on this build (x-user-id)."
                    : `Authenticated providers: ${
                        data?.providers && data.providers.length > 0
                          ? data.providers.join(", ")
                          : "session / device token"
                      }.`}
                </p>
              </div>
              {isDevMode && (
                <span className="text-[12px] font-medium px-2.5 py-0.5 rounded-[6px] border border-border-default bg-bg-card text-text-secondary shrink-0 self-start sm:self-center">
                  Developer mode
                </span>
              )}
            </div>

            <div className="py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div className="space-y-1">
                <span className="text-[15px] font-medium text-text-primary block">
                  Local account caches
                </span>
                <p className="text-[13px] text-text-secondary">
                  Clear cached queries, active focus selection, and synced user state stored in this browser (browser theme is kept).
                </p>
              </div>
              <button
                type="button"
                onClick={() => void handleSignOutAndClear()}
                className="px-3.5 py-1.5 rounded-[8px] border border-border-strong bg-bg-card text-[13px] font-medium text-text-primary hover:bg-bg-secondary shrink-0 self-start sm:self-center"
              >
                Sign out &amp; clear caches
              </button>
            </div>
          </div>
        )}

        {signedOutBanner && (
          <div
            role="status"
            className="mt-3 rounded-[8px] border border-[var(--color-truth-observation)]/30 bg-bg-card px-4 py-3 text-[13px] text-[var(--color-truth-observation)]"
          >
            User-specific query and local storage caches cleared.
          </div>
        )}
      </section>
    </div>
  );
}
