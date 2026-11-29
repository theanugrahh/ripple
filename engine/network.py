"""Network domain model for Ripple."""
from __future__ import annotations

from dataclasses import dataclass, field
from typing import Literal

NodeType = Literal["supplier", "plant", "warehouse", "demand"]
NodeStatus = Literal["active", "down", "degraded"]
RouteStatus = Literal["active", "blocked"]


@dataclass
class Node:
    id: str
    name: str
    type: NodeType
    capacity: float = 0.0
    inventory: float = 0.0
    status: NodeStatus = "active"
    demand: float = 0.0  # only meaningful for demand centres
    position: tuple[float, float] = (0.0, 0.0)


@dataclass
class Route:
    id: str
    source: str
    target: str
    capacity: float
    cost: float
    transit_time: int
    status: RouteStatus = "active"


@dataclass
class Network:
    id: str
    name: str
    nodes: list[Node] = field(default_factory=list)
    routes: list[Route] = field(default_factory=list)

    def node(self, node_id: str) -> Node:
        for n in self.nodes:
            if n.id == node_id:
                return n
        raise KeyError(f"unknown node {node_id!r}")

    def routes_from(self, node_id: str) -> list[Route]:
        return [r for r in self.routes if r.source == node_id]

    def routes_to(self, node_id: str) -> list[Route]:
        return [r for r in self.routes if r.target == node_id]

    def active_routes(self) -> list[Route]:
        return [r for r in self.routes if r.status == "active"]


def synthetic_demo_network() -> Network:
    """Synthetic single-product electronics twin: 16 nodes.

    4 suppliers -> 3 plants -> 4 warehouses -> 5 demand centres.
    Units are per planning period. Costs are transport cost per unit.
    """
    nodes = [
        # suppliers (4)
        Node("chipco", "ChipCo", "supplier", capacity=400.0, inventory=400.0, position=(0.0, 2.0)),
        Node("batteryworks", "BatteryWorks", "supplier", capacity=300.0, inventory=300.0, position=(0.0, 1.0)),
        Node("displaytech", "DisplayTech", "supplier", capacity=250.0, inventory=250.0, position=(0.0, 0.0)),
        Node("circuitsource", "CircuitSource", "supplier", capacity=200.0, inventory=200.0, position=(0.0, -1.0)),
        # plants (3)
        Node("plant-bengaluru", "Bengaluru Plant", "plant", capacity=450.0, position=(1.0, 1.5)),
        Node("plant-chennai", "Chennai Plant", "plant", capacity=400.0, position=(1.0, 0.5)),
        Node("plant-pune", "Pune Plant", "plant", capacity=350.0, position=(1.0, -0.5)),
        # warehouses (4)
        Node("wh-mumbai", "Mumbai", "warehouse", capacity=300.0, inventory=0.0, position=(2.0, 1.5)),
        Node("wh-hyderabad", "Hyderabad", "warehouse", capacity=250.0, inventory=0.0, position=(2.0, 0.5)),
        Node("wh-delhi", "Delhi", "warehouse", capacity=250.0, inventory=0.0, position=(2.0, -0.5)),
        Node("wh-kochi", "Kochi", "warehouse", capacity=200.0, inventory=0.0, position=(2.0, -1.5)),
        # demand centres (5)
        Node("dem-north", "North Region", "demand", capacity=0.0, demand=180.0, position=(3.0, 1.5)),
        Node("dem-south", "South Region", "demand", capacity=0.0, demand=160.0, position=(3.0, 0.5)),
        Node("dem-west", "West Region", "demand", capacity=0.0, demand=150.0, position=(3.0, -0.5)),
        Node("dem-east", "East Region", "demand", capacity=0.0, demand=130.0, position=(3.0, -1.5)),
        Node("dem-central", "Central Region", "demand", capacity=0.0, demand=140.0, position=(3.0, 2.5)),
    ]

    def route(rid: str, s: str, t: str, cap: float, cost: float, tt: int) -> Route:
        return Route(rid, s, t, capacity=cap, cost=cost, transit_time=tt)

    routes: list[Route] = []
    # suppliers -> plants
    for s in ("chipco", "batteryworks", "displaytech", "circuitsource"):
        for p in ("plant-bengaluru", "plant-chennai", "plant-pune"):
            routes.append(route(f"{s}->{p}", s, p, cap=150.0, cost=3.0, tt=2))
    # plants -> warehouses
    for p in ("plant-bengaluru", "plant-chennai", "plant-pune"):
        for w in ("wh-mumbai", "wh-hyderabad", "wh-delhi", "wh-kochi"):
            routes.append(route(f"{p}->{w}", p, w, cap=200.0, cost=2.0, tt=1))
    # warehouses -> demand
    for w in ("wh-mumbai", "wh-hyderabad", "wh-delhi", "wh-kochi"):
        for d in ("dem-north", "dem-south", "dem-west", "dem-east", "dem-central"):
            routes.append(route(f"{w}->{d}", w, d, cap=120.0, cost=1.0, tt=1))

    return Network(id="demo-electronics", name="Synthetic Electronics Supply Network", nodes=nodes, routes=routes)
