import type { Edge, Node } from "@xyflow/react";
import type { Network, RNode, RRoute } from "./api";

const NODE_COLOR: Record<string, string> = { supplier: "#3b82f6", plant: "#8b5cf6", warehouse: "#f59e0b", demand: "#10b981" };

export function toFlow(net: Network, affected: Set<string>, disruptedRoutes: Set<string>, recoveredRoutes: Set<string>, activeRouteFlow: Record<string, number>) {
  const nodes: Node[] = net.nodes.map((n: RNode) => ({
    id: n.id,
    position: { x: (n.position?.[0] ?? 0) * 250, y: (n.position?.[1] ?? 0) * 180 + 240 },
    data: { label: `${n.name} · ${n.type}` },
    style: {
      background: NODE_COLOR[n.type] ?? "#475569", color: "#fff", borderRadius: 10, padding: 9, width: 168, fontSize: 11, fontWeight: 500,
      border: affected.has(n.id) ? "2px solid #ef4444" : "1px solid #223043", opacity: n.status === "active" ? 1 : 0.4,
      boxShadow: affected.has(n.id) ? "0 0 24px rgba(239,68,68,0.3)" : "0 4px 16px rgba(0,0,0,0.35)",
    },
    className: affected.has(n.id) ? "rf-node-broken rf-node-collapse" : undefined,
  }));
  const edges: Edge[] = net.routes.map((r: RRoute) => {
    const flow = activeRouteFlow[r.id] ?? 0;
    const recovered = recoveredRoutes.has(r.id);
    const disrupted = disruptedRoutes.has(r.id) || r.status === "blocked";
    return {
      id: r.id, source: r.source, target: r.target, animated: flow > 0, label: flow ? flow.toFixed(0) : undefined,
      labelStyle: { fill: "#9ca3af", fontSize: 9 }, labelBgStyle: { fill: "#0e141d" },
      style: { stroke: recovered ? "#22c55e" : disrupted ? "#ef4444" : "#3a4a5e", strokeWidth: 1 + Math.min(4, flow / 60), strokeDasharray: disrupted && !recovered ? "5 4" : undefined },
      className: recovered ? "rf-edge-recovered" : disrupted ? "rf-edge-broken" : undefined,
    };
  });
  return { nodes, edges };
}
