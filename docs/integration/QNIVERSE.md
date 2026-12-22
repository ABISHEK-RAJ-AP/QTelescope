# Qniverse integration

Qniverse is C-DAC Bangalore's platform for writing and running quantum programs on simulators and
hardware. Public search results describe a Python SDK (QSDK) with token-authenticated job submission,
tracking, results and `job_details()`. The site itself was not reachable from the test machine, so
field names and whether anyone can list *all* users' jobs are **unconfirmed**.

## Division of work

Qniverse runs the programs. Q-TeleScope watches the machines. Sharing data both ways:

| Direction | Data | State |
| --- | --- | --- |
| Qniverse to Q-TeleScope | Job id, backend, status, times, user, project, shots, depth, failure reason | Intake built: `POST /api/v1/jobs/ingest` |
| Q-TeleScope to Qniverse | Backend up/down, health state, calibration age, queue, suggested qubit layout | Read APIs exist; agree which to call |

Push from Qniverse is better than polling with the SDK: an SDK token is likely to see only its
owner's jobs.

## Sending jobs

```
POST /api/v1/jobs/ingest          (operator sign-in, or header X-Ingest-Token)
{"jobs":[{"job_id":"qn-1","backend_id":"<id>","status":"COMPLETED",
  "submitted_at":"2026-12-22T10:00:00+05:30","started_at":"...","completed_at":"...",
  "source":"qniverse","user":"...","project":"...","shots":1024,"circuit_depth":12}]}
```

Sending the same `job_id` again updates it. Up to 500 per call. A Slurm epilogue script can use the
same call.

## Needed before production

1. Set `JOB_INGEST_TOKEN` (24 characters or more) on the server. A script sends it as
   `X-Ingest-Token`. It opens this one call only.
2. The mapping from Qniverse backend names to `backend_id`.
3. Agreement on who may see user and project names.
4. One real `job_details()` sample to confirm field names.
