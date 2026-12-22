import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { QtECharts } from '../components/observability/QtECharts.jsx';
import { ArrowLeft, HeartPulse, History, TrendingUp } from 'lucide-react';
import '../components/ui/IconAction.css';
import { api, fetchApi } from '../services/api';
import { formatISTTime } from '../utils/time';
import { BoneyardSkeleton } from '../components/ui/Skeleton';
import { RefreshButton } from '../components/ui/RefreshButton.jsx';
import { useTheme } from '../components/ui/ThemeProvider';
import { usePageActions } from '../context/PageActionsContext.jsx';
import { useAppScope } from '../hooks/useAppScope.js';
import { EmptyState } from '../components/observability/EmptyState.jsx';
import { ErrorState } from '../components/observability/ErrorState.jsx';
import { ChartPanel } from '../components/observability/ChartPanel.jsx';
import { PageRelatedLink, PageRelatedNav } from '../components/observability/PageRelatedNav.jsx';
import { baseTooltip, getChartTheme, getChartSemanticColors } from '../components/observability/chartTheme.js';
import { BACKEND_WORKSPACE_TABS } from '../lib/investigationLinks.js';
import { STATES, STATE_GLYPH, STATE_TIER, ageMinutes, formatAge, isStale, lineageOf, median, modalityName, num, providerName, scopeSearch, useProviderLineage } from './backendUtils.js';
import {
  backendRegistryHoverTitle,
  GATE_ERROR_PROVENANCE,
  QUBIT_HEALTH_MINI_MAP_HELP,
  QUBIT_MAP_LEGEND_HELP,
  Sparkline,
  StateBar,
  LineageTag,
  StatusText,
} from './backendCommon.jsx';
import { InfoTooltip } from '../components/observability/InfoTooltip.jsx';
import { formatBackendTitle, formatEnumLabel, formatJobLabels, isOperatorHiddenLineage } from '../lib/displayLabels.js';
import { ListPager } from '../components/observability/ListPager.jsx';
import { unableToLoad, unableToLoadLabel } from '../constants/messages.js';
import { formatWaitFromResolved, resolveWaitSeconds } from '../lib/queueWaitDisplay.js';
import { CouplingGraphPreview } from '../components/backends/CouplingGraphPreview.jsx';
import { QubitHealthModal } from './ResourceHealth.jsx';
import './BackendDetails.css';
import { Empty } from '../components/ui/Empty.jsx';
import { CalibrationChanges } from '../components/backends/CalibrationChanges.jsx';
import { Reservations } from '../components/backends/Reservations.jsx';

// Below this, an availability percentage describes too little of the window to be shown.
const MIN_COVERAGE_PCT = 10;

const TAB_LABEL = { overview: 'Overview', qubits: 'Qubits', calibration: 'Calibration', connectivity: 'Connectivity', execution: 'Execution' };
const PAGE_SIZE = 25;
const JOB_PAGE_SIZE = 15;
const label = (k) => formatEnumLabel(k);

/** Durations arrive in µs; trapped-ion T1 is seconds-scale. */
const fmtDur = (us) => {
  if (us == null || !Number.isFinite(us)) return '—';
  if (us >= 1e6) return `${(us / 1e6).toFixed(1)} s`;
  if (us >= 1e3) return `${(us / 1e3).toFixed(1)} ms`;
  return `${us.toFixed(1)} µs`;
};

function histogram(values, bins = 16) {
  const v = values.filter((x) => x != null && Number.isFinite(x));
  if (!v.length) return null;
  const lo = Math.min(...v);
  const hi = Math.max(...v);
  const w = (hi - lo) / bins || 1e-9;
  const counts = Array(bins).fill(0);
  v.forEach((x) => { counts[Math.min(bins - 1, Math.floor((x - lo) / w))] += 1; });
  return { lo, w, counts, n: v.length, med: median(v) };
}

function GateHistogram({ title, values, provenanceDetail = GATE_ERROR_PROVENANCE }) {
  const { resolved } = useTheme();
  const th = getChartTheme(resolved === 'dark');
  const h = useMemo(() => histogram(values), [values]);
  const flat = h && h.counts.filter(Boolean).length === 1;
  const option = useMemo(() => {
    if (!h) return null;
    const sem = getChartSemanticColors();
    return {
      grid: { left: 44, right: 12, top: 12, bottom: 44 },
      tooltip: { ...baseTooltip(resolved === 'dark'), trigger: 'axis', axisPointer: { type: 'shadow' } },
      xAxis: {
        type: 'category', name: 'Error rate', nameLocation: 'middle', nameGap: 30, nameTextStyle: { color: th.textColor },
        data: h.counts.map((_, i) => `${((h.lo + h.w * i) * 100).toFixed(2)}%`),
        axisLabel: { color: th.textColor, fontSize: 10, interval: 3 }, axisLine: { lineStyle: { color: th.axisLine } },
      },
      yAxis: { type: 'value', name: 'Qubits', nameTextStyle: { color: th.textColor }, minInterval: 1, axisLabel: { color: th.textColor }, splitLine: { lineStyle: { color: th.splitColor } } },
      series: [{ type: 'bar', data: h.counts, itemStyle: { color: sem.accent }, barCategoryGap: '8%' }],
    };
  }, [h, th, resolved]);
  return (
    <ChartPanel
      title={title}
      question={h ? `Median ${(h.med * 100).toFixed(3)}% · ${h.n} qubits` : undefined}
      provenanceDetail={provenanceDetail}
      sourceKind="derived"
      state={h && !flat ? 'ready' : 'empty'}
      emptyTitle={flat ? 'No spread across qubits' : 'No fidelity data'}
      emptyMessage={flat ? `All ${h.n} qubits report the same error (${(h.med * 100).toFixed(3)}%), so there is no distribution to plot.` : 'Health vector has no fidelity for this backend.'}
      minHeight={220}
      tableAlternative={null}
    >
      {option && <QtECharts option={option} style={{ height: 220 }} />}
    </ChartPanel>
  );
}

export const BackendDetails = ({ backendId, workspaceTab = 'overview', onWorkspaceTabChange, onBack }) => {
  const nav = useNavigate();
  const activeTab = BACKEND_WORKSPACE_TABS.includes(workspaceTab) ? workspaceTab : 'overview';
  const { hours } = useAppScope();
  const scope = scopeSearch(backendId, hours);
  const lineage = useProviderLineage();
  const { setActions, clearActions } = usePageActions();

  const [d, setD] = useState(null);
  const [state, setState] = useState('loading'); // loading | ready | notfound | error
  const [lastRefresh, setLastRefresh] = useState(null);
  const [qSort, setQSort] = useState({ key: 'qubit_index', dir: 'asc' });
  const [qSearch, setQSearch] = useState('');
  const [qState, setQState] = useState('ALL');
  const [qPage, setQPage] = useState(0);
  const [jPage, setJPage] = useState(1);

  const load = useCallback(async () => {
    if (!backendId) return;
    const forId = backendId;
    setState('loading');
    let backend;
    try {
      backend = await api.getBackendDetail(forId);
    } catch (e) {
      if (forId !== backendId) return;
      setState(/404|not found/i.test(String(e?.message)) ? 'notfound' : 'error');
      return;
    }
    if (forId !== backendId) return;
    if (!backend) { setState('notfound'); return; }
    const names = ['status', 'qubits', 'calibration', 'calibration history', 'connectivity', 'jobs', 'queue', 'telemetry', 'qubit health', 'alerts', 'availability', 'calibration cadence'];
    const res = await Promise.allSettled([
      api.getBackendStatus(backendId),
      api.getBackendQubits(backendId),
      api.getBackendCalibration(backendId),
      api.getCalibrationHistory(backendId),
      api.getBackendConnectivity(backendId),
      api.getJobs(backendId),
      api.getBackendQueue(backendId),
      api.getBackendTelemetry(backendId),
      api.getHealthVector(),
      fetchApi('/alerts?limit=500'), // API cannot filter by backend; filter client-side
      api.getBackendAvailability(backendId),
      api.getBackendCalibrationCadence(backendId),
    ]);
    const failed = [];
    const v = (i) => { if (res[i].status === 'fulfilled') return res[i].value; failed.push(names[i]); return null; };
    const [status, qubits, calibration, calHist, conn, jobs, queue, telemetry, hvAll, alerts, availability, cadence] = names.map((_, i) => v(i));
    if (forId !== backendId) return;
    const hv = (hvAll?.backends || []).find((b) => b.backend_id === forId) || null;
    const infra = backend.provider_id === 'cdac_quantum'
      ? await api.getClassicalInfra(forId).catch(() => null) : null;
    const iq = await api.getIngestionQuality(5, backend.provider_id).catch(() => null);
    const ingestionQuality = iq?.reports?.[0] ?? null;
    setD({
      backend, status, qubits: qubits || [], calibration, calHist: calHist || [], conn: conn || [], jobs: jobs || [],
      queue, telemetry: telemetry || [], hv, infra, failed,
      alerts: (alerts || []).filter((a) => a.backend_id === forId),
      alertsOk: !!alerts,
      availability,
      cadence,
      ingestionQuality,
    });
    if (forId !== backendId) return;
    setLastRefresh(new Date());
    setState('ready');
  }, [backendId]);

  useEffect(() => { setD(null); setState('loading'); setQPage(0); setJPage(1); load(); }, [load]);
  useEffect(() => {
    setActions(<RefreshButton onClick={load} lastRefreshAt={lastRefresh} label="Refresh backend" />);
    return () => clearActions();
  }, [load, lastRefresh, setActions, clearActions]);

  const hvQubits = useMemo(() => d?.hv?.qubits || [], [d]);
  const qubitRows = useMemo(() => {
    if (!d) return [];
    const byIdx = Object.fromEntries(hvQubits.map((q) => [q.qubit_index, q]));
    return d.qubits.map((q) => {
      const mm = q.modality_metrics || {};
      return {
        qubit_index: q.qubit_index,
        state: byIdx[q.qubit_index]?.state || 'UNKNOWN',
        status: q.status,
        t1: q.latest_t1,
        t2: q.latest_t2,
        readout: q.latest_readout_error,
        roPrep1: mm.prob_meas0_prep1,
        roPrep0: mm.prob_meas1_prep0,
        physics: (byIdx[q.qubit_index]?.physics_flags || []).join(', '),
        f2q: byIdx[q.qubit_index]?.F_2q,
        reasons: (byIdx[q.qubit_index]?.reasons || []).join('; '),
      };
    });
  }, [d, hvQubits]);

  const worstQubits = useMemo(() => {
    const rank = { RED: 0, YELLOW: 1, GREEN: 2, UNKNOWN: 3 };
    return qubitRows.toSorted((a, b) => (rank[a.state] ?? 9) - (rank[b.state] ?? 9) || a.qubit_index - b.qubit_index).slice(0, 12);
  }, [qubitRows]);

  const [qubitOpen, setQubitOpen] = useState(null);
  const openQubit = (idx) => setQubitOpen(idx);

  if (!backendId) {
    return <EmptyState variant="panel" title="No backend selected" message="Choose a backend from the library to open its workspace." action={<Link className="btn btn-primary" to="/app/backends/inventory">Open library</Link>} />;
  }
  if (state === 'loading') return <BoneyardSkeleton layout="backend" />;
  if (state === 'notfound') return <EmptyState variant="panel" title={`Backend “${backendId}” not found`} message="This backend is not registered. Check the identifier or return to the registry." action={<Link className="btn btn-primary" to="/app/backends/inventory">Back to inventory</Link>} />;
  if (state === 'error' || !d) return <ErrorState variant="panel" message={unableToLoad('this backend workspace')} onRetry={load} />;

  const { backend, status, calibration, conn, jobs, queue, telemetry, hv, infra, alerts } = d;
  const src = lineageOf(lineage.map, backend.provider_id);
  const lastTs = telemetry.length ? telemetry[telemetry.length - 1].timestamp : status?.updated_at;
  const age = ageMinutes(lastTs);
  const stale = isStale(age);
  const activeAlerts = alerts.filter((a) => a.status === 'ACTIVE');
  const pendingSeries = telemetry.slice(-60).map((t) => t.pending_jobs);
  const waitSeries = telemetry.slice(-60).map((t) => t.estimated_wait_time);
  const pending = queue?.pending_jobs ?? status?.pending_jobs;
  const wait = queue?.estimated_wait_time ?? status?.estimated_wait_time;
  const waitResolved = resolveWaitSeconds(pending, wait, null);
  const waitFmt = formatWaitFromResolved(waitResolved, pending);
  const logicalAllToAll = (backend.topology_type || '') === 'all_to_all' && backend.backend_type === 'simulator';
  const alertByType = activeAlerts.reduce((acc, a) => {
    const k = a.alert_type || 'OTHER';
    acc[k] = (acc[k] || 0) + 1;
    return acc;
  }, {});
  const t1Med = median(d.qubits.map((q) => q.latest_t1));
  const roMed = median(d.qubits.map((q) => q.latest_readout_error));
  const calAgeH = calibration?.calibration_age;
  const link = (path) => `${path}${scope}`;

  const events = [
    ...alerts.map((a) => ({ id: a.alert_id, ts: a.detected_at, text: `${a.alert_type} · ${a.message}`, sev: a.severity, tail: a.status })),
    ...d.calHist.toSorted((a, b) => parseTs(b.calibration_timestamp) - parseTs(a.calibration_timestamp)).slice(0, 5).map((c) => ({ id: `cal-${c.id}`, ts: c.calibration_timestamp, text: `Calibration ${c.calibration_identifier || ''} recorded (${c.freshness_status})`, tail: 'CALIBRATION' })),
  ].sort((a, b) => (parseTs(b.ts) - parseTs(a.ts))).slice(0, 8);

  const needle = qSearch.trim().toLowerCase().replace(/^q/, '');
  const qFiltered = qubitRows
    .filter((q) => (qState === 'ALL' || q.state === qState) && (!needle || String(q.qubit_index) === needle))
    .sort((a, b) => {
      const av = a[qSort.key]; const bv = b[qSort.key];
      if (av == null) return 1;
      if (bv == null) return -1;
      const c = typeof av === 'number' ? av - bv : String(av).localeCompare(String(bv));
      return qSort.dir === 'asc' ? c : -c;
    });
  const qPages = Math.max(1, Math.ceil(qFiltered.length / PAGE_SIZE));
  const qp = Math.min(qPage, qPages - 1);
  const qShown = qFiltered.slice(qp * PAGE_SIZE, (qp + 1) * PAGE_SIZE);
  const sortBtn = (key, text, right) => (
    <th scope="col" className={right ? 'bk-r' : undefined} aria-sort={qSort.key === key ? (qSort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}>
      <button type="button" className="bk-th" data-active={qSort.key === key}
        onClick={() => { setQPage(0); setQSort((s) => (s.key === key ? { key, dir: s.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: 'asc' })); }}>
        {text}<span aria-hidden>{qSort.key === key ? (qSort.dir === 'asc' ? '▲' : '▼') : '↕'}</span>
      </button>
    </th>
  );

  // gate error = 1 - fidelity (health vector is per-qubit; API exposes no per-gate table)
  const err1 = hvQubits.map((q) => (q.F_1q != null ? 1 - q.F_1q : null));
  const err2 = hvQubits.map((q) => (q.F_2q != null ? 1 - q.F_2q : null));
  const ext = backend.modality_extensions && typeof backend.modality_extensions === 'object' ? Object.entries(backend.modality_extensions) : [];
  const degree = {};
  conn.forEach((e) => { degree[e.source_qubit] = (degree[e.source_qubit] || 0) + 1; degree[e.target_qubit] = (degree[e.target_qubit] || 0) + 1; });
  const degs = Object.values(degree);
  const unlinked = Math.max(0, (backend.qubit_count || 0) - degs.length);
  const jobCounts = jobs.reduce((m, j) => ({ ...m, [j.status]: (m[j.status] || 0) + 1 }), {});
  const jPages = Math.max(1, Math.ceil(jobs.length / JOB_PAGE_SIZE));
  const jCur = Math.min(jPage, jPages);
  const jobsShown = jobs.slice((jCur - 1) * JOB_PAGE_SIZE, jCur * JOB_PAGE_SIZE);
  const calHistSorted = d.calHist.toSorted((a, b) => parseTs(b.calibration_timestamp) - parseTs(a.calibration_timestamp));
  const secErr = (name) => d.failed.includes(name);

  const topologyHref = link('/app/telemetry/topology');

  return (
    <div className="page-stack bd-workspace">
      <div className="bd-workspace-shell">
      <header className="card bd-head">
        {onBack ? (
          <nav className="bd-back" aria-label="Back to inventory">
            <PageRelatedLink onClick={onBack}>
              <ArrowLeft size={14} aria-hidden style={{ marginInlineEnd: 4, verticalAlign: 'middle' }} />
              Back to inventory
            </PageRelatedLink>
          </nav>
        ) : null}
        <div className="bd-head__row">
          <div className="bd-head__id">
            <h2 className="bd-title">{formatBackendTitle(backend)}</h2>
            <p className="bd-meta" title={backendRegistryHoverTitle(formatBackendTitle(backend), backend.backend_id)}>
              {[providerName(backend.provider_id), modalityName(backend.qpu_modality), `${backend.qubit_count} qubits`,
                backend.quantum_volume ? `QV ${backend.quantum_volume}` : null,
                backend.clops ? `CLOPS ${backend.clops}` : null].filter(Boolean).join(' · ')}
            </p>
          </div>
          <nav className="bd-icons" aria-label="Related views">
            <Link className="ia" data-tip="Ops timeline" aria-label="Ops timeline" to={link('/app/investigate/timeline')}><History size={16} aria-hidden /></Link>
            <Link className="ia" data-tip="Resource health" aria-label="Resource health" to={link('/app/resources/health')}><HeartPulse size={16} aria-hidden /></Link>
            <Link className="ia" data-tip="Drift" aria-label="Drift" to={link('/app/telemetry/drift')}><TrendingUp size={16} aria-hidden /></Link>
          </nav>
        </div>
        <dl className="bd-facts">
          <div><dt>Reachability</dt><dd><StatusText status={backend.operational_status} /></dd></div>
          <div>
            <dt>Health</dt>
            <dd>
              {hv?.router ? <span className="bd-routing" data-s={hv.router}>{STATE_TIER[hv.router] || formatEnumLabel(hv.router)}</span> : <Empty />}
              {hv?.counts?.UNKNOWN > 0 && hv.router !== 'UNKNOWN' ? <span className="bd-facts__sub"> {hv.counts.UNKNOWN} unscored</span> : null}
            </dd>
          </div>
          {src && !isOperatorHiddenLineage(src) && lineage.loaded ? <div><dt>Data source</dt><dd><LineageTag lineage={src} compact /></dd></div> : null}
          <div><dt>Telemetry</dt><dd className={stale ? 'bd-facts--warn' : undefined}>{stale ? 'Stale' : 'Fresh'} · {formatAge(age)} ago</dd></div>
          {calibration?.freshness_status ? <div><dt>Calibration</dt><dd>{formatEnumLabel(calibration.freshness_status)}</dd></div> : null}
          {d.ingestionQuality ? (
            <div>
              <dt>Ingestion</dt>
              <dd>
                <button type="button" className="bd-facts__link" onClick={() => nav('/app/admin/collectors')}>
                  {formatEnumLabel(d.ingestionQuality.quality_outcome || d.ingestionQuality.status)}
                  {d.ingestionQuality.completeness_pct != null ? ` · ${d.ingestionQuality.completeness_pct}%` : ''}
                </button>
              </dd>
            </div>
          ) : null}
          <div>
            <dt>Active alerts</dt>
            <dd>{activeAlerts.length ? <Link className="bd-facts__link" to={link('/app/alerts')}>{activeAlerts.length} open</Link> : 'None'}</dd>
          </div>
        </dl>
      </header>

      {(d.failed.length > 0 || lineage.error) && (
        <p className="bk-note" role="status">Partial data: {[...d.failed, ...(lineage.error ? ['adapter lineage'] : [])].join(', ')} could not load. Affected sections say so.</p>
      )}

      <div className="bd-tabs bd-tabs--sticky" role="tablist" aria-label="Backend workspace">
        {BACKEND_WORKSPACE_TABS.map((tab) => (
          <button key={tab} type="button" role="tab" id={`bd-tab-${tab}`} aria-selected={activeTab === tab} aria-controls="bd-panel" tabIndex={activeTab === tab ? 0 : -1}
            className="bd-tab" onClick={() => onWorkspaceTabChange?.(tab)}
            onKeyDown={(e) => {
              const i = BACKEND_WORKSPACE_TABS.indexOf(tab);
              const n = e.key === 'ArrowRight' ? i + 1 : e.key === 'ArrowLeft' ? i - 1 : null;
              if (n == null) return;
              const next = BACKEND_WORKSPACE_TABS[(n + BACKEND_WORKSPACE_TABS.length) % BACKEND_WORKSPACE_TABS.length];
              onWorkspaceTabChange?.(next);
              requestAnimationFrame(() => document.getElementById(`bd-tab-${next}`)?.focus());
            }}>
            {TAB_LABEL[tab]}
          </button>
        ))}
      </div>
      </div>

      <div id="bd-panel" role="tabpanel" aria-labelledby={`bd-tab-${activeTab}`} className="page-stack bd-workspace-body">
        {activeTab === 'overview' && (
          <>
            <section className="bk-kpis bd-overview-kpis" aria-label="Key metrics">
              <div className="bk-kpi bd-spark-kpi">
                <div className="bk-kpi__label">Pending jobs</div>
                <div className="bk-kpi__value">{pending ?? <Empty />}</div>
                <Sparkline values={pendingSeries} label="Pending jobs" />
              </div>
              <div className="bk-kpi bd-spark-kpi">
                <div className="bk-kpi__label">Est. wait</div>
                <div className="bk-kpi__value" title={waitFmt.title}>{waitFmt.text}</div>
                <Sparkline values={waitSeries} label="Estimated wait" />
                <div className="bk-kpi__sub">{waitResolved.inferred ? 'Inferred from history' : 'Queue status snapshot'}</div>
              </div>
              <div className="bk-kpi">
                <div className="bk-kpi__label">Median T1</div>
                <div className="bk-kpi__value">{fmtDur(t1Med)}</div>
                <div className="bk-kpi__sub">Latest snapshot{backend.backend_type === 'simulator' ? ' · modeled noise parameter' : ''}</div>
              </div>
              <div className="bk-kpi">
                <div className="bk-kpi__label">Median readout error</div>
                <div className="bk-kpi__value">{roMed != null ? `${(roMed * 100).toFixed(2)}%` : '—'}</div>
                <div className="bk-kpi__sub">Latest snapshot</div>
              </div>
              <div className="bk-kpi">
                <div className="bk-kpi__label">Calibration age</div>
                <div className="bk-kpi__value">{calAgeH != null ? `${num(calAgeH, 1)} h` : '—'}</div>
                <div className="bk-kpi__sub">{calibration?.freshness_status ? formatEnumLabel(calibration.freshness_status) : (secErr('calibration') ? unableToLoadLabel('calibration') : 'No calibration record')}</div>
              </div>
              <div className={`bk-kpi${d.availability?.current_state === 'DOWN' ? ' bk-kpi--warn' : ''}`}>
                <div className="bk-kpi__label">Availability (7 d)</div>
                <div className="bk-kpi__value">{d.availability?.availability_pct != null && d.availability.coverage_pct >= MIN_COVERAGE_PCT ? `${num(d.availability.availability_pct, 2)}%` : '—'}</div>
                <div className="bk-kpi__sub">
                  {d.availability
                    ? (d.availability.status === 'NO_DATA' ? 'No samples in window'
                      : d.availability.coverage_pct < MIN_COVERAGE_PCT
                        ? `Too little data: ${num(d.availability.coverage_pct, 1)}% of window sampled`
                        : `${d.availability.outage_count} outage${d.availability.outage_count === 1 ? '' : 's'} · ${num(d.availability.coverage_pct, 0)}% of window sampled`)
                    : unableToLoadLabel('availability')}
                </div>
              </div>
              <div className={`bk-kpi${d.cadence?.status === 'OVERDUE' ? ' bk-kpi--warn' : ''}`}>
                <div className="bk-kpi__label">Calibration cadence</div>
                <div className="bk-kpi__value">{d.cadence?.median_interval_hours != null ? `every ${num(d.cadence.median_interval_hours, 1)} h` : '—'}</div>
                <div className="bk-kpi__sub">
                  {d.cadence
                    ? (d.cadence.status === 'OVERDUE' ? `Overdue by ${num(d.cadence.overdue_hours, 1)} h`
                      : d.cadence.status === 'REGULAR' ? 'On schedule'
                        : 'Not enough history yet')
                    : unableToLoadLabel('calibration cadence')}
                </div>
              </div>
            </section>

            <div className="bd-grid">
              <section className="card bd-panel" aria-label="Active alerts">
                <h3>Active alerts <Link className="bd-link" to={link('/app/alerts')}>All alerts</Link></h3>
                {!d.alertsOk ? <ErrorState variant="inline" message={unableToLoad('alerts for this backend')} onRetry={load} />
                  : activeAlerts.length === 0 ? <p className="page-hint">No active alerts for this backend.</p> : (
                    <>
                    {Object.keys(alertByType).length > 1 && (
                      <ul className="bd-alert-groups" aria-label="Alert summary by type">
                        {Object.entries(alertByType).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([t, n]) => (
                          <li key={t}><span className="bd-alert-groups__type">{t.replace(/_/g, ' ')}</span><span className="bd-num">{n}</span></li>
                        ))}
                      </ul>
                    )}
                    <ul className="bd-list">
                      {activeAlerts.slice(0, 6).map((a) => (
                        <li key={a.alert_id}>
                          <span className="bd-list__main">
                            <span className="bd-sev" data-s={a.severity}>
                              <span aria-hidden>{a.severity === 'CRITICAL' ? '◆' : '▲'}</span>
                              {a.severity}
                            </span>
                            <span>{a.message}</span>
                          </span>
                          <span className="bd-list__time">{formatAge(ageMinutes(a.detected_at))} ago</span>
                        </li>
                      ))}
                      {activeAlerts.length > 6 && <li><span className="page-hint">+ {activeAlerts.length - 6} more</span></li>}
                    </ul>
                    </>
                  )}
              </section>

              <section className="card bd-panel" aria-label="Recent events">
                <h3>Recent events <Link className="bd-link" to={link('/app/investigate/timeline')}>Timeline</Link></h3>
                {events.length === 0 ? <p className="page-hint">No alerts or calibrations recorded.</p> : (
                  <ul className="bd-list">
                    {events.map((e) => (
                      <li key={e.id}>
                        <span className="bd-list__main">{e.sev && <span className="bd-sev" data-s={e.sev}>{e.sev}</span>}{e.text}</span>
                        <span className="bd-list__time" title={formatISTTime(e.ts)}>{formatAge(ageMinutes(e.ts))} ago · {e.tail}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              <Reservations backendId={backendId} />

              <section className="card bd-panel" aria-label="Specifications">
                <h3>Specifications</h3>
                <dl className="bd-props">
                  <dt>Topology</dt><dd>{label(backend.topology_type || '—')}</dd>
                  <dt>Native gates</dt><dd>{backend.basis_gates?.join(', ') || <Empty />}</dd>
                  <dt>Config version</dt><dd>{backend.configuration_version || <Empty />}</dd>
                  <dt>Status message</dt><dd>{status?.status_message || backend.status_message || <Empty />}</dd>
                  {ext.map(([k, val]) => (<React.Fragment key={k}><dt>{label(k)}</dt><dd>{String(val)}</dd></React.Fragment>))}
                </dl>
              </section>

              <section className="card bd-panel" aria-label="Qubit health">
                <h3>Qubit health <Link className="bd-link" to={link('/app/resources/health')}>Resource health</Link></h3>
                {hv?.counts ? <StateBar counts={hv.counts} label={backend.backend_name} /> : <p className="page-hint">{secErr('qubit health') ? unableToLoad('qubit health scores') : 'No health vector for this backend.'}</p>}
                {infra?.telemetry_source === 'simulated:param_hpc' ? (
                  <p className="page-hint">Example host metrics, not live PARAM cluster readings.</p>
                ) : null}
                {infra && (
                  <dl className="bd-props" style={{ marginTop: 14 }}>
                    <dt>CPU</dt><dd>{infra.cpu_util_pct}% · {infra.mpi_ranks_active} MPI ranks</dd>
                    <dt>Cluster memory</dt><dd>{infra.memory_used_gib} / {infra.memory_cap_gib} GiB allocated</dd>
                    {infra.statevector_theory_bytes != null && (
                      <><dt>Statevector (theory)</dt><dd title="Theoretical RAM for a full exact 2^n statevector — not installed cluster memory">{(infra.statevector_theory_bytes / (1024 ** 4)).toExponential(2)} TiB for {infra.qubits_simulated || backend.qubit_count} qubits</dd></>
                    )}
                    <dt>GPU</dt><dd>{infra.gpu_util_pct}% avg · {infra.gpu_count} devices</dd>
                  </dl>
                )}
              </section>
            </div>
          </>
        )}

        {activeTab === 'qubits' && (
          d.qubits.length === 0 ? (
            <EmptyState variant="panel" title={secErr('qubits') ? unableToLoadLabel('qubit records') : 'No qubit records'} message={secErr('qubits') ? 'Use Refresh on the page header.' : 'This backend has no qubit telemetry (simulators may not report per-qubit data).'} />
          ) : (
            <>
              <section className="card bd-panel" aria-label="Qubit map">
                <h3>
                  <span className="bd-panel__title-group">
                    Qubit map
                    <Link className="bd-link" to={link('/app/resources/health')}>Open in Resource health</Link>
                    <InfoTooltip label="Qubit map legend" align="start">{QUBIT_MAP_LEGEND_HELP}</InfoTooltip>
                  </span>
                </h3>
                <div className="bd-hm bd-hm--workspace">
                  {qubitRows.map((q) => (
                    <button type="button" key={q.qubit_index} className="bd-cell" data-s={q.state} onClick={() => openQubit(q.qubit_index)} title={`Q${q.qubit_index} · ${q.state} · T1 ${fmtDur(q.t1)}`} aria-label={`Qubit ${q.qubit_index}, ${q.state}`}>{q.qubit_index}</button>
                  ))}
                </div>
                <div className="bd-legend">
                  {STATES.map((s) => <span key={s}>{STATE_GLYPH[s]} {STATE_TIER[s]}{s === 'YELLOW' ? ' (dot marker)' : s === 'RED' ? ' (diamond marker)' : s === 'UNKNOWN' ? ' (hatched)' : ''}</span>)}
                </div>
              </section>

              <section className="card" style={{ padding: 0 }}>
                <div className="bk-toolbar">
                  <label className="outline-field">
                    <span>Qubit</span>
                    <input maxLength={100} type="search" className="input-control" placeholder="#" aria-label="Find qubit by index" value={qSearch} onChange={(e) => { setQSearch(e.target.value); setQPage(0); }} />
                  </label>
                  <label className="outline-field">
                    <span>State</span>
                    <select className="input-control" value={qState} onChange={(e) => { setQState(e.target.value); setQPage(0); }}>
                      <option value="ALL">All</option>{STATES.map((s) => <option key={s} value={s}>{STATE_TIER[s]}</option>)}
                    </select>
                  </label>
                  <span className="bk-muted bk-toolbar__count" aria-live="polite">{qFiltered.length} of {qubitRows.length} qubits</span>
                </div>
                <div className="bk-tablewrap">
                  <table className="bk-table">
                    <caption className="bk-sr">Qubits for {backend.backend_name}</caption>
                    <thead><tr>{sortBtn('qubit_index', 'Qubit')}{sortBtn('state', 'Health')}{sortBtn('status', 'Status')}{sortBtn('t1', 'T1', true)}{sortBtn('t2', 'T2', true)}{sortBtn('readout', 'Readout err', true)}<th scope="col" title="P(0|1) when ingested">P(0|1)</th><th scope="col" title="P(1|0) when ingested">P(1|0)</th><th scope="col">Data flags</th>{sortBtn('f2q', '2Q fidelity', true)}<th scope="col">Reason</th></tr></thead>
                    <tbody>
                      {qShown.length === 0 && <tr><td colSpan={11} className="bk-muted">No qubits match.</td></tr>}
                      {qShown.map((q) => (
                        <tr key={q.qubit_index}>
                          <td><button type="button" className="bk-link" onClick={() => openQubit(q.qubit_index)}>Q{q.qubit_index}</button></td>
                          <td>{STATE_GLYPH[q.state]} {STATE_TIER[q.state]}</td>
                          <td>{q.status || <Empty />}</td>
                          <td className="bk-r">{fmtDur(q.t1)}</td>
                          <td className="bk-r">{fmtDur(q.t2)}</td>
                          <td className="bk-r">{q.readout != null ? `${(q.readout * 100).toFixed(2)}%` : '—'}</td>
                          <td className="bk-r">{q.roPrep1 != null ? `${(q.roPrep1 * 100).toFixed(2)}%` : '—'}</td>
                          <td className="bk-r">{q.roPrep0 != null ? `${(q.roPrep0 * 100).toFixed(2)}%` : '—'}</td>
                          <td className="bk-muted">{q.physics || <Empty />}</td>
                          <td className="bk-r">{q.f2q != null ? q.f2q.toFixed(4) : '—'}</td>
                          <td className="bk-muted">{q.reasons || <Empty />}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {qPages > 1 && (
                  <div className="bd-pager">
                    <span className="bk-muted">Page {qp + 1} / {qPages}</span>
                    <button type="button" className="btn btn-secondary" disabled={qp <= 0} onClick={() => setQPage(qp - 1)}>Previous</button>
                    <button type="button" className="btn btn-secondary" disabled={qp >= qPages - 1} onClick={() => setQPage(qp + 1)}>Next</button>
                  </div>
                )}
              </section>
            </>
          )
        )}

        {activeTab === 'calibration' && (
          <div data-tour="page-backend-calibration">
            {calibration ? (
              <section className="card bd-panel" aria-label="Calibration freshness">
                <h3>Calibration freshness <Link className="bd-link" to={link('/app/telemetry/calibration')}>Calibration status</Link></h3>
                <dl className="bd-props">
                  <dt>Freshness</dt><dd><span className={`badge ${calibration.freshness_status === 'Fresh' ? 'badge-fresh' : 'badge-warning'}`}>{calibration.freshness_status}</span></dd>
                  <dt>Calibrated at</dt><dd>{formatISTTime(calibration.calibration_timestamp)}</dd>
                  <dt>Age</dt><dd className="bd-num">{num(calibration.calibration_age, 2)} h</dd>
                  <dt>Identifier</dt><dd><code>{calibration.calibration_identifier || <Empty />}</code></dd>
                  {Object.entries(calibration.metrics_summary || {}).map(([k, val]) => (<React.Fragment key={k}><dt>{label(k)}</dt><dd>{val == null ? '—' : String(val)}</dd></React.Fragment>))}
                </dl>
              </section>
            ) : (
              <EmptyState variant="panel" title={secErr('calibration') ? unableToLoadLabel('calibration') : 'No calibration record'} message={secErr('calibration') ? 'Use Refresh on the page header.' : 'Collectors have not stored a calibration for this backend.'} />
            )}
            <CalibrationChanges backendId={backendId} />
            <div className="bd-grid">
              <GateHistogram title="1-qubit gate error distribution" values={err1} />
              <GateHistogram title="2-qubit gate error distribution" values={err2} />
            </div>
            {d.calHist.length > 0 && (
              <section className="card" style={{ padding: 0 }}>
                <div className="bk-tablewrap">
                  <table className="bk-table">
                    <caption className="bk-sr">Calibration history</caption>
                    <thead><tr><th scope="col">Calibrated at</th><th scope="col">Identifier</th><th scope="col" className="bk-r">Age (h)</th><th scope="col">Freshness</th></tr></thead>
                    <tbody>
                      {calHistSorted.slice(0, 8).map((c) => (
                        <tr key={c.id}><td>{formatISTTime(c.calibration_timestamp)}</td><td><code>{c.calibration_identifier}</code></td><td className="bk-r">{num(c.calibration_age, 2)}</td><td>{c.freshness_status}</td></tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            )}
          </div>
        )}

        {activeTab === 'connectivity' && (
          <div className="bd-connect-stack">
            <section className="card bd-panel bd-connect-summary" aria-label="Connectivity">
              <div className="bd-connect-summary__head">
                <h3>Coupling map</h3>
                <Link className="btn btn-secondary btn--sm" to={topologyHref}>Open topology map</Link>
              </div>
              {conn.length === 0 ? (
                logicalAllToAll || backend.topology_type === 'all_to_all' ? (
                  <ul className="bd-connect-kpis" aria-label="Logical connectivity">
                    <li><span className="bd-connect-kpis__k">Logical connectivity</span><span className="bd-connect-kpis__v">All-to-all</span></li>
                    <li><span className="bd-connect-kpis__k">Qubits</span><span className="bd-connect-kpis__v bd-num">{backend.qubit_count}</span></li>
                    <li><span className="bd-connect-kpis__k">Represented edges</span><span className="bd-connect-kpis__v">Not materialized ({(backend.qubit_count || 0) * ((backend.qubit_count || 1) - 1) / 2} logical pairs)</span></li>
                    <li><span className="bd-connect-kpis__k">Graph view</span><span className="bd-connect-kpis__v">Implicit — use neighborhood inspection in topology map</span></li>
                  </ul>
                ) : (
                  <EmptyState variant="inline" compact title={secErr('connectivity') ? unableToLoadLabel('coupling edges') : 'No coupling edges'} message="The registry has no stored coupling edges for this backend." />
                )
              ) : (
                <ul className="bd-connect-kpis" aria-label="Coupling statistics">
                  <li><span className="bd-connect-kpis__k">Represented graph</span><span className="bd-connect-kpis__v">{backend.topology_type === 'all_to_all' ? 'Partial coupling sample' : label(backend.topology_type || '—')}</span></li>
                  <li><span className="bd-connect-kpis__k">Edges</span><span className="bd-connect-kpis__v bd-num">{conn.length}</span></li>
                  <li><span className="bd-connect-kpis__k">Qubits with links</span><span className="bd-connect-kpis__v bd-num">{degs.length} / {backend.qubit_count}{unlinked ? ` · ${unlinked} unlinked` : ''}</span></li>
                  <li><span className="bd-connect-kpis__k">Degree (avg / max)</span><span className="bd-connect-kpis__v bd-num">{num(degs.reduce((a, b) => a + b, 0) / (degs.length || 1), 2)} / {degs.length ? Math.max(...degs) : 0}</span></li>
                </ul>
              )}
            </section>
            {conn.length > 0 ? (
              <CouplingGraphPreview
                backendId={backend.backend_id}
                edges={conn}
                qubitRows={qubitRows}
                topologyHref={topologyHref}
              />
            ) : null}
            <section className="card bd-panel" aria-label="Qubit health and coupling context">
              <h3>
                <span className="bd-panel__title-group">
                  Qubit health on this backend
                  <InfoTooltip label="Health map on this backend" align="start">{QUBIT_HEALTH_MINI_MAP_HELP}</InfoTooltip>
                </span>
              </h3>
              {hv?.counts ? (
                <>
                  <StateBar counts={hv.counts} label={backend.backend_name} />
                  {qubitRows.length > 0 && (
                    <>
                      <div className="bd-hm bd-hm--compact">
                        {qubitRows.map((q) => (
                          <button type="button" key={q.qubit_index} className="bd-cell" data-s={q.state} onClick={() => openQubit(q.qubit_index)} title={`Q${q.qubit_index} · ${q.state}`} aria-label={`Qubit ${q.qubit_index}, ${q.state}`}>{q.qubit_index}</button>
                        ))}
                      </div>
                    </>
                  )}
                  {worstQubits.some((q) => q.state === 'RED' || q.state === 'YELLOW') && (
                    <div className="bd-connect-worst">
                      <span className="bk-filter-group__title">Attention qubits</span>
                      <ul className="bd-connect-worst__list">
                        {worstQubits.filter((q) => q.state === 'RED' || q.state === 'YELLOW').slice(0, 8).map((q) => (
                          <li key={q.qubit_index}><span className="bd-sev" data-s={q.state === 'RED' ? 'CRITICAL' : 'WARNING'}>{q.state}</span> Q{q.qubit_index}{q.reasons ? <span className="bk-muted"> — {q.reasons}</span> : null}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </>
              ) : (
                <EmptyState variant="inline" compact title={secErr('qubit health') ? unableToLoadLabel('qubit health') : 'No health vector'} message="Open Resource health for fleet-wide scoring." />
              )}
              <PageRelatedNav className="bd-cta" aria-label="Related">
                <PageRelatedLink onClick={() => onWorkspaceTabChange?.('qubits')}>Qubits tab</PageRelatedLink>
                <Link className="fs-link" to={link('/app/resources/health')}>Resource health</Link>
              </PageRelatedNav>
            </section>
          </div>
        )}

        {activeTab === 'execution' && (
          <>
            <section className="bk-kpis bk-kpis--balanced bk-kpis--compact" aria-label="Queue">
              <div className="bk-kpi bd-spark-kpi"><div className="bk-kpi__label">Pending jobs</div><div className="bk-kpi__value">{pending ?? <Empty />}</div><Sparkline values={pendingSeries} label="Pending jobs" /></div>
              <div className="bk-kpi bd-spark-kpi"><div className="bk-kpi__label">Est. wait</div><div className="bk-kpi__value" title={waitFmt.title}>{waitFmt.text}</div><Sparkline values={waitSeries} label="Estimated wait" /></div>
              <div className="bk-kpi"><div className="bk-kpi__label">Queue condition</div><div className="bk-kpi__value" style={{ fontSize: 18 }}>{queue?.queue_condition ? formatEnumLabel(queue.queue_condition) : (secErr('queue') ? 'Unavailable' : '—')}</div><div className="bk-kpi__sub">Trend {queue?.trend ? formatEnumLabel(queue.trend) : '—'}</div></div>
              <div className="bk-kpi"><div className="bk-kpi__label">Recent jobs</div><div className="bk-kpi__value">{jobs.length}</div><div className="bk-kpi__sub">{Object.entries(jobCounts).map(([k, n]) => `${n} ${k.toLowerCase()}`).join(' · ') || 'None'}</div></div>
            </section>
            <section className="card" style={{ padding: 0 }}>
              <div className="bk-toolbar link-row bd-jobs-head">
                <strong style={{ fontSize: 13 }}>Jobs on this backend</strong>
                <span className="bk-muted" role="status">{jobs.length} job{jobs.length === 1 ? '' : 's'}</span>
                <Link className="fs-link" to={link('/app/execution/jobs')}>All jobs</Link>
                <Link className="fs-link" to={link('/app/execution/queues')}>Queues</Link>
              </div>
              {jobs.length === 0 ? (
                <EmptyState variant="panel" compact title={secErr('jobs') ? unableToLoadLabel('jobs') : 'No jobs'} message={secErr('jobs') ? 'Use Refresh on the page header.' : 'No job records for this backend.'} />
              ) : (
                <>
                  <div className="bk-tablewrap">
                    <table className="bk-table">
                      <caption className="bk-sr">Recent jobs</caption>
                      <thead><tr><th scope="col">Job</th><th scope="col">Status</th><th scope="col">Submitted</th><th scope="col" className="bk-r">Runtime</th><th scope="col">Labels</th></tr></thead>
                      <tbody>
                        {jobsShown.map((j) => (
                          <tr key={j.job_id}>
                            <td><code>{j.job_id}</code></td>
                            <td>{j.status === 'COMPLETED' ? '● ' : j.status === 'FAILED' ? '◆ ' : '▲ '}{j.status}{j.failure_reason ? <div className="bk-muted">{j.failure_reason}</div> : null}</td>
                            <td>{formatISTTime(j.submitted_at)}</td>
                            <td className="bk-r">{j.runtime != null ? `${j.runtime.toFixed(1)} s` : '—'}</td>
                            <td className="bk-muted">{formatJobLabels(j) || <Empty reason="No labels" show />}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <div className="bd-pager">
                    <ListPager page={jCur} pages={jPages} onPage={setJPage} />
                  </div>
                </>
              )}
            </section>
          </>
        )}
      </div>
      <QubitHealthModal
        backendId={backendId}
        title={formatBackendTitle(backend)}
        qubit={qubitOpen == null ? null : hvQubits.find((q) => q.qubit_index === qubitOpen) || { qubit_index: qubitOpen, state: 'UNKNOWN' }}
        onClose={() => setQubitOpen(null)}
      />
    </div>
  );
};

function parseTs(ts) {
  const t = Date.parse(ts && !/[zZ]|[+-]\d\d:?\d\d$/.test(ts) ? `${ts}Z` : ts);
  return Number.isFinite(t) ? t : 0;
}
