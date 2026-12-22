import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { QtECharts } from '../components/observability/QtECharts.jsx';
import { api, fetchApi } from '../services/api';
import { BoneyardSkeleton } from '../components/ui/Skeleton';
import { RefreshButton } from '../components/ui/RefreshButton.jsx';
import { useTheme } from '../components/ui/ThemeProvider';
import { ErrorState } from '../components/observability/ErrorState.jsx';
import { ChartPanel } from '../components/observability/ChartPanel.jsx';
import { DetailDrawer } from '../components/observability/DetailDrawer.jsx';
import {
  DetailModalBody,
  DetailModalSection,
  DetailModalDl,
  DetailModalRow,
  DetailModalRelated,
} from '../components/observability/DetailModalLayout.jsx';
import { PageRelatedLink } from '../components/observability/PageRelatedNav.jsx';
import { TableEmpty } from '../components/observability/EmptyState.jsx';
import { getChartTheme, baseTooltip, getChartSemanticColors } from '../components/observability/chartTheme.js';
import { buildBackendDetailsPath, buildTimelineInvestigationLocation } from '../lib/investigationLinks.js';
import { usePageActions } from '../context/PageActionsContext.jsx';
import { unableToLoad } from '../constants/messages.js';
import { COPY } from '../copy/operator.js';
import { formatIST } from '../utils/time';
import { DataPanelToolbar, SortableTh } from '../components/observability/DataViewToolbar.jsx';
import { ListPager } from '../components/observability/ListPager.jsx';
import { comparePending, formatPendingJobs, formatWaitFromResolved, resolveWaitSeconds } from '../lib/queueWaitDisplay.js';
import './QueueMonitoring.css';
import { Empty } from '../components/ui/Empty.jsx';

const POLL_MS = 15000;
const HISTORY_PAGE_SIZE = 25;
const COND_MARK = { OPTIMAL: '●', MODERATE: '▲', HEAVY: '■', CONGESTED: '■' };
const HEATMAP_DOW = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

const toDate = (v) => new Date(v.endsWith('Z') ? v : `${v}Z`);
const fmtSecs = (s) => {
  if (s == null || !Number.isFinite(Number(s))) return '—';
  const n = Number(s);
  if (n <= 0) return '0s';
  return n < 60 ? `${Math.round(n)}s` : `${Math.floor(n / 60)}m ${Math.round(n % 60)}s`;
};

const waitDisplay = (q, an) => formatWaitFromResolved(
  resolveWaitSeconds(q?.pending_jobs, q?.estimated_wait_time, an),
  q?.pending_jobs,
);

function WaitValue({ q, an, className = 'qm-num' }) {
  const d = waitDisplay(q, an);
  return <span className={className} title={d.title}>{d.text}</span>;
}
// "simulated:ibm_quantum" -> { kind: 'simulated', who: 'ibm_quantum' }
const parseSource = (s) => {
  if (!s) return null;
  const [kind, who] = s.split(':');
  return { kind, who };
};
const SourceTag = ({ source }) => {
  const p = parseSource(source);
  if (!p || p.kind === 'simulated' || p.kind === 'mock_catalog') return null;
  return <span className="qm-src" data-kind={p.kind} title={`Latest telemetry sample source: ${source}`}>{p.kind}</span>;
};

function QueueDrawerBody({ q, an, hist, jobs, nav }) {
  const { resolved } = useTheme();
  const dark = resolved === 'dark';
  const t = getChartTheme(dark);
  const option = useMemo(() => ({
    grid: { left: 8, right: 12, top: 36, bottom: 8, containLabel: true },
    tooltip: baseTooltip(dark),
    legend: { top: 0, textStyle: { color: t.textColor } },
    xAxis: { type: 'time', axisLabel: { color: t.textColor }, axisLine: { lineStyle: { color: t.axisLine } } },
    yAxis: [
      { type: 'value', name: 'jobs', minInterval: 1, axisLabel: { color: t.textColor }, splitLine: { lineStyle: { color: t.splitColor } } },
      { type: 'value', name: 'wait (s)', axisLabel: { color: t.textColor }, splitLine: { show: false } },
    ],
    series: [
      { name: 'Pending', type: 'line', step: 'end', data: (hist || []).map((h) => [toDate(h.timestamp), h.pending_jobs]) },
      { name: 'Est. wait', type: 'line', yAxisIndex: 1, lineStyle: { type: 'dashed' }, data: (hist || []).map((h) => [toDate(h.timestamp), h.estimated_wait_time]) },
    ],
  }), [hist, dark, t]);

  const qd = jobs?.filter((j) => j.status === 'QUEUED').length;
  const rn = jobs?.filter((j) => j.status === 'RUNNING').length;
  return (
    <DetailModalBody>
      <DetailModalSection title="Queue snapshot">
        <DetailModalDl>
          <DetailModalRow label="Pending now">{formatPendingJobs(q.pending_jobs)}</DetailModalRow>
          <DetailModalRow label="Est. wait now"><WaitValue q={q} an={an} className="" /></DetailModalRow>
          <DetailModalRow label="Peak pending / wait">{an?.pending_max ?? <Empty />} / {fmtSecs(an?.wait_max_s)}</DetailModalRow>
          <DetailModalRow label="Mean pending / wait">{an?.pending_mean ?? <Empty />} / {fmtSecs(an?.wait_mean_s)}</DetailModalRow>
          <DetailModalRow label="Samples">{an?.samples ?? 0}</DetailModalRow>
          <DetailModalRow label="Telemetry source"><SourceTag source={an?.telemetry_source_latest} /></DetailModalRow>
          <DetailModalRow label="Trend">{q.trend}</DetailModalRow>
          <DetailModalRow label="Operational status">{q.operational_status}</DetailModalRow>
        </DetailModalDl>
      </DetailModalSection>
      <DetailModalSection title="History">
        {(hist || []).length < 2
          ? <p className="page-hint">{COPY.queue.sparseTrend}</p>
          : <QtECharts option={option} style={{ height: 220 }} />}
      </DetailModalSection>
      <DetailModalSection title="Job records for this backend">
        {jobs == null ? <p className="page-hint">Job records unavailable.</p> : (
          <p className="dm-detail__note">{qd} queued · {rn} running</p>
        )}
      </DetailModalSection>
      <DetailModalSection title="Workspace">
        <button type="button" className="btn btn-primary" onClick={() => nav(`/app/execution/jobs?backend=${encodeURIComponent(q.backend_id)}`)}>Jobs on this backend</button>
      </DetailModalSection>
      <DetailModalRelated>
        <PageRelatedLink onClick={() => nav(buildBackendDetailsPath(q.backend_id, 'execution'))}>Backend execution</PageRelatedLink>
        <PageRelatedLink onClick={() => nav(buildTimelineInvestigationLocation({ backendId: q.backend_id }))}>Timeline</PageRelatedLink>
      </DetailModalRelated>
    </DetailModalBody>
  );
}

export const QueueMonitoring = () => {
  const nav = useNavigate();
  const [params, setParams] = useSearchParams();
  const { resolved } = useTheme();
  const dark = resolved === 'dark';
  const t = getChartTheme(dark);
  const { setActions, clearActions } = usePageActions();

  const [queues, setQueues] = useState(null);
  const [analytics, setAnalytics] = useState(null);
  const [history, setHistory] = useState({});
  const [error, setError] = useState(null);
  const [lastRefresh, setLastRefresh] = useState(null);
  const [now, setNow] = useState(() => Date.now());
  const [metric, setMetric] = useState('pending_jobs');
  const [drawerJobs, setDrawerJobs] = useState(null);
  const [layout, setLayout] = useState('table');
  const [sort, setSort] = useState({ key: 'pending', dir: 'desc' });
  const [historyPage, setHistoryPage] = useState(0);
  const [heatmapDays, setHeatmapDays] = useState(90);
  const [heatmapResponse, setHeatmapResponse] = useState(null);
  const [heatmapRefresh, setHeatmapRefresh] = useState(0);
  const selectedId = params.get('queue');
  const backendFilter = params.get('backend') || 'ALL';

  const setBackendFilter = (value) => {
    const next = new URLSearchParams(params);
    if (value === 'ALL') next.delete('backend');
    else next.set('backend', value);
    setParams(next, { replace: true });
  };

  const load = useCallback(async () => {
    try {
      const [qs, an] = await Promise.all([
        api.getQueues(),
        api.getQueueAnalytics().catch(() => null),
      ]);
      setQueues(qs || []);
      setAnalytics(an);
      const hs = await Promise.all((qs || []).map((q) => fetchApi(`/queues/${encodeURIComponent(q.backend_id)}/history?limit=100`).catch(() => null)));
      setHistory(Object.fromEntries((qs || []).map((q, i) => [q.backend_id, hs[i]])));
      setError(null);
      setLastRefresh(new Date());
    } catch (e) {
      setError(e.message || unableToLoad('queue snapshots'));
    }
  }, []);

  useEffect(() => {
    load();
    const id = setInterval(() => { load(); setNow(Date.now()); }, POLL_MS);
    return () => clearInterval(id);
  }, [load]);
  useEffect(() => {
    let active = true;
    const fetchHeatmap = async () => {
      const data = await api.getQueueSubmitHeatmap(backendFilter === 'ALL' ? null : backendFilter, heatmapDays).catch(() => null);
      if (active) setHeatmapResponse({ backendFilter, heatmapDays, data });
    };
    fetchHeatmap();
    const id = setInterval(fetchHeatmap, 60_000);
    return () => { active = false; clearInterval(id); };
  }, [backendFilter, heatmapDays, heatmapRefresh]);

  const refreshHeatmap = useCallback(() => setHeatmapRefresh((n) => n + 1), []);
  useEffect(() => {
    setActions(<RefreshButton onClick={() => { load(); refreshHeatmap(); }} lastRefreshAt={lastRefresh} label="Refresh queues" />);
    return () => clearActions();
  }, [load, lastRefresh, setActions, clearActions, refreshHeatmap]);

  useEffect(() => {
    if (!selectedId) { setDrawerJobs(null); return undefined; }
    let live = true;
    fetchApi(`/jobs?backend_id=${encodeURIComponent(selectedId)}&limit=200`)
      .then((j) => live && setDrawerJobs(j)).catch(() => live && setDrawerJobs(null));
    return () => { live = false; };
  }, [selectedId]);

  const select = (id) => {
    const next = new URLSearchParams(params);
    if (id) next.set('queue', id); else next.delete('queue');
    setParams(next, { replace: true });
  };

  const anBy = useMemo(() => Object.fromEntries((analytics?.backends || []).map((b) => [b.backend_id, b])), [analytics]);
  const ranked = useMemo(() => (queues || []).toSorted((a, b) => comparePending(b.pending_jobs, a.pending_jobs)
    || (resolveWaitSeconds(b.pending_jobs, b.estimated_wait_time, null).seconds || 0)
    - (resolveWaitSeconds(a.pending_jobs, a.estimated_wait_time, null).seconds || 0)), [queues]);

  const displayQueues = useMemo(() => {
    let list = ranked.slice();
    if (backendFilter !== 'ALL') {
      list = list.filter((q) => q.backend_id === backendFilter);
    }
    const mul = sort.dir === 'asc' ? 1 : -1;
    list.sort((a, b) => {
      if (sort.key === 'name') {
        return String(a.backend_name).localeCompare(String(b.backend_name)) * mul;
      }
      if (sort.key === 'wait') {
        const wa = resolveWaitSeconds(a.pending_jobs, a.estimated_wait_time, anBy[a.backend_id]).seconds;
        const wb = resolveWaitSeconds(b.pending_jobs, b.estimated_wait_time, anBy[b.backend_id]).seconds;
        const cmp = comparePending(wa, wb);
        return wa == null || wb == null ? cmp : cmp * mul;
      }
      const cmp = comparePending(a.pending_jobs, b.pending_jobs);
      return a.pending_jobs == null || b.pending_jobs == null ? cmp : cmp * mul;
    });
    return list;
  }, [ranked, sort, backendFilter, anBy]);

  const barChartHeight = useMemo(
    () => Math.max(200, ranked.length * 36 + 72),
    [ranked.length],
  );

  const barOption = useMemo(() => {
    const sem = getChartSemanticColors();
    const names = ranked.map((q) => q.backend_name);
  const waitResolved = ranked.map((q) => resolveWaitSeconds(q.pending_jobs, q.estimated_wait_time, anBy[q.backend_id]));
    return {
      grid: { left: 8, right: 20, top: 52, bottom: 8, containLabel: true },
      tooltip: {
        ...baseTooltip(dark),
        trigger: 'axis',
        axisPointer: { type: 'shadow' },
        formatter: (params) => {
          const rows = Array.isArray(params) ? params : [params];
          const idx = rows[0]?.dataIndex ?? 0;
          const q = ranked[idx];
          if (!q) return '';
          const wd = waitDisplay(q, anBy[q.backend_id]);
          return [
            q.backend_name,
            `Pending: ${q.pending_jobs ?? '—'}`,
            `Est. wait: ${wd.text}`,
            wd.title,
            q.queue_condition ? `Condition: ${q.queue_condition}` : '',
          ].filter(Boolean).join('<br/>');
        },
      },
      legend: {
        top: 6,
        left: 'center',
        itemGap: 20,
        textStyle: { color: t.textColor, fontSize: 11 },
      },
      xAxis: [
        {
          type: 'value',
          position: 'bottom',
          minInterval: 1,
          name: 'Pending jobs',
          nameLocation: 'middle',
          nameGap: 22,
          nameTextStyle: { color: t.textColor, fontSize: 10 },
          axisLabel: { color: t.textColor, fontSize: 10 },
          splitLine: { lineStyle: { color: t.splitColor } },
        },
        {
          type: 'value',
          position: 'top',
          minInterval: 1,
          name: 'Est. wait (s)',
          nameLocation: 'middle',
          nameGap: 22,
          nameTextStyle: { color: t.textColor, fontSize: 10 },
          axisLabel: { color: t.textColor, fontSize: 10 },
          splitLine: { show: false },
        },
      ],
      yAxis: {
        type: 'category',
        inverse: true,
        data: names,
        axisLabel: { color: t.textColor, width: 128, overflow: 'truncate', fontSize: 11 },
        axisLine: { lineStyle: { color: t.axisLine } },
        axisTick: { show: false },
      },
      series: [
        {
          name: 'Pending jobs',
          type: 'bar',
          xAxisIndex: 0,
          barMaxWidth: 14,
          itemStyle: { color: sem.accent },
          data: ranked.map((q) => (q.pending_jobs == null ? null : q.pending_jobs)),
        },
        {
          name: 'Est. wait',
          type: 'bar',
          xAxisIndex: 1,
          barMaxWidth: 14,
          itemStyle: {
            color: sem.warn,
            opacity: 0.92,
          },
          data: waitResolved.map((r) => r.seconds ?? null),
        },
      ],
    };
  }, [ranked, dark, t, anBy]);

  const withHist = (queues || []).filter((q) => (history[q.backend_id] || []).length > 0);

  const historyRows = useMemo(
    () => withHist.flatMap((q) => (history[q.backend_id] || []).map((h) => ({
      backend_id: q.backend_id,
      backend_name: q.backend_name,
      ...h,
    }))),
    [withHist, history],
  );

  const historyPageCount = Math.max(1, Math.ceil(historyRows.length / HISTORY_PAGE_SIZE));
  const historyPageSafe = Math.min(historyPage, historyPageCount - 1);
  const historySlice = historyRows.slice(
    historyPageSafe * HISTORY_PAGE_SIZE,
    historyPageSafe * HISTORY_PAGE_SIZE + HISTORY_PAGE_SIZE,
  );

  useEffect(() => {
    setHistoryPage(0);
  }, [historyRows.length, metric]);

  const heatmap = heatmapResponse?.backendFilter === backendFilter && heatmapResponse.heatmapDays === heatmapDays
    ? heatmapResponse : null;
  const sampledSlots = useMemo(
    () => (heatmap?.data?.cells || []).filter((c) => Number.isFinite(c.pending_mean) && c.samples > 0),
    [heatmap],
  );
  const heatmapOption = useMemo(() => {
    if (!sampledSlots.length) return null;
    const maxVal = Math.max(...sampledSlots.map((c) => c.pending_mean), 1);
    const sem = getChartSemanticColors();
    return {
      grid: { left: 52, right: 16, top: 36, bottom: 48 },
      tooltip: {
        ...baseTooltip(dark),
        trigger: 'item',
        formatter: (p) => {
          const [hour, dow, val, samples] = p.data;
          return `${HEATMAP_DOW[dow]} ${String(hour).padStart(2, '0')}:00 UTC<br/>Mean pending jobs: ${val}<br/>Samples: ${samples}`;
        },
      },
      xAxis: {
        type: 'category',
        data: Array.from({ length: 24 }, (_, h) => `${h}h`),
        axisLabel: { color: t.textColor, fontSize: 10 },
        splitArea: { show: true },
      },
      yAxis: {
        type: 'category',
        data: HEATMAP_DOW,
        axisLabel: { color: t.textColor, fontSize: 10 },
        splitArea: { show: true },
      },
      visualMap: {
        min: 0,
        max: maxVal,
        dimension: 2,
        calculable: false,
        orient: 'horizontal',
        left: 'center',
        bottom: 0,
        inRange: { color: [sem.accent, sem.warn, sem.critical] },
        textStyle: { color: t.textColor, fontSize: 10 },
      },
      series: [{
        name: 'Mean pending',
        type: 'heatmap',
        data: sampledSlots.map((c) => [c.hour, c.dow, c.pending_mean, c.samples]),
        label: { show: false },
        emphasis: { itemStyle: { shadowBlur: 6 } },
      }],
    };
  }, [sampledSlots, dark, t]);

  const lineOption = useMemo(() => ({
    grid: { left: 8, right: 16, top: 16, bottom: 52, containLabel: true },
    tooltip: baseTooltip(dark),
    legend: {
      bottom: 4,
      type: 'scroll',
      left: 'center',
      itemGap: 12,
      textStyle: { color: t.textColor, fontSize: 10 },
    },
    xAxis: { type: 'time', axisLabel: { color: t.textColor }, axisLine: { lineStyle: { color: t.axisLine } } },
    yAxis: {
      type: 'value',
      name: metric === 'pending_jobs' ? 'Pending jobs' : 'Est. wait (s)',
      nameTextStyle: { color: t.textColor, fontSize: 10 },
      minInterval: metric === 'pending_jobs' ? 1 : undefined,
      axisLabel: { color: t.textColor },
      splitLine: { lineStyle: { color: t.splitColor } },
    },
    series: withHist.map((q, i) => ({
      name: q.backend_name,
      type: 'line',
      connectNulls: false,
      symbol: ['circle', 'rect', 'triangle', 'diamond', 'pin'][i % 5],
      symbolSize: 7,
      data: history[q.backend_id].map((h) => {
        const y = metric === 'pending_jobs'
          ? h.pending_jobs
          : resolveWaitSeconds(h.pending_jobs, h.estimated_wait_time, anBy[q.backend_id]).seconds;
        if (y == null || !Number.isFinite(Number(y))) return [toDate(h.timestamp), null];
        return [toDate(h.timestamp), Number(y)];
      }),
    })),
  }), [withHist, history, metric, dark, t, anBy]);

  if (!queues && !error) return <BoneyardSkeleton layout="grid" />;
  if (!queues) return <div className="page-stack"><ErrorState variant="panel" message={error} onRetry={load} /></div>;

  const stale = lastRefresh && now - lastRefresh.getTime() > POLL_MS * 2.5;
  const knownPending = queues.filter((q) => q.pending_jobs != null);
  const totalPending = knownPending.reduce((a, q) => a + Number(q.pending_jobs), 0);
  const unknownDepth = queues.length - knownPending.length;
  const waitRanked = queues
    .map((q) => ({ q, r: resolveWaitSeconds(q.pending_jobs, q.estimated_wait_time, anBy[q.backend_id]) }))
    .filter((x) => x.r.seconds != null);
  const worstWait = waitRanked.length
    ? waitRanked.toSorted((a, b) => b.r.seconds - a.r.seconds)[0].q
    : null;
  const idle = queues.filter((q) => q.pending_jobs === 0).length;
  const sel = queues.find((q) => q.backend_id === selectedId);
  const asOf = lastRefresh ? formatIST(lastRefresh) : undefined;

  return (
    <div className="page-stack qm">
      {(error || stale) && (
        <p className="qm-banner" role="status">
          {error ? `Refresh failed (${error}). ` : ''}Showing data from {lastRefresh ? formatIST(lastRefresh) : 'earlier'}; may be stale.
        </p>
      )}

      <section className="qm-kpis" aria-label="Queue summary">
        <div className="qm-kpi"><div className="qm-kpi__label">Total pending</div><div className="qm-kpi__value">{knownPending.length ? totalPending : '—'}</div><div className="qm-kpi__sub">{knownPending.length ? `across ${knownPending.length} reporting backends` : 'No backends report queue depth'}{unknownDepth ? ` · ${unknownDepth} unknown` : ''}</div></div>
        <div className="qm-kpi">
          <div className="qm-kpi__label">Longest wait</div>
          <div className="qm-kpi__value" title={worstWait ? waitDisplay(worstWait, anBy[worstWait.backend_id]).title : ''}>
            {worstWait ? waitDisplay(worstWait, anBy[worstWait.backend_id]).text : '—'}
          </div>
          <div className="qm-kpi__sub">{worstWait ? worstWait.backend_name : '—'}</div>
        </div>
        <div className="qm-kpi"><div className="qm-kpi__label">Idle queues</div><div className="qm-kpi__value">{idle}</div><div className="qm-kpi__sub">reported depth 0{unknownDepth ? ` · ${unknownDepth} depth not reported` : ''}</div></div>
        <div className="qm-kpi"><div className="qm-kpi__label">History samples</div><div className="qm-kpi__value">{(analytics?.backends || []).reduce((a, b) => a + b.samples, 0)}</div><div className="qm-kpi__sub">{analytics ? COPY.queue.historySub : 'History unavailable'}</div></div>
      </section>
      <section className="qm-charts">
        <ChartPanel
          title={COPY.queue.heatmapTitle}
          help={COPY.queue.heatmapHelp}
          state={!heatmap ? 'loading' : !heatmap.data ? 'error' : heatmapOption ? 'ready' : 'empty'}
          errorMessage="Queue depth history could not be loaded."
          onRetry={refreshHeatmap}
          emptyTitle="No queue depth samples"
          emptyMessage={`No queue depth recorded in the last ${heatmapDays} days.`}
          emptyAction={backendFilter === 'ALL' ? null : (
            <button type="button" className="btn btn-secondary btn--xs" onClick={() => setBackendFilter('ALL')}>View fleet history</button>
          )}
          actions={(
            <div className="qm-heatmap-controls">
              {heatmapOption && <span className="qm-sub">{sampledSlots.length} sampled {sampledSlots.length === 1 ? 'slot' : 'slots'}</span>}
              <select className="input-control" aria-label="Queue heatmap time range" value={heatmapDays}
                onChange={(e) => setHeatmapDays(Number(e.target.value))}>
                <option value={14}>Last 14 days</option>
                <option value={90}>Last 90 days</option>
              </select>
            </div>
          )}
          tableAlternative={(
            <table className="qm-alt">
              <thead><tr><th scope="col">Day</th><th scope="col">Hour (UTC)</th><th scope="col">Avg. pending</th><th scope="col">Samples</th></tr></thead>
              <tbody>
                {sampledSlots.map((c) => (
                  <tr key={`${c.dow}:${c.hour}`}>
                    <th scope="row">{HEATMAP_DOW[c.dow]}</th>
                    <td>{String(c.hour).padStart(2, '0')}:00</td>
                    <td>{c.pending_mean}</td>
                    <td>{c.samples}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          minHeight={240}
        >
          {heatmapOption && (
            <QtECharts option={heatmapOption} style={{ height: 220, width: '100%' }} />
          )}
        </ChartPanel>

        <ChartPanel
          title="Queue depth and wait by backend"
          titleTo="/app/execution/jobs"
          question="Current snapshot — longest wait and depth first."
          help="Est. wait uses the latest status poll when the vendor supplies it; otherwise ~values come from stored history mean (hover cells for detail)."
          sourceKind="cached" asOf={asOf}
          provenanceDetail="Latest collected backend telemetry; may differ from vendor portal."
          state={ranked.length ? 'ready' : 'empty'} emptyTitle="No queues" minHeight={barChartHeight}
          tableAlternative={(
            <table className="qm-alt">
              <thead><tr><th scope="col">Backend</th><th scope="col">Pending</th><th scope="col">Est. wait</th><th scope="col">Condition</th></tr></thead>
              <tbody>{ranked.map((q) => <tr key={q.backend_id}><th scope="row">{q.backend_name}</th><td>{formatPendingJobs(q.pending_jobs)}</td><td><WaitValue q={q} an={anBy[q.backend_id]} /></td><td>{q.queue_condition}</td></tr>)}</tbody>
            </table>
          )}
        >
          <QtECharts option={barOption} className="qm-bar-chart" style={{ height: barChartHeight, width: '100%' }} />
        </ChartPanel>

        <div className="qm-chart-panel qm-chart-panel--history">
        <ChartPanel
          title="Queue history"
          titleTo="/app/telemetry/trends"
          question="Trend over stored telemetry samples."
          sourceKind="derived" asOf={asOf}
          provenanceDetail={COPY.queue.historyProvenance}
          state={withHist.length ? 'ready' : 'empty'} emptyTitle="No history" emptyMessage="No queue history is stored yet." minHeight={280}
          actions={(
            <span className="qm-seg" role="group" aria-label="History metric">
              <button type="button" aria-pressed={metric === 'pending_jobs'} onClick={() => setMetric('pending_jobs')}>Pending jobs</button>
              <button type="button" aria-pressed={metric === 'wait'} onClick={() => setMetric('wait')}>Est. wait</button>
            </span>
          )}
          tableAlternative={(
            <div>
              <table className="qm-alt custom-table custom-table--dense">
                <thead><tr><th scope="col">Backend</th><th scope="col">Time</th><th scope="col">Pending</th><th scope="col">Est. wait</th></tr></thead>
                <tbody>
                  {historySlice.map((h) => (
                    <tr key={`${h.backend_id}${h.timestamp}`}>
                      <th scope="row">{h.backend_name}</th>
                      <td>{formatIST(toDate(h.timestamp))}</td>
                      <td>{formatPendingJobs(h.pending_jobs)}</td>
                      <td><WaitValue q={h} an={anBy[h.backend_id]} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {historyRows.length > HISTORY_PAGE_SIZE && (
                <ListPager
                  page={historyPageSafe + 1}
                  pages={historyPageCount}
                  label="History"
                  onPage={(p) => setHistoryPage(p - 1)}
                />
              )}
            </div>
          )}
        >
          <QtECharts option={lineOption} className="qm-line-chart" style={{ height: 280, width: '100%' }} />
        </ChartPanel>
        </div>
      </section>

      <section className="card qm-table-card dvt-panel" data-tour="page-queues">
        <DataPanelToolbar title="Queues" layout={layout} onLayoutChange={setLayout} countLabel={`${displayQueues.length} queue${displayQueues.length === 1 ? '' : 's'}`}>
          <label className="outline-field">
            <span>Backend</span>
            <select
              className="input-control"
              aria-label="Filter queues by backend"
              value={backendFilter}
              onChange={(e) => setBackendFilter(e.target.value)}
            >
              <option value="ALL">All backends</option>
              {(queues || []).map((q) => (
                <option key={q.backend_id} value={q.backend_id}>{q.backend_name || q.backend_id}</option>
              ))}
            </select>
          </label>
        </DataPanelToolbar>
        {layout === 'grid' ? (
          <div className="dvt-grid" aria-label="Queues by backend">
            {displayQueues.length === 0 ? (
              <div style={{ gridColumn: '1 / -1', padding: '8px 14px' }}><TableEmpty as="block" title="No queues reported" message="Collectors have not produced queue telemetry." /></div>
            ) : displayQueues.map((q) => {
              const a = anBy[q.backend_id];
              return (
                <article key={q.backend_id} className="dvt-card" data-selected={q.backend_id === selectedId || undefined}>
                  <header className="dvt-card__head">
                    <div>
                      <button type="button" className="qm-link dvt-card__title" style={{ border: 0, background: 'transparent', padding: 0, cursor: 'pointer' }} onClick={() => select(q.backend_id)}>{q.backend_name}</button>
                      <p className="dvt-card__meta">{q.backend_id} · {q.operational_status}</p>
                    </div>
                    <span className="qm-cond" data-c={q.queue_condition}>{q.queue_condition}</span>
                  </header>
                  <dl className="dvt-card__stats">
                    <div><dt>Pending</dt><dd>{formatPendingJobs(q.pending_jobs)}</dd></div>
                    <div><dt>Wait now</dt><dd><WaitValue q={q} an={a} className="" /></dd></div>
                    <div><dt>Mean / max</dt><dd>{a?.samples ? `${fmtSecs(a.wait_mean_s)} / ${fmtSecs(a.wait_max_s)}` : '—'}</dd></div>
                    <div><dt>Trend</dt><dd>{q.trend || <Empty />}</dd></div>
                  </dl>
                  <footer className="dvt-card__foot">
                    <SourceTag source={a?.telemetry_source_latest} />
                    <button type="button" className="btn btn-secondary btn--xs" onClick={() => select(q.backend_id)}>Details</button>
                  </footer>
                </article>
              );
            })}
          </div>
        ) : (
          <div className="qm-scroll">
            <table className="qm-table">
              <caption className="qm-caption">Per-backend queue. Select a row for detail.</caption>
              <thead>
                <tr>
                  <SortableTh sort={sort} sortKey="name" onToggle={setSort} defaultDir="asc">Backend</SortableTh>
                  <th scope="col">Condition</th>
                  <SortableTh sort={sort} sortKey="pending" onToggle={setSort} defaultDir="desc">Pending</SortableTh>
                  <SortableTh sort={sort} sortKey="wait" onToggle={setSort} defaultDir="desc">Wait now</SortableTh>
                  <th scope="col">Wait mean / max</th>
                  <th scope="col">Trend</th>
                  <th scope="col">Source</th>
                </tr>
              </thead>
              <tbody>
                {displayQueues.length === 0 ? <TableEmpty colSpan={7} title="No queues reported" message="Collectors have not produced queue telemetry." /> : displayQueues.map((q) => {
                  const a = anBy[q.backend_id];
                  return (
                    <tr key={q.backend_id} data-selected={q.backend_id === selectedId}>
                      <td>
                        <button type="button" className="qm-link" onClick={() => select(q.backend_id)} aria-label={`Open queue detail for ${q.backend_name}`}>{q.backend_name}</button>
                        <div className="qm-sub">{q.backend_id} · {q.operational_status}</div>
                      </td>
                      <td><span className="qm-cond" data-c={q.queue_condition}>{COND_MARK[q.queue_condition] || '○'} {q.queue_condition}</span></td>
                      <td className="qm-num">{formatPendingJobs(q.pending_jobs)}</td>
                      <td><WaitValue q={q} an={a} /></td>
                      <td className="qm-num">{a?.samples ? `${fmtSecs(a.wait_mean_s)} / ${fmtSecs(a.wait_max_s)}` : '—'}</td>
                      <td>{q.trend}</td>
                      <td><SourceTag source={a?.telemetry_source_latest} /></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <DetailDrawer
        open={Boolean(sel)}
        title={sel ? (sel.backend_name || sel.backend_id) : ''}
        subtitle={sel ? sel.backend_id : undefined}
        headerAside={sel ? (
          <span className="qm-cond" data-c={sel.queue_condition}>{COND_MARK[sel.queue_condition] || '○'} {sel.queue_condition}</span>
        ) : null}
        size="lg"
        onClose={() => select(null)}
      >
        {sel && <QueueDrawerBody q={sel} an={anBy[sel.backend_id]} hist={history[sel.backend_id]} jobs={drawerJobs} nav={nav} />}
      </DetailDrawer>
    </div>
  );
};
