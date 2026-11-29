"""SQLAlchemy persistence (SQLite)."""
from __future__ import annotations

import datetime as dt

from sqlalchemy import Float, Integer, String, Text
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column


def _utcnow() -> str:
    return dt.datetime.now(dt.UTC).isoformat()


class Base(DeclarativeBase):
    pass


class UserRow(Base):
    __tablename__ = "users"
    id: Mapped[str] = mapped_column(String, primary_key=True)
    email: Mapped[str] = mapped_column(String, unique=True, index=True)
    name: Mapped[str] = mapped_column(String, default="")
    company: Mapped[str] = mapped_column(String, default="")
    role: Mapped[str] = mapped_column(String, default="user")
    password_hash: Mapped[str] = mapped_column(String)
    salt: Mapped[str] = mapped_column(String)
    accepted_at: Mapped[str] = mapped_column(String, default=_utcnow)
    created_at: Mapped[str] = mapped_column(String, default=_utcnow)


class SessionRow(Base):
    __tablename__ = "sessions"
    token: Mapped[str] = mapped_column(String, primary_key=True)
    user_id: Mapped[str] = mapped_column(String, index=True)
    created_at: Mapped[str] = mapped_column(String, default=_utcnow)
    expires_at: Mapped[str] = mapped_column(String)


class NetworkRow(Base):
    __tablename__ = "networks"
    id: Mapped[str] = mapped_column(String, primary_key=True)
    name: Mapped[str] = mapped_column(String)
    snapshot_json: Mapped[str] = mapped_column(Text, default="{}")


class NodeRow(Base):
    __tablename__ = "nodes"
    id: Mapped[str] = mapped_column(String, primary_key=True)
    network_id: Mapped[str] = mapped_column(String, index=True)
    name: Mapped[str] = mapped_column(String)
    type: Mapped[str] = mapped_column(String)
    capacity: Mapped[float] = mapped_column(Float, default=0.0)
    inventory: Mapped[float] = mapped_column(Float, default=0.0)
    status: Mapped[str] = mapped_column(String, default="active")
    demand: Mapped[float] = mapped_column(Float, default=0.0)


class RouteRow(Base):
    __tablename__ = "routes"
    id: Mapped[str] = mapped_column(String, primary_key=True)
    network_id: Mapped[str] = mapped_column(String, index=True)
    source: Mapped[str] = mapped_column(String)
    target: Mapped[str] = mapped_column(String)
    capacity: Mapped[float] = mapped_column(Float, default=0.0)
    cost: Mapped[float] = mapped_column(Float, default=0.0)
    transit_time: Mapped[int] = mapped_column(Integer, default=0)
    status: Mapped[str] = mapped_column(String, default="active")


class ScenarioRow(Base):
    __tablename__ = "scenarios"
    id: Mapped[str] = mapped_column(String, primary_key=True)
    network_id: Mapped[str] = mapped_column(String)
    user_id: Mapped[str] = mapped_column(String, index=True, default="")
    type: Mapped[str] = mapped_column(String)
    target_id: Mapped[str] = mapped_column(String)
    severity: Mapped[float] = mapped_column(Float, default=100.0)
    created_at: Mapped[str] = mapped_column(String, default=_utcnow)


class SimulationRunRow(Base):
    __tablename__ = "simulation_runs"
    id: Mapped[str] = mapped_column(String, primary_key=True)
    scenario_id: Mapped[str] = mapped_column(String, index=True)
    user_id: Mapped[str] = mapped_column(String, index=True, default="")
    normal_json: Mapped[str] = mapped_column(Text)
    disrupted_json: Mapped[str] = mapped_column(Text)
    recovered_json: Mapped[str] = mapped_column(Text, default="{}")
    comparison_json: Mapped[str] = mapped_column(Text, default="[]")
    created_at: Mapped[str] = mapped_column(String, default=_utcnow)


class FlowAllocationRow(Base):
    __tablename__ = "flow_allocations"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    simulation_run_id: Mapped[str] = mapped_column(String, index=True)
    route_id: Mapped[str] = mapped_column(String)
    quantity: Mapped[float] = mapped_column(Float, default=0.0)
    state: Mapped[str] = mapped_column(String, default="recovered")


class RecoveryActionRow(Base):
    __tablename__ = "recovery_actions"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    simulation_run_id: Mapped[str] = mapped_column(String, index=True)
    action: Mapped[str] = mapped_column(String)
    entity_id: Mapped[str] = mapped_column(String, default="")
    note: Mapped[str] = mapped_column(Text, default="")
