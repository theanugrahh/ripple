import { Background, Controls, ReactFlow } from "@xyflow/react";
import type { Network, RNode } from "../api";
import { toFlow } from "../networkFlow";

export default function Network({ flowNet, net, onSelect }: { flowNet: ReturnType<typeof toFlow>; net: Network | null; onSelect: (node: RNode | null) => void }) {
  return (
    <div className="network-wrap" style={{ position: "relative" }}>
      <h1 style={{ position: "absolute", zIndex: 5, top: 12, left: 16, margin: 0 }}>Network</h1>
      <ReactFlow {...flowNet} onNodeClick={(_, n) => onSelect(net?.nodes.find(x => x.id === n.id) ?? null)} fitView><Background /><Controls /></ReactFlow>
    </div>
  );
}
