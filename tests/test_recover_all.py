def test_recover_all_three_ranked():
    from engine.network import synthetic_demo_network
    from engine.disruption import Disruption, apply_disruption
    from engine.engine import analyse_network
    from engine.recovery import recover_all

    net = apply_disruption(synthetic_demo_network(), Disruption("supplier_shutdown", "chipco", 100.0))
    disrupted = analyse_network(net)
    res = recover_all(net, disrupted=disrupted)
    assert len(res["plans"]) == 3
    assert {p["strategy"] for p in res["plans"]} == {"maximum_fulfilment", "lowest_cost", "balanced"}
    assert res["best"] is not None
    ranked = res["ranked"]
    keys = [(-(p["analysis"]["fulfilled"] if p["analysis"] else 0.0), p["recovery_cost"]) for p in ranked]
    assert keys == sorted(keys)
