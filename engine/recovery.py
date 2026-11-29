"""Recovery planner + critical dependency finder."""
from __future__ import annotations

import copy
from dataclasses import asdict, dataclass, field
from typing import Literal

from .disruption import Disruption, apply_disruption
from .engine import FlowAnalysis, analyse_network
from .network import Network

Strategy = Literal["maximum_fulfilment", "lowest_cost", "balanced"]
EPS = 1e-6


@dataclass
class RecoveryPlan:
    strategy: Strategy
    recovered_quantity: float
    unmet_demand: float
    recovery_cost: float
    alternate_suppliers: list[str] = field(default_factory=list)
    new_routes: list[str] = field(default_factory=list)
    bottlenecks: list[str] = field(default_factory=list)
    prioritised_regions: list[str] = field(default_factory=list)
    priority_penalty: float = 1.0
    note: str = ""
    analysis: FlowAnalysis | None = None
    route_flows: dict[str, float] = field(default_factory=dict)


def _supplier_used(analysis: FlowAnalysis, net: Network, node_id: str) -> float:
    return sum(analysis.route_flows.get(r.id, 0.0) for r in net.routes if r.source == node_id)


def _balanced_copy(net: Network, priority: dict[str, float], penalty: float) -> Network:
    cp = copy.deepcopy(net)
    for r in cp.routes:
        w = priority.get(r.target, 0.0)
        if w > 0.0:
            # consider transportation costs but prefer serving critical regions (non-negative)
            r.cost = max(0.0, r.cost / (1.0 + penalty * w))
    return cp


def recover(
    network: Network,
    strategy: Strategy,
    *,
    disrupted: FlowAnalysis | None = None,
    priority: dict[str, float] | None = None,
    priority_penalty: float = 1.0,
) -> RecoveryPlan:
    priority = priority or {}
    if strategy == "balanced":
        work = _balanced_copy(network, priority, priority_penalty)
    else:
        work = network

    analysis = analyse_network(work)

    base_fulfilled = disrupted.fulfilled if disrupted else analysis.fulfilled
    base_route_flows = disrupted.route_flows if disrupted else {}
    recovered_quantity = max(0.0, analysis.fulfilled - base_fulfilled)

    alternate_suppliers = sorted(
        n.id for n in network.nodes
        if n.type == "supplier" and _supplier_used(analysis, network, n.id) > EPS
    )
    new_routes = sorted(
        rid for rid, f in analysis.route_flows.items()
        if f > EPS and base_route_flows.get(rid, 0.0) <= EPS
    )
    prioritised_regions = sorted(priority, key=lambda k: priority[k], reverse=True)

    real_costs = {r.id: r.cost for r in network.routes}
    recovery_cost = sum(f * real_costs.get(rid, 0.0) for rid, f in analysis.route_flows.items())
    analysis.total_cost = recovery_cost

    note = (
        f"{strategy}: recovers {recovered_quantity:.1f} units vs disrupted; "
        f"unmet {analysis.unmet_demand:.1f}; transport cost {recovery_cost:.1f}; "
        f"{len(alternate_suppliers)} suppliers used; {len(new_routes)} routes newly active."
    )

    return RecoveryPlan(
        strategy=strategy,
        recovered_quantity=recovered_quantity,
        unmet_demand=analysis.unmet_demand,
        recovery_cost=recovery_cost,
        alternate_suppliers=alternate_suppliers,
        new_routes=new_routes,
        bottlenecks=analysis.bottlenecks,
        prioritised_regions=prioritised_regions,
        priority_penalty=priority_penalty,
        note=note,
        analysis=analysis,
        route_flows=analysis.route_flows,
    )


STRATEGIES: list[Strategy] = ["maximum_fulfilment", "lowest_cost", "balanced"]


def recover_all(
    network: Network,
    *,
    disrupted: FlowAnalysis | None = None,
    priority: dict[str, float] | None = None,
    priority_penalty: float = 1.0,
) -> dict:
    """Run all 3 strategies; rank by fulfilment desc, then cost asc; honest pick."""
    plans = [
        recover(network, s, disrupted=disrupted, priority=priority or {}, priority_penalty=priority_penalty)
        for s in STRATEGIES
    ]
    ranked = sorted(plans, key=lambda p: (-p.analysis.fulfilled if p.analysis else 0.0, p.recovery_cost))
    return {"plans": [_plan(p) for p in plans], "ranked": [_plan(p) for p in ranked], "best": _plan(ranked[0]) if ranked else None}


def _plan(p: RecoveryPlan) -> dict:
    return asdict(p)


@dataclass
class CriticalItem:
    entity_id: str
    entity_type: Literal["supplier", "plant", "route"]
    impact: float  # percent loss in fulfilment if removed
    f_baseline: float
    f_failure: float


def criticality(network: Network) -> list[CriticalItem]:
    """Leave-one-out removal ranking. Impact(v) = (F0 - F(v))/F0 * 100."""
    base = analyse_network(network).fulfilled
    if base <= EPS:
        return []
    out: list[CriticalItem] = []

    def record(entity_id: str, etype: str, failed: Network) -> None:
        f = analyse_network(failed).fulfilled
        impact = max(0.0, (base - f) / base * 100.0)
        out.append(CriticalItem(entity_id=entity_id, entity_type=etype, impact=impact, f_baseline=base, f_failure=f))

    for node in network.nodes:
        if node.type == "supplier":
            record(node.id, "supplier", apply_disruption(network, Disruption("supplier_shutdown", node.id, 100.0)))
        elif node.type == "plant":
            record(node.id, "plant", apply_disruption(network, Disruption("factory_breakdown", node.id, 100.0)))

    for route in network.routes:
        if route.status != "active":
            continue
        record(route.id, "route", apply_disruption(network, Disruption("route_blockage", route.id, 100.0)))

    out.sort(key=lambda c: c.impact, reverse=True)
    return out
