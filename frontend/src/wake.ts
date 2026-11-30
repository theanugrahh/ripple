import { ApiError } from "./apiError";

export const WAKE_POLL_MS = 3_000;
export const WAKE_ATTEMPT_TIMEOUT_MS = 20_000;
export const WAKE_STATUS_AFTER_MS = 20_000;

export type WakeErrorKind = "offline" | "server";

const WARMING_STATUSES = new Set([502, 503, 504]);

export function isRetryableWakeError(error: unknown): boolean {
  return error instanceof ApiError && WARMING_STATUSES.has(error.status);
}

export function formatWakeElapsed(seconds: number): string {
  if (!Number.isFinite(seconds)) return "0:00";
  const safeSeconds = Math.max(0, Math.floor(seconds));
  return `${Math.floor(safeSeconds / 60)}:${String(safeSeconds % 60).padStart(2, "0")}`;
}

export function waitForNextWakeAttempt(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(new DOMException("Aborted", "AbortError"));
      return;
    }
    let timeoutId = 0;
    const onAbort = () => {
      window.clearTimeout(timeoutId);
      reject(new DOMException("Aborted", "AbortError"));
    };
    timeoutId = window.setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    signal.addEventListener("abort", onAbort, { once: true });
  });
}

export async function runWakeAttempt<T>(
  request: (signal: AbortSignal) => Promise<T>,
  outerSignal: AbortSignal,
): Promise<T> {
  const attempt = new AbortController();
  const abortAttempt = () => attempt.abort();
  if (outerSignal.aborted) {
    attempt.abort();
  } else {
    outerSignal.addEventListener("abort", abortAttempt, { once: true });
  }
  const timeoutId = window.setTimeout(abortAttempt, WAKE_ATTEMPT_TIMEOUT_MS);
  try {
    return await request(attempt.signal);
  } finally {
    window.clearTimeout(timeoutId);
    outerSignal.removeEventListener("abort", abortAttempt);
  }
}

export function classifyWakeError(error: unknown): WakeErrorKind {
  const message = error instanceof Error ? error.message : String(error);
  if (/failed to fetch|networkerror|load failed/i.test(message)) return "offline";
  return "server";
}

export function wakeErrorMessage(error: unknown): string {
  const kind = classifyWakeError(error);
  if (kind === "offline") return "Could not wake Ripple. Check your connection and try again.";
  return "Could not wake Ripple. Please try again.";
}
