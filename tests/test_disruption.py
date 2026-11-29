from engine.network import synthetic_demo_network
from engine.engine import analyse_network
from engine.disruption import Disruption, apply_disruption, simulate

EPS = 1e-6


def test_partial_disruption_does_not_mutate_original():
    net = synthetic_demo_network()
    before = net.node("chipco").capacity
    d = Disruption(type="partial", target_id="chipco", severity=50.0)
    out = apply_disruption(net, d)
    assert net.node("chipco").capacity == before  # original untouched
    assert abs(out.node("chipco").capacity - before * 0.5) < EPS


def test_supplier_shutdown_severity_zero_capacity():
    net = synthetic_demo_network()
    out = apply_disruption(net, Disruption("supplier_shutdown", "chipco", 100.0))
    assert out.node("chipco").capacity == 0.0
    assert out.node("chipco").status == "down"


def test_factory_breakdown_reduces_capacity():
    net = synthetic_demo_network()
    base = net.node("plant-bengaluru").capacity
    out = apply_disruption(net, Disruption("factory_breakdown", "plant-bengaluru", 100.0))
    assert out.node("plant-bengaluru").capacity == 0.0
    out2 = apply_disruption(net, Disruption("factory_breakdown", "plant-bengaluru", 25.0))
    assert abs(out2.node("plant-bengaluru").capacity - base * 0.75) < EPS


def test_route_blockage_blocks_route():
    net = synthetic_demo_network()
    rid = net.routes[0].id
    out = apply_disruption(net, Disruption("route_blockage", rid, 100.0))
    assert out.routes[0].status == "blocked"
    assert out.routes[0].capacity == 0.0


def test_demand_surge_increases_demand():
    net = synthetic_demo_network()
    base = net.node("dem-north").demand
    out = apply_disruption(net, Disruption("demand_surge", "dem-north", 100.0))
    assert abs(out.node("dem-north").demand - base * 2.0) < EPS


def test_per_demand_centre_shortage():
    net = synthetic_demo_network()
    res = analyse_network(apply_disruption(net, Disruption("supplier_shutdown", "chipco", 100.0)))
    # per demand centre fulfilled + unmet == demand
    for d in [n for n in net.nodes if n.type == "demand"]:
        node = res.demand_fulfilled.get(d.id, 0.0) + res.demand_unmet.get(d.id, 0.0)
        assert abs(node - d.demand) < 1e-4
    assert sum(res.demand_unmet.values()) > 0.0  # chipco loss hurts somewhere


def test_simulate_states_and_propagation():
    net = synthetic_demo_network()
    base_total = analyse_network(net).fulfilled
    sc = simulate(net, Disruption("supplier_shutdown", "chipco", 100.0))
    assert abs(sc.normal.fulfilled - base_total) < EPS
    assert sc.disrupted.fulfilled <= sc.normal.fulfilled + EPS
    assert sc.disrupted.unmet_demand >= sc.normal.unmet_demand - EPS
    assert "chipco" in sc.directly_affected
    # downstream exposure (not necessarily shortage)
    assert any(n.type == "demand" for n in [net.node(x) for x in sc.indirectly_affected])
    # shortage regions are demand centres with unmet > 0
    for rid in sc.shortage_regions:
        assert net.node(rid).type == "demand"
    assert sc.bottlenecks == sc.disrupted.bottlenecks


def test_severity_zero_is_noop():
    net = synthetic_demo_network()
    sc = simulate(net, Disruption("partial", "chipco", 0.0))
    assert abs(sc.disrupted.fulfilled - sc.normal.fulfilled) < EPS


def test_severity_clamped():
    net = synthetic_demo_network()
    out = apply_disruption(net, Disruption("partial", "chipco", 150.0))
    assert out.node("chipco").capacity == 0.0
