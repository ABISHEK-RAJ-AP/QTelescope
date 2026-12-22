# Connecting an on-premises Rigetti system (Cepheus-1-108Q)

## Server settings

```
ENABLE_MOCK_DATA=false
RIGETTI_QCS_API_BASE=https://<site-endpoint>/v1
RIGETTI_API_KEY=<token, if the endpoint needs one>
AIRGAP_MODE=true        # only for sites with no outbound access
```

Restart the API, then run **Backend registry → Add backend → Quantum hardware → Rigetti → Run check**.

## What the endpoint must serve

```
GET {base}/quantumProcessors
GET {base}/quantumProcessors/{id}/instructionSetArchitecture
```

This is the shape of Rigetti's public cloud catalog. Whether a site-hosted system serves the same
paths, and how it authenticates, is **not verified**. Ask for:

1. Base URL and authentication method.
2. One sample instruction-set-architecture response.
3. Where queue, job and reservation data come from.
4. Which cryostat and control-electronics readings can be exported, and in what format.

## What works today

- Qubit count, couplers, T1, T2, readout fidelity, 1Q and CZ fidelity from the ISA feed
  (tested with a synthetic 108-qubit feed, not with a real system).
- Facility and cryostat readings through REST ingest, file import or the inbox folder.

## What does not

- Queue depth, job history and reservations: the ISA feed does not carry them. The app shows them
  as not provided.
- Job submission and calibration control: the connection is read-only.
