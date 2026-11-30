import { ApiError } from "./apiError";

export const WAKE_TIMEOUT_MS = 75_000;
export const WAKE_POLL_MS = 3_000;
export const WAKE_COUNTDOWN_SECONDS = WAKE_TIMEOUT_MS / 1000;
export const WAKE_COUNTDOWN_TICK_MS = 1_000;

export type WakeErrorKind = "timeout" | "offline" | "warming" | "server";

const WARMING_STATUSES = new Set([502, 503, 504]);

export function isRetryableWakeError(error: unknown): boolean {
  return error instanceof ApiError && WARMING_STATUSES.has(error.status);
}

export function formatWakeCountdown(seconds: number): string {
  if (!Number.isFinite(seconds)) return "0:00";
  const safeSeconds = Math.max(0, Math.ceil(seconds));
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

export function classifyWakeError(error: unknown): WakeErrorKind {
  const message = error instanceof Error ? error.message : String(error);
  if (isRetryableWakeError(error)) return "warming";
  if (/timeout|timed out/i.test(message)) return "timeout";
  if (/failed to fetch|networkerror|load failed/i.test(message)) return "offline";
  return "server";
}

export function wakeErrorMessage(error: unknown): string {
  const kind = classifyWakeError(error);
  if (kind === "warming") return "Ripple is still starting. Could not wake it in time. Please try again.";
  if (kind === "timeout") return "Could not wake Ripple in time. Please try again.";
  if (kind === "offline") return "Could not wake Ripple. Check your connection and try again.";
  return "Could not wake Ripple. Please try again.";
}
