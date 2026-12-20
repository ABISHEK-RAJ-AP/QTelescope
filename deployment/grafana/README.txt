Q-TeleScope fleet dashboard for Grafana.

1. Add a Prometheus data source that scrapes the API's /metrics endpoint
   (set METRICS_TOKEN on the API and send it as a bearer token; /metrics is hidden in production without one).
2. Grafana > Dashboards > Import > upload qtelescope-fleet.json and pick the Prometheus data source.

Metrics used: qtelescope_backend_online, _pending_jobs, _qubits, _telemetry_age_seconds,
_calibration_age_hours, _drain_recommended. Missing values mean the provider did not report them.
