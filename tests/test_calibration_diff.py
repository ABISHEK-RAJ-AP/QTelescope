"""Calibration diff across two snapshot events."""
from datetime import timedelta

import app.models.entities  # noqa: F401
from app.analytics.calibration_diff import build_calibration_diff
from app.core.database import Base, SessionLocal, engine
from app.models.entities import utcnow
from app.models.entities import BackendModel, CalibrationSnapshotModel, QubitTelemetryModel, ProviderModel


def test_calibration_diff_improved_and_degraded():
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        db.add(
            ProviderModel(
                provider_id="p_calib_diff",
                provider_name="Test",
                provider_type="simulated",
            )
        )
        backend_id = "ibm_calib_diff_test"
        db.add(
            BackendModel(
                backend_id=backend_id,
                provider_id="p_calib_diff",
                backend_name="Test",
                backend_type="qpu",
                qubit_count=3,
                operational_status="active",
            )
        )
        now = utcnow()
        older = now - timedelta(days=2)
        newer = now - timedelta(hours=1)

        db.add(
            CalibrationSnapshotModel(
                timestamp=older,
                backend_id=backend_id,
                calibration_timestamp=older,
                calibration_identifier="cal_old",
                calibration_age=48.0,
                freshness_status="Recent",
            )
        )
        db.add(
            CalibrationSnapshotModel(
                timestamp=newer,
                backend_id=backend_id,
                calibration_timestamp=newer,
                calibration_identifier="cal_new",
                calibration_age=1.0,
                freshness_status="Fresh",
            )
        )

        for idx, (t1_old, t1_new) in enumerate([(50.0, 55.0), (40.0, 30.0), (60.0, 60.2)]):
            db.add(
                QubitTelemetryModel(
                    timestamp=older - timedelta(minutes=5),
                    backend_id=backend_id,
                    qubit_index=idx,
                    t1=t1_old,
                    t2=80.0,
                    readout_error=0.01,
                )
            )
            db.add(
                QubitTelemetryModel(
                    timestamp=newer - timedelta(minutes=5),
                    backend_id=backend_id,
                    qubit_index=idx,
                    t1=t1_new,
                    t2=80.0,
                    readout_error=0.012 if idx == 1 else 0.01,
                )
            )
        db.commit()

        out = build_calibration_diff(db, backend_id, top_n=5)
        assert out["degraded"] is False
        assert out["qubits_compared"] == 3
        assert any(r["qubit_index"] == 0 for r in out["improved"])
        assert any(r["qubit_index"] == 1 for r in out["degraded_qubits"])
    finally:
        db.close()