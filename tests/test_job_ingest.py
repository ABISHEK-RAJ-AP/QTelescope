"""Gateways and schedulers can report jobs; re-sending updates the same record."""
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.api.jobs import JobBatch, ingest_jobs
from app.models.entities import Base, BackendModel, JobRecordModel


def test_ingest_then_update():
    engine = create_engine("sqlite://")
    Base.metadata.create_all(engine)
    db = sessionmaker(bind=engine)()
    db.add(BackendModel(backend_id="qpu1", provider_id="cdac_quantum", backend_name="QPU", backend_type="hardware", qubit_count=2, operational_status="ONLINE"))
    db.commit()
    job = {"job_id": "j1", "backend_id": "qpu1", "status": "RUNNING", "submitted_at": "2026-12-22T10:00:00+05:30",
           "started_at": "2026-12-22T10:00:05+05:30", "user": "u1", "shots": 100}
    assert ingest_jobs(JobBatch(jobs=[job]), db, "Admin") == {"saved": 1, "errors": []}
    ingest_jobs(JobBatch(jobs=[{**job, "status": "COMPLETED", "completed_at": "2026-12-22T10:00:25+05:30"}]), db, "Admin")
    row = db.get(JobRecordModel, "j1")
    assert (row.status, row.runtime, row.submitted_at.hour) == ("COMPLETED", 20.0, 4)
    assert ingest_jobs(JobBatch(jobs=[{**job, "backend_id": "nope"}]), db, "Admin")["saved"] == 0
