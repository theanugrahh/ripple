from engine.network import synthetic_demo_network
from engine.engine import analyse_network


def test_baseline_synthetic_network():
    net = synthetic_demo_network()
    res = analyse_network(net)
    total_demand = sum(n.demand for n in net.nodes if n.type == "demand")
    assert res.total_demand == total_demand
    assert 0.0 <= res.fulfilled <= total_demand + 1e-9
    assert abs(res.unmet_demand - (res.total_demand - res.fulfilled)) < 1e-6
    assert 0.0 <= res.fulfilment_rate <= 1.0 + 1e-9
    assert res.total_cost >= 0.0
    # per-route flow never exceeds capacity
    caps = {r.id: r.capacity for r in net.routes}
    for rid, flow in res.route_flows.items():
        assert flow <= caps[rid] + 1e-6
    # baseline synthetic network is fully servable
    assert res.fulfilled > 0.0
    assert res.fulfilment_rate > 0.99
    assert res.available_supply >= res.fulfilled


def test_blocking_a_route_reduces_flow_not_just_color():
    net = synthetic_demo_network()
    base = analyse_network(net)
    # block every route out of ChipCo
    for r in net.routes:
        if r.source == "chipco":
            r.status = "blocked"
    after = analyse_network(net)
    assert after.active_routes < base.active_routes
    assert sum(after.route_flows.values()) <= sum(base.route_flows.values()) + 1e-6


def test_constraints_never_exceeded_under_supply_cap():
    net = synthetic_demo_network()
    # shrink ChipCo to zero capacity (supplier shutdown-ish)
    net.node("chipco").capacity = 0.0
    res = analyse_network(net)
    assert sum(v for k, v in res.route_flows.items() if k.startswith("chipco->")) < 1e-6
    # no route exceeds capacity
    caps = {r.id: r.capacity for r in net.routes}
    for rid, flow in res.route_flows.items():
        assert flow <= caps[rid] + 1e-6
