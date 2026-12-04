"""Federated registry must not ship demo peers in production profile (C-20)."""
from __future__ import annotations


def test_default_registry_no_demo_peers_in_production(monkeypatch):
    monkeypatch.setenv("ENVIRONMENT", "production")
    from app.federated import registry as reg

    importlib = __import__("importlib")
    importlib.reload(reg)
    assert reg.DEFAULT_REGISTRY["peers"] == []