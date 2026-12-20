import datetime as dt

from app.api.jobs import _calibration_at
from app.core.database import Base, SessionLocal, engine
from app.models.entities import BackendModel, CalibrationSnapshotModel, ProviderModel

T0 = dt.datetime(2026, 12, 1, 12, 0, 0)


def _seed(db):
    db.add(ProviderModel(provider_id="p_cal", provider_name="P", provider_type="simulator"))
    db.add(BackendModel(backend_id="b_cal", provider_id="p_cal", backend_name="B", backend_type="simulator", qubit_count=2, operational_status="ONLINE"))
    for i, hours in enumerate((0, 6)):
        db.add(CalibrationSnapshotModel(
            timestamp=T0 + dt.timedelta(hours=hours), backend_id="b_cal",
            calibration_timestamp=T0 + dt.timedelta(hours=hours - 1),
            calibration_identifier=f"cal_{i}", calibration_age=1.0, freshness_status="Fresh"))
    db.commit()


def test_picks_newest_snapshot_at_or_before_moment_and_never_a_later_one():
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        _seed(db)
        early = _calibration_at(db, "b_cal", T0 + dt.timedelta(hours=3))
        late = _calibration_at(db, "b_cal", T0 + dt.timedelta(hours=7))
        before_any = _calibration_at(db, "b_cal", T0 - dt.timedelta(hours=1))
        assert early["calibration_identifier"] == "cal_0" and early["age_hours_at_moment"] == 4.0
        assert late["calibration_identifier"] == "cal_1"
        assert before_any is None and _calibration_at(db, "b_cal", None) is None
    finally:
        db.rollback()
        db.close()
