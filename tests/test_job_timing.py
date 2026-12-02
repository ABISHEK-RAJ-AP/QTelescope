from datetime import datetime, timezone

from app.analytics.job_timing import summarize_job_timing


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