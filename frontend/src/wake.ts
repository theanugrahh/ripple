export const WAKE_TIMEOUT_MS = 90_000;

export type WakeErrorKind = "timeout" | "offline" | "server";

export function classifyWakeError(error: unknown): WakeErrorKind {
  const message = error instanceof Error ? error.message : String(error);
  if (/timeout|timed out/i.test(message)) return "timeout";
  if (/failed to fetch|networkerror|load failed/i.test(message)) return "offline";
  return "server";
}

export function wakeErrorMessage(error: unknown): string {
  const kind = classifyWakeError(error);
  if (kind === "timeout") return "Could not wake Ripple in time. Please try again.";
  if (kind === "offline") return "Could not wake Ripple. Check your connection and try again.";
  return "Could not wake Ripple. Please try again.";
}
