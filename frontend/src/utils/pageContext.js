/** Route-aware page titles and breadcrumbs for the app shell (Sprint 1). */

import { formatEnumLabel } from '../lib/displayLabels.js';

const TELEMETRY_LABELS = {
  live: 'Live telemetry',
  calibration: 'Calibration status',
  drift: 'Drift analysis',
  trends: 'Historical trends',
  explorer: 'Metrics explorer',
  topology: 'Topology explorer',
  'cal-timeline': 'Calibration timeline',
  compare: 'Compare & routing',
  anomalies: 'Anomaly monitor',
  replay: 'Temporal replay',
  metrics: 'Metrics coverage',
};

const BACKEND_LABELS = {
  inventory: 'Backend registry',
  qubits: 'Backend registry',
  details: 'Backend workspace',
};

const EXECUTION_LABELS = {
  jobs: 'Job monitoring',
  queues: 'Queue monitoring',
};

const RESOURCE_LABELS = {
  health: 'Health vector',
  placement: 'Placement advisor',
  environment: 'Environment',
  capabilities: 'Device capabilities',
  metrics: 'Metrics coverage',
};

const ADMIN_LABELS = {
  hub: 'Integrations',
  integrations: 'Integrations',
  rules: 'Alert rules',
  collectors: 'Collectors',
  access: 'People & access',
  users: 'People & access',
  logs: 'Audit log',
};

const GROUP = {
  home: 'Overview',
  operations: 'Overview',
  platform: 'Platform',
  investigate: 'Investigate',
  backends: 'Fleet',
  telemetry: 'Analyze',
  execution: 'Execute',
  resources: 'Resources',
  reports: 'Record',
  alerts: 'Record',
  admin: 'Configure',
};

export function resolvePageContext(state) {
  const {
    mainTopic = 'home',
    backendSubTab,
    telemetrySubTab,
    executionSubTab,
    resourceSubTab,
    alertsView,
    adminSubTab,
    backendWorkspaceTab,
    selectedBackendId,
    selectedIncidentId,
    selectedAlertId,
  } = state;

  const group = (mainTopic === 'admin' && adminSubTab === 'logs' ? 'Record' : GROUP[mainTopic]) || 'Observe';
  const breadcrumbs = [{ label: group }];

  let title = 'Dashboard';
  let description = 'Fleet health, open issues, and where to investigate.';

  switch (mainTopic) {
    case 'home':
      title = 'Fleet overview';
      description = 'Fleet status, open alerts, queue pressure, and per-backend health.';
      break;
    case 'operations':
      breadcrumbs.push({ label: 'Operator console' });
      title = 'Operator console';
      description = 'Prioritized acknowledgement, investigation, and remediation queue.';
      break;
    case 'benchmarks':
      breadcrumbs.push({ label: 'Benchmarks' });
      title = 'Benchmarks';
      description = 'How well each machine performs, from calibration data and imported results.';
      break;
    case 'platform':
      breadcrumbs.push({ label: 'Platform health' });
      title = 'Platform health';
      description = 'Data store reachability, collectors, and ingestion freshness.';
      break;
    case 'investigate':
      breadcrumbs.push({ label: 'Operations timeline' });
      title = 'Operations timeline';
      description = 'Alerts, incidents, and collector events on one timeline.';
      break;
    case 'backends': {
      const sub = backendSubTab || 'inventory';
      breadcrumbs.push({ label: 'Backends' });
      if (sub === 'details' && selectedBackendId) {
        breadcrumbs.push({ label: BACKEND_LABELS.inventory });
        const ws = backendWorkspaceTab && backendWorkspaceTab !== 'overview'
          ? ` · ${formatEnumLabel(backendWorkspaceTab)}`
          : '';
        title = `Backend workspace${ws}`;
        description = 'Overview, qubits, calibration, connectivity, execution, and alerts for this backend.';
      } else {
        title = BACKEND_LABELS.inventory;
        description = 'Registered QPUs, last telemetry age, alert counts, and queue depth. Open a row for qubits and calibration.';
      }
      break;
    }
    case 'telemetry': {
      const sub = telemetrySubTab || 'live';
      breadcrumbs.push({ label: 'Telemetry' });
      breadcrumbs.push({ label: TELEMETRY_LABELS[sub] || sub });
      title = TELEMETRY_LABELS[sub] || 'Telemetry';
      description = sub === 'live'
        ? 'Near-real-time fleet metrics refreshed from stored measurements.'
        : 'Historical telemetry trends and comparisons for the selected range.';
      break;
    }
    case 'execution': {
      const sub = executionSubTab || 'jobs';
      breadcrumbs.push({ label: 'Execution' });
      breadcrumbs.push({ label: EXECUTION_LABELS[sub] || sub });
      title = EXECUTION_LABELS[sub] || 'Execution';
      description =
        sub === 'queues'
          ? 'Queue depth and wait estimates from backend telemetry.'
          : 'Observed job records and run outcomes.';
      break;
    }
    case 'resources': {
      const sub = resourceSubTab || 'health';
      breadcrumbs.push({ label: 'Resources' });
      breadcrumbs.push({ label: RESOURCE_LABELS[sub] || sub });
      title = RESOURCE_LABELS[sub] || 'Resources';
      description =
        sub === 'health'
          ? 'Fleet qubit health vector, trends, and routing recommendations.'
          : sub === 'placement'
            ? 'Rank backends for a circuit. Advisory only.'
            : sub === 'environment'
            ? 'Facility and environmental measurements by backend.'
            : 'Provider and backend metric coverage matrix.';
      break;
    }
    case 'alerts':
      breadcrumbs.push({ label: 'Alerts' });
      if (selectedAlertId) {
        breadcrumbs.push({ label: 'Active alerts' });
        breadcrumbs.push({ label: 'Alert workspace' });
        title = 'Alert workspace';
        description = 'Threshold context, investigation links, RBAC-gated discussion, and response actions.';
      } else if (selectedIncidentId) {
        breadcrumbs.push({ label: 'Incidents' });
        breadcrumbs.push({ label: 'Incident workspace' });
        title = 'Incident workspace';
        description = 'Timeline, related alerts, discussion, and authorized response actions.';
      } else {
        breadcrumbs.push({ label: alertsView === 'incidents' ? 'Incidents' : 'Active alerts' });
        title = alertsView === 'incidents' ? 'Incidents' : 'Alerts';
        description =
          alertsView === 'incidents'
            ? 'Acknowledge, investigate, and resolve grouped incidents.'
            : 'Triage active alerts and jump to affected backends.';
      }
      break;
    case 'reports':
      breadcrumbs.push({ label: 'Reports' });
      breadcrumbs.push({ label: 'Evidence' });
      title = 'Reports & evidence';
      description = 'Exports and signed evidence snapshots for audit.';
      break;
    case 'reservations':
      breadcrumbs.push({ label: 'Reservations' });
      title = 'Reservations';
      description = 'Who has which device, what they used, and the limits.';
      break;
    case 'settings':
      breadcrumbs.push({ label: 'Account' });
      breadcrumbs.push({ label: 'Settings' });
      title = 'Account settings';
      description = 'Manage your account and personalize your workspace.';
      break;
    case 'design':
      breadcrumbs.push({ label: 'Design gallery' });
      title = 'Design gallery';
      description = 'Component states and tokens — internal style guide.';
      break;
    case 'admin': {
      const sub = adminSubTab || 'hub';
      const sectionLabel = ADMIN_LABELS[sub] || sub;
      if (sectionLabel !== group) {
        breadcrumbs.push({ label: sectionLabel });
      }
      title = sectionLabel;
      if (sub === 'integrations') {
        description = 'Provider credentials, discovery, and adapter status.';
      } else if (sub === 'rules') {
        description = 'Alert threshold rules driven from stored telemetry.';
      } else if (sub === 'collectors') {
        description = 'Collection schedules, last run, and failure queue.';
      } else if (sub === 'access' || sub === 'users') {
        description =
          'Approval queue, member directory, invitations, and roles. Scope follows organisation filter or fleet-wide view for platform administrators.';
      } else if (sub === 'logs') {
        description = 'Audit and application log search.';
      } else {
        description = 'Provider credentials, discovery, and adapter status.';
      }
      break;
    }
    default:
      break;
  }

  return {
    breadcrumbs: breadcrumbs.filter((c, i) => i === 0 || c.label !== breadcrumbs[i - 1].label),
    title,
    description,
    backendId: mainTopic === 'backends' && backendSubTab === 'details' ? selectedBackendId : null,
  };
}
