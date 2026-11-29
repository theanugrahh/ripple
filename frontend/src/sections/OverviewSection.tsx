import { lazy, Suspense } from "react";
import { motion } from "motion/react";
import { Isometric } from "../Isometric";
import type { Network, SimulationRun, User } from "../api";
import { item, stagger } from "../motion-tokens";
import { Card, Kpi } from "../ui";

const Comparison = lazy(() => import("../Comparison"));

export default function Overview({ metrics, run, net, user, onProfile }: { metrics: SimulationRun["normal"] | null; run: SimulationRun | null; net: Network | null; user: User; onProfile: () => void }) {
  const m = run?.recovered ?? metrics;
  const counts = {
    suppliers: net?.nodes.filter(n => n.type === "supplier").length ?? 0,
    plants: net?.nodes.filter(n => n.type === "plant").length ?? 0,
    warehouses: net?.nodes.filter(n => n.type === "warehouse").length ?? 0,
    demands: net?.nodes.filter(n => n.type === "demand").length ?? 0,
  };
  return (
    <motion.div className="page" variants={stagger} initial="hidden" animate="visible">
      <div className="container stack">
        <div className="hero-grid">
          <motion.div variants={item} className="card">
            <h1>One disruption. A thousand consequences. One intelligent recovery plan.</h1>
            <p className="muted" style={{ marginTop: "var(--s3)", maxWidth: "60ch" }}>
              Interactive digital twin. Shut down a supplier, block a route, damage a factory, or spike demand — Ripple recalculates cascading impact with custom max-flow optimisation and recovers the network.
            </p>
            <p className="subtle mono" style={{ marginTop: "var(--s4)", fontSize: 12 }}>
              Synthetic electronics · {counts.suppliers} suppliers · {counts.plants} plants · {counts.warehouses} warehouses · {counts.demands} demand centres
            </p>
          </motion.div>
          <motion.div variants={item} className="card"><Isometric className="w-full h-auto" /></motion.div>
        </div>

        <motion.div variants={stagger} className="card" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: "var(--s3)" }}>
          <div><strong>{user.name || "Your profile"}</strong> <span className="muted" style={{ fontSize: 12 }}>{user.email} · {user.role}</span></div>
          <button className="btn btn-ghost" onClick={onProfile}>View profile</button>
        </motion.div>

        <motion.div variants={stagger} className="kpi-grid">
          <Kpi label="Fulfilment rate" value={m ? `${(m.fulfilment_rate * 100).toFixed(1)}%` : "—"} />
          <Kpi label="Fulfilled" value={m ? m.fulfilled.toFixed(0) : "—"} />
          <Kpi label="Unmet demand" value={m ? m.unmet_demand.toFixed(0) : "—"} />
          <Kpi label="Transport cost" value={m ? m.total_cost.toFixed(0) : "—"} />
          <Kpi label="Active routes" value={m ? String(m.active_routes) : "—"} />
          <Kpi label="Available supply" value={m ? m.available_supply.toFixed(0) : "—"} />
        </motion.div>

        {run && <Card title="Scenario comparison · Normal / Disrupted / Recovered"><Suspense fallback={<span className="subtle" role="status" aria-live="polite">Loading chart…</span>}><Comparison rows={run.comparison} /></Suspense></Card>}
      </div>
    </motion.div>
  );
}
