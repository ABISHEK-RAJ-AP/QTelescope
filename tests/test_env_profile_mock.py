"""ENABLE_MOCK_DATA defaults follow QRE_PROFILE when unset."""
from __future__ import annotations

import pytest

from app.core.config import Settings


@pytest.fixture()
def unset_mock_sources(monkeypatch):
    monkeypatch.delenv("ENABLE_MOCK_DATA", raising=False)
    monkeypatch.setattr("app.core.env_file.read_env_file", lambda: {})


def test_production_profile_mock_off_when_unset(unset_mock_sources, monkeypatch):
    monkeypatch.setenv("QRE_PROFILE", "production")
    monkeypatch.delenv("ENVIRONMENT", raising=False)

    assert Settings().ENABLE_MOCK_DATA is False


def test_dev_profile_mock_on_when_unset(unset_mock_sources, monkeypatch):
    monkeypatch.delenv("QRE_PROFILE", raising=False)
    monkeypatch.delenv("ENVIRONMENT", raising=False)

    assert Settings().ENABLE_MOCK_DATA is True


def test_explicit_mock_env_overrides_production_default(unset_mock_sources, monkeypatch):
    monkeypatch.setenv("QRE_PROFILE", "production")
    monkeypatch.setenv("ENABLE_MOCK_DATA", "true")

    assert Settings().ENABLE_MOCK_DATA is True