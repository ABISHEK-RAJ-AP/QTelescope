import { backendRegistryHoverTitle } from './backendCommon.jsx';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { QtECharts } from '../components/observability/QtECharts.jsx';
import { ExpandableChart } from '../components/observability/ExpandableChart.jsx';
import { api, peekApiCache } from '../services/api';
import { unableToLoad } from '../constants/messages.js';
import { BoneyardSkeleton } from '../components/ui/Skeleton';
import { RefreshButton } from '../components/ui/RefreshButton.jsx';
import { useTheme } from '../components/ui/ThemeProvider';
import { EmptyState } from '../components/observability/EmptyState.jsx';
import { ErrorState } from '../components/observability/ErrorState.jsx';
import { ChartPanel } from '../components/observability/ChartPanel.jsx';
import { InsightModal } from '../components/observability/InsightModal.jsx';
import { InfoTooltip } from '../components/observability/InfoTooltip.jsx';
import { getChartTheme, baseTooltip, itemTooltip, formatQubitHealthTooltip, getFleetStateChartColors } from '../components/observability/chartTheme.js';
import { ConfirmDialog } from '../components/observability/ConfirmDialog.jsx';
import { buildBackendDetailsPath, buildDriftInvestigationLocation } from '../lib/investigationLinks.js';
import { useAppScope } from '../hooks/useAppScope.js';
import { usePageActions } from '../context/PageActionsContext.jsx';
import { formatBackendTitle, formatEnumLabel, formatModalityLabel } from '../lib/displayLabels.js';
import { STATE_TIER } from './backendUtils.js';
import { mergeScopeSearch } from '../lib/appScopeQuery.js';
import { formatISTTime } from '../utils/time.js';
import './ResourceHealth.css';
import { Empty } from '../components/ui/Empty.jsx';

const STATES = ['GREEN', 'YELLOW', 'RED', 'UNKNOWN'];
const stateColor = (state) => getFleetStateChartColors()[state] || getFleetStateChartColors().UNKNOWN;
const STATE_MEANING = {
  GREEN: 'Allow routing',
  YELLOW: 'Recalibrate recommended',
  RED: 'Quarantine candidate',
  UNKNOWN: 'Not enough data to score',
};

// higherIsBetter drives the color ramp direction; log for metrics spanning decades.
const COLOR_MODES = {
  state: { label: 'Health state' },
  t1: { label: 'T1 (µs)', key: 't1', higherIsBetter: true, log: true },
  t2: { label: 'T2 (µs)', key: 't2', higherIsBetter: true, log: true },
  readout_error: { label: 'Readout error', key: 'readout_error', higherIsBetter: false },
  eta_cal: { label: 'η_cal', key: 'eta_cal', higherIsBetter: false, log: true },
  C_exec: { label: 'C_exec', key: 'C_exec', higherIsBetter: true },
};

const fmt = (v, d = 3) => {
  if (v == null || !Number.isFinite(Number(v))) return '—';
  const n = Number(v);
  return Math.abs(n) >= 1e5 ? n.toExponential(2) : n.toFixed(d);
};
const pct = (n, total) => (total ? (n / total) * 100 : 0);

function rampColor(t) {
  // t in 0..1, 1 = worse. light blue -> deep blue is "better"; flip so worse is darker amber/rose.
  const hue = 200 - 200 * t; // 200 (blue) -> 0 (red)
  return `hsl(${Math.round(hue)} 70% ${Math.round(70 - 20 * t)}%)`;
}

function metricScaler(rows, mode) {
  const vals = rows
    .map((q) => q[mode.key])
    .filter((v) => v != null && Number.isFinite(v) && (!mode.log || v > 0))
    .map((v) => (mode.log ? Math.log10(v) : v))
    .sort((a, b) => a - b);
  if (!vals.length) return () => null;
  const lo = vals[Math.floor(vals.length * 0.05)];
  const hi = vals[Math.min(vals.length - 1, Math.floor(vals.length * 0.95))];
  return (raw) => {
    if (raw == null || !Number.isFinite(raw) || (mode.log && raw <= 0)) return null;
    const v = mode.log ? Math.log10(raw) : raw;
    let t = hi === lo ? 0.5 : (v - lo) / (hi - lo);
    t = Math.max(0, Math.min(1, t));
    return mode.higherIsBetter ? 1 - t : t;
  };
}

function StateBar({ counts, total }) {
  return (
    <div className="hv-bar" role="img" aria-label={STATES.map((s) => `${counts?.[s] || 0} ${s}`).join(', ')}>
      {STATES.map((s) => (counts?.[s] ? (
        <span key={s} className={`hv-seg--${s}`} style={{ width: `${pct(counts[s], total)}%` }} />
      ) : null))}
    </div>
  );
}

const PHYSICS_FLAG_HELP = {
  T2_EXCEEDS_2T1: 'T2 > 2×T1 — unusual for Markovian decoherence; check units, stale feed, or mis-assigned T2 echo.',
  T1_NON_POSITIVE: 'T1 is non-positive — invalid sample.',
};

function QubitDrawerBody({ qubit, detail }) {
  const { resolved } = useTheme();
  const t = getChartTheme(resolved === 'dark');
  const { explain, history, qubitRecord } = detail || {};
  const hist = useMemo(() => (history || []).toReversed(), [history]);
  const series = useMemo(() => ['t1', 't2'].map((metric) => ({
    name: metric.toUpperCase(),
    type: 'line',
    symbolSize: 4,
    lineStyle: { width: 2 },
    data: hist.map((h) => (Number.isFinite(h[metric]) && h[metric] > 0 ? h[metric] : null)),
  })).filter((s) => s.data.some((v) => v !== null)), [hist]);
  const option = useMemo(() => ({
    grid: { left: 48, right: 16, top: 28, bottom: 28 },
    legend: { data: series.map((s) => s.name), textStyle: { color: t.textColor }, top: 0 },
    tooltip: baseTooltip(resolved === 'dark'),
    xAxis: { type: 'category', data: hist.map((h) => formatISTTime(h.timestamp, false)), axisLabel: { color: t.textColor }, axisLine: { lineStyle: { color: t.axisLine } } },
    yAxis: { type: 'value', name: 'µs', nameTextStyle: { color: t.textColor }, axisLabel: { color: t.textColor }, splitLine: { lineStyle: { color: t.splitColor } } },
    series,
  }), [hist, resolved, t, series]);

  const quarantined = qubit.status === 'QUARANTINED';
  const mm = qubitRecord?.modality_metrics || {};
  const p01 = mm.prob_meas0_prep1;
  const p10 = mm.prob_meas1_prep0;
  const physicsFlags = qubit.physics_flags || [];
  return (
    <div className="hv-drawer">
      <div className="hv-drawer-state">
        <span className={`badge badge-${qubit.state === 'GREEN' ? 'healthy' : qubit.state === 'YELLOW' ? 'warning' : qubit.state === 'RED' ? 'critical' : 'info'}`}>{qubit.state}</span>
        <span>{STATE_MEANING[qubit.state]}</span>
        {quarantined && <span className="badge badge-warning">Quarantined</span>}
        {physicsFlags.map((f) => (
          <span key={f} className="badge badge-warning" title={PHYSICS_FLAG_HELP[f] || f}>Data: {f.replace(/_/g, ' ')}</span>
        ))}
      </div>
      <div className="hv-facts">
        {[['T1', qubit.t1 ?? qubitRecord?.t1, (v) => `${v.toFixed(1)} µs`], ['T2', qubit.t2 ?? qubitRecord?.t2, (v) => `${v.toFixed(1)} µs`], ['Readout error', qubit.readout_error, (v) => `${(v * 100).toFixed(2)}%`]].map(([label, v, show]) => (
          <div key={label}><span>{label}</span><strong>{Number.isFinite(v) ? show(v) : '—'}</strong></div>
        ))}
      </div>
      <p className="page-hint" style={{ margin: 0 }}>
        {(explain?.summary) || (qubit.reasons || []).join(' · ') || 'No scoring rules triggered.'}
      </p>


      <details className="hv-why">
        <summary>How this was scored</summary>
      {(p01 != null || p10 != null) && (
        <>
          <h4>Readout error</h4>
          <dl className="hv-readout-split">
            {Number.isFinite(qubit.readout_error) && <><dt>Aggregate</dt><dd className="font-mono">{(qubit.readout_error * 100).toFixed(3)}%</dd></>}
            {p01 != null && <><dt>P(0|1)</dt><dd className="font-mono">{(Number(p01) * 100).toFixed(3)}%</dd></>}
            {p10 != null && <><dt>P(1|0)</dt><dd className="font-mono">{(Number(p10) * 100).toFixed(3)}%</dd></>}
          </dl>
          <p className="page-hint">C_exec uses the aggregate error. Directional values are shown for reference.</p>
        </>
      )}
      <h4>Rule evidence</h4>
      {!explain?.components?.length ? (
        <p className="page-hint">{detail ? 'Component breakdown unavailable.' : 'Loading rule evidence…'}</p>
      ) : explain.components.map((c) => {
        const value = typeof c.value === 'string' ? formatEnumLabel(c.value) : fmt(c.value, c.id === 'F_limit' ? 9 : 3);
        return (
          <div className="hv-comp" key={c.id}>
            <span>{c.label}</span>
            <span><b>{value}{c.unit && value !== '—' ? ` ${c.unit}` : ''}</b> <span className="hv-comp__status" data-s={c.status}>{c.status}</span></span>
            {c.note && <small>{c.note}</small>}
          </div>
        );
      })}

      </details>

      <h4>T1 / T2 history</h4>
      {series.length ? (
        <>
          {series.length === 1 && <p className="page-hint">No stored {series[0].name === 'T1' ? 'T2' : 'T1'} samples in this history.</p>}
          <ExpandableChart title={`Q${qubit.qubit_index} · T1 / T2 history`} option={option} height={200} />
        </>
      ) : (
        <p className="page-hint">{!detail ? 'Loading coherence history…' : !history ? 'Coherence history could not be loaded.' : 'No usable T1 or T2 samples in this history.'}</p>
      )}

      <p className="hv-provenance">
        {qubit.health_model_version ? `Model ${qubit.health_model_version} · ` : ''}
        Latest telemetry and calibration.
      </p>
    </div>
  );
}

export const ResourceHealth = () => {
  const nav = useNavigate();
  const [params, setSearchParams] = useSearchParams();
  const { backend: backendId } = useAppScope();
  const [focusedBackendId, setFocusedBackendId] = useState('');
  const { resolved } = useTheme();
  const [payload, setPayload] = useState(() => peekApiCache('/health/vector') ?? null);
  const [loadError, setLoadError] = useState(null);
  const [lastRefresh, setLastRefresh] = useState(null);
  const [busy, setBusy] = useState(false);
  const [confirmDlg, setConfirmDlg] = useState(null);
  const [colorBy, setColorBy] = useState('state');
  const [stateFilter, setStateFilter] = useState('ALL');
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState(() => {
    const q = params.get('qubit');
    return q != null && q !== '' && Number.isFinite(Number(q)) ? Number(q) : null;
  });
  const [detail, setDetail] = useState(null);
  const { setActions, clearActions } = usePageActions();

  useEffect(() => {
    const q = params.get('qubit');
    if (q == null || q === '') {
      setSelected(null);
      return;
    }
    const n = Number(q);
    if (Number.isFinite(n)) setSelected(n);
  }, [params]);

  const selectBackend = (id) => {
    setFocusedBackendId(id);
    setSelected(null);
    setStateFilter('ALL');
    setSearchParams((prev) => {
      const next = mergeScopeSearch(prev, { backend: id });
      next.delete('qubit');
      return next;
    }, { replace: true });
  };

  const selectQubit = (idx) => {
    setSelected(idx);
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      if (idx == null) next.delete('qubit');
      else next.set('qubit', String(idx));
      return next;
    }, { replace: true });
  };

  const load = useCallback(() => {
    setLoadError(null);
    api.getHealthVector()
      .then((r) => { setPayload(r); setLastRefresh(new Date()); })
      .catch(() => setLoadError(unableToLoad('the health vector')));
  }, []);

  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    setActions(<RefreshButton onClick={load} lastRefreshAt={lastRefresh} label="Refresh health data" />);
    return () => clearActions();
  }, [load, lastRefresh, setActions, clearActions]);

  const backends = payload?.backends;
  const active = useMemo(() => {
    const list = backends || [];
    const prefer = focusedBackendId || backendId;
    if (prefer) {
      const scoped = list.find((b) => b.backend_id === prefer);
      if (scoped) return scoped;
    }
    return list.find((b) => (b.counts?.RED || 0) > 0)
      || list.find((b) => (b.qubits || []).length > 0)
      || list[0];
  }, [backends, backendId, focusedBackendId]);

  useEffect(() => {
    if (!backends?.length) return;
    const ids = new Set(backends.map((b) => b.backend_id));
    const fromFocus = focusedBackendId && ids.has(focusedBackendId) ? focusedBackendId : '';
    const fromUrl = backendId && ids.has(backendId) ? backendId : '';
    const pick = fromFocus || fromUrl
      || backends.find((b) => (b.counts?.RED || 0) > 0)?.backend_id
      || backends.find((b) => (b.qubits || []).length > 0)?.backend_id
      || backends[0]?.backend_id
      || '';
    if (pick && pick !== focusedBackendId) setFocusedBackendId(pick);
  }, [backends, backendId, focusedBackendId]);

  const fleet = useMemo(() => {
    const c = { GREEN: 0, YELLOW: 0, RED: 0, UNKNOWN: 0 };
    (backends || []).forEach((b) => STATES.forEach((s) => { c[s] += b.counts?.[s] || 0; }));
    return { ...c, total: STATES.reduce((a, s) => a + c[s], 0) };
  }, [backends]);

  useEffect(() => {
    setDetail(null);
    if (selected == null || !active) return undefined;
    let live = true;
    const backend = active.backend_id;
    Promise.all([
      api.getHealthExplainQubit(backend, selected).catch(() => null),
      api.getQubitHistory(backend, selected).catch(() => null),
      api.getQubitDetail(backend, selected).catch(() => null),
    ]).then(([explain, history, qubitRecord]) => { if (live) setDetail({ backend, index: selected, explain, history, qubitRecord }); });
    return () => { live = false; };
  }, [active, selected]);

  const qubits = useMemo(() => active?.qubits || [], [active]);
  const mode = COLOR_MODES[colorBy];
  const scale = useMemo(() => (mode.key ? metricScaler(qubits, mode) : null), [qubits, mode]);
  const visible = (q) => (stateFilter === 'ALL' || q.state === stateFilter)
    && (!search.trim() || String(q.qubit_index) === search.trim().replace(/^q/i, ''));

  const scatter = useMemo(() => {
    const th = getChartTheme(resolved === 'dark');
    const pts = (s) => qubits.filter((q) => q.state === s && q.t1 > 0 && q.readout_error != null)
      .map((q) => ({ value: [q.t1, q.readout_error], qubit: q.qubit_index, state: q.state, status: q.status }));
    return {
      grid: { left: 48, right: 12, top: 36, bottom: 36, containLabel: true },
      legend: { data: ['GREEN', 'YELLOW', 'RED'].map((s) => STATE_TIER[s]), textStyle: { color: th.textColor }, top: 0, right: 0 },
      tooltip: itemTooltip(resolved === 'dark', (p) => formatQubitHealthTooltip(
        { qubit_index: p.data.qubit, state: p.data.state, value: p.value },
        [
          p.data.status ? `Status ${p.data.status}` : null,
          'Click to inspect',
        ].filter(Boolean),
      )),
      xAxis: { type: 'log', name: 'T1 (µs)', nameLocation: 'middle', nameGap: 26, nameTextStyle: { color: th.textColor }, axisLabel: { color: th.textColor }, splitLine: { lineStyle: { color: th.splitColor } } },
      yAxis: { type: 'value', name: 'Readout error', nameTextStyle: { color: th.textColor }, axisLabel: { color: th.textColor }, splitLine: { lineStyle: { color: th.splitColor } } },
      series: ['GREEN', 'YELLOW', 'RED'].map((s) => ({ name: STATE_TIER[s], type: 'scatter', symbolSize: 9, itemStyle: { color: stateColor(s), opacity: 0.85 }, data: pts(s) })),
    };
  }, [qubits, resolved]);

  const applyRouter = () => {
    const redQ = fleet.RED;
    setConfirmDlg({
      title: `Quarantine ${redQ} degraded qubit${redQ === 1 ? '' : 's'}?`,
      body: 'Applies in this platform only. The vendor scheduler is not changed.',
      confirm: 'Quarantine',
      danger: true,
      onConfirm: async () => {
        setBusy(true);
        try { await api.applyHealthRouter(); load(); } finally { setBusy(false); setConfirmDlg(null); }
      },
    });
  };

  const toggleQuarantine = () => {
    const q = qubits.find((x) => x.qubit_index === selected);
    if (!q) return;
    const releasing = q.status === 'QUARANTINED';
    if (releasing) {
      setConfirmDlg({
        title: `Release quarantine · Q${q.qubit_index}?`,
        body: `${active.backend_id} · this platform only.`,
        confirm: 'Release quarantine',
        onConfirm: async () => {
          setBusy(true);
          try { await api.releaseQubit(active.backend_id, q.qubit_index); load(); selectQubit(q.qubit_index); } finally { setBusy(false); setConfirmDlg(null); }
        },
      });
      return;
    }
    setConfirmDlg({
      title: `Quarantine · Q${q.qubit_index}?`,
      body: `${active.backend_id} · this platform only. The vendor scheduler is not changed.`,
      confirm: 'Quarantine',
      danger: true,
      onConfirm: async () => {
        setBusy(true);
        try { await api.quarantineQubit(active.backend_id, q.qubit_index, 'operator advisory'); load(); selectQubit(q.qubit_index); } finally { setBusy(false); setConfirmDlg(null); }
      },
    });
  };

  if (!payload && !loadError) return <BoneyardSkeleton layout="grid" />;
  if (!payload) return <div className="page-stack"><ErrorState variant="panel" message={loadError} onRetry={load} /></div>;
  if (!backends.length) {
    return <EmptyState variant="panel" title="No health vectors" message="Collectors have not written backend health data yet." hint="Open Platform health, then refresh." />;
  }

  const selectedQubit = qubits.find((q) => q.qubit_index === selected);
  const selectedDetail = detail?.backend === active.backend_id && detail.index === selected ? detail : null;
  const shown = qubits.filter(visible).length;
  const physicsFlagCount = qubits.filter((q) => (q.physics_flags || []).length > 0).length;

  return (
    <div className="page-stack">
      <section className="hv-summary">
        <div className="card page-panel">
          <div className="hv-kpis">
            <div className="hv-kpi"><div className="hv-kpi__label">Qubits scored</div><div className="hv-kpi__value">{fleet.total - fleet.UNKNOWN}<span className="hv-kpi__of"> / {fleet.total}</span></div><div className="hv-kpi__sub">{fleet.UNKNOWN ? `${fleet.UNKNOWN} lack data` : `${backends.length} backends`}{physicsFlagCount ? ` · ${physicsFlagCount} data flags` : ''}</div></div>
            {['GREEN', 'YELLOW', 'RED'].map((s) => (
              <div key={s} className={`hv-kpi hv-kpi--${s}`}>
                <div className="hv-kpi__label">{STATE_TIER[s]}</div>
                <div className="hv-kpi__value">{fleet[s]}</div>
                <div className="hv-kpi__sub">{STATE_MEANING[s]}</div>
              </div>
            ))}
          </div>
          <div style={{ marginTop: 14 }}><StateBar counts={fleet} total={fleet.total} /></div>
          <div className="hv-actionbar">
            <span className="page-hint">{fleet.RED ? `${fleet.RED} degraded qubit${fleet.RED === 1 ? '' : 's'} can be quarantined.` : 'No degraded qubits to quarantine.'}</span>
            <InfoTooltip label="Advisory actions">Changes recommendations in this platform only. Unscored qubits have no telemetry.</InfoTooltip>
            {fleet.RED > 0 && (
              <button type="button" className="btn btn-primary btn--sm" onClick={applyRouter} disabled={busy}>
                {busy ? 'Applying…' : `Quarantine degraded (${fleet.RED})`}
              </button>
            )}
          </div>
        </div>

        <div className="card page-panel hv-backends" style={{ padding: 0 }}>
          {backends.map((b) => {
            const total = STATES.reduce((a, s) => a + (b.counts?.[s] || 0), 0);
            return (
              <button key={b.backend_id} type="button" className="hv-backend" aria-pressed={active?.backend_id === b.backend_id}
                onClick={() => selectBackend(b.backend_id)}>
                <div>
                  <div
                    className="hv-backend__name"
                    title={backendRegistryHoverTitle(formatBackendTitle(b), b.backend_id)}
                  >
                    {formatBackendTitle(b)}
                  </div>
                  <div className="hv-backend__id">{formatModalityLabel(b.qpu_modality)}</div>
                </div>
                <div>
                  {total ? <StateBar counts={b.counts} total={total} /> : <span className="page-hint">No qubits reported</span>}
                  <div className="hv-backend__nums">G {b.counts?.GREEN || 0} · Y {b.counts?.YELLOW || 0} · R {b.counts?.RED || 0}{b.counts?.UNKNOWN ? ` · ? ${b.counts.UNKNOWN}` : ''}</div>
                </div>
                <span className={`badge badge-${b.router === 'GREEN' ? 'healthy' : b.router === 'YELLOW' ? 'warning' : b.router === 'RED' ? 'critical' : 'info'}`} title="Routing advisory">{STATE_TIER[b.router] || b.router}</span>
              </button>
            );
          })}
        </div>
      </section>

      <section className="hv-workspace">
        <div className="card" style={{ padding: 0 }}>
          <div className="hv-toolbar">
            <div className="hv-toolbar__row hv-toolbar__row--title">
              <div className="hv-toolbar__title">
                <strong
                  className="hv-toolbar__name"
                  title={backendRegistryHoverTitle(formatBackendTitle(active), active.backend_id)}
                >
                  {formatBackendTitle(active)}
                </strong>
                <button type="button" className="hv-toolbar__link fs-link" onClick={() => nav({ pathname: buildBackendDetailsPath(active.backend_id), search: `?backend=${encodeURIComponent(active.backend_id)}` })}>Backend details</button>
              </div>
              <span className="hv-toolbar__count">{shown} / {qubits.length} qubits</span>
            </div>
            <div className="hv-toolbar__row hv-toolbar__row--filters">
              <label className="outline-field hv-toolbar__field">
                <span>Color by</span>
                <select className="input-control" value={colorBy} onChange={(e) => setColorBy(e.target.value)} aria-label="Color by">
                  {Object.entries(COLOR_MODES).map(([k, m]) => <option key={k} value={k}>{m.label}</option>)}
                </select>
              </label>
              <div className="hv-toolbar__states">
                <span className="hv-toolbar__states-label" id="hv-state-filter-label">Health state</span>
                <span className="hv-chips" role="group" aria-labelledby="hv-state-filter-label">
                  {['ALL', ...STATES].map((s) => (
                    <button key={s} type="button" className="hv-chip" aria-pressed={stateFilter === s} onClick={() => setStateFilter(s)}>{s === 'ALL' ? 'All' : STATE_TIER[s] || s}</button>
                  ))}
                </span>
              </div>
              <label className="outline-field hv-toolbar__field hv-toolbar__field--search">
                <span>Qubit index</span>
                <input maxLength={100} type="search" className="input-control" placeholder="e.g. 12" aria-label="Find qubit by index" value={search} onChange={(e) => setSearch(e.target.value)} />
              </label>
              <InfoTooltip label="Health scoring">
                <div className="hv-model-tip">
                  <p><strong>Vector H</strong> = F_limit, η_cal, δ_cal, C_exec · {payload.health_model_version}</p>
                  <ul>
                    <li>T1 floor: {active?.t1_crit_us ?? <Empty />} µs (per-backend alert rules){active?.threshold_profile?.modality ? ` · ${active.threshold_profile.modality}` : ''}</li>
                    <li>T2 alert floor: {active?.t2_crit_us ?? <Empty />} µs (not a standalone routing rule)</li>
                    <li>GREEN: η_cal ≤ {payload?.routing_gates?.eta_green_max ?? 1.2} and C_exec ≥ {payload?.routing_gates?.c_exec_min ?? 0.5}</li>
                    <li>YELLOW: η_cal &gt; {payload?.routing_gates?.eta_yellow_max ?? 1.5} or δ_cal &gt; {payload?.routing_gates?.delta_cal_yellow_min ?? 2}</li>
                    <li>RED: T1 below backend floor, environment CRITICAL, or any qubit RED</li>
                  </ul>
                  {active.confidence !== 'high' ? (
                    <p className="hv-model-tip__note">
                      Scoring confidence is &quot;{active.confidence}&quot;: some inputs are missing
                      {qubits.some((q) => q.missing_components?.length)
                        ? ` (${[...new Set(qubits.flatMap((q) => q.missing_components || []))].join(', ')})`
                        : ''}.
                    </p>
                  ) : null}
                </div>
              </InfoTooltip>
            </div>
          </div>

          {qubits.length === 0 ? (
            <EmptyState variant="panel" compact title="No qubit telemetry" message="This backend has no qubit records, so a health score cannot be calculated." />
          ) : (
            <>
              <div
                className="hv-grid"
                role="list"
                aria-label="Qubit health map"
                style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(44px, 1fr))' }}
              >
                {qubits.map((q) => {
                  const s = scale ? scale(q[mode.key]) : null;
                  const dim = !visible(q);
                  const hasPhysics = (q.physics_flags || []).length > 0;
                  const style = scale && s != null ? { background: rampColor(s) } : undefined;
                  return (
                    <button
                      key={q.qubit_index}
                      type="button"
                      role="listitem"
                      className={`hv-cell${dim ? ' hv-cell--dim' : ''}${hasPhysics ? ' hv-cell--physics' : ''}`}
                      data-state={scale && s != null ? undefined : q.state}
                      data-mode={scale ? 'metric' : undefined}
                      data-flag={scale ? q.state : undefined}
                      aria-current={selected === q.qubit_index}
                      aria-label={`Qubit ${q.qubit_index}, ${q.state}${mode.key ? `, ${mode.label} ${fmt(q[mode.key])}` : ''}`}
                      title={`Q${q.qubit_index} · ${q.state}${hasPhysics ? ` · ${(q.physics_flags || []).join(', ')}` : ''}${mode.key ? ` · ${mode.label} ${fmt(q[mode.key])}` : ''}`}
                      style={style}
                      onClick={() => selectQubit(q.qubit_index)}
                    >
                      {q.qubit_index}
                    </button>
                  );
                })}
              </div>
              <div className="hv-legend">
                {mode.key ? (
                  <>
                    <span>{mode.higherIsBetter ? 'worse' : 'better'}</span><span className="hv-ramp" /><span>{mode.higherIsBetter ? 'better' : 'worse'}</span>
                    <span>◆ red · ● yellow marker = router state · hatched = no value</span>
                  </>
                ) : STATES.map((s) => <span key={s}><i style={{ background: stateColor(s) }} />{STATE_TIER[s] || s}</span>)}
              </div>
            </>
          )}
        </div>

        <ChartPanel
          title="Coherence vs readout error"
          titleTo={active?.backend_id ? buildDriftInvestigationLocation({ backendId: active.backend_id }) : '/app/telemetry/drift'}
          question="T1 and readout outliers across the selected backend."
          sourceKind="derived"
          state={scatter.series.some((s) => s.data.length) ? 'ready' : 'empty'}
          emptyMessage="No qubits have both T1 and readout-error values."
          provenanceDetail="Use the qubit map above — each cell opens the insight panel for that qubit."
          minHeight={320}
          tableAlternative="Use the qubit map above — each cell opens the insight panel for that qubit."
        >
          <QtECharts
            option={scatter}
            style={{ height: 320, width: '100%' }}
            onEvents={{ click: (p) => p?.data?.qubit != null && selectQubit(p.data.qubit) }}
          />
        </ChartPanel>
      </section>

      <InsightModal
        open={selected != null && !!selectedQubit}
        size="xl"
        title={selectedQubit ? `${formatBackendTitle(active)} · Q${selectedQubit.qubit_index}` : ''}
        onClose={() => selectQubit(null)}
        footer={selectedQubit && (
          <div className="hv-drawer-actions">
            <nav className="link-row" aria-label="Related workspaces">
              <button type="button" className="fs-link" style={{ background: 'none', border: 0, cursor: 'pointer', padding: 0 }} onClick={() => nav(buildBackendDetailsPath(active.backend_id, 'qubits'))}>Backend qubits</button>
              <button type="button" className="fs-link" style={{ background: 'none', border: 0, cursor: 'pointer', padding: 0 }} onClick={() => nav(buildDriftInvestigationLocation({ backendId: active.backend_id }))}>Drift analysis</button>
              <button type="button" className="fs-link" style={{ background: 'none', border: 0, cursor: 'pointer', padding: 0 }} onClick={() => nav(buildBackendDetailsPath(active.backend_id, 'calibration'))}>Calibration</button>
            </nav>
            <button type="button" className="btn btn-primary" onClick={toggleQuarantine}>
              {selectedQubit.status === 'QUARANTINED' ? 'Release quarantine' : 'Quarantine'}
            </button>
          </div>
        )}
      >
        {selectedQubit && (
          <QubitDrawerBody qubit={selectedQubit} detail={selectedDetail} />
        )}
      </InsightModal>

      {confirmDlg && (
        <ConfirmDialog
          dlg={confirmDlg}
          busy={busy}
          onCancel={() => !busy && setConfirmDlg(null)}
          onConfirm={confirmDlg.onConfirm}
        />
      )}
    </div>
  );
};

/** The same qubit popup, opened from another page without leaving it. */
export function QubitHealthModal({ backendId, title, qubit, onClose }) {
  const [detail, setDetail] = useState(null);
  const index = qubit?.qubit_index;
  useEffect(() => {
    setDetail(null);
    if (index == null) return undefined;
    let live = true;
    Promise.all([
      api.getHealthExplainQubit(backendId, index).catch(() => null),
      api.getQubitHistory(backendId, index).catch(() => null),
      api.getQubitDetail(backendId, index).catch(() => null),
    ]).then(([explain, history, qubitRecord]) => { if (live) setDetail({ explain, history, qubitRecord }); });
    return () => { live = false; };
  }, [backendId, index]);
  return (
    <InsightModal open={!!qubit} size="xl" title={qubit ? `${title} · Q${index}` : ''} onClose={onClose}>
      {qubit && <QubitDrawerBody qubit={qubit} detail={detail} />}
    </InsightModal>
  );
}
