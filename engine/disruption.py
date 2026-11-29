"""Disruption Lab: non-destructive scenario application + propagation diff."""
from __future__ import annotations

import copy
from collections import deque
from dataclasses import dataclass, field
from typing import Literal

from .engine import FlowAnalysis, analyse_network
from .network import Network

DisruptionType = Literal[
    "supplier_shutdown",
    "factory_breakdown",
    "route_blockage",
    "demand_surge",
    "partial",
]

EPS = 1e-6


@dataclass
class Disruption:
    type: DisruptionType
    target_id: str
    severity: float = 100.0  # 0..100 percent

    def __post_init__(self) -> None:
        self.severity = max(0.0, min(100.0, self.severity))


def apply_disruption(network: Network, disruption: Disruption) -> Network:
    """Return a deep copy with the disruption applied; original untouched."""
    net = copy.deepcopy(network)
    sev = disruption.severity / 100.0
    t = disruption.target_id
    dtype = disruption.type

    if dtype == "route_blockage":
        found = False
        for r in net.routes:
            if r.id == t:
                found = True
                if sev >= 1.0 - EPS:
                    r.status = "blocked"
                    r.capacity = 0.0
                else:
                    r.capacity = max(0.0, r.capacity * (1.0 - sev))
        if not found:
            raise KeyError(f"unknown route {t!r}")
        return net

    found = False
    for n in net.nodes:
        if n.id != t:
            continue
        found = True
        if dtype == "supplier_shutdown" and n.type == "supplier":
            n.capacity = max(0.0, n.capacity * (1.0 - sev))
            if sev >= 1.0 - EPS:
                n.status = "down"
        elif dtype == "factory_breakdown" and n.type == "plant":
            n.capacity = max(0.0, n.capacity * (1.0 - sev))
            if sev >= 1.0 - EPS:
                n.status = "down"
        elif dtype == "demand_surge" and n.type == "demand":
            n.demand = n.demand * (1.0 + sev)
        elif dtype == "partial":
            n.capacity = max(0.0, n.capacity * (1.0 - sev))
            if sev >= 1.0 - EPS:
                n.status = "down"
        break
    if not found:
        raise KeyError(f"unknown target {t!r}")

    return net


@dataclass
class ScenarioResult:
    disruption: Disruption
    normal: FlowAnalysis
    disrupted: FlowAnalysis
    directly_affected: list[str]
    indirectly_affected: list[str]
    shortage_regions: list[str]
    bottlenecks: list[str]
    affected_routes: list[str] = field(default_factory=list)


def _downstream(net: Network, starts: list[str]) -> list[str]:
    """Reachable nodes via active routes (exposure, not necessarily shortage)."""
    adj: dict[str, list[str]] = {}
    for r in net.active_routes():
        adj.setdefault(r.source, []).append(r.target)
    seen = set(starts)
    out: list[str] = []
    q = deque(starts)
    while q:
        u = q.popleft()
        for v in adj.get(u, []):
            if v not in seen:
                seen.add(v)
                out.append(v)
                q.append(v)
    return out


def _directly_affected(net: Network, d: Disruption) -> list[str]:
    affected = [d.target_id]
    if d.type == "route_blockage":
        for r in net.routes:
            if r.id == d.target_id:
                affected.extend([r.source, r.target])
    else:
        for r in net.routes:
            if r.source == d.target_id or r.target == d.target_id:
                affected.append(r.id)
    # de-dup preserve order
    seen: set[str] = set()
    return [x for x in affected if not (x in seen or seen.add(x))]


def simulate(network: Network, disruption: Disruption) -> ScenarioResult:
    normal = analyse_network(network)
    disrupted_net = apply_disruption(network, disruption)
    # disrupted = consequences WITHOUT activating new routes; recovered re-optimises.
    baseline_used = {rid for rid, f in normal.route_flows.items() if f > EPS}
    disrupted = analyse_network(disrupted_net, allowed_route_ids=baseline_used)

    direct = _directly_affected(network, disruption)
    node_ids = {n.id for n in network.nodes}
    # downstream start nodes for propagation
    starts: list[str] = []
    if disruption.type == "route_blockage":
        for r in network.routes:
            if r.id == disruption.target_id:
                starts.append(r.target)
    elif disruption.target_id in node_ids:
        starts.append(disruption.target_id)
    downstream = _downstream(network, starts)
    direct_set = set(direct)
    indirect = [x for x in downstream if x not in direct_set]

    shortage_regions = [nid for nid, unmet in disrupted.demand_unmet.items() if unmet > EPS]

    affected_nodes = set(direct) | set(indirect) | {x for x in starts}
    affected_routes = [r.id for r in network.routes if r.source in affected_nodes and r.target in affected_nodes]
    if disruption.type == "route_blockage" and disruption.target_id in {r.id for r in network.routes}:
        affected_routes.append(disruption.target_id)
    seen_r: set[str] = set()
    affected_routes = [x for x in affected_routes if not (x in seen_r or seen_r.add(x))]

    return ScenarioResult(
        disruption=disruption,
        normal=normal,
        disrupted=disrupted,
        directly_affected=direct,
        indirectly_affected=indirect,
        shortage_regions=shortage_regions,
        bottlenecks=disrupted.bottlenecks,
        affected_routes=affected_routes,
    )
