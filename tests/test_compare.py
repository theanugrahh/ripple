def test_compare_scenarios_ranked():
    from engine.network import synthetic_demo_network
    from engine.disruption import Disruption
    from engine.compare import compare_scenarios

    net = synthetic_demo_network()
    res = compare_scenarios(net, [
        Disruption("supplier_shutdown", "chipco", 100.0),
        Disruption("route_blockage", net.routes[0].id, 100.0),
        Disruption("demand_surge", "dem-north", 50.0),
    ])
    assert res["normal_fulfilled"] > 0
    sc = res["scenarios"]
    assert len(sc) == 3
    drops = [s["fulfilled_drop"] for s in sc]
    assert drops == sorted(drops, reverse=True)  # ranked
    assert res["most_damaging"] == sc[0]
    for s in sc:
        assert s["recovered_fulfilled"] >= s["disrupted_fulfilled"] - 1e-6
    assert any(s["recovered_quantity"] > 0 for s in sc)
