# Provider contracts touched

IBM properties: each named item may carry `value`, `unit`, and `date`. Missing `last_update_date` is null. Missing queue is null. `get_jobs` on the live path returns an empty list because the listing is not implemented.

Rigetti: public ISA. Queue and jobs are not in that document. Status text says the catalog is reachable and job acceptance is not published.

IonQ: `GET /backends` only. Status adds `queue_reported: false` and `jobs_listing: unsupported`. Characterization is not called.

C-DAC: live properties stay empty when the controller is not connected. No new path was added.

Stub catalog entries were not given URLs.
