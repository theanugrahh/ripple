"""Capacity-and-flow analysis: graph traversal != shortage."""
from __future__ import annotations

from dataclasses import dataclass, field

from .flow import INF, min_cost_max_flow
from .network import Network

EPS = 1e-6


@dataclass
class FlowAnalysis:
    fulfilled: float
    total_demand: float
    unmet_demand: float
    fulfilment_rate: float
    total_cost: float
    available_supply: float
    active_routes: int
    route_flows: dict[str, float] = field(default_factory=dict)
    bottlenecks: list[str] = field(default_factory=list)
    demand_fulfilled: dict[str, float] = field(default_factory=dict)  # per demand centre
    demand_unmet: dict[str, float] = field(default_factory=dict)


def analyse_network(network: Network, allowed_route_ids: set[str] | None = None) -> FlowAnalysis:
    """Maximise fulfilled demand subject to capacities; min cost among max."""
    nodes = network.nodes
    index = {n.id: i for i, n in enumerate(nodes)}
    n = len(nodes)

    def n_in(i: int) -> int:
        return 2 * i

    def n_out(i: int) -> int:
        return 2 * i + 1

    super_source = 2 * n
    super_sink = 2 * n + 1
    num_nodes = 2 * n + 2

    edges: list[tuple[int, int, float, float]] = []
    demand_edge_index: dict[str, int] = {}

    # node capacities + supply/demand wiring
    for i, node in enumerate(nodes):
        active = node.status == "active"
        if node.type == "supplier":
            cap = node.capacity if active else 0.0
            edges.append((super_source, n_in(i), INF, 0.0))
            edges.append((n_in(i), n_out(i), cap, 0.0))
        elif node.type in ("plant", "warehouse"):
            cap = node.capacity if active else 0.0
            edges.append((n_in(i), n_out(i), cap, 0.0))
        elif node.type == "demand":
            edges.append((n_in(i), n_out(i), INF, 0.0))
            edges.append((n_out(i), super_sink, node.demand if active else 0.0, 0.0))
            demand_edge_index[node.id] = len(edges) - 1

    # routes (active only); remember input index for flow extraction
    route_edge_index: dict[str, int] = {}
    active_routes = network.active_routes()
    if allowed_route_ids is not None:
        active_routes = [r for r in active_routes if r.id in allowed_route_ids]
    for r in active_routes:
        if r.source not in index or r.target not in index:
            continue
        if r.source == r.target:
            continue
        s = n_out(index[r.source])
        t = n_in(index[r.target])
        route_edge_index[r.id] = len(edges)
        edges.append((s, t, r.capacity, r.cost))

    result = min_cost_max_flow(num_nodes, edges, super_source, super_sink)

    # count routes actually wired into the flow graph
    active_count = len(route_edge_index)

    route_flows = {rid: 0.0 for rid in route_edge_index}
    bottlenecks: list[str] = []
    route_caps = {r.id: r.capacity for r in network.routes}
    for rid, ei in route_edge_index.items():
        flow = result.edge_flows[ei]
        route_flows[rid] = flow
        if route_caps.get(rid, 0.0) > 0 and flow >= route_caps[rid] - EPS:
            bottlenecks.append(rid)

    total_demand = sum(x.demand for x in nodes if x.type == "demand" and x.status == "active")
    fulfilled = result.total
    unmet = max(0.0, total_demand - fulfilled)
    rate = min(1.0, max(0.0, fulfilled / total_demand)) if total_demand > 0 else 1.0
    available_supply = sum(
        x.capacity for x in nodes if x.type == "supplier" and x.status == "active"
    )
    if unmet > EPS:
        bottlenecks.append("UNMET_DEMAND")

    demand_fulfilled: dict[str, float] = {}
    demand_unmet: dict[str, float] = {}
    for x in nodes:
        if x.type != "demand":
            continue
        ei = demand_edge_index.get(x.id)
        got = result.edge_flows[ei] if ei is not None else 0.0
        want = x.demand if x.status == "active" else 0.0
        demand_fulfilled[x.id] = got
        demand_unmet[x.id] = max(0.0, want - got)

    return FlowAnalysis(
        fulfilled=fulfilled,
        total_demand=total_demand,
        unmet_demand=unmet,
        fulfilment_rate=rate,
        total_cost=result.cost,
        available_supply=available_supply,
        active_routes=active_count,
        route_flows=route_flows,
        bottlenecks=bottlenecks,
        demand_fulfilled=demand_fulfilled,
        demand_unmet=demand_unmet,
    )
