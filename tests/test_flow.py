from engine.network import Network, Node, Route, synthetic_demo_network
from engine.flow import dinic_max_flow, min_cost_max_flow


def test_dinic_max_flow_known_graph():
    # 0->1(4) 0->2(3) 1->3(4) 2->3(4) 3->4(7): max flow 0..4 = 7
    edges = [
        (0, 1, 4.0),
        (0, 2, 3.0),
        (1, 3, 4.0),
        (2, 3, 4.0),
        (3, 4, 7.0),
    ]
    res = dinic_max_flow(5, edges, source=0, sink=4)
    assert res.total == 7.0
    # per-edge flows never exceed capacity
    for (_, _, cap), flow in zip(edges, res.edge_flows):
        assert 0.0 <= flow <= cap + 1e-9


def test_dinic_no_path():
    res = dinic_max_flow(3, [(0, 1, 5.0)], source=0, sink=2)
    assert res.total == 0.0


def test_min_cost_max_flow_picks_cheapest():
    # source 0, sink 3. two parallel middle nodes:
    # 0->1(10,cost1)->3 ; 0->2(10,cost9)->3 ; edges 1->3,2->3 cap10.
    edges = [
        (0, 1, 10.0, 1.0),
        (0, 2, 10.0, 9.0),
        (1, 3, 10.0, 1.0),
        (2, 3, 10.0, 9.0),
    ]
    # max fulfilment: both paths used, total 20
    res = min_cost_max_flow(4, edges, source=0, sink=3)
    assert res.total == 20.0
    # min-cost among max flow: cheap path first 10@2, then expensive 10@18 => 200
    assert abs(res.cost - 200.0) < 1e-9
    # cheapest for a 10-unit target: route everything through cheap node 1 => cost 20
    capped = min_cost_max_flow(4, edges, source=0, sink=3, max_flow=10.0)
    assert capped.total == 10.0
    assert abs(capped.cost - 20.0) < 1e-9


def test_min_cost_max_flow_capacity_cap():
    edges = [(0, 1, 4.0, 2.0), (1, 2, 4.0, 2.0)]
    res = min_cost_max_flow(3, edges, source=0, sink=2)
    assert res.total == 4.0
    assert abs(res.cost - 16.0) < 1e-9  # 4 units * (2+2)


def test_synthetic_network_shape():
    net = synthetic_demo_network()
    suppliers = [n for n in net.nodes if n.type == "supplier"]
    plants = [n for n in net.nodes if n.type == "plant"]
    warehouses = [n for n in net.nodes if n.type == "warehouse"]
    demands = [n for n in net.nodes if n.type == "demand"]
    assert (len(suppliers), len(plants), len(warehouses), len(demands)) == (4, 3, 4, 5)
    assert len(net.nodes) == 16
    assert len(net.nodes) == 16
    names = {n.name for n in suppliers}
    assert {"ChipCo", "BatteryWorks", "DisplayTech", "CircuitSource"} <= names
    # integrity: routes reference existing nodes, non-negative numbers
    ids = {n.id for n in net.nodes}
    for r in net.routes:
        assert r.source in ids and r.target in ids
        assert r.capacity >= 0 and r.cost >= 0 and r.transit_time >= 0
        assert r.status in {"active", "blocked"}


def test_self_loop_source_sink_and_validation():
    # self-loop can't create phantom flow; stays aligned to input order
    res = dinic_max_flow(3, [(0, 1, 5.0), (1, 1, 99.0), (1, 2, 5.0)], 0, 2)
    assert res.total == 5.0 and res.edge_flows == [5.0, 0.0, 5.0]
    # source == sink -> empty
    assert dinic_max_flow(3, [(0, 1, 5.0)], 1, 1).total == 0.0
    assert min_cost_max_flow(3, [(0, 1, 5.0, 1.0)], 1, 1).total == 0.0
    # invalid inputs raise, no hangs
    import pytest
    with pytest.raises(ValueError):
        dinic_max_flow(3, [(0, 1, -1.0)], 0, 2)
    with pytest.raises(ValueError):
        min_cost_max_flow(3, [(0, 1, 1.0, -1.0)], 0, 2)  # negative cost rejected
    with pytest.raises(ValueError):
        dinic_max_flow(3, [(0, 9, 1.0)], 0, 2)
    with pytest.raises(ValueError):
        min_cost_max_flow(3, [(0, 1, 1.0, 1.0)], 0, 9)


def test_network_lookup_helpers():
    net = Network(
        id="n",
        name="t",
        nodes=[
            Node(id="a", name="A", type="supplier", capacity=10.0),
            Node(id="b", name="B", type="plant", capacity=5.0),
        ],
        routes=[Route(id="r1", source="a", target="b", capacity=3.0, cost=1.0, transit_time=2)],
    )
    assert net.node("a").name == "A"
    assert [r.id for r in net.routes_from("a")] == ["r1"]
    assert [r.id for r in net.routes_to("b")] == ["r1"]
    assert net.routes_from("a")[0].capacity == 3.0
