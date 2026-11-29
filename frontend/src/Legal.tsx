import { motion } from "motion/react";

const COPY = {
  privacy: {
    title: "Privacy Notice",
    body: [
      "Ripple is a hosted web app. Account and simulation data are stored in the service's hosted database.",
      "We do not sell your data, show ads, use cross-site tracking, or use your data for AI training. Hosting providers process the data needed to run the service. Automated checks use an empty health ping or the built-in synthetic demo payload; they never use account data.",
      "Log out to end your session. To request deletion of hosted account and simulation data, contact the service operator. For local development, delete the local database file.",
    ],
  },
  terms: {
    title: "Terms of Use",
    body: [
      "Ripple is provided as a working prototype, as-is, without warranty. Simulation results are mathematical estimates from synthetic data, not real-world or investment advice.",
      "Do not rely on Ripple for safety-critical, legal, financial, or operational decisions. Capacity constraints are respected by the engine, but real supply chains are more complex.",
      "You are responsible for your account and any data you enter. Do not enter sensitive personal or confidential data, including while using the fictional test profile.",
    ],
  },
  data: {
    title: "Data Collection Notice",
    body: [
      "Collected: email, name, company, a salted password hash, a hashed session record with an expiry, the timestamp when the three notices were accepted, and saved simulation runs and results.",
      "We do not collect payment data, biometrics, precise location, advertising identifiers, or third-party tracking. The API keeps your IP in in-memory rate-limit counters, not linked to your profile and cleared on process restart. The only cookie is an HTTP-only session cookie; in the hosted cross-site setup it is Secure with SameSite=None and expires after 14 days.",
      "Purpose: sign-in, profile, simulation history, and CSV export. Data is sent to the service and stored in its hosted database. Account and simulation history are retained until deletion is requested; there is no automatic purge.",
      "The \"Use test profile\" option opens a shared fictional demo profile, not a real person's account. Please do not enter real personal or confidential information there.",
    ],
  },
};

export function Legal({ kind, onClose }: { kind: keyof typeof COPY; onClose: () => void }) {
  const c = COPY[kind];
  return (
    <motion.div className="page" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
      <div className="container" style={{ maxWidth: 720 }}>
        <div className="card">
          <h1 style={{ fontSize: "1.3rem" }}>{c.title}</h1>
          <div className="muted" style={{ marginTop: "var(--s3)", display: "grid", gap: "var(--s3)", fontSize: 13 }}>
            {c.body.map((p, i) => <p key={i}>{p}</p>)}
          </div>
          <button className="btn btn-ghost" style={{ marginTop: "var(--s4)" }} onClick={onClose}>Close</button>
        </div>
      </div>
    </motion.div>
  );
}
