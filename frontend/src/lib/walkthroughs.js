/**
 * What each page is for, in the order a demonstration walks through them.
 * A step whose element is not on screen (no data, no permission) is skipped.
 */
const t = (id) => `[data-tour="${id}"]`;
const page = (id, path, nav, title, intro, steps, extra = {}) => ({ id, path, nav, title, intro, steps, ...extra });
const s = (target, title, body) => ({ target, title, body });

export const WALKTHROUGHS = [
  page('overview', '/app/overview', 'home', 'Fleet overview', 'One screen for the state of every quantum computer the platform watches.', [
    s(t('page-kpis'), 'What needs attention', 'Critical alerts, open incidents, and backends that are red or yellow. Start here each shift.'),
    s(t('page-fleet-cards'), 'Each backend', 'Reachability, qubit count and how many qubits are healthy, on watch or degraded. Open workspace goes into one machine.'),
    s('section.card.sl', 'Service levels', 'Availability, outages, job success and queue wait over the chosen period.'),
    s(t('page-charts'), 'Fleet charts', 'Alert pressure, collection status and queue depth across the fleet.'),
  ]),
  page('operate', '/app/operate', 'operations', 'Operator console', 'The to-do list for the people running the facility.', [
    s(t('page-ops-kpis'), 'Four lanes', 'Acknowledge, investigate, remediate and inform. An item with no owner sits in the first lane.'),
    s('section.oc-queue', 'Action queue', 'The items behind those counts, most urgent first, each with a link to where you act.'),
  ]),
  page('inventory', '/app/backends/inventory', 'backends', 'Backend registry', 'Every registered machine, from any provider, in one list.', [
    s(t('page-inventory'), 'Qubit health across the fleet', 'Each qubit is nominal, watch, degraded or unscored. Unscored means the source did not send enough to judge it.'),
    s('section.bk-panel', 'Search, filter and open', 'Filter by provider, type or status. Add backend connects a new machine.'),
  ]),
  page('live', '/app/telemetry/live', 'telemetry', 'Live telemetry', 'What the collectors are reading, refreshed while you watch.', [
    s('.page-kpi-grid', 'Current readings', 'Active alerts, pending jobs and T1 by hardware type. T1 is how long a qubit keeps its state.'),
    s('.live-layout', 'Refresh by refresh', 'Each row is one update, with the chart of alerts and queue beside it.'),
    s(t('page-live-chart'), 'Coherence over time', 'T1 is plotted separately for each hardware type, because their scales differ widely.'),
  ], { branch: 'telemetry' }),
  page('explorer', '/app/telemetry/explorer', 'telemetry', 'Metrics explorer', 'Plot any stored metric for any backend.', [
    s('[aria-label="Metrics explorer query"]', 'Build a view', 'Pick backend, period and metric, optionally against a second backend, and save the view.'),
    s('.chart-panel', 'The result', 'The stored measurements for that choice. Expand it for a closer look.'),
  ], { branch: 'telemetry' }),
  page('calibration', '/app/telemetry/calibration', 'telemetry', 'Calibration status', 'How old each machine calibration is, since old calibration means less trustworthy results.', [
    s(t('page-calibration'), 'Freshness', 'Backends grouped by hours since their last calibration.'),
    s('.cs-flip-grid', 'Per backend', 'Age of each calibration and what to do next.'),
  ], { branch: 'telemetry' }),
  page('drift', '/app/telemetry/drift', 'telemetry', 'Drift analysis', 'Shows whether a qubit is slowly getting worse.', [
    s('.context-bar', 'Choose what to check', 'Backend, period, metric and qubit.'),
    s('.drift-stat-grid', 'The verdict', 'How much the value moved over the period and how much it varies.'),
    s('.chart-panel', 'Raw values and trend', 'Readings with a rolling mean, so a real trend stands out from noise.'),
  ], { branch: 'telemetry' }),
  page('compare', '/app/telemetry/compare', 'compare', 'Compare backends', 'Put up to four machines side by side before choosing one.', [
    s('.page-enter .page-panel', 'Pick backends', 'Select one to four machines and their figures are compared.'),
  ]),
  page('benchmarks', '/app/benchmarks', 'benchmarks', 'Benchmarks', 'How well each machine performs, side by side and over time.', [
    s('.bm-tabs', 'Five views', 'Scorecard, trends, imported results, error correction and what data each provider sends.'),
    s('.bm-body', 'Measured, not run', 'Figures come from calibration data or results you import. Nothing is executed on the hardware.'),
  ]),
  page('placement', '/app/resources/placement', 'resources', 'Placement advisor', 'Answers which machine suits a particular job.', [
    s('.pa-page section:nth-of-type(1)', 'Describe the job', 'Qubits needed, gate counts, depth and shots.'),
    s('.pa-insights', 'Chip map and error budget', 'The suggested qubits on the chip, what causes most of the failures, and how the estimate falls as the circuit grows.'),
    s('.pa-page section:nth-of-type(2)', 'Ranking', 'Backends ordered by estimated success probability, with the qubits to use. It is an estimate, not a run.'),
  ]),
  page('jobs', '/app/execution/jobs', 'execution', 'Job monitoring', 'Jobs that have been observed on the backends. The platform does not submit them.', [
    s('.jm-kpis', 'Job figures', 'How many are running, the success rate, and typical queue and run time.'),
    s('.jm-charts', 'Where time goes', 'Queue wait against execution time, outcomes by backend and runtime spread.'),
    s(t('page-jobs'), 'Job list', 'Status, timing and the reason when a job failed.'),
  ], { branch: 'execution' }),
  page('queues', '/app/execution/queues', 'execution', 'Queue monitoring', 'How busy each machine is and when it is quieter.', [
    s('.qm-kpis', 'Right now', 'Jobs waiting and the longest wait.'),
    s('.qm-charts', 'Patterns', 'Queue depth by day and hour, which helps pick a quiet time.'),
    s(t('page-queues'), 'Per backend', 'The queue figures for each machine.'),
  ], { branch: 'execution' }),
  page('alerts', '/app/alerts', 'alerts', 'Alerts', 'A rule was broken, for example a qubit losing coherence.', [
    s(t('page-alert-kpis'), 'Alert figures', 'Active, critical, warning and open incidents.'),
    s(t('page-alert-filters'), 'Work the list', 'Each row is one rule on one backend. Open it, acknowledge it or resolve it.'),
  ], { branch: 'alerts' }),
  page('incidents', '/app/alerts/incidents', 'alerts', 'Incidents', 'Related alerts grouped into one problem with an owner.', [
    s('.alerts-container', 'Ownership and history', 'Who has it, what was said, and when it was detected and resolved.'),
  ], { branch: 'alerts' }),
  page('timeline', '/app/investigate/timeline', 'investigate', 'Operations timeline', 'What happened, in order, when you need to look back.', [
    s('.ot-stats', 'Summary', 'Events matching the filters and the busiest backend.'),
    s('.chart-panel', 'Swim lanes', 'Alerts, incidents and collector failures against time.'),
    s('.ot-table', 'Every event', 'Open any row for its details.'),
  ]),
  page('reports', '/app/reports', 'reports', 'Reports and evidence', 'Take the data out, or freeze it as proof.', [
    s(t('page-reports-export'), 'Export', 'Inventory, calibration or alerts as CSV, JSON, HTML or PDF.'),
    s('.rp-tabs button:nth-child(2)', 'Evidence snapshots', 'The second tab freezes data into a bundle with a checksum, so later changes can be detected.'),
  ]),
  page('platform', '/app/platform/health', 'platform', 'Platform health', 'Checks the monitoring system itself, not the quantum hardware.', [
    s(t('page-platform'), 'Our own services', 'Database, collectors, data freshness and response times.'),
    s(t('page-platform-dependencies'), 'What depends on what', 'Each provider collector and the backends it feeds. Every box opens its page.'),
    s('.ph-providers-block', 'Provider adapters', 'Last successful collection for each provider.'),
  ]),
  page('integrations', '/app/admin/integrations', 'admin', 'Integrations', 'Where hardware and software providers are connected.', [
    s('.admin-toolbar-card', 'Connect and verify', 'Platform setup adds a provider. Verification checks that the connection works.'),
    s(t('page-admin-providers'), 'Provider status', 'Adapter, credentials, connection and whether data is live or demo.'),
  ], { branch: 'admin' }),
  page('collectors', '/app/admin/collectors', 'admin', 'Collectors', 'The scheduled readers that fetch data from providers.', [
    s(t('page-admin-collectors'), 'Schedules', 'How often each kind of data is read, and a button to run it now.'),
  ], { branch: 'admin' }),
  page('rules', '/app/admin/rules', 'admin', 'Alert rules', 'The thresholds that raise alerts.', [
    s(t('page-admin-rules'), 'Per backend limits', 'Turn rules on or off, change limits, or copy them to another backend.'),
  ], { branch: 'admin' }),
  page('access', '/app/admin/access', 'admin', 'People and access', 'Who can sign in and what each role may do.', [
    s(t('page-admin-access'), 'Approvals and roles', 'Approve new accounts and role requests, and see what each role permits.'),
  ], { branch: 'admin' }),
  page('logs', '/app/admin/logs', 'admin', 'Audit log', 'A record of who did what.', [
    s(t('page-admin-audit-log'), 'Search the record', 'Filter by source, text, request or backend. Secrets are hidden.'),
  ], { branch: 'admin' }),
  page('reservations', '/app/reservations', 'reservations', 'Reservations', 'Who may use which machine, when, and how much.', [
    s('.gv-tabs', 'The sections', 'Dashboard, calendar, approvals, bookings, inventory, usage and setup.'),
    s('.gv-dash', 'Dashboard', 'What is in use, what is waiting and which limits are close. Panels can be rearranged.'),
  ], { optional: 'reservations' }),
  page('reservations-calendar', '/app/reservations?view=calendar', 'reservations', 'Booking calendar', 'Month, week and timeline views of every booking.', [
    s('.gv-page .gv-card', 'Book from the calendar', 'Choose a day to see it or book it. A request waits for approval.'),
  ], { optional: 'reservations' }),
  page('reservations-inventory', '/app/reservations?view=inventory', 'reservations', 'Bookable devices', 'What can be booked and what is free right now.', [
    s('.gv-devices', 'Devices', 'Free, held, blocked or closed, with where it is and who to contact.'),
  ], { optional: 'reservations' }),
  page('reservations-usage', '/app/reservations?view=usage', 'reservations', 'Usage and quotas', 'What each project has used against its limit.', [
    s('.gv-stack', 'Limits and metering', 'Booked hours, jobs and QPU seconds by project, with a CSV export.'),
  ], { optional: 'reservations' }),
  page('reservations-setup', '/app/reservations?view=setup', 'reservations', 'Booking setup', 'The rules every booking must follow.', [
    s('.gv-crumbs', 'Six steps', 'Rules, devices, project limits, blocked periods, rates and review.'),
  ], { optional: 'reservations' }),
  page('settings', '/app/settings', 'settings', 'Account settings', 'Each person manages their own account here.', [
    s('.us-nav', 'Your account', 'Security and two-step sign-in, requesting a different role, notifications and appearance.'),
  ]),
];
