"""Normalize job tags into forensics fields (no migration — uses JSON tags)."""
from __future__ import annotations

from typing import Any, Dict, List, Optional, Union


def execution_meta_from_tags(tags: Any) -> Dict[str, Any]:
    if isinstance(tags, dict):
        return dict(tags)
    if isinstance(tags, list):
        return {"labels": tags}
    return {}


def enrich_job_response_fields(tags: Any) -> Dict[str, Any]:
    meta = execution_meta_from_tags(tags)
    layout = meta.get("initial_layout")
    if layout is not None and not isinstance(layout, list):
        layout = None
    return {
        "shots": meta.get("shots"),
        "circuit_depth": meta.get("circuit_depth") or meta.get("depth"),
        "n_two_qubit_gates": meta.get("n_two_qubit_gates") or meta.get("two_qubit_gates"),
        "initial_layout": layout,
        "job_labels": meta.get("labels") if isinstance(meta.get("labels"), list) else (
            tags if isinstance(tags, list) else None
        ),
    }