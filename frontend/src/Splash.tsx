import { useEffect, useRef, useState } from "react";
import { motion } from "motion/react";
import { api, auth, type User } from "./api";
import {
  WAKE_COUNTDOWN_SECONDS,
  WAKE_COUNTDOWN_TICK_MS,
  WAKE_POLL_MS,
  WAKE_TIMEOUT_MS,
  formatWakeCountdown,
  isRetryableWakeError,
  waitForNextWakeAttempt,
  wakeErrorMessage,
} from "./wake";

type WakeState = "idle" | "waking" | "error";

async function waitForServer(
  controller: AbortController,
  onHealthFailure: (error: unknown) => void,
): Promise<User | null> {
  while (!controller.signal.aborted) {
    try {
      await api.health(controller.signal);
    } catch (error) {
      if (controller.signal.aborted) throw error;
      onHealthFailure(error);
      await waitForNextWakeAttempt(WAKE_POLL_MS, controller.signal);
      continue;
    }
    try {
      return await auth.me(controller.signal);
    } catch (error) {
      if (controller.signal.aborted || !isRetryableWakeError(error)) throw error;
      onHealthFailure(error);
      await waitForNextWakeAttempt(WAKE_POLL_MS, controller.signal);
    }
  }
  throw new Error("Wake request timed out");
}

export function Splash({ onWoken }: { onWoken: (user: User | null) => void }) {
  const [state, setState] = useState<WakeState>("idle");
  const [error, setError] = useState("");
  const [remainingSeconds, setRemainingSeconds] = useState(WAKE_COUNTDOWN_SECONDS);
  const [pulses, setPulses] = useState(0);
  const controllerRef = useRef<AbortController | null>(null);
  const timeoutRef = useRef<number | undefined>(undefined);
  const countdownRef = useRef<number | undefined>(undefined);
  const activeRef = useRef(false);
  const lastErrorRef = useRef<unknown>(null);

  useEffect(() => {
    return () => {
      activeRef.current = false;
      controllerRef.current?.abort();
      if (timeoutRef.current !== undefined) window.clearTimeout(timeoutRef.current);
      if (countdownRef.current !== undefined) window.clearInterval(countdownRef.current);
    };
  }, []);

  async function wake() {
    if (activeRef.current) return;
    activeRef.current = true;
    setState("waking");
    setError("");
    setRemainingSeconds(WAKE_COUNTDOWN_SECONDS);
    setPulses(0);
    lastErrorRef.current = null;
    const controller = new AbortController();
    const startedAt = Date.now();
    controllerRef.current = controller;
    timeoutRef.current = window.setTimeout(() => controller.abort(), WAKE_TIMEOUT_MS);
    countdownRef.current = window.setInterval(() => {
      const remaining = WAKE_TIMEOUT_MS - (Date.now() - startedAt);
      setRemainingSeconds(Math.max(0, Math.ceil(remaining / 1000)));
    }, WAKE_COUNTDOWN_TICK_MS);
    try {
      const user = await waitForServer(controller, (failure) => {
        lastErrorRef.current = failure;
      });
      onWoken(user);
    } catch (e) {
      if (!activeRef.current) return;
      const failure = controller.signal.aborted && lastErrorRef.current !== null ? lastErrorRef.current : e;
      setError(wakeErrorMessage(failure));
      setState("error");
      setRemainingSeconds(0);
    } finally {
      activeRef.current = false;
      controllerRef.current = null;
      if (timeoutRef.current !== undefined) {
        window.clearTimeout(timeoutRef.current);
        timeoutRef.current = undefined;
      }
      if (countdownRef.current !== undefined) {
        window.clearInterval(countdownRef.current);
        countdownRef.current = undefined;
      }
    }
  }

  const label = state === "waking" ? "Please wait" : state === "error" ? "Try again" : "Wake up the server";

  return (
    <motion.div className="splash" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
      <div className="splash-glow" aria-hidden="true" />
      <motion.section
        className="splash-card"
        initial={{ opacity: 0, y: 18 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
      >
        <p className="splash-eyebrow">Supply chain resilience simulator</p>
        <h1>Welcome to Ripple</h1>
        <p className="splash-description">Model a disruption. Compare recovery plans. Keep the chain moving.</p>
        <div className="splash-action">
          <button
            type="button"
            className="splash-wake"
            onClick={wake}
            disabled={state === "waking"}
            aria-busy={state === "waking"}
          >
            {state === "waking" && <span data-testid="wake-spinner" className="spinner" aria-hidden="true" />}
            {label}
          </button>
        </div>
        {state === "waking" && (
          <div className="splash-wait">
            <p id="wake-countdown-label" className="splash-countdown-label">Estimated server wake time</p>
            <p
              data-testid="wake-countdown"
              role="timer"
              aria-labelledby="wake-countdown-label"
              aria-live="off"
              className="splash-countdown mono tabular-nums"
            >
              {formatWakeCountdown(remainingSeconds)}
            </p>
            <div className="splash-game">
              <p className="splash-game-copy">Tap to keep the chain moving.</p>
              <button
                type="button"
                className="splash-pulse"
                aria-label="Pulse the ripple"
                onClick={() => setPulses((current) => current + 1)}
              >
                <span className="splash-pulse-ring" aria-hidden="true" />
                <span>Pulse</span>
              </button>
              <p className="splash-pulse-score" aria-live="polite" aria-atomic="true">
                Ripple pulses: <span data-testid="pulse-count">{pulses}</span>
              </p>
            </div>
          </div>
        )}
        <div role="status" aria-live="polite" className="splash-status">
          {state === "waking" ? "Waking Ripple servers…" : state === "error" ? "Wake failed. Try again." : "One tap prepares your session."}
        </div>
        {state === "error" && <p role="alert" className="splash-error">{error}</p>}
      </motion.section>
    </motion.div>
  );
}
