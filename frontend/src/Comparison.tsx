import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { SimulationRun } from "./api";

export default function Comparison({ rows }: { rows: SimulationRun["comparison"] }) {
  return <>
    <div aria-hidden="true" style={{ width: "100%", height: 240 }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={rows} margin={{ top: 8, right: 8, bottom: 8, left: 0 }}>
          <CartesianGrid stroke="#1c2735" /><XAxis dataKey="metric" stroke="#9ca3af" fontSize={10} /><YAxis stroke="#9ca3af" fontSize={10} />
          <Tooltip contentStyle={{ background: "#0e141d", border: "1px solid #1e2836", borderRadius: 8 }} /><Legend />
          <Bar dataKey="normal" fill="#5b6cff" /><Bar dataKey="disrupted" fill="#ef4444" /><Bar dataKey="recovered" fill="#22c55e" />
        </BarChart>
      </ResponsiveContainer>
    </div>
    <table className="table" style={{ marginTop: "var(--s3)" }}>
      <thead><tr><th>Metric</th><th style={{ textAlign: "right" }}>Normal</th><th style={{ textAlign: "right" }}>Disrupted</th><th style={{ textAlign: "right" }}>Recovered</th></tr></thead>
      <tbody>{rows.map(r => <tr key={r.metric}><td>{r.metric}</td><td style={{ textAlign: "right" }}>{r.normal.toFixed(1)}</td><td style={{ textAlign: "right" }}>{r.disrupted.toFixed(1)}</td><td style={{ textAlign: "right" }}>{r.recovered.toFixed(1)}</td></tr>)}</tbody>
    </table>
  </>;
}
