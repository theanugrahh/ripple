import { motion } from "motion/react";
import type { DisruptionType, Network, SimulationRun } from "../api";
import { stagger } from "../motion-tokens";
import { Card } from "../ui";

export default function Report({ run, net, dType, target, severity }: { run: SimulationRun | null; net: Network | null; dType: DisruptionType; target: string; severity: number }) {
  if (!run) return <motion.div className="page"><div className="container"><Card title="Report" level="h1"><p className="muted">Run a simulation in Simulate first.</p></Card></div></motion.div>;
  const name = (id: string) => net?.nodes.find(n => n.id === id)?.name ?? id;
  const suppliers = net?.nodes.filter(n => n.type === "supplier") ?? [];
  const shut = suppliers.filter(n =>
    (dType === "supplier_shutdown" && n.id === target && severity >= 100) ||
    (dType === "partial" && n.id === target && severity >= 100)
  ).map(n => n.name);
  const affectedSuppliers = suppliers.filter(n => run.directly_affected.includes(n.id) || run.indirectly_affected.includes(n.id)).map(n => n.name);
  const what = dType === "route_blockage" ? `Route blocked: ${name(target)}` :
    dType === "supplier_shutdown" ? `Supplier shut down: ${name(target)} (severity ${severity}%)` :
    dType === "factory_breakdown" ? `Factory breakdown: ${name(target)} (severity ${severity}%)` :
    dType === "demand_surge" ? `Demand surge at ${name(target)} (+${severity}%)` :
    `Partial disruption at ${name(target)} (severity ${severity}%)`;
  const pct = (x: number) => `${(x * 100).toFixed(1)}%`;
  const routes = net?.routes ?? [];
  const normalFlows = run.normal.route_flows;
  const disruptedFlows = run.disrupted.route_flows;
  const recoveredFlows = run.recovered.route_flows;
  const plantOf = (rid: string) => { const r = routes.find(r => r.id === rid); return r?.target ?? rid; };
  const supplierOf = (rid: string) => { const r = routes.find(r => r.id === rid); return r?.source ?? rid; };

  const losses = routes
    .filter(r => suppliers.some(s => s.id === r.source) && (net?.nodes.find(n => n.id === r.target)?.type === "plant"))
    .map(r => ({ r, lost: Math.max(0, (normalFlows[r.id] ?? 0) - (disruptedFlows[r.id] ?? 0)) }))
    .filter(x => x.lost > 1e-6)
    .sort((a, b) => b.lost - a.lost);

  const newRoutes = Object.keys(recoveredFlows)
    .filter(rid => (recoveredFlows[rid] ?? 0) > 1e-6 && (disruptedFlows[rid] ?? 0) <= 1e-6);
  const reRouted = Object.keys(recoveredFlows)
    .filter(rid => Math.abs((recoveredFlows[rid] ?? 0) - (disruptedFlows[rid] ?? 0)) > 1e-6);
  const altSuppliers = suppliers
    .filter(s => Object.entries(recoveredFlows).some(([rid, f]) => supplierOf(rid) === s.id && (f ?? 0) > 1e-6))
    .map(s => s.name)
    .filter(s => !shut.includes(s));
  const recoveredQty = Math.max(0, run.recovered.fulfilled - run.disrupted.fulfilled);

  return (
    <motion.div className="page" variants={stagger} initial="hidden" animate="visible">
      <div className="container stack">
        <h1>Report</h1>
        <div className="report-grid">
          <section className="report-box report-danger">
            <h2>What happened</h2>
            <p><strong>{what}.</strong></p>
            <ul className="report-list">
              <li>Supplies shut down: <strong>{shut.join(", ") || "none"}</strong>.</li>
              <li>Suppliers affected downstream: <strong>{affectedSuppliers.join(", ") || "none"}</strong>.</li>
              <li>Suppliers still working: {suppliers.filter(n => !shut.includes(n.name)).map(n => n.name).join(", ") || "none"}.</li>
            </ul>
          </section>

          <section className="report-box report-danger">
            <h2>What was lost</h2>
            <p className="muted" style={{ fontSize: 13 }}>Supply no longer reaching plants vs normal:</p>
            <ul className="report-list">
              {losses.length === 0 && <li>No supply lost on supplier→plant routes.</li>}
              {losses.map(({ r, lost }) => (
                <li key={r.id}><strong>{name(supplierOf(r.id))}</strong> → <strong>{name(plantOf(r.id))}</strong>: <strong style={{ color: "#ef4444" }}>−{lost.toFixed(0)}</strong> (route {r.id}).</li>
              ))}
            </ul>
            <ul className="report-list" style={{ marginTop: "var(--s3)" }}>
              <li>Unmet demand {run.normal.unmet_demand.toFixed(0)} → <strong style={{ color: "#ef4444" }}>{run.disrupted.unmet_demand.toFixed(0)}</strong>. Fulfilled {run.normal.fulfilled.toFixed(0)} → <strong>{run.disrupted.fulfilled.toFixed(0)}</strong>.</li>
              <li>Shortage regions: <strong>{run.shortage_regions.map(name).join(", ") || "none"}</strong>.</li>
              <li>Affected downstream: <strong>{run.indirectly_affected.map(name).join(", ") || "none"}</strong>.</li>
              <li>Bottlenecks: {run.bottlenecks.filter(b => b !== "UNMET_DEMAND").join(", ") || "none"}.</li>
            </ul>
          </section>

          <section className="report-box report-ok">
            <h2>What we did to recover</h2>
            <ul className="report-list">
              <li><strong>Re-routing:</strong> {reRouted.length} route flows re-allocated; <strong>{newRoutes.length}</strong> routes newly active.{newRoutes.length > 0 ? ` ${newRoutes.join(", ")}.` : ""}</li>
              <li><strong>Alternate suppliers:</strong> {altSuppliers.join(", ") || "none"}.</li>
              <li><strong>Recovered quantity:</strong> +{recoveredQty.toFixed(0)} units. Fulfilled {run.disrupted.fulfilled.toFixed(0)} → <strong style={{ color: "#22c55e" }}>{run.recovered.fulfilled.toFixed(0)}</strong>. Fulfilment {pct(run.disrupted.fulfilment_rate)} → <strong style={{ color: "#22c55e" }}>{pct(run.recovered.fulfilment_rate)}</strong>.</li>
              <li>Unmet demand {run.disrupted.unmet_demand.toFixed(0)} → <strong style={{ color: "#22c55e" }}>{run.recovered.unmet_demand.toFixed(0)}</strong>. Cost {run.disrupted.total_cost.toFixed(0)} → {run.recovered.total_cost.toFixed(0)}. Recovered routes green.</li>
            </ul>
          </section>

          <section className="report-box">
            <h2>Numbers</h2>
            <table className="table">
              <thead><tr><th>Metric</th><th>Normal</th><th>Disrupted</th><th>Recovered</th></tr></thead>
              <tbody>
                <tr><td>Fulfilment</td><td>{pct(run.normal.fulfilment_rate)}</td><td style={{ color: "#ef4444" }}>{pct(run.disrupted.fulfilment_rate)}</td><td style={{ color: "#22c55e" }}>{pct(run.recovered.fulfilment_rate)}</td></tr>
                <tr><td>Fulfilled</td><td>{run.normal.fulfilled.toFixed(0)}</td><td>{run.disrupted.fulfilled.toFixed(0)}</td><td>{run.recovered.fulfilled.toFixed(0)}</td></tr>
                <tr><td>Unmet</td><td>{run.normal.unmet_demand.toFixed(0)}</td><td>{run.disrupted.unmet_demand.toFixed(0)}</td><td>{run.recovered.unmet_demand.toFixed(0)}</td></tr>
                <tr><td>Cost</td><td>{run.normal.total_cost.toFixed(0)}</td><td>{run.disrupted.total_cost.toFixed(0)}</td><td>{run.recovered.total_cost.toFixed(0)}</td></tr>
                <tr><td>Active routes</td><td>{run.normal.active_routes}</td><td>{run.disrupted.active_routes}</td><td>{run.recovered.active_routes}</td></tr>
              </tbody>
            </table>
          </section>
        </div>
      </div>
    </motion.div>
  );
}
