from datetime import datetime, timezone
from types import SimpleNamespace

from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from app.analytics.job_timing import summarize_job_timing
from app.api.jobs import get_job_detail, get_job_status, get_job_timing_analytics, get_jobs
from app.collectors.telemetry_collector import TelemetryCollector
from app.core.database import Base
from app.core.mock_data import get_mock_jobs
from app.models.entities import JobRecordModel


def test_summarize_queue_and_runtime():
    jobs = [
        {
            "backend_id": "b1",
            "submitted_at": datetime(2025, 1, 1, 12, 0, tzinfo=timezone.utc),
            "started_at": datetime(2025, 1, 1, 12, 5, tzinfo=timezone.utc),
            "completed_at": datetime(2025, 1, 1, 12, 7, tzinfo=timezone.utc),
            "runtime": 120.0,
        }
    ]
    out = summarize_job_timing(jobs)
    assert out["queue_wait"]["count"] == 1
    assert out["queue_wait"]["p50_s"] == 300.0
    assert out["runtime"]["p50_s"] == 120.0


def test_timing_accepts_sparse_orm_rows_without_inventing_zeroes():
    t0 = datetime(2025, 1, 1, 12, 0)
    t1 = datetime(2025, 1, 1, 12, 1, tzinfo=timezone.utc)
    t2 = datetime(2025, 1, 1, 12, 2)
    rows = [
        JobRecordModel(backend_id="b1", submitted_at=t0, runtime=0),
        JobRecordModel(backend_id="b1", submitted_at=t0, started_at=t1, completed_at=t2),
        JobRecordModel(backend_id="b2", submitted_at=t2, started_at=t1, runtime=-1),
        JobRecordModel(backend_id="b3", submitted_at=t0, started_at=t1),
    ]
    out = summarize_job_timing(rows)
    assert out["sample_jobs"] == 4
    assert out["runtime"]["count"] == 2
    assert out["runtime"]["p50_s"] == 30
    assert out["queue_wait"]["count"] == 2
    assert out["by_backend"][-1]["runtime"]["p50_s"] is None


def test_collector_keeps_lifecycle_timing_through_sparse_updates(tmp_path):
    job = {
        "job_id": "job1", "backend_id": "test-qpu", "status": "QUEUED",
        "submitted_at": "2025-01-01T17:30:00+05:30",
    }
    adapter = SimpleNamespace(
        provider_id="test-provider",
        discover_backends=lambda: [{
            "backend_id": "test-qpu", "backend_name": "Test QPU", "backend_type": "hardware",
            "operational_status": "ONLINE", "qubit_count": 1,
        }],
        get_backend_status=lambda bid: {"backend_id": bid, "operational": True},
        get_backend_properties=lambda _: {},
        get_connectivity=lambda _: [],
        get_jobs=lambda _, limit: [job.copy()],
    )
    engine = create_engine(f"sqlite:///{tmp_path / 'jobs.db'}")
    Base.metadata.create_all(engine)
    with Session(engine) as db:
        collector = TelemetryCollector(db, adapter)
        collector.run_full_collection_cycle()
        assert db.get(JobRecordModel, "job1").status == "QUEUED"
        job.update(status="COMPLETED", started_at="2025-01-01T12:01:00Z", completed_at="2025-01-01T12:02:30Z")
        collector.run_full_collection_cycle()
        job.update(started_at=None, completed_at=None, runtime=None)
        collector.run_full_collection_cycle()

        assert get_job_detail("job1", db).runtime == 90
        assert get_job_status("job1", db)["runtime"] == 90
        listed = get_jobs(limit=10, db=db)[0]
        assert listed.queue_wait_s == 60
        assert listed.runtime_source == "timestamps"
        assert get_job_timing_analytics(limit=10, db=db)["runtime"]["p50_s"] == 90


def test_simulated_jobs_have_consistent_lifecycle_and_source():
    completed, _, _, running, queued = get_mock_jobs("ibm_brisbane", limit=5)
    assert completed["tags"]["source"] == "simulated"
    submitted, started, finished = (
        datetime.fromisoformat(completed[key]) for key in ("submitted_at", "started_at", "completed_at")
    )
    assert submitted <= started <= finished <= datetime.now(timezone.utc)
    assert (finished - started).total_seconds() == completed["runtime"]
    assert running["started_at"] and running["completed_at"] is None
    assert queued["started_at"] is None and queued["runtime"] is None