"""Rigetti credible demo env + fleet hygiene."""
from __future__ import annotations

import app.models.entities  # noqa: F401
from app.core.database import Base, SessionLocal, engine
from app.core.env_file import env_updates_for_rigetti_credible_demo
from app.models.entities import AlertModel, BackendModel, ProviderModel
from app.services.fleet_hygiene import resolve_orphan_backend_alerts
from app.services.rigetti_demo import apply_rigetti_credible_fleet
import datetime


def test_env_updates_rigetti_credible():
    u = env_updates_for_rigetti_credible_demo()
    assert u["ENABLE_MOCK_DATA"] == "false"
    assert u["HYBRID_DEMO_ENABLED"] == "true"
    assert "rigetti_quantum" in u["DEMO_LIVE_PROVIDERS"]


def test_resolve_orphan_alerts():
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        now = datetime.datetime.now(datetime.timezone.utc)
        db.add(
            ProviderModel(
                provider_id="rigetti_quantum",
                provider_name="Rigetti",
                provider_type="live",
            )
        )
        db.add(
            AlertModel(
                alert_id="orphan_1",
                resource_type="BACKEND",
                resource_id="ghost_rigetti_cepheus",
                alert_type="TEST",
                severity="WARNING",
                message="orphan",
                status="ACTIVE",
                detected_at=now,
            )
        )
        db.commit()
        n = resolve_orphan_backend_alerts(db)
        assert n == 1
        db.commit()
        a = db.query(AlertModel).filter(AlertModel.alert_id == "orphan_1").one()
        assert a.status == "RESOLVED"
    finally:
        db.close()


def test_apply_rigetti_purges_non_rigetti(monkeypatch):
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        db.add(ProviderModel(provider_id="ibm_quantum", provider_name="IBM", provider_type="simulated"))
        db.add(ProviderModel(provider_id="rigetti_quantum", provider_name="Rigetti", provider_type="live"))
        db.add(
            BackendModel(
                backend_id="ibm_brisbane",
                provider_id="ibm_quantum",
                backend_name="IBM",
                backend_type="qpu",
                qubit_count=127,
                operational_status="active",
            )
        )
        db.add(
            BackendModel(
                backend_id="rigetti_cepheus_1_108q",
                provider_id="rigetti_quantum",
                backend_name="Cepheus",
                backend_type="qpu",
                qubit_count=108,
                operational_status="active",
            )
        )
        db.commit()

        calls = {"n": 0}

        def _fake_discovery(_db, *, trigger_type="scheduled"):
            calls["n"] += 1
            return {"status": "SUCCESS", "total_backends_discovered": 1, "providers": []}

        monkeypatch.setattr(
            "app.services.rigetti_demo.HardwareDiscoveryEngine.run_auto_discovery",
            lambda db, trigger_type="scheduled": _fake_discovery(db, trigger_type=trigger_type),
        )

        out = apply_rigetti_credible_fleet(db)
        assert "ibm_brisbane" in out["purged_backend_ids"]
        assert calls["n"] == 1
        remaining = [r[0] for r in db.query(BackendModel.backend_id).all()]
        assert remaining == ["rigetti_cepheus_1_108q"]
    finally:
        db.close()