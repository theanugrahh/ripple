"""Graph algorithms implemented from scratch (no external solver)."""
from __future__ import annotations

from collections import deque
from dataclasses import dataclass

INF = float("inf")


@dataclass
class FlowResult:
    total: float
    edge_flows: list[float]  # aligned to input edge order
    cost: float = 0.0


class _Edge:
    __slots__ = ("to", "rev", "cap", "cost")

    def __init__(self, to: int, rev: int, cap: float, cost: float = 0.0):
        self.to = to
        self.rev = rev
        self.cap = cap
        self.cost = cost


def _add_edge(adj: list[list[_Edge]], u: int, v: int, cap: float, cost: float = 0.0) -> _Edge:
    if cap < 0.0:
        raise ValueError("edge capacity must be non-negative")
    if cost < 0.0:
        raise ValueError("edge cost must be non-negative")
    fwd = _Edge(v, -1, cap, cost)
    rev = _Edge(u, -1, 0.0, -cost)
    adj[u].append(fwd)
    if u != v:
        adj[v].append(rev)
        fwd.rev = len(adj[v]) - 1
        rev.rev = len(adj[u]) - 1
    else:  # self-loop cannot carry flow; keep reverse pairing intact
        adj[u].append(rev)
        fwd.rev = len(adj[u]) - 1
        rev.rev = len(adj[u]) - 2
    return fwd


def _check(adj_len: int, num_nodes: int, source: int, sink: int) -> None:
    if not (0 <= source < num_nodes) or not (0 <= sink < num_nodes):
        raise ValueError("source/sink out of range")


def dinic_max_flow(
    num_nodes: int, edges: list[tuple[int, int, float]], source: int, sink: int
) -> FlowResult:
    """Dinic's maximum flow. Returns total + per-input-edge flow."""
    _check(len(edges), num_nodes, source, sink)
    if source == sink:
        return FlowResult(total=0.0, edge_flows=[0.0] * len(edges), cost=0.0)
    adj: list[list[_Edge]] = [[] for _ in range(num_nodes)]
    fwd_refs: list[_Edge] = []
    for u, v, cap in edges:
        if not (0 <= u < num_nodes and 0 <= v < num_nodes):
            raise ValueError("edge endpoint out of range")
        if cap < 0.0:
            raise ValueError("edge capacity must be non-negative")
        fwd_refs.append(_add_edge(adj, u, v, float(cap)))

    total = 0.0

    while True:
        # BFS level graph
        level = [-1] * num_nodes
        level[source] = 0
        q = deque([source])
        while q:
            u = q.popleft()
            for e in adj[u]:
                if e.cap > 1e-12 and level[e.to] < 0:
                    level[e.to] = level[u] + 1
                    q.append(e.to)
        if level[sink] < 0:
            break
        it = [0] * num_nodes

        def dfs(u: int, f: float) -> float:
            if u == sink:
                return f
            while it[u] < len(adj[u]):
                e = adj[u][it[u]]
                if e.cap > 1e-12 and level[e.to] == level[u] + 1:
                    d = dfs(e.to, min(f, e.cap))
                    if d > 1e-12:
                        e.cap -= d
                        adj[e.to][e.rev].cap += d
                        return d
                it[u] += 1
            return 0.0

        while True:
            f = dfs(source, INF)
            if f <= 1e-12:
                break
            total += f

    edge_flows = [adj[e.to][e.rev].cap for e in fwd_refs]
    return FlowResult(total=total, edge_flows=edge_flows, cost=0.0)


def min_cost_max_flow(
    num_nodes: int,
    edges: list[tuple[int, int, float, float]],
    source: int,
    sink: int,
    max_flow: float | None = None,
) -> FlowResult:
    """Successive shortest augmenting path with Bellman-Ford on residuals.

    edges: (u, v, capacity, cost). Finds maximum flow, then min total cost
    among maximum-flow solutions (stops when no augmenting path exists).
    Costs must be non-negative (no negative-cycle risk); `max_flow` caps total.
    """
    _check(len(edges), num_nodes, source, sink)
    if source == sink:
        return FlowResult(total=0.0, edge_flows=[0.0] * len(edges), cost=0.0)
    if max_flow is not None and max_flow < 0.0:
        raise ValueError("max_flow must be non-negative")
    adj: list[list[_Edge]] = [[] for _ in range(num_nodes)]
    fwd_refs: list[_Edge] = []
    for u, v, cap, cost in edges:
        if not (0 <= u < num_nodes and 0 <= v < num_nodes):
            raise ValueError("edge endpoint out of range")
        fwd_refs.append(_add_edge(adj, u, v, float(cap), float(cost)))

    flow = 0.0
    cost_total = 0.0
    limit = INF if max_flow is None else max_flow

    while flow < limit - 1e-12:
        # Bellman-Ford shortest augmenting path on residual graph
        dist = [INF] * num_nodes
        pv_node = [-1] * num_nodes
        pv_edge = [-1] * num_nodes
        in_queue = [False] * num_nodes
        dist[source] = 0.0

        q = deque([source])
        in_queue[source] = True
        while q:
            u = q.popleft()
            in_queue[u] = False
            for i, e in enumerate(adj[u]):
                if e.cap > 1e-12 and dist[u] + e.cost < dist[e.to] - 1e-12:
                    dist[e.to] = dist[u] + e.cost
                    pv_node[e.to] = u
                    pv_edge[e.to] = i
                    if not in_queue[e.to]:
                        in_queue[e.to] = True
                        q.append(e.to)

        if dist[sink] == INF:
            break

        # bottleneck
        aug = limit - flow
        v = sink
        while v != source:
            u = pv_node[v]
            e = adj[u][pv_edge[v]]
            aug = min(aug, e.cap)
            v = u
        if aug <= 1e-12:
            break

        v = sink
        while v != source:
            u = pv_node[v]
            e = adj[u][pv_edge[v]]
            e.cap -= aug
            adj[v][e.rev].cap += aug
            cost_total += aug * e.cost
            v = u
        flow += aug

    edge_flows = [adj[e.to][e.rev].cap for e in fwd_refs]
    return FlowResult(total=flow, edge_flows=edge_flows, cost=cost_total)
