import { formatMetricValue } from '../../lib/formatMetricValue.js';
import { formatRuleLabel } from '../../lib/displayLabels.js';
import { sevRank, toMs } from '../opsHelpers.js';

export const SEVERITIES = ['CRITICAL', 'WARNING', 'INFO'];
export const STATUSES = ['ACTIVE', 'ACKNOWLEDGED', 'RESOLVED'];
export const num = (v, unit = 'µs') => formatMetricValue(v, { decimals: 1, unit, nullLabel: 'Not available' });

export function ruleTitle(type) {
  return formatRuleLabel(type);
}

export function groupAlerts(alerts, grouped) {
  const map = new Map();
  alerts.forEach((a) => {
    const key = grouped ? `${a.backend_id}|${a.alert_type}` : a.alert_id;
    if (!map.has(key)) map.set(key, { key, backend: a.backend_id, type: a.alert_type, items: [] });
    map.get(key).items.push(a);
  });
  return [...map.values()].map((g) => {
    const sev = {}; const st = {};
    g.items.forEach((a) => { sev[a.severity] = (sev[a.severity] || 0) + 1; st[a.status] = (st[a.status] || 0) + 1; });
    const vals = g.items.map((a) => a.current_value).filter((v) => v != null);
    const times = g.items.map((a) => toMs(a.detected_at)).filter((t) => t != null);
    return {
      ...g, sev, st, count: g.items.length,
      worst: g.items.toSorted((a, b) => sevRank(a.severity) - sevRank(b.severity))[0].severity,
      latest: Math.max(...times), first: Math.min(...times),
      latestIso: g.items.find((a) => toMs(a.detected_at) === Math.max(...times))?.detected_at,
      lo: vals.length ? Math.min(...vals) : null, hi: vals.length ? Math.max(...vals) : null,
      threshold: g.items[0].threshold_value,
      open: g.items.filter((a) => a.status === 'ACTIVE'),
      unresolved: g.items.filter((a) => a.status !== 'RESOLVED'),
    };
  });
}

export const SORTS = {
  severity: (a, b) => sevRank(a.worst) - sevRank(b.worst) || b.count - a.count,
  count: (a, b) => a.count - b.count,
  backend: (a, b) => String(a.backend).localeCompare(String(b.backend)),
  type: (a, b) => String(a.type).localeCompare(String(b.type)),
  latest: (a, b) => a.latest - b.latest,
};
