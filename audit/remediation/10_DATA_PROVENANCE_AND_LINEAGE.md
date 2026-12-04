# Provenance

New normalized qubit and gate rows keep `source_timestamp` null when the provider omits it. `timestamp` remains the ingest time.

IBM per-property dates are copied onto `source_timestamp` and `modality_metrics.property_dates` when present.

The dashboard live-fleet percentage uses `data_lineage` and skips `simulated`, including hardware backends whose telemetry source is simulated.

Existing database rows were not updated. Their collapsed timestamps are still historical facts, not repaired measurements.
