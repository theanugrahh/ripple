import { AnimatePresence, motion } from "motion/react";
import { api, type RecoverAll, type RecoveryPlan, type SimulationRun } from "../api";
import { springs, stagger } from "../motion-tokens";
import { Card, Kpi } from "../ui";

export default function Recovery(p: { strategy: string; setStrategy: (v: string) => void; doRecover: () => void; doRecoverAll: () => void; recovery: RecoveryPlan | null; recoveryAll: RecoverAll | null; run: SimulationRun | null; busy: boolean }) {
  return (
    <motion.div className="page" variants={stagger} initial="hidden" animate="visible">
      <div className="container">
        <Card title="Ripple Recovery Engine" level="h1">
          <form className="row" onSubmit={(e) => { e.preventDefault(); p.doRecover(); }} style={{ alignItems: "flex-end", gap: "var(--s4)" }}>
            <label className="field" style={{ minWidth: 220 }}><span>Strategy</span>
              <select className="select" value={p.strategy} onChange={e => p.setStrategy(e.target.value)}>
                <option value="maximum_fulfilment">Maximum Fulfilment</option>
                <option value="lowest_cost">Lowest-Cost Recovery</option>
                <option value="balanced">Balanced Recovery</option>
              </select></label>
            <button className="btn btn-ok" type="submit" disabled={p.busy}>Find Best Recovery Plan</button>
            <button className="btn btn-ghost" type="button" onClick={p.doRecoverAll} disabled={p.busy}>Compare all 3 strategies</button>
            {p.run && <a className="btn btn-ghost" href={api.exportUrl(p.run.id)}>Export scenario CSV</a>}
          </form>
          <AnimatePresence>
            {p.recovery && <motion.div key="recovery" style={{ marginTop: "var(--s4)" }} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={springs.gentle}>
              <motion.div variants={stagger} initial="hidden" animate="visible" className="kpi-grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))" }}>
                <Kpi label="Recovered qty" value={p.recovery.recovered_quantity.toFixed(0)} />
                <Kpi label="Unmet demand" value={p.recovery.unmet_demand.toFixed(0)} />
                <Kpi label="Recovery cost" value={p.recovery.recovery_cost.toFixed(0)} />
                <Kpi label="Alternate suppliers" value={p.recovery.alternate_suppliers.length.toString()} />
              </motion.div>
              <p className="muted" style={{ marginTop: "var(--s3)" }}>{p.recovery.note}</p>
              <p className="subtle" style={{ marginTop: "var(--s2)", fontSize: 12 }}>New routes: {p.recovery.new_routes.join(", ") || "none"}</p>
              <p className="subtle" style={{ fontSize: 12 }}>Bottlenecks: {p.recovery.bottlenecks.join(", ") || "none"}</p>
            </motion.div>}
          </AnimatePresence>
        </Card>
        <AnimatePresence>
          {p.recoveryAll && <motion.section key="recoveryAll" className="card" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={springs.gentle}>
            <h2>Strategy comparison {p.recoveryAll.best ? `· best: ${p.recoveryAll.best.strategy}` : ""}</h2>
            <table className="table">
              <thead><tr><th>Strategy</th><th style={{ textAlign: "right" }}>Unmet</th><th style={{ textAlign: "right" }}>Cost</th><th style={{ textAlign: "right" }}>New routes</th><th style={{ textAlign: "right" }}>Bottlenecks</th></tr></thead>
              <tbody>{p.recoveryAll.ranked.map(pl => <tr key={pl.strategy}><td className="mono">{pl.strategy}</td><td style={{ textAlign: "right" }}>{pl.unmet_demand.toFixed(0)}</td><td style={{ textAlign: "right" }}>{pl.recovery_cost.toFixed(0)}</td><td style={{ textAlign: "right" }}>{pl.new_routes.length}</td><td style={{ textAlign: "right" }}>{pl.bottlenecks.length}</td></tr>)}</tbody>
            </table>
          </motion.section>}
        </AnimatePresence>
      </div>
    </motion.div>
  );
}
