"""Anomaly status reflects the latest reading, not early samples with no history behind them."""
from app.analytics.anomaly_detector import analyze_metric_series


def _series(values):
    return [{"timestamp": i, "t1": v} for i, v in enumerate(values)]


def test_steady_noise_is_normal():
    values = [100, 101, 99, 102, 98, 101, 99, 100, 102, 98, 101, 99]
    assert analyze_metric_series(_series(values))["status"] == "NORMAL"


def test_sudden_drop_is_flagged():
    values = [100, 101, 99, 102, 98, 101, 99, 100, 102, 98, 101, 40]
    assert analyze_metric_series(_series(values))["status"] == "ANOMALY"
