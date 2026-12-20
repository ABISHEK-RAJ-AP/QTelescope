import { getFleetStateChartColors, getChartSemanticColors } from '../../components/observability/chartTheme.js';
import { heatColor, scaleRatio } from '../../lib/calibrationScale.js';

export const CALIBRATION_MODES = new Set(['t1', 't2', 'readout']);
export const QUBIT_METRIC_TIPS = {
  readout: 'Readout assignment error from the latest backend properties feed (probability). Lower is better.',
  t1: 'T1 coherence time per qubit (µs). Higher is better.',
  t2: 'T2 coherence time per qubit (µs). Higher is better.',
};
export const LINK_METRIC_TIP = 'Two-qubit gate error on each coupling from the latest gate calibration (CZ/CX basis gates when reported). Lower is better.';

export const STATE_SYMBOL = { GREEN: 'circle', YELLOW: 'diamond', RED: 'triangle', UNKNOWN: 'rect' };
export const stateColors = () => getFleetStateChartColors();
export const LEGACY = { Healthy: 'GREEN', Warning: 'YELLOW', Degraded: 'RED' };
export const fmt = (v, d = 2) => (v == null || !Number.isFinite(Number(v)) ? 'N/A' : Number(v).toFixed(d));
export const pretty = (s) => {
  if (!s) return 'N/A';
  const raw = String(s).trim();
  if (/^[A-Z0-9_]+$/.test(raw)) {
    return raw.replace(/_/g, ' ').toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());
  }
  return raw.replace(/_/g, ' ');
};
export const fmtUs = (v) => {
  if (v == null || !Number.isFinite(Number(v))) return 'N/A';
  const n = Number(v);
  if (n >= 1e6) return `${(n / 1e6).toFixed(2)} s`;
  if (n >= 1e3) return `${(n / 1e3).toFixed(1)} ms`;
  return `${n.toFixed(1)} µs`;
};
export const HEALTH_LABEL = { GREEN: 'Nominal', YELLOW: 'Watch', RED: 'Degraded', UNKNOWN: 'Unscored' };
export const fmtProb = (v, d = 3) => {
  if (v == null || !Number.isFinite(Number(v))) return 'N/A';
  const n = Number(v);
  if (n >= 0 && n <= 1) return `${(n * 100).toFixed(d)}%`;
  return fmt(n, d);
};

export const COLOR_MODES = [
  { value: 'state', label: 'Health state' },
  { value: 't1', label: 'T1 coherence' },
  { value: 't2', label: 'T2 coherence' },
  { value: 'readout', label: 'Readout error' },
  { value: 'freq', label: 'Frequency' },
  { value: 'cal_age', label: 'Calibration age' },
];

// Synthetic layout: seeded grid + 120 spring iterations, O(n²·iter), fine to ~300 qubits.
export function layoutNodes(nodes, links) {
  const n = nodes.length;
  const cols = Math.ceil(Math.sqrt(n * 1.6));
  const idx = new Map(nodes.map((q, i) => [q.id, i]));
  const pos = nodes.map((_, i) => [(i % cols) * 40, Math.floor(i / cols) * 40]);
  const edges = links.map((l) => [idx.get(String(l.source)), idx.get(String(l.target))]).filter(([a, b]) => a != null && b != null);
  const k = 40;
  for (let it = 0; it < 120; it += 1) {
    const f = pos.map(() => [0, 0]);
    for (let i = 0; i < n; i += 1) for (let j = i + 1; j < n; j += 1) {
      const dx = pos[i][0] - pos[j][0] || 0.01; const dy = pos[i][1] - pos[j][1] || 0.01;
      const d2 = dx * dx + dy * dy; if (d2 > k * k * 16) continue;
      const m = (k * k) / d2;
      f[i][0] += dx * m; f[i][1] += dy * m; f[j][0] -= dx * m; f[j][1] -= dy * m;
    }
    edges.forEach(([a, b]) => {
      const dx = pos[a][0] - pos[b][0]; const dy = pos[a][1] - pos[b][1]; const d = Math.hypot(dx, dy) || 1;
      const m = (d - k) / d * 0.5;
      f[a][0] -= dx * m; f[a][1] -= dy * m; f[b][0] += dx * m; f[b][1] += dy * m;
    });
    const cool = 4 * (1 - it / 120) + 0.3;
    pos.forEach((p, i) => { const d = Math.hypot(f[i][0], f[i][1]) || 1; const s = Math.min(d, cool * 3) / d; p[0] += f[i][0] * s; p[1] += f[i][1] * s; });
  }
  return pos;
}

export function qubitMetricValue(q, mode) {
  if (mode === 't1') return q.t1 != null ? Number(q.t1) : null;
  if (mode === 't2') return q.t2 != null ? Number(q.t2) : null;
  if (mode === 'readout') return q.readout_error != null ? Number(q.readout_error) : null;
  if (mode === 'freq') return q.frequency != null ? Number(q.frequency) : null;
  if (mode === 'cal_age') return q.cal_age_hours != null ? Number(q.cal_age_hours) : null;
  return null;
}

/** Color a qubit node by the selected metric. Never confuses missing with failed. */
export function metricColor(q, mode, qStats) {
  const c = stateColors();
  const sem = getChartSemanticColors();
  if (mode === 'state') return c[q.state] || c.UNKNOWN;

  if (CALIBRATION_MODES.has(mode) && qStats?.n > 0) {
    const v = qubitMetricValue(q, mode);
    if (v == null) return sem.unknown;
    const higher = mode === 't1' || mode === 't2';
    return heatColor(scaleRatio(v, qStats, higher), sem);
  }
  if (mode === 't1') {
    if (q.t1 == null) return sem.unknown;
    return q.t1 < 50 ? sem.critical : q.t1 < 100 ? sem.warn : sem.healthy;
  }
  if (mode === 't2') {
    if (q.t2 == null) return sem.unknown;
    return q.t2 < 50 ? sem.critical : q.t2 < 100 ? sem.warn : sem.healthy;
  }
  if (mode === 'readout') {
    if (q.readout_error == null) return sem.unknown;
    return q.readout_error > 0.05 ? sem.critical : q.readout_error > 0.02 ? sem.warn : sem.healthy;
  }
  if (mode === 'freq') {
    if (q.frequency == null) return sem.unknown;
    // 4–6 GHz is typical; outside that range → warn
    const ghz = q.frequency / 1e9;
    return ghz < 3.5 || ghz > 7 ? sem.warn : sem.accent;
  }
  if (mode === 'cal_age') {
    if (q.cal_age_hours == null) return sem.unknown;
    return q.cal_age_hours > 24 ? sem.critical : q.cal_age_hours > 12 ? sem.warn : sem.healthy;
  }
  return c.UNKNOWN;
}
