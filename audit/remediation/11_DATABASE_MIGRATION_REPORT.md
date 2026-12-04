# Migration

No schema migration. No update of the existing qubit rows. No backup was required because no database write was performed.

`health_score` and `pending_jobs_telemetry` API fields now allow null. SQLite columns were already nullable for `source_timestamp` and `pending_jobs`.
