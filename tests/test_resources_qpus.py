import datetime as dt

from app.api.resources import build_qpu_resources
from app.core.database import Base, SessionLocal, engine
from app.models.entities import BackendModel, BackendTelemetryModel, CalibrationSnapshotModel, ProviderModel


def test_qpu_resources_reports_only_what_is_stored_and_hides_hidden_backends():
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        db.add(ProviderModel(provider_id="p_res", provider_name="P", provider_type="hardware"))
        db.add_all([
            BackendModel(backend_id="res_up", provider_id="p_res", backend_name="Up", backend_type="hardware", qubit_count=108, operational_status="ONLINE"),
            BackendModel(backend_id="res_down", provider_id="p_res", backend_name="Down", backend_type="hardware", qubit_count=8, operational_status="MAINTENANCE"),
            BackendModel(backend_id="res_hidden", provider_id="p_res", backend_name="H", backend_type="hardware", qubit_count=1, operational_status="ONLINE", is_hidden=True),
        ])
        now = dt.datetime.now(dt.timezone.utc).replace(tzinfo=None)
        db.add(BackendTelemetryModel(backend_id="res_up", timestamp=now, operational=True, pending_jobs=4))
        db.add(CalibrationSnapshotModel(timestamp=now, backend_id="res_up", calibration_timestamp=now - dt.timedelta(hours=3),
                                        calibration_identifier="c1", calibration_age=3.0, freshness_status="Fresh"))
        db.commit()
        rows = {r["backend_id"]: r for r in build_qpu_resources(db) if r["backend_id"].startswith("res_")}
        assert set(rows) == {"res_up", "res_down"}
        assert rows["res_up"]["available"] is True and rows["res_up"]["pending_jobs"] == 4
        assert 2.9 <= rows["res_up"]["calibration_age_hours"] <= 3.1
        assert rows["res_down"]["available"] is False
        assert rows["res_down"]["pending_jobs"] is None and rows["res_down"]["calibration_at"] is None
        assert rows["res_up"]["drain_recommended"] is False and rows["res_up"]["drain_reasons"] == []
        assert rows["res_down"]["drain_recommended"] is True and "MAINTENANCE" in rows["res_down"]["drain_reasons"][0]
    finally:
        db.rollback()
        db.close()


def test_drain_reasons_flag_stale_calibration_but_not_unknown():
    from app.api.resources import drain_reasons
    from app.core.config import settings

    assert drain_reasons("ONLINE", None) == []
    assert drain_reasons("ONLINE", settings.CALIBRATION_STALE_HOURS + 1)[0].startswith("Calibration is")
    assert len(drain_reasons("OFFLINE", settings.CALIBRATION_STALE_HOURS + 1)) == 2
