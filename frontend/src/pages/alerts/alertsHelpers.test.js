import { describe, expect, it } from 'vitest';
import { groupAlerts } from './alertsHelpers.js';

const alert = (id, type, backend, severity, value) => ({
  alert_id: id, alert_type: type, backend_id: backend, severity, status: 'ACTIVE', current_value: value, threshold_value: 30,
  detected_at: '2026-12-20T10:00:00Z',
});

describe('groupAlerts', () => {
  const alerts = [
    alert('a1', 'LOW_T2', 'b1', 'WARNING', 20),
    alert('a2', 'LOW_T2', 'b1', 'CRITICAL', 10),
    alert('a3', 'LOW_T2', 'b2', 'WARNING', 25),
  ];

  it('collapses one rule on one backend and keeps counts, worst severity and value range', () => {
    const groups = groupAlerts(alerts, true);
    expect(groups).toHaveLength(2);
    const g = groups.find((x) => x.backend === 'b1');
    expect(g.count).toBe(2);
    expect(g.worst).toBe('CRITICAL');
    expect([g.lo, g.hi]).toEqual([10, 20]);
    expect(g.open).toHaveLength(2);
  });

  it('keeps one row per alert when grouping is off', () => {
    expect(groupAlerts(alerts, false)).toHaveLength(3);
  });
});
