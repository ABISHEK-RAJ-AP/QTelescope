from datetime import timedelta

import app.models.entities  # noqa: F401
from app.analytics.queue_heatmap import build_submit_heatmap
from app.core.database import Base, SessionLocal, engine
from app.models.entities import utcnow
from app.models.entities import BackendModel, BackendTelemetryModel, ProviderModel


def test_submit_heatmap_buckets():
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        db.add(ProviderModel(provider_id="p_heatmap", provider_name="Test", provider_type="simulated"))
        backend_id = "ibm_heatmap_test"
        db.add(
            BackendModel(
                backend_id=backend_id,
                provider_id="p_heatmap",
                backend_name="Test",
                backend_type="qpu",
                qubit_count=3,
                operational_status="active",
            )
        )
        base = utcnow().replace(minute=0, second=0, microsecond=0)
        db.add(
            BackendTelemetryModel(
                timestamp=base,
                backend_id=backend_id,
                operational=True,
                pending_jobs=10,
                estimated_wait_time=30.0,
                telemetry_source="simulated:test",
            )
        )
        db.add(
            BackendTelemetryModel(
                timestamp=base + timedelta(hours=1),
                backend_id=backend_id,
                operational=True,
                pending_jobs=20,
                estimated_wait_time=60.0,
                telemetry_source="simulated:test",
            )
        )
        db.commit()

        out = build_submit_heatmap(db, backend_id=backend_id, days=7)
        with_samples = [c for c in out["cells"] if c["samples"] > 0]
        assert len(with_samples) >= 1
        assert with_samples[0]["pending_mean"] is not None
    finally:
        db.close()