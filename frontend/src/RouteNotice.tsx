import { motion } from "motion/react";

export interface RouteNoticeProps {
  kind: "blocked" | "not-found";
  pathname: string;
  onHome: () => void;
  onLogin: () => void;
}

export function RouteNotice({ kind, pathname, onHome, onLogin }: RouteNoticeProps) {
  const blocked = kind === "blocked";
  return (
    <motion.div className="page route-notice" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
      <div className="card route-notice-card">
        <h1>{blocked ? "Restricted area" : "Page not found"}</h1>
        <p role="alert" className="route-notice-message">
          {blocked
            ? "This area is not available to your account."
            : "There is no page at this address."}{" "}
          <code className="route-notice-path">{pathname}</code>
        </p>
        <div className="route-notice-actions">
          <button type="button" className="btn btn-primary" onClick={onHome}>Go to home</button>
          <button type="button" className="btn btn-ghost" onClick={onLogin}>Go to login</button>
        </div>
      </div>
    </motion.div>
  );
}
