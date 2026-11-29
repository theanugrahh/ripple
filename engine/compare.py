"""Scenario comparison matrix."""
from __future__ import annotations

from dataclasses import dataclass

from .disruption import Disruption, apply_disruption
from .engine import FlowAnalysis, analyse_network
from .network import Network
from .recovery import recover

EPS = 1e-6


@dataclass
class ScenarioComparison:
    label: str
    normal: FlowAnalysis
    disrupted: FlowAnalysis
    recovered: FlowAnalysis
    fulfilled_drop: float          # normal.fulfilled - disrupted.fulfilled
    unmet_increase: float          # disrupted.unmet - normal.unmet
    recovered_quantity: float      # recovered.fulfilled - disrupted.fulfilled
    fulfilment_rate_disrupted: float


def compare_scenarios(network: Network, disruptions: list[Disruption]) -> dict:
    """Baseline + each disruption -> Normal/Disrupted/Recovered + ranking."""
    normal = analyse_network(network)
    baseline_used = {rid for rid, f in normal.route_flows.items() if f > EPS}
    rows: list[ScenarioComparison] = []
    for i, d in enumerate(disruptions):
        disrupted_net = apply_disruption(network, d)
        disrupted = analyse_network(disrupted_net, allowed_route_ids=baseline_used)
        rec = recover(disrupted_net, "maximum_fulfilment", disrupted=disrupted).analysis or disrupted
        rows.append(ScenarioComparison(
            label=f"{d.type}:{d.target_id}:{d.severity:g}%",
            normal=normal, disrupted=disrupted, recovered=rec,
            fulfilled_drop=max(0.0, normal.fulfilled - disrupted.fulfilled),
            unmet_increase=disrupted.unmet_demand - normal.unmet_demand,
            recovered_quantity=max(0.0, rec.fulfilled - disrupted.fulfilled),
            fulfilment_rate_disrupted=disrupted.fulfilment_rate,
        ))
    ranked = sorted(rows, key=lambda r: r.fulfilled_drop, reverse=True)
    return {
        "normal_fulfilled": normal.fulfilled,
        "scenarios": [_row(r) for r in ranked],
        "most_damaging": _row(ranked[0]) if ranked else None,
    }


def _row(r: ScenarioComparison) -> dict:
    return {
        "label": r.label,
        "fulfilled_drop": r.fulfilled_drop,
        "unmet_increase": r.unmet_increase,
        "recovered_quantity": r.recovered_quantity,
        "fulfilment_rate_disrupted": r.fulfilment_rate_disrupted,
        "disrupted_fulfilled": r.disrupted.fulfilled,
        "recovered_fulfilled": r.recovered.fulfilled,
    }
