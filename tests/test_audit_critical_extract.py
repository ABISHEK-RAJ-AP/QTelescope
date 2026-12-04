"""Audit extractor sanity — C-01..C-20 from audit.md."""
from __future__ import annotations

import csv
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def test_extract_critical_findings_produces_20_rows(tmp_path):
    out = tmp_path / "critical.csv"
    subprocess.run(
        [sys.executable, str(ROOT / "tools/extract_audit_critical_findings.py"), "--out", str(out)],
        check=True,
        cwd=ROOT,
    )
    with out.open(encoding="utf-8") as f:
        rows = list(csv.DictReader(f))
    assert len(rows) == 20
    ids = {r["finding_id"] for r in rows}
    assert ids == {f"C-{i:02d}" for i in range(1, 21)}
    fixed = sum(1 for r in rows if r["status"] == "CONFIRMED_FIXED")
    assert fixed >= 16


def test_extract_table_findings_produces_hml_rows(tmp_path):
    out = tmp_path / "hml.csv"
    subprocess.run(
        [sys.executable, str(ROOT / "tools/extract_audit_table_findings.py"), "--out", str(out)],
        check=True,
        cwd=ROOT,
    )
    with out.open(encoding="utf-8") as f:
        rows = list(csv.DictReader(f))
    assert len(rows) >= 200
    sevs = {r["severity"] for r in rows}
    assert sevs >= {"High", "Medium", "Low"}


def test_frontend_dist_optional_gate():
    dist = ROOT / "frontend/dist/index.html"
    if not dist.is_file():
        import pytest

        pytest.skip("frontend/dist not built — required for VM nginx only")
    assert dist.stat().st_size > 200