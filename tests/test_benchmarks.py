from datetime import datetime, timedelta

import pytest
from fastapi import HTTPException
from pydantic import ValidationError

from app.api import benchmarks as bm


def test_median_uses_only_the_newest_reading_of_each_qubit():
    t = datetime(2026, 1, 1)
    got = bm._latest_median([(t, 0, 0.9), (t + timedelta(1), 0, 0.1), (t, 1, 0.3)])
    assert got["median"] == pytest.approx(0.2) and got["count"] == 2


def test_no_samples_is_none_not_zero():
    assert bm._latest_median([]) == {"median": None, "count": 0, "measured_at": None}


@pytest.mark.parametrize("value", [float("nan"), float("inf")])
def test_non_finite_results_are_refused(value):
    with pytest.raises(ValidationError):
        bm.Result(kind="benchmark", backend_id="b", name="QV", value=value, measured_at=datetime.now())


def test_metric_name_is_checked():
    with pytest.raises(HTTPException):
        bm.history(backend_id="b", metric="drop table", days=7, db=None, role="PlatformAdmin")
