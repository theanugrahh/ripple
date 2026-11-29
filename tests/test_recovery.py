from engine.network import synthetic_demo_network
from engine.engine import analyse_network
from engine.disruption import Disruption, apply_disruption
from engine.recovery import recover, criticality

EPS = 1e-6


def _disrupted_chipco():
    net = synthetic_demo_network()
    return apply_disruption(net, Disruption("supplier_shutdown", "chipco", 100.0))


def test_recovery_outputs_present_and_constraints_hold():
    net = _disrupted_chipco()
    disrupted = analyse_network(net)
    for strategy in ("maximum_fulfilment", "lowest_cost", "balanced"):
        plan = recover(net, strategy, disrupted=disrupted)
        assert plan.strategy == strategy
        assert plan.unmet_demand >= -EPS
        assert plan.recovery_cost >= -EPS
        assert isinstance(plan.alternate_suppliers, list)
        assert isinstance(plan.new_routes, list)
        assert isinstance(plan.bottlenecks, list)
        assert plan.note
        # never exceed capacity
        caps = {r.id: r.capacity for r in net.routes}
        for rid, flow in plan.route_flows.items():
            assert flow <= caps.get(rid, 0.0) + EPS
        assert plan.recovered_quantity >= -EPS


def test_recovered_not_worse_than_disrupted():
    net = _disrupted_chipco()
    disrupted = analyse_network(net)
    plan = recover(net, "maximum_fulfilment", disrupted=disrupted)
    assert plan.analysis.fulfilled >= disrupted.fulfilled - EPS
    assert plan.recovered_quantity >= -EPS


def test_lowest_cost_strategy_minimises_cost():
    net = _disrupted_chipco()
    disrupted = analyse_network(net)
    cheap = recover(net, "lowest_cost", disrupted=disrupted)
    assert cheap.analysis.total_cost <= disrupted.total_cost + 1.0


def test_balanced_prioritises_critical_region():
    net = _disrupted_chipco()
    disrupted = analyse_network(net)
    priority = {"dem-north": 10.0}  # critical region
    plan = recover(net, "balanced", disrupted=disrupted, priority=priority, priority_penalty=2.0)
    assert plan.priority_penalty == 2.0
    assert plan.prioritised_regions == ["dem-north"]
    assert plan.analysis.demand_fulfilled.get("dem-north", 0.0) + EPS >= disrupted.demand_fulfilled.get("dem-north", 0.0)


def test_criticality_ranking():
    net = synthetic_demo_network()
    base = analyse_network(net).fulfilled
    assert base > 0
    ranked = criticality(net)
    assert ranked, "non-empty ranking"
    # sorted descending impact
    impacts = [c.impact for c in ranked]
    assert impacts == sorted(impacts, reverse=True)
    for c in ranked:
        assert 0.0 <= c.impact <= 100.0 + EPS
        assert c.f_baseline == base or abs(c.f_baseline - base) < 1e-4
        assert c.f_failure <= base + EPS
        assert c.entity_id
        assert c.entity_type in {"supplier", "plant", "route"}
    # removing ChipCo (big semiconductor supplier) hurts
    assert any(c.entity_id == "chipco" for c in ranked)
