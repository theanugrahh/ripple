import { motion } from "motion/react";
import type { DisruptionType, SimulationRun } from "../api";
import { stagger } from "../motion-tokens";
import { Card } from "../ui";

export default function Simulate(p: { dType: DisruptionType; setDType: (v: DisruptionType) => void; target: string; setTarget: (v: string) => void; severity: number; setSeverity: (v: number) => void; targets: string[]; doSimulate: () => void; run: SimulationRun | null; busy: boolean }) {
  return (
    <motion.div className="page" variants={stagger} initial="hidden" animate="visible">
      <div className="container">
        <Card title="Disruption Lab" level="h1">
          <form className="row" onSubmit={(e) => { e.preventDefault(); p.doSimulate(); }} style={{ alignItems: "flex-end", gap: "var(--s4)" }}>
            <label className="field" style={{ minWidth: 180 }}><span>Type</span>
              <select className="select" value={p.dType} onChange={e => p.setDType(e.target.value as DisruptionType)}>
                {(["supplier_shutdown", "factory_breakdown", "route_blockage", "demand_surge", "partial"] as DisruptionType[]).map(t => <option key={t} value={t}>{t}</option>)}
              </select></label>
            <label className="field" style={{ minWidth: 220, flex: 1 }}><span>Affected entity</span>
              <select className="select" value={p.target} onChange={e => p.setTarget(e.target.value)}>
                {p.targets.map(t => <option key={t} value={t}>{t}</option>)}
              </select></label>
            <label className="field" style={{ minWidth: 200, flex: 1 }}><span>Severity <span className="mono">{p.severity}%</span></span>
              <input className="slider" type="range" min={0} max={100} value={p.severity} onChange={e => p.setSeverity(Number(e.target.value))} /></label>
            <button className="btn btn-danger" type="submit" disabled={p.busy}>Simulate Disruption</button>
          </form>
          {p.run && <div className="muted" style={{ marginTop: "var(--s4)", fontSize: 13 }}>
            <div>Directly affected <span className="mono">{p.run.directly_affected.length}</span> · Indirectly <span className="mono">{p.run.indirectly_affected.length}</span> · Shortage regions {p.run.shortage_regions.join(", ") || "none"}</div>
            <div>Unmet Δ <span className="mono">{(p.run.disrupted.unmet_demand - p.run.normal.unmet_demand).toFixed(0)}</span> · Bottlenecks {p.run.bottlenecks.join(", ") || "none"}</div>
          </div>}
        </Card>
      </div>
    </motion.div>
  );
}
