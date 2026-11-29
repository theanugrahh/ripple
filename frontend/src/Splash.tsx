import { useState } from "react";
import { motion } from "motion/react";
import { api, auth, type User } from "./api";
import { WAKE_TIMEOUT_MS, wakeErrorMessage } from "./wake";

type WakeState = "idle" | "waking" | "error";

export function Splash({ onWoken }: { onWoken: (user: User | null) => void }) {
  const [state, setState] = useState<WakeState>("idle");
  const [error, setError] = useState("");

  async function wake() {
    setState("waking");
    setError("");
    const controller = new AbortController();
    let timedOut = false;
    const timer = window.setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, WAKE_TIMEOUT_MS);
    try {
      await api.health(controller.signal);
      const user = await auth.me(controller.signal);
      onWoken(user);
    } catch (e) {
      setError(wakeErrorMessage(timedOut ? new Error("Wake request timed out") : e));
      setState("error");
    } finally {
      window.clearTimeout(timer);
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
        <div role="status" aria-live="polite" className="splash-status">
          {state === "waking" ? "Waking Ripple servers…" : state === "error" ? "Wake failed. Try again." : "One tap prepares your session."}
        </div>
        {state === "error" && <p role="alert" className="splash-error">{error}</p>}
      </motion.section>
    </motion.div>
  );
}
