/** Sidebar ordering helpers and nested nav targets (see App.jsx nav list). */
import {
  TELEMETRY_NAV,
  ALERTS_NAV,
  NAV_HELP,
} from './appSidebarNav.js';

/** @typedef {{ value: string, label: string, target?: object }} NavChild */

export const ALERTS_HUB_NAV = [
  ...ALERTS_NAV,
  { value: 'operate', label: 'Action queue', target: { mainTopic: 'operations', operationsSubTab: 'centre' } },
  { value: 'timeline', label: 'Timeline', target: { mainTopic: 'investigate', investigateSubTab: 'timeline' } },
];

export const REPORTS_NAV = [
  { value: 'reports', label: 'Reports & evidence', target: { mainTopic: 'reports' } },
  { value: 'audit', label: 'Audit log', target: { mainTopic: 'admin', adminSubTab: 'logs' } },
];

export const LABS_TELEMETRY_NAV = TELEMETRY_NAV.filter((t) => t.value !== 'compare');

export const NAV_HELP_PRIMARY = {
  ...NAV_HELP,
  home: 'Is the fleet healthy? Status, exceptions, and what needs you first.',
  backends: 'All QPUs in one table — open a row for health, queue, and alerts.',
  alerts: 'Grouped alert inbox, incidents, action queue, and timeline.',
  compare: 'Cross-vendor compare and routing recommendation.',
};

/** Resolve child click → shell state patch */
export function navChildGoState(branchId, child) {
  if (child.target) return { ...child.target };
  switch (branchId) {
    case 'telemetry':
      return { mainTopic: 'telemetry', telemetrySubTab: child.value };
    case 'execution':
      return { mainTopic: 'execution', executionSubTab: child.value };
    case 'resources':
      return { mainTopic: 'resources', resourceSubTab: child.value };
    case 'alerts':
      return {
        mainTopic: 'alerts',
        alertsView: child.value,
        selectedAlertId: '',
        selectedIncidentId: '',
      };
    case 'admin':
      return { mainTopic: 'admin', adminSubTab: child.value };
    default:
      return { mainTopic: branchId };
  }
}

export function navChildIsActive(branchId, child, state) {
  if (child.target) {
    const t = child.target;
    return Object.entries(t).every(([k, v]) => state[k] === v);
  }
  const { mainTopic, telemetrySubTab, executionSubTab, resourceSubTab, alertsView, adminSubTab } = state;
  switch (branchId) {
    case 'telemetry':
      return mainTopic === 'telemetry' && telemetrySubTab === child.value;
    case 'execution':
      return mainTopic === 'execution' && executionSubTab === child.value;
    case 'resources':
      return mainTopic === 'resources' && resourceSubTab === child.value;
    case 'alerts':
      return (
        mainTopic === 'alerts'
        && alertsView === child.value
        && !state.selectedAlertId
        && !state.selectedIncidentId
      );
    case 'admin':
      return mainTopic === 'admin' && adminSubTab === child.value;
    default:
      return false;
  }
}

export function navBranchIsActive(branchId, state, { hasChildren = true } = {}) {
  if (!hasChildren) return state.mainTopic === branchId;
  switch (branchId) {
    case 'telemetry':
      return state.mainTopic === 'telemetry' && state.telemetrySubTab !== 'compare';
    case 'execution':
      return state.mainTopic === 'execution';
    case 'resources':
      return state.mainTopic === 'resources';
    case 'alerts':
      return state.mainTopic === 'alerts' || state.mainTopic === 'operations' || state.mainTopic === 'investigate';
    case 'admin':
      return state.mainTopic === 'admin' && state.adminSubTab !== 'logs';
    case 'reports':
      return state.mainTopic === 'reports' || (state.mainTopic === 'admin' && state.adminSubTab === 'logs');
    case 'platform':
      return state.mainTopic === 'platform';
    case 'operations':
      return state.mainTopic === 'operations';
    case 'investigate':
      return state.mainTopic === 'investigate';
    default:
      return state.mainTopic === branchId;
  }
}

export function defaultBranchGoState(branchId, children = []) {
  const first = children[0];
  if (!first) return { mainTopic: branchId };
  return navChildGoState(branchId, first);
}
