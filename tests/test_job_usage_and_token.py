"""Usage totals, the ingest-only service token, and the largest healthy group."""
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from starlette.requests import Request

from app.api.jobs import JobBatch, get_job_usage, ingest_jobs
from app.core.api_auth import _is_ingest_service
from app.models.entities import Base, BackendModel
from app.services.placement_advisor import _largest_group


def test_usage_groups_by_user_and_project():
    engine = create_engine("sqlite://")
    Base.metadata.create_all(engine)
    db = sessionmaker(bind=engine)()
    db.add(BackendModel(backend_id="q", provider_id="p", backend_name="Q", backend_type="hardware", qubit_count=2, operational_status="ONLINE"))
    db.commit()
    import datetime
    start = datetime.datetime.utcnow().replace(microsecond=0)
    job = {"backend_id": "q", "status": "COMPLETED", "submitted_at": start, "started_at": start,
           "completed_at": start + datetime.timedelta(seconds=30), "user": "a", "project": "x", "shots": 10}
    ingest_jobs(JobBatch(jobs=[{**job, "job_id": "1"}, {**job, "job_id": "2"}]), db, "Admin")
    (row,) = get_job_usage(30, db, "Admin")["rows"]
    assert (row["user"], row["jobs"], row["runtime_s"], row["shots"]) == ("a", 2, 60.0, 20)


def test_token_only_opens_the_ingest_post(monkeypatch):
    token = "t" * 32
    monkeypatch.setenv("JOB_INGEST_TOKEN", token)

    def req(method, path, given):
        return Request({"type": "http", "method": method, "path": path, "query_string": b"",
                        "headers": [(b"x-ingest-token", given.encode())]})

    assert _is_ingest_service(req("POST", "/api/v1/jobs/ingest", token))
    assert not _is_ingest_service(req("POST", "/api/v1/jobs/ingest", "wrong"))
    assert not _is_ingest_service(req("GET", "/api/v1/jobs", token))
    monkeypatch.setenv("JOB_INGEST_TOKEN", "short")
    assert not _is_ingest_service(req("POST", "/api/v1/jobs/ingest", "short"))


def test_largest_group_ignores_links_through_unhealthy_qubits():
    chain = [{"source_qubit": i, "target_qubit": i + 1} for i in range(5)]
    assert _largest_group([0, 1, 3, 4, 5], chain) == 3
    assert _largest_group([0, 1], []) is None
