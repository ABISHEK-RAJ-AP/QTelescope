---
title: "Q-TeleScope VIP & Official Demo Script"
subtitle: "What it is, who it is for, and how to demonstrate it"
author: "Q-TeleScope Team"
date: "November 2026"
lang: en-IN
---

# Part 1 — What Q-TeleScope is (read this before any demo)

Use this section when someone asks *“What is this application?”* before you touch the laptop. You can read it aloud in about **three to five minutes**, or hand guests a printout of pages 1–3.

## What it is

**Q-TeleScope** is short for a longer name you can use once with officials:

**Quantum Runtime Telemetry, Monitoring, and Resource Management Platform.**

In practice it is a **web-based operations console**: one secure website where authorised staff watch a **fleet of quantum backends** (cloud QPUs, lab machines, simulators, on-prem controllers) the way an IT team watches servers and networks.

It is **not** a circuit editor, not a chemistry package, and not a replacement for IBM Quantum, IonQ, or your lab’s control stack. It sits **beside** those systems and answers operational questions.

## What problem it solves

Today, quantum capacity is scattered:

- Vendor A has one portal for queues and calibration.
- Vendor B has another API and another notion of “backend status”.
- Your national lab may run **on-prem** hardware with file or MQTT feeds.
- Simulators and hybrid demo rigs add more names to the list.

An operator’s morning sounds like: *Which machines are healthy? Did calibration age overnight? Is the queue backed up? Did we already get an alert? Can I prove what we knew last Tuesday?*

Q-TeleScope pulls those signals into **one authenticated workspace** so the team can **see the fleet**, **triage alerts**, **inspect qubits and calibration**, and **export evidence** without opening five different sites.

## Who it is for

| Who | Typical role | What they get from Q-TeleScope |
| --- | --- | --- |
| **Quantum operations engineer** | Runs the day shift on real hardware | Fleet overview, backend workspace, queues, alerts, drift |
| **Incident / shift lead** | Owns outages and escalations | Alerts, incidents, operations centre, timeline |
| **Platform / lab administrator** | Connects providers and collectors | Admin: integrations, collectors, alert rules, users |
| **Research analyst** | Needs read-only truth for papers or benchmarks | Telemetry, trends, exports (when role allows) |
| **Auditor or compliance officer** | Needs traceability, not physics | Reports, audit-oriented roles, ingestion quality |
| **Lab director / VIP guest** | Wants the story, not every menu | Part 1 of this document + a 30-minute “Arc A” demo |
| **Integration engineer** | Onboards a new provider or on-prem path | Adapters, collectors, metrics coverage, platform health |

Roles are enforced: viewers cannot acknowledge alerts; admins configure credentials on the **server**, never in the browser.

## What it does (in plain tasks)

1. **Registers backends** — name, provider, modality, qubit count, reachability, data lineage (live vs demo catalog).
2. **Collects telemetry** — T1/T2, readout error, calibration snapshots, queue depth, jobs, topology/coupling where available.
3. **Scores health** — per-qubit **green / yellow / red / unknown** from **explainable rules** (thresholds and factors you can open in the UI).
4. **Raises alerts** — stale calibration, metric drops, queue pressure, offline backends, and similar rule-based detections.
5. **Groups incidents** — related alerts under one operational record for ack / resolve workflows.
6. **Shows execution context** — pending jobs and wait estimates per backend (observation, not vendor job submission).
7. **Supports investigation** — drift, trends, topology map, anomaly flags, temporal replay, backend comparison.
8. **Exports evidence** — CSV / report flows for audits and post-incident review.
9. **Reports platform plumbing** — collector runs, ingestion quality, adapter duration (separate from qubit physics).

## What it deliberately does not do

Say these clearly so expectations stay correct:

- **Does not** replace provider job portals for submitting circuits in normal production use.
- **Does not** use black-box ML for routing in Phase 1; health and alerts are **rule-based and inspectable**.
- **Does not** fill empty charts with fake zeros — **missing data stays missing** and is labelled.
- **Does not** mix up “collector broken” with “QPU broken” — **Platform health** is the plumbing page; **Resource health** is the qubit page.

## How data flows (one diagram in words)

```
Quantum providers & lab feeds
        ↓
   Adapters (IBM, Rigetti, IonQ, on-prem, demo catalog, …)
        ↓
   Collectors on a schedule
        ↓
   One normalised database
        ↓
   Health, drift, alerts, incidents
        ↓
   This console (what you show on screen)
```

Guests only need the last line: **“Adapters normalise; collectors refresh; the console displays with source and age.”**

## What makes it different (talking points — stay honest)

Use these as **differentiators**, not marketing superlatives:

1. **One fleet, many vendors and modalities** — superconducting, trapped-ion, simulators, and on-prem entries in the same tables and health model (compare within modality when you explain metrics).
2. **Operations-first UI** — built for **triage → investigate → act**, with dense tables, KPIs, and related links, not a glossy research demo site.
3. **Explainable health** — click a qubit or alert and see **which rule fired**; useful for national labs and auditors who distrust opaque scores.
4. **Provenance on charts** — live vs cached vs demo catalog; timestamps; info tooltips instead of mystery numbers under grids.
5. **Unified ops record** — alerts, incidents, timeline, and exports in one product instead of spreadsheets plus three vendor dashboards.
6. **Sovereign / lab-friendly deployment** — API and collectors on **your** infrastructure; credentials server-side; RBAC; air-gapped paths documented for lab and C-DAC-style integrations (on-prem adapter, file ingest).
7. **Honest demo mode** — mock catalog is **labelled**, so briefings do not pretend live cloud data when keys are absent.

Avoid claiming “world’s first” or “only” unless your organisation has independently verified that for the room.

## Typical use cases (stories officials recognise)

| Situation | What the team does in Q-TeleScope |
| --- | --- |
| **Morning fleet check** | Open overview → scan alerts and stale calibration → open worst backend |
| **Calibration worry** | Calibration status → backend calibration tab → drift → acknowledge alert |
| **Queue backlog** | Queue monitoring → compare backends → health routing advisory |
| **Post-incident review** | Timeline → incident detail → export report |
| **New provider onboarding** | Admin integrations → run collectors → metrics coverage matrix |
| **VIP / MeitY demo** | Labelled demo catalog + Arc A walkthrough; narrate live vs mock |

## How it relates to other products in the same programme

- **Q-TeleScope (this app)** = **monitoring, alerting, telemetry, operations evidence**.
- **QRP / Govern** (`apps/govern/`) = **separate** governance-oriented UI in the monorepo — do not describe it as the same screen unless you plan to demo it.
- **Vendor portals** = still where users **submit** many cloud jobs; TeleScope **observes** outcomes and queue state where collectors are configured.

## One sentence, three lengths

**Short (elevator):**  
“Q-TeleScope is mission control for a mixed quantum fleet—health, queues, calibration, and alerts in one place.”

**Medium (VIP intro):**  
“It is an operations console for labs and cloud quantum capacity: one login, every registered backend, explainable health, and audit-friendly exports—without replacing your existing job tools.”

**Long (technical visitor):**  
“It normalises telemetry from multiple adapters into one store, runs rule-based health and alerting, and gives operators a single RBAC-scoped UI for triage, investigation, topology, drift, and evidence—while clearly separating missing data from measured values and demo catalog from live ingest.”

---

# Part 2 — How to use this document

You are about to **demonstrate** the console to visitors who may never have opened a quantum ops page before. Some will be ministers, lab directors, or procurement officers. Others will be physicists who will look for holes in your story.

**Part 1** (above) answers *what / who / why*. **Part 2 onward** gives **words you can say at the keyboard**, **clicks in order**, and **honest limits**.

Suggested flow for a formal visit:

1. Speak **Part 1** (or summarise it in your own words) — **3–5 min**.
2. Run **Arc A** demo — **~45 min**.
3. Use the **appendix** if someone points at a sidebar item you skipped.

---

# Part 3 — Before anyone walks in

## Technical checklist (15 minutes earlier)

1. On the demo machine: double-click **Q-TeleScope Demo** on the desktop (after `bash scripts/install-qtelescope-demo-launcher.sh` once), or run `bash scripts/start-qtelescope-demo.sh` from the repo root. On Windows, double-click `scripts/Start-QTeleScope.cmd`. Wait until the browser opens at `http://127.0.0.1:5173/` (login **admin** / **quantum2026**).
2. Open the console URL (often `http://<host>:5173` behind nginx, or whatever your VM uses). Confirm login works.
3. Log in as a role that matches the story (usually **Operator** or **Admin** for a full tour).
4. Glance at **Platform health** (`/app/platform/health`). Collectors should show recent runs. If everything is stale, run a refresh from **Admin → Collectors** before the audience arrives.
5. Pick **one backend** you will use as the “hero” (e.g. a named IBM or PARAM simulator entry with qubit map and queue data). Open it once so the browser cache is warm.
6. Optional: append `?startTour=1` once to see the built-in product tour, then turn it off for the real demo. Do not rely on the tour for VIPs; your narrative is better.

## What to say about demo vs live data

Say this early, in plain language:

> “This console can attach to real provider APIs when credentials are configured on the server. Today’s room is running on the **lab catalog** so we can show the full workflow without live cloud keys. You will see tags like **Demo catalog** or **Simulated** on some rows. Empty cells mean **we have no sample**, not that the hardware reads zero.”

If `ENABLE_MOCK_DATA` is off and collectors are live, flip the line:

> “What you see is coming from scheduled collectors talking to configured adapters. If a chart is empty, we say so instead of guessing.”

Never imply live hardware if the UI shows demo lineage.

## Room setup

- Project at **1920×1080** or larger; zoom browser to 100–110% for older eyes.
- Hide unrelated browser tabs. Dark theme is fine if the room projector has good contrast.
- Keep a **notepad backup**: fleet overview URL, one backend id, one open alert id, in case you need to jump via the command palette (**Ctrl+K** / **Cmd+K**).

---

# Part 4 — The story you are telling (pick one arc)

## Arc A — “Morning shift handover” (best for mixed VIP audience, ~45 minutes)

An operator starts the day: fleet picture → one sick backend → alert → evidence export. Guests feel the **use case** without every menu item.

## Arc B — “Auditor evidence trail” (~35 minutes)

Overview → alerts/incidents → reports export → platform health ingestion table → RBAC mention in admin. Light on physics, heavy on **traceability**.

## Arc C — “Research / lab deep dive” (~60–75 minutes)

Adds drift, topology, anomaly monitor, backend comparison, calibration timeline. For scientists and technical directors.

The sections below follow **Arc A** first, then list **every page** in the appendix.

---

# Part 5 — Arc A — Step-by-step script

## 0. Login and first impression (2 minutes)

**Screen:** Login page, then land on **Fleet overview** (`/app/overview`).

**Say:**

> “Operators sign in once. Roles control who can acknowledge alerts, change rules, or only read. After login we land on the fleet overview because the first question is always: *is anything on fire?*”

**Do:** Log in. Point to the sidebar: Home, Backends, Telemetry, Execution, Resources, Alerts, Reports, Platform, Configure.

**Do not:** Spend time on account settings unless someone asks about MFA.

---

## 1. Fleet overview (5 minutes)

**Route:** `/app/overview`

**Say:**

> “This is the control room wall. KPIs summarize alert pressure, queue depth, calibration age, and health distributions across every backend we track. The bento charts are configurable, but the idea is simple: **exceptions float up**.”

**Do:**

- Name one KPI (e.g. active alerts or pending jobs) and tie it to a real ops task.
- Click a backend card or chart drill-down if available; otherwise open **Backend inventory** next.
- If you see **Demo catalog** or lineage tags, repeat the honesty line once.

**If asked “Is this AI?”**

> “Phase 1 is **rule-based** health and alerts. Every red or yellow state links back to thresholds and factors we can show in the UI, not a black-box score.”

---

## 2. Backend inventory (4 minutes)

**Route:** `/app/backends/inventory`

**Say:**

> “Every QPU, simulator, or on-prem controller we register lives here. Provider, modality, qubit count, reachability, and routing advisory in one table. Search is for the shift lead who only cares about *their* machine.”

**Do:**

- Filter or search once.
- Open the **preview drawer** on a row if you use grid mode, or click through to the backend workspace.
- Hover a name to show registry id if officials ask how you map to vendor names.

---

## 3. Backend workspace — the five tabs (10 minutes)

**Route:** `/app/backends/details/{id}` (tabs: Overview, Qubits, Calibration, Connectivity, Execution)

Treat one backend as the **hero** for the whole demo.

### Overview tab

**Say:**

> “Per-backend snapshot: operational status, advisory routing, active alerts, recent events, and specs. This is where an on-call engineer starts before opening five vendor portals.”

**Do:** Open an alert link or **Resource health** related link if an alert is visible.

### Qubits tab

**Say:**

> “Qubit map colours are **router health**, not raw T1 on every cell. The table sorts by T1, readout error, and reasons when scoring is available. Open the info icon on the map if someone asks what unknown means.”

**Do:** Click one qubit cell → Resource health if you want a flourish (optional).

### Calibration tab

**Say:**

> “Freshness and age from the last stored calibration snapshot. Gate error histograms summarize the health vector; they are not a full per-gate spreadsheet from the vendor. Info icons on the charts explain that.”

**Do:** Show freshness badge (Fresh / Aging / Stale).

### Connectivity tab

**Say:**

> “Coupling map for superconducting-style layouts. All-to-all machines explain logical connectivity without drawing thousands of edges.”

**Do:** Click **Open topology map** if time allows.

### Execution tab

**Say:**

> “Queue depth, estimated wait, and recent jobs for this backend only. Execution awareness without replacing the provider’s own job portal.”

**Do:** Scroll job table; mention status counts in the KPI strip.

---

## 4. Telemetry — live, calibration, drift (8 minutes)

**Routes:** `/app/telemetry/live`, `/app/telemetry/calibration`, `/app/telemetry/drift`

**Say (live):**

> “Live telemetry streams or polls recent samples depending on adapter. Every series should show **source and age**. Missing data stays empty.”

**Say (calibration status):**

> “Fleet-wide view of who is fresh and who is drifting stale. Scheduling teams use this before assigning long circuits.”

**Say (drift):**

> “Statistical drift on T1, T2, readout. We are looking for **movement over time**, not one bad point.”

**Do:** Pick one backend in scope bar if your shell has global backend scope. Open **Historical trends** or **Metrics explorer** only if the audience is technical; otherwise skip.

---

## 5. Resource health and topology (6 minutes)

**Routes:** `/app/resources/health`, `/app/telemetry/topology`

**Say (health):**

> “Rule-based **health vector** per qubit: green, yellow, red, unknown. Click a cell for rule evidence. This is **advisory routing**, not the vendor marking a qubit offline.”

**Do:** Toggle colour mode once. Open the **Health scoring** info icon for thresholds.

**Say (topology):**

> “Graph view of coupling and qubit health overlay. Useful when explaining *which neighbours* share a bad calibration day.”

**Do:** Select backend, zoom/pan briefly, open qubit drawer.

---

## 6. Execution fleet view (4 minutes)

**Routes:** `/app/execution/queues`, `/app/execution/jobs`

**Say:**

> “Queues answer *how long will my job wait*. Jobs answer *what actually ran and failed*. Together they explain operator pain on shared cloud QPUs.”

**Do:** Show pending jobs chart or table; open one failed job row if present.

---

## 7. Alerts, incidents, operator console (8 minutes)

**Routes:** `/app/alerts`, `/app/operate`, `/app/investigate/timeline`

**Say (alerts):**

> “Active detections grouped for triage. Acknowledge and resolve by role. Incidents bundle related alerts so you do not chase twelve copies of the same root cause.”

**Do:**

- Open one **alert detail** (`/app/alerts/detail/...`) — show message, severity, backend link.
- Switch to **Incidents** if a grouped record exists; open incident detail.
- Visit **Operations centre** (`/app/operate`) for the merged work queue narrative.

**Say (timeline):**

> “Time-ordered operational events: alerts, calibrations, collector outcomes. This is the story you tell leadership after an outage.”

---

## 8. Reports and platform health (5 minutes)

**Routes:** `/app/reports`, `/app/platform/health`

**Say (reports):**

> “Exports for audit: CSV and printable summaries. Evidence packages are for *what we knew at the time*, not polished marketing.”

**Do:** Start an export flow without finishing if bandwidth is low; show the manifest concept.

**Say (platform health):**

> “This is **collector and ingestion** health, not qubit physics. Adapters, durations, last run outcomes. If this page is red, the fleet pages may be empty even when hardware is fine.”

---

## 9. Configure (optional, 3 minutes, Admin only)

**Route:** `/app/admin` (Integrations, Collectors, Alert rules, Users)

**Say:**

> “Credentials stay on the server. Collectors run on a schedule. Alert rules are transparent thresholds. RBAC maps job titles to permissions.”

**Do not:** Display secret fields. Show that secrets are never echoed back.

---

## 10. Close (2 minutes)

**Say:**

> “Q-TeleScope is the **observability layer** for a heterogeneous quantum fleet: India labs, cloud providers, and simulators in one RBAC-scoped console. Next steps for you might be connecting your adapter, defining alert rules for your SLAs, or an auditor read-only role. Happy to go deeper on any page we skipped.”

**Invite questions** on data residency, air-gapped deploy, C-DAC on-prem paths, or QRP Govern if someone confuses products.

---

# Part 6 — Appendix — Every console page (what it is, what to say)

Use this when a guest points at the sidebar or asks “what does that button do?”

| Page | Route | What it is | One line for VIPs |
|------|-------|------------|-------------------|
| Fleet overview | `/app/overview` | Fleet KPIs and charts | “Morning dashboard.” |
| Onboarding | `/app/onboarding` | First-run wizard | “Setup story for new admins.” |
| Backend inventory | `/app/backends/inventory` | Registry of all backends | “Phone book of QPUs.” |
| Backend workspace | `/app/backends/details/{id}` | Per-backend ops tabs | “Single machine control packet.” |
| Live telemetry | `/app/telemetry/live` | Recent / streaming metrics | “Pulse of the fleet.” |
| Calibration status | `/app/telemetry/calibration` | Freshness by backend | “Who needs cal before jobs.” |
| Calibration timeline | `/app/telemetry/cal-timeline` | Cal events over time | “When calibrations happened.” |
| Drift analysis | `/app/telemetry/drift` | Trend and change detection | “Is T1 sliding?” |
| Historical trends | `/app/telemetry/trends` | Longer time series | “Weeks and months view.” |
| Metrics explorer | `/app/telemetry/explorer` | Pick metric + backend | “Ad hoc plotting.” |
| Metrics coverage | `/app/telemetry/metrics` | Which metrics exist per backend | “Do we actually have T2?” |
| Topology explorer | `/app/telemetry/topology` | Coupling graph | “Chip map for humans.” |
| Backend comparison | `/app/telemetry/compare` | Side-by-side vendors | “Which backend for this circuit family?” |
| Anomaly monitor | `/app/telemetry/anomalies` | Flagged qubit metrics | “Statistical outliers.” |
| Temporal replay | `/app/telemetry/replay` | Scrub historical state | “What did we know at 14:00?” |
| Job monitoring | `/app/execution/jobs` | Job history | “Success and failure log.” |
| Queue monitoring | `/app/execution/queues` | Pending depth / wait | “How backed up is the queue?” |
| Resource health | `/app/resources/health` | Health vector heatmap | “Traffic lights per qubit.” |
| Environment | `/app/resources/environment` | Facility / cryo channels | “Lab sensors beside QPUs.” |
| Device capabilities | `/app/resources/capabilities` | Adapter feature matrix | “What each provider exposes.” |
| Alerts hub | `/app/alerts` | Alerts + incidents | “Inbox for operators.” |
| Alert detail | `/app/alerts/detail/{id}` | Single alert | “Evidence for one firing.” |
| Incident detail | `/app/alerts/incidents/{id}` | Grouped workflow | “One ticket, many alerts.” |
| Operations centre | `/app/operate` | Action queue | “What needs an owner now.” |
| Ops timeline | `/app/investigate/timeline` | Correlated events | “Playback for postmortems.” |
| Reports | `/app/reports` | Exports | “Audit bundle.” |
| Platform health | `/app/platform/health` | Collectors + ingestion | “Is plumbing working?” |
| Administration | `/app/admin/*` | Integrations, rules, users | “Configure the platform.” |
| User settings | `/app/settings` | Profile, MFA, sessions | “Personal account.” |

---

# Part 7 — Phrases that work well (borrow freely)

**Opening**

- “Think of this as **NASA mission control for quantum backends**—except we integrate many vendors, not one rocket.”
- “Our users are **operators and lab leads**, not circuit designers. Circuit design tools stay upstream.”

**When data is missing**

- “The UI is deliberately boring here: **no sample** is not the same as **zero**.”
- “We would rather show a gap than invent a number.”

**Health colours**

- “Green/yellow/red is **routing advice** from stored telemetry and rules, not the vendor’s internal veto bit.”

**Closing for officials**

- “This supports **sovereign operations**: on-prem adapters, RBAC, audit exports, and collector transparency for national programmes.”

---

# Part 8 — If something breaks during the demo

| Symptom | What to say | Recovery |
|---------|-------------|----------|
| Blank charts | “Collector may be between runs.” | Platform health → refresh collectors; or switch to a backend you warmed earlier |
| 401 / logout | “Session timed out; security default.” | Re-login; use persistent session flag in lab if configured |
| Slow load | “Cold cache after restart.” | Navigate to pre-opened backend; avoid full fleet compare |
| Wrong backend in scope | “Scope bar is global for telemetry.” | Clear backend filter in scope / context bar |

Keep calm. Acknowledge gaps honestly; officials respect that more than invented numbers.

---

# Part 9 — Timing cheatsheet

| Audience | Arc | Time |
|----------|-----|------|
| Ministers / policy | A shortened: overview → inventory → alerts → reports | 25–30 min |
| Lab directors | A full | 45 min |
| Technical + Q&A | A + C pages | 60–75 min |
| Audit only | B | 35 min |

---

# Part 10 — Product boundary (say if challenged)

- **Q-TeleScope** = monitoring, alerting, evidence (this console).
- **QRP / Govern** (`apps/govern/`) = separate governance product in the monorepo; do not demo it unless prepared.
- No guaranteed SLA in demo/lab classification unless your organisation has a separate production agreement.

---

# Part 11 — Document control

| Field | Value |
|-------|-------|
| Product | Q-TeleScope |
| Console routes | `/app/*` |
| Companion doc | `docs/Q-TeleScope-Product-Documentation.md` |
| Regenerate Word | `bash docs/generate-qtelescope-docx.sh` (includes this file when listed) |

*End of demo script.*