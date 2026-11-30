import { useEffect, useRef, useState } from "react";
import { motion } from "motion/react";
import { api, auth, type User } from "./api";
import {
  WAKE_POLL_MS,
  WAKE_STATUS_AFTER_MS,
  formatWakeElapsed,
  isRetryableWakeError,
  runWakeAttempt,
  waitForNextWakeAttempt,
  wakeErrorMessage,
} from "./wake";

type WakeState = "idle" | "waking" | "error";

async function waitForServer(controller: AbortController): Promise<User | null> {
  while (!controller.signal.aborted) {
    try {
      await runWakeAttempt((signal) => api.health(signal), controller.signal);
    } catch (error) {
      if (controller.signal.aborted) throw error;
      await waitForNextWakeAttempt(WAKE_POLL_MS, controller.signal);
      continue;
    }
    try {
      return await runWakeAttempt((signal) => auth.me(signal), controller.signal);
    } catch (error) {
      const isAttemptTimeout = error instanceof DOMException && error.name === "AbortError";
      if (controller.signal.aborted || (!isRetryableWakeError(error) && !isAttemptTimeout)) throw error;
      await waitForNextWakeAttempt(WAKE_POLL_MS, controller.signal);
    }
  }
  throw new DOMException("Aborted", "AbortError");
}

export function Splash({ onWoken }: { onWoken: (user: User | null) => void }) {
  const [state, setState] = useState<WakeState>("idle");
  const [error, setError] = useState("");
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [pulses, setPulses] = useState(0);
  const controllerRef = useRef<AbortController | null>(null);
  const intervalRef = useRef<number | undefined>(undefined);
  const startedAtRef = useRef(0);
  const activeRef = useRef(false);

  function clearWaitingInterval() {
    if (intervalRef.current !== undefined) {
      window.clearInterval(intervalRef.current);
      intervalRef.current = undefined;
    }
  }

  useEffect(() => {
    return () => {
      activeRef.current = false;
      controllerRef.current?.abort();
      clearWaitingInterval();
    };
  }, []);

  async function wake() {
    if (activeRef.current) return;
    activeRef.current = true;
    setState("waking");
    setError("");
    setElapsedSeconds(0);
    setPulses(0);
    startedAtRef.current = Date.now();
    const controller = new AbortController();
    controllerRef.current = controller;
    intervalRef.current = window.setInterval(() => {
      setElapsedSeconds(Math.floor((Date.now() - startedAtRef.current) / 1_000));
    }, 1_000);
    try {
      const user = await waitForServer(controller);
      onWoken(user);
    } catch (e) {
      if (!activeRef.current || controller.signal.aborted) return;
      setError(wakeErrorMessage(e));
      setState("error");
    } finally {
      if (controllerRef.current === controller) {
        activeRef.current = false;
        controllerRef.current = null;
        clearWaitingInterval();
      }
    }
  }

  function stop() {
    activeRef.current = false;
    controllerRef.current?.abort();
    controllerRef.current = null;
    clearWaitingInterval();
    setState("idle");
    setError("");
    setElapsedSeconds(0);
    startedAtRef.current = 0;
  }

  const waiting = state === "waking";
  const stillWaking = waiting && elapsedSeconds >= WAKE_STATUS_AFTER_MS / 1_000;
  const label = waiting ? "Please wait" : state === "error" ? "Try again" : "Wake up the server";
  const status = waiting
    ? stillWaking
      ? "Still waking — checking again automatically."
      : "Waking Ripple servers…"
    : state === "error"
      ? "Wake failed. Try again."
      : "One tap prepares your session.";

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
            disabled={waiting}
            aria-busy={waiting}
          >
            {waiting && <span data-testid="wake-spinner" className="spinner" aria-hidden="true" />}
            {label}
          </button>
        </div>
        {waiting && (
          <div className="splash-wait">
            <p id="wake-elapsed-label" className="splash-elapsed-label">Time waiting</p>
            <p
              data-testid="wake-elapsed"
              role="timer"
              aria-labelledby="wake-elapsed-label"
              aria-live="off"
              className="splash-elapsed mono tabular-nums"
            >
              {formatWakeElapsed(elapsedSeconds)}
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
            <button type="button" className="splash-stop" onClick={stop}>
              Stop trying
            </button>
          </div>
        )}
        <div role="status" aria-live="polite" className="splash-status">
          {status}
        </div>
        {state === "error" && <p role="alert" className="splash-error">{error}</p>}
      </motion.section>
    </motion.div>
  );
}
