import logging

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session
from typing import List, Optional
from app.core.database import get_db
from app.models.entities import BackendModel, CalibrationSnapshotModel, JobRecordModel
from app.schemas.schemas import JobRecordResponse
from app.api.job_meta import enrich_job_response_fields
from app.analytics.job_failure_taxonomy import (
    classify_failure,
    summarize_failures,
    taxonomy_meta,
    TAXONOMY,
)
from app.analytics.job_timing import job_timing_fields, summarize_job_timing

router = APIRouter(prefix="/jobs", tags=["Execution Monitoring"])
logger = logging.getLogger(__name__)


def _provider_map(db: Session) -> dict:
    rows = db.query(BackendModel.backend_id, BackendModel.provider_id).all()
    return {r.backend_id: r.provider_id for r in rows}


@router.get("/taxonomy")
def get_job_failure_taxonomy():
    return {"categories": taxonomy_meta()}


@router.get("/analytics/failures")
def get_job_failure_analytics(
    backend_id: Optional[str] = None,
    limit: int = Query(500, ge=1, le=2000),
    db: Session = Depends(get_db),
):
    empty = {
        "total_failed": 0,
        "by_category": [],
        "by_provider": [],
        "recent": [],
        "methodology": "Categories inferred from status + failure_reason text; vendor strings are not rewritten.",
        "degraded": True,
    }
    try:
        query = db.query(JobRecordModel)
        if backend_id:
            query = query.filter(JobRecordModel.backend_id == backend_id)
        jobs = query.order_by(JobRecordModel.submitted_at.desc()).limit(limit).all()
        prov = _provider_map(db)
        out = summarize_failures(jobs, prov)
        out.pop("degraded", None)
        return out
    except Exception:
        # ponytail: keep jobs UI usable when job_records/backends schema is incomplete in demo DBs.
        return empty


@router.get("/analytics/timing")
def get_job_timing_analytics(
    backend_id: Optional[str] = None,
    limit: int = Query(500, ge=1, le=2000),
    db: Session = Depends(get_db),
):
    try:
        query = db.query(JobRecordModel)
        if backend_id:
            query = query.filter(JobRecordModel.backend_id == backend_id)
        jobs = query.order_by(JobRecordModel.submitted_at.desc()).limit(limit).all()
        return summarize_job_timing(jobs)
    except Exception:
        logger.exception("Could not load job timing analytics")
        return {
            "sample_jobs": 0,
            "queue_wait": {"count": 0, "p50_s": None, "p90_s": None},
            "runtime": {"count": 0, "p50_s": None, "p90_s": None},
            "by_backend": [],
            "methodology": "Unavailable — job_records schema or query failed.",
            "degraded": True,
        }


@router.get("", response_model=List[JobRecordResponse])
def get_jobs(
    backend_id: Optional[str] = None,
    status: Optional[str] = None,
    limit: int = Query(50, ge=1, le=200),
    db: Session = Depends(get_db)
):
    query = db.query(JobRecordModel)
    if backend_id:
        query = query.filter(JobRecordModel.backend_id == backend_id)
    if status:
        query = query.filter(JobRecordModel.status == status)
    
    rows = query.order_by(JobRecordModel.submitted_at.desc()).limit(limit).all()
    prov = _provider_map(db)
    enriched: List[JobRecordResponse] = []
    for job in rows:
        cat = classify_failure(job.status, job.failure_reason, prov.get(job.backend_id))
        extra = enrich_job_response_fields(job.tags)
        enriched.append(
            JobRecordResponse(
                job_id=job.job_id,
                backend_id=job.backend_id,
                status=job.status,
                submitted_at=job.submitted_at,
                started_at=job.started_at,
                completed_at=job.completed_at,
                **job_timing_fields(job),
                failure_reason=job.failure_reason,
                failure_category=cat,
                failure_category_label=TAXONOMY[cat]["label"],
                calibration_identifier=job.calibration_identifier,
                tags=job.tags,
                **extra,
            )
        )
    return enriched


@router.get("/{job_id}", response_model=JobRecordResponse)
def get_job_detail(job_id: str, db: Session = Depends(get_db)):
    job = db.query(JobRecordModel).filter(JobRecordModel.job_id == job_id).first()
    if not job:
        raise HTTPException(status_code=404, detail="Job record not found")
    prov = _provider_map(db)
    cat = classify_failure(job.status, job.failure_reason, prov.get(job.backend_id))
    extra = enrich_job_response_fields(job.tags)
    return JobRecordResponse(
        job_id=job.job_id,
        backend_id=job.backend_id,
        status=job.status,
        submitted_at=job.submitted_at,
        started_at=job.started_at,
        completed_at=job.completed_at,
        **job_timing_fields(job),
        failure_reason=job.failure_reason,
        failure_category=cat,
        failure_category_label=TAXONOMY[cat]["label"],
        calibration_identifier=job.calibration_identifier,
        tags=job.tags,
        **extra,
    )

@router.get("/{job_id}/status")
def get_job_status(job_id: str, db: Session = Depends(get_db)):
    job = db.query(JobRecordModel).filter(JobRecordModel.job_id == job_id).first()
    if not job:
        raise HTTPException(status_code=404, detail="Job record not found")
    return {
        "job_id": job.job_id,
        "backend_id": job.backend_id,
        "status": job.status,
        **job_timing_fields(job),
        "failure_reason": job.failure_reason
    }


def _calibration_at(db: Session, backend_id: str, moment):
    """Newest stored calibration snapshot taken at or before `moment`, or None."""
    if moment is None:
        return None
    snap = (
        db.query(CalibrationSnapshotModel)
        .filter(CalibrationSnapshotModel.backend_id == backend_id, CalibrationSnapshotModel.timestamp <= moment)
        .order_by(CalibrationSnapshotModel.timestamp.desc())
        .first()
    )
    if not snap:
        return None
    return {
        "calibration_identifier": snap.calibration_identifier,
        "calibration_timestamp": snap.calibration_timestamp,
        "snapshot_taken_at": snap.timestamp,
        "age_hours_at_moment": round((moment - snap.calibration_timestamp).total_seconds() / 3600, 2),
        "freshness_status": snap.freshness_status,
        "metrics_summary": snap.metrics_summary,
    }


@router.get("/{job_id}/calibration-context")
def get_job_calibration_context(job_id: str, db: Session = Depends(get_db)):
    """Which calibration the device was running when the job was submitted and when it started.

    Built only from snapshots this platform stored. When none exists for that time the side is
    null and `note` says so; the platform never infers a calibration it did not record.
    """
    job = db.query(JobRecordModel).filter(JobRecordModel.job_id == job_id).first()
    if not job:
        raise HTTPException(status_code=404, detail="Job record not found")
    at_submit = _calibration_at(db, job.backend_id, job.submitted_at)
    at_run = _calibration_at(db, job.backend_id, job.started_at)
    changed = bool(
        at_submit and at_run
        and at_submit["calibration_identifier"] != at_run["calibration_identifier"]
    )
    note = None
    if not at_submit and not at_run:
        note = "No calibration snapshot was stored before this job ran, so the calibration in force is unknown."
    elif changed:
        note = "The device was recalibrated between submission and execution."
    return {
        "job_id": job.job_id,
        "backend_id": job.backend_id,
        "reported_calibration_identifier": job.calibration_identifier,
        "at_submission": at_submit,
        "at_execution": at_run,
        "recalibrated_while_queued": changed,
        "note": note,
    }
