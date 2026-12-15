# Tests

Command:

```
python3 -m pytest tests/test_scientific_contracts.py tests/test_gate_duration_ns.py tests/test_health_vector.py tests/test_physics_sanity.py tests/test_metric_bounds.py tests/test_bengaluru_rigetti_spec.py tests/test_rigetti_qcs_isa.py tests/test_metrics_registry.py tests/test_adapter_honesty.py tests/test_backend_queue_null_api.py tests/test_anomaly_detector.py tests/test_drift_analyzer.py tests/test_backend_comparison.py tests/test_rule_defaults.py -q --tb=short
```

Result: 80 passed, 3 warnings, about 5.4 s. Warnings are existing Pydantic class Config and Starlette httpx deprecations.

Not run in that first pass: the rest of `tests/`, frontend lint, production build, browser.

## 2026-12-04 continuation

```
python3 -m pytest tests/test_scientific_contracts.py tests/test_alert_engine_modality.py tests/test_gate_duration_ns.py tests/test_metrics_registry.py tests/test_adapter_honesty.py -q --tb=line -p no:cacheprovider
```

40 passed.

```
python3 -m pytest tests/test_openapi_contract.py tests/test_rbac_exports.py -q --tb=line -p no:cacheprovider
```

6 passed. These two files had failed with `no such table: backends` because a module-level TestClient does not enter the app lifespan. `tests/conftest.py` now applies the schema before collection.

```
python3 -m pytest tests/test_adapter_contract.py tests/test_backend_catalog.py tests/test_bengaluru_rigetti_spec.py tests/test_governance_s9.py tests/test_governance_s10.py -q --tb=line -p no:cacheprovider
```

49 passed in 153 s. The earlier 30 s file timeouts were slow startup, not failures.

```
npx vitest run src/lib/queueWaitDisplay.test.js
```

4 passed. Unknown queue depth sorts after every reported depth.

## 2026-12-04 full gate

```
python3 -m pytest tests -q --tb=line
```

447 passed, 86 warnings, ~620 s.

```
cd frontend && npx vitest run
```

79 passed (26 files).

`tests/test_public_registration.py::test_register_endpoint_403_when_disabled` — passes after removing invalid `TestClient(lifespan="off")`; production + `ALLOW_PUBLIC_REGISTRATION=false` returns HTTP 403 on legacy `/register`.

Browser UAT and production frontend build were not run in this pass.
