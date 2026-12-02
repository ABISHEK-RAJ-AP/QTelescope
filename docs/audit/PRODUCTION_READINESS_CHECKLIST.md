# Production readiness checklist

**Extends** [PRODUCTION_ACCEPTANCE_CHECKLIST.md](PRODUCTION_ACCEPTANCE_CHECKLIST.md) with master prompt §17 gates.  
**Verdict context:** [PRODUCTION_READINESS_EXECUTIVE_ASSESSMENT.md](PRODUCTION_READINESS_EXECUTIVE_ASSESSMENT.md) — currently **operational pilot / internal beta**, not production-ready.

Mark each item **PASS** only with evidence in [SCREENSHOT_AND_TEST_EVIDENCE_INDEX.md](SCREENSHOT_AND_TEST_EVIDENCE_INDEX.md); else **NOT VERIFIED** or **FAIL**.

---

## Release gates

| # | Criterion | Status | Evidence |
| --- | --- | --- | --- |
| G-01 | Every route reviewed (source or BV) | PARTIAL | ROUTE_BY_ROUTE_* |
| G-02 | Critical routes browser-verified | PARTIAL | 21% screenshot coverage |
| G-03 | Important workflows E2E or manual script | PARTIAL | WF-A partial |
| G-04 | Visible controls behaviour verified | NOT VERIFIED | — |
| G-05 | No open critical/high PRD without waiver | FAIL | PRD-001–008 open |
| G-06 | No misleading/fabricated metrics | PARTIAL | PRD-001 partial |
| G-07 | No known auth bypass | PARTIAL | `tests/test_rbac_exports.py`, `tests/test_rbac.py`; prod needs `ENFORCE_RBAC=true` |
| G-08 | Operational values have state + provenance | PARTIAL | PRD-002 open |
| G-09 | Loading/empty/stale/error on critical pages | PARTIAL | E-001, E-008 |
| G-10 | Deep links and nav preserve context | PARTIAL | `?alert=` OK |
| G-11 | Responsive verified (listed widths) | NOT VERIFIED | — |
| G-12 | Accessibility checks performed | NOT VERIFIED | RESPONSIVE_AND_ACCESSIBILITY_AUDIT |
| G-13 | No critical console errors on critical paths | PARTIAL | Pass 2 notes |
| G-14 | Frontend/backend contracts aligned | PARTIAL | API audit |
| G-15 | Design system consistently applied | PARTIAL | DS audit |
| G-16 | No placeholder / dev-only UI on operator paths | FAIL | Overview copy, empty charts |
| G-17 | Exports: scope, permissions, provenance | PARTIAL | `tests/test_rbac_exports.py` (Viewer 403 export/bundle); provenance copy deferred |
| G-18 | Evidence supports maturity score | PARTIAL | Scorecard ~2.35 |

---

## Sign-off roles (target)

| Role | Concern | Sign when |
| --- | --- | --- |
| Product / UX | IA, workflows, copy | G-01–04, G-10, G-16 PASS |
| SRE / Platform | Data freshness, collectors | G-06, G-08, G-13 PASS |
| Security | RBAC, exports | G-07, G-17 PASS |
| Accessibility | WCAG 2.2 AA | G-11–12 PASS |
| Engineering lead | Build, tests, contracts | G-14, acceptance checklist |

---

## Deployment security (P0)

| Setting | Production expectation | Verify |
| --- | --- | --- |
| `ENFORCE_RBAC=true` | Deny-by-default on protected routes; exports need `reports:export` | `tests/test_rbac_exports.py`, `tests/test_rbac.py` |
| `REQUIRE_API_AUTH=true` | No anonymous mutating API calls | `docs/security/DEMO_SECURITY_CONFIGURATION.md` |
| `ENABLE_MOCK_DATA=false` | No mock catalog when `QRE_PROFILE` / `ENVIRONMENT` is production | `tests/test_env_profile_mock.py` |
| `QRE_PROFILE=production` | Startup validation + mock defaults | `.env.production.example` |

VAPT / internet-facing hosts: see `CONDOM-REPORT.md` and `app/main.py` startup warnings when RBAC or mock flags are off in production profile.

---

## Permanent hygiene

On every feature PR:

1. Scan [BAD_PRACTICE_BLACKLIST_AUDIT.md](BAD_PRACTICE_BLACKLIST_AUDIT.md) categories touched.  
2. Update verification register if claiming fix.  
3. Attach screenshot or test ID.
