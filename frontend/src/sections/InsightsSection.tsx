import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import { motion } from "motion/react";
import { api, type CompareResult, type CriticalItem, type HistoryRow, type SimulationRun } from "../api";
import { stagger } from "../motion-tokens";
import { Card } from "../ui";

const Comparison = lazy(() => import("../Comparison"));

function SupplyDemand({ run }: { run: SimulationRun }) {
  const ids = Object.keys(run.disrupted.demand_unmet);
  return (
    <Card title="Supply vs demand · per centre">
      <table className="table">
        <thead><tr><th>Centre</th><th style={{ textAlign: "right" }}>Demand</th><th style={{ textAlign: "right" }}>Normal</th><th style={{ textAlign: "right" }}>Disrupted</th><th style={{ textAlign: "right" }}>Recovered</th></tr></thead>
        <tbody>{ids.map(id => {
          const want = (run.disrupted.demand_fulfilled[id] ?? 0) + (run.disrupted.demand_unmet[id] ?? 0);
          return <tr key={id}><td className="mono">{id}</td><td style={{ textAlign: "right" }}>{want.toFixed(0)}</td><td style={{ textAlign: "right" }}>{(run.normal.demand_fulfilled[id] ?? 0).toFixed(0)}</td><td style={{ textAlign: "right", color: "#ef4444" }}>{(run.disrupted.demand_fulfilled[id] ?? 0).toFixed(0)}</td><td style={{ textAlign: "right", color: "#22c55e" }}>{(run.recovered.demand_fulfilled[id] ?? 0).toFixed(0)}</td></tr>;
        })}</tbody>
      </table>
    </Card>
  );
}

function ScenarioCompare() {
  const [data, setData] = useState<CompareResult | null>(null);
  const [compareErr, setCompareErr] = useState("");
  const [busy, setBusy] = useState(false);
  const active = useRef(true);
  useEffect(() => { active.current = true; return () => { active.current = false; }; }, []);
  const run = useCallback(async () => {
    const disruptions = [
      { type: "supplier_shutdown" as const, target_id: "chipco", severity: 100 },
      { type: "factory_breakdown" as const, target_id: "plant-bengaluru", severity: 100 },
      { type: "route_blockage" as const, target_id: "chipco->plant-bengaluru", severity: 100 },
      { type: "demand_surge" as const, target_id: "dem-north", severity: 50 },
      { type: "partial" as const, target_id: "chipco", severity: 50 },
    ];
    setBusy(true);
    setCompareErr("");
    try { const result = await api.compare(disruptions); if (active.current) setData(result); }
    catch (e) { if (active.current) { setData(null); setCompareErr(String(e)); } }
    finally { if (active.current) setBusy(false); }
  }, []);
  return (
    <Card title="Compare scenarios · ranked by impact">
      <div className="row"><button className="btn btn-ghost" onClick={run} disabled={busy}>Run stress test (all disruptions)</button>{busy && <span role="status">Running stress test…</span>}{data && <span className="subtle">Most damaging: <span className="mono">{data.most_damaging?.label}</span></span>}</div>
      {compareErr && <p role="alert" style={{ color: "#ef4444", fontSize: 12, marginTop: "var(--s2)" }}>{compareErr}</p>}
      {data && <table className="table" style={{ marginTop: "var(--s3)" }}>
        <thead><tr><th>Scenario</th><th style={{ textAlign: "right" }}>Fulfilled drop</th><th style={{ textAlign: "right" }}>Unmet Δ</th><th style={{ textAlign: "right" }}>Disrupted</th><th style={{ textAlign: "right" }}>Recovered</th></tr></thead>
        <tbody>{data.scenarios.map((s) => <tr key={s.label}><td className="mono">{s.label}</td><td style={{ textAlign: "right", color: "#ef4444" }}>{s.fulfilled_drop.toFixed(0)}</td><td style={{ textAlign: "right" }}>{s.unmet_increase.toFixed(0)}</td><td style={{ textAlign: "right" }}>{s.disrupted_fulfilled.toFixed(0)}</td><td style={{ textAlign: "right", color: "#22c55e" }}>{s.recovered_fulfilled.toFixed(0)}</td></tr>)}</tbody>
      </table>}
    </Card>
  );
}

function History() {
  const [rows, setRows] = useState<HistoryRow[]>([]);
  const [histErr, setHistErr] = useState("");
  useEffect(() => {
    let current = true;
    api.history().then(v => { if (current) setRows(v); }).catch((e: unknown) => { if (current) setHistErr(String(e)); });
    return () => { current = false; };
  }, []);
  return (
    <Card title="Simulation history · replay + CSV">
      {histErr && <p role="alert" style={{ color: "#ef4444", fontSize: 12, marginBottom: "var(--s2)" }}>{histErr}</p>}
      <table className="table">
        <thead><tr><th>Run</th><th>When</th><th style={{ textAlign: "right" }}>Normal</th><th style={{ textAlign: "right" }}>Disrupted</th><th style={{ textAlign: "right" }}>Recovered</th><th>CSV</th></tr></thead>
        <tbody>{rows.slice(0, 10).map(h => <tr key={h.id}><td className="mono subtle">{h.id.slice(0, 8)}</td><td className="subtle">{h.created_at.slice(0, 19).replace("T", " ")}</td><td style={{ textAlign: "right" }}>{h.normal.fulfilled.toFixed(0)}</td><td style={{ textAlign: "right", color: "#ef4444" }}>{h.disrupted.fulfilled.toFixed(0)}</td><td style={{ textAlign: "right", color: "#22c55e" }}>{h.recovered.fulfilled.toFixed(0)}</td><td><a className="subtle" href={api.exportUrl(h.id)}>CSV</a></td></tr>)}</tbody>
      </table>
    </Card>
  );
}

export default function Insights({ critical, run }: { critical: CriticalItem[]; run: SimulationRun | null }) {
  return (
    <motion.div className="page" variants={stagger} initial="hidden" animate="visible">
      <div className="container stack">
        <Card title="Critical Dependency Finder · leave-one-out Impact(v)" level="h1">
          <table className="table">
            <thead><tr><th>#</th><th>Entity</th><th>Type</th><th style={{ textAlign: "right" }}>Impact</th></tr></thead>
            <tbody>{critical.slice(0, 15).map((c, i) => (
              <tr key={c.entity_id + c.entity_type}><td className="mono subtle">{i + 1}</td><td className="mono">{c.entity_id}</td><td className="muted">{c.entity_type}</td><td style={{ textAlign: "right", color: "#ef4444" }}>{c.impact.toFixed(1)}%</td></tr>
            ))}</tbody>
          </table>
          <p className="subtle" style={{ marginTop: "var(--s3)", fontSize: 12 }}>Impact = (F_baseline − F_failure)/F_baseline × 100; removes each supplier, plant, or route once and re-runs max-flow.</p>
        </Card>
        {run && <Card title="Scenario comparison"><Suspense fallback={<span className="subtle" role="status" aria-live="polite">Loading chart…</span>}><Comparison rows={run.comparison} /></Suspense></Card>}
        {run && <SupplyDemand run={run} />}
        <ScenarioCompare /><History />
      </div>
    </motion.div>
  );
}
