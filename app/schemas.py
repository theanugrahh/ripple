"""Pydantic API contracts."""
from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field

DisruptionType = Literal[
    "supplier_shutdown", "factory_breakdown", "route_blockage", "demand_surge", "partial"
]
Strategy = Literal["maximum_fulfilment", "lowest_cost", "balanced"]
EMAIL_PATTERN = r"^[^@\s]+@[^@\s]+\.[^@\s]+$"


class DisruptionIn(BaseModel):
    type: DisruptionType
    target_id: str = Field(min_length=1, max_length=64)
    severity: float = Field(default=100.0, ge=0.0, le=100.0)


class SimulationRunRequest(BaseModel):
    disruption: DisruptionIn


class RecoveryRequest(BaseModel):
    disruption: DisruptionIn
    strategy: Strategy = "maximum_fulfilment"
    priority: dict[str, float] = Field(default_factory=dict, max_length=16)
    priority_penalty: float = Field(default=1.0, ge=0.0, le=1_000_000.0)


class CriticalityRequest(BaseModel):
    pass


class RegisterRequest(BaseModel):
    email: str = Field(min_length=3, max_length=254, pattern=EMAIL_PATTERN)
    password: str = Field(min_length=8, max_length=128)
    name: str = Field(default="", max_length=100)
    company: str = Field(default="", max_length=100)
    accept_terms: bool
    accept_privacy: bool
    accept_data: bool


class LoginRequest(BaseModel):
    email: str = Field(min_length=3, max_length=254, pattern=EMAIL_PATTERN)
    password: str = Field(min_length=1, max_length=128)


class ProfileUpdate(BaseModel):
    name: str = Field(default="", max_length=100)
    company: str = Field(default="", max_length=100)


class CompareRequest(BaseModel):
    disruptions: list[DisruptionIn] = Field(default_factory=list, max_length=8)
