import type { CheckInCreateInput } from "@repo/validation";
import type { CheckIn } from "@repo/types";
import { apiClient } from "../api/client";

export type QueuedCheckIn = {
  clientQueueId: string;
  payload: CheckInCreateInput;
  createdAt: string;
  retries: number;
};

const STORAGE_KEY = "productivehix_pending_checkins";
const MAX_CHECKIN_RETRIES = 25;

export class CheckInQueue {
  async getQueue(): Promise<QueuedCheckIn[]> {
    const data = await chrome.storage.local.get(STORAGE_KEY);
    return (data[STORAGE_KEY] as QueuedCheckIn[]) || [];
  }

  async enqueue(input: CheckInCreateInput): Promise<string> {
    const queue = await this.getQueue();
    const clientQueueId = `chk_q_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const item: QueuedCheckIn = {
      clientQueueId,
      payload: input,
      createdAt: new Date().toISOString(),
      retries: 0,
    };
    queue.push(item);
    await chrome.storage.local.set({ [STORAGE_KEY]: queue });
    return clientQueueId;
  }

  async remove(clientQueueId: string): Promise<void> {
    const queue = await this.getQueue();
    const filtered = queue.filter((q) => q.clientQueueId !== clientQueueId);
    await chrome.storage.local.set({ [STORAGE_KEY]: filtered });
  }

  async count(): Promise<number> {
    const queue = await this.getQueue();
    return queue.length;
  }

  /**
   * Attempts to flush pending check-ins and persists retry counts across failures.
   */
  async flush(): Promise<{ flushed: number; failed: number }> {
    const reachable = await apiClient.isReachable();
    if (!reachable) {
      return { flushed: 0, failed: 0 };
    }

    const queue = await this.getQueue();
    if (queue.length === 0) return { flushed: 0, failed: 0 };

    let flushed = 0;
    let failed = 0;
    const remaining: QueuedCheckIn[] = [];

    for (const item of queue) {
      try {
        const response = await apiClient.request<CheckIn>("/api/check-ins", {
          method: "POST",
          body: JSON.stringify(item.payload),
        });

        if (response?.id) {
          flushed += 1;
        } else {
          const retries = item.retries + 1;
          failed += 1;
          if (retries <= MAX_CHECKIN_RETRIES) {
            remaining.push({ ...item, retries });
          }
        }
      } catch (err) {
        console.warn(`[CHECKIN QUEUE] Failed to flush item ${item.clientQueueId}:`, err);
        const retries = item.retries + 1;
        failed += 1;
        if (retries <= MAX_CHECKIN_RETRIES) {
          remaining.push({ ...item, retries });
        }
      }
    }

    await chrome.storage.local.set({ [STORAGE_KEY]: remaining });
    return { flushed, failed };
  }
}

export const checkInQueue = new CheckInQueue();
