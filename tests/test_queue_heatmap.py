from datetime import timedelta

import app.models.entities  # noqa: F401
from app.analytics.queue_heatmap import build_submit_heatmap
from app.core.database import Base, SessionLocal, engine
from app.models.entities import utcnow
from app.models.entities import BackendModel, BackendTelemetryModel, ProviderModel


def test_submit_heatmap_uses_visible_nonfuture_queue_samples():
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        if db.get(ProviderModel, "rigetti_quantum") is None:
            db.add(ProviderModel(provider_id="rigetti_quantum", provider_name="Test", provider_type="rigetti"))
        db.flush()
        backend_id = "ibm_heatmap_test"
        for bid, hidden in ((backend_id, False), ("hidden_heatmap_test", True)):
            db.add(
                BackendModel(
                    backend_id=bid,
                    provider_id="rigetti_quantum",
                    backend_name="Test",
                    backend_type="hardware",
                    qubit_count=3,
                    operational_status="active",
                    is_hidden=hidden,
                )
            )
        db.flush()
        base = utcnow().replace(minute=0, second=0, microsecond=0) - timedelta(hours=1)
        for bid, stamp, pending in (
            (backend_id, base, 0), (backend_id, base, 10), (backend_id, base, None),
            (backend_id, base + timedelta(hours=3), 100),
            ("hidden_heatmap_test", base, 100),
            (backend_id, base - timedelta(days=30), 4),
        ):
            db.add(
                BackendTelemetryModel(timestamp=stamp, backend_id=bid, operational=True, pending_jobs=pending)
            )
        db.flush()

        out = build_submit_heatmap(db, backend_id=backend_id, days=7)
        with_samples = [c for c in out["cells"] if c["samples"] > 0]
        assert with_samples == [{"dow": base.weekday(), "hour": base.hour, "pending_mean": 5, "samples": 2}]
        assert build_submit_heatmap(db, days=7)["cells"] == out["cells"]
        extended = build_submit_heatmap(db, backend_id=backend_id, days=90)
        assert sum(c["samples"] for c in extended["cells"]) == 3
    finally:
        db.close()