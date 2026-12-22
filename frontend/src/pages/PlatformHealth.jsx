import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { QtECharts } from '../components/observability/QtECharts.jsx';
import { api } from '../services/api';
import { BoneyardSkeleton } from '../components/ui/Skeleton';
import { RefreshButton } from '../components/ui/RefreshButton.jsx';
import { useTheme } from '../components/ui/ThemeProvider';
import { ChartPanel } from '../components/observability/ChartPanel.jsx';
import { InfoTooltip } from '../components/observability/InfoTooltip.jsx';
import { ErrorState } from '../components/observability/ErrorState.jsx';
import { getChartTheme, baseTooltip, chartLabelStyle, getChartSemanticColors } from '../components/observability/chartTheme.js';
import { formatISTTime } from '../utils/time';
import { usePageActions } from '../context/PageActionsContext.jsx';
import { DataPanelToolbar } from '../components/observability/DataViewToolbar.jsx';
import { EnterpriseDataTable } from '../components/observability/EnterpriseDataTable.jsx';
import { DependencyGraph } from '../components/visualizations/topology/DependencyGraph.jsx';
import { summarizeOperatorError } from '../utils/operatorFault.js';
import '../components/visualizations/shared/visualizations.css';
import { COPY } from '../copy/operator.js';
import { formatPlatformDataMode, platformDataModeScopeItems } from '../lib/displayLabels.js';
import { ScopeBanner } from '../components/ds/ScopeBanner.jsx';
import './PlatformHealth.css';
import { groupTimeline } from './fleetData.js';
import { Empty } from '../components/ui/Empty.jsx';

const STALE_MIN = 30;

const ts = (s) => (s && !/[zZ]|[+-]\d\d:?\d\d$/.test(s) ? `${s}Z` : s);
const ageMin = (s) => (s ? (Date.now() - new Date(ts(s)).getTime()) / 6e4 : null);
const ageText = (m) => {
  if (m == null || !Number.isFinite(m)) return '—';
  if (m < 1) return 'just now';
  if (m < 90) return `${Math.round(m)} min ago`;
  return m < 2880 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`;
};

function Tile({ title, tone, value, detail, to, onOpen }) {
  const body = (
    <>
      <span className="ph-tile__title">{title}</span>
      <span className={`ph-tile__value ph-tone--${tone}`}>{value}</span>
      <span className="ph-tile__detail">{detail}</span>
    </>
  );
  return to ? <button type="button" className="ph-tile ph-tile--link" onClick={() => onOpen(to)}>{body}</button> : <div className="ph-tile">{body}</div>;
}

export const PlatformHealth = () => {
  const nav = useNavigate();
  const { resolved } = useTheme();
  const isDark = resolved === 'dark';
  const [data, setData] = useState(null);
  const [timeline, setTimeline] = useState([]);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);
  const [lastRefresh, setLastRefresh] = useState(null);
  const [layout, setLayout] = useState('table');
  const [vitals, setVitals] = useState(null);
  const { setActions, clearActions } = usePageActions();

  const load = useCallback(() => {
    setError(null);
    Promise.all([
      api.getPlatformHealth(),
      api.getOpsTimeline(12).catch(() => []),
    ])
      .then(([r, tl]) => {
        setData(r);
        const events = Array.isArray(tl?.events) ? tl.events : (Array.isArray(tl) ? tl : []);
        setTimeline(groupTimeline(events).slice(0, 8));
        setLastRefresh(new Date());
      })
      .catch((e) => setError(String(e.message || e)))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    load();
    const t = setInterval(load, 20000);
    return () => clearInterval(t);
  }, [load]);
  useEffect(() => {
    if (loading) return undefined;
    import('../lib/clientVitals.js').then(({ readClientVitals }) => {
      const run = () => setVitals(readClientVitals());
      if (typeof window !== 'undefined' && 'requestAnimationFrame' in window) {
        requestAnimationFrame(run);
      } else {
        run();
      }
    });
    return undefined;
  }, [loading, data]);
  useEffect(() => {
    setActions(<RefreshButton onClick={load} lastRefreshAt={lastRefresh} label="Refresh platform health" />);
    return () => clearActions();
  }, [load, lastRefresh, setActions, clearActions]);

  const db = data?.database || {};
  const coll = data?.collectors || {};
  const providers = useMemo(() => coll.providers || [], [coll.providers]);
  const providerRows = useMemo(
    () => providers.map((p) => ({
      id: p.provider_id,
      provider: p.provider_id,
      backends: p.backends_detected ?? 0,
      duration: p.duration_ms ?? 0,
      raw: p,
    })),
    [providers],
  );

  const providerColumns = useMemo(
    () => [
      { key: 'provider', label: 'Provider', render: (row) => <code>{row.provider}</code> },
      {
        key: 'status',
        label: 'Status',
        sortable: false,
        render: (row) => {
          const p = row.raw;
          return (
            <>
              <span className={`badge ${p.status === 'OK' ? 'badge-healthy' : 'badge-critical'}`}>{p.status || <Empty />}</span>
              {p.error && <div className="ph-err">{p.error}</div>}
            </>
          );
        },
      },
      {
        key: 'backends',
        label: 'Backends',
        defaultSortDir: 'desc',
        render: (row) => (
          <span title={(row.raw.backend_names || []).join(', ')}>{row.raw.backends_detected ?? <Empty />}</span>
        ),
      },
      {
        key: 'lastSuccess',
        label: 'Last success',
        sortable: false,
        render: (row) => {
          const m = ageMin(row.raw.last_success_at || row.raw.last_run_at);
          return (
            <span title={row.raw.last_success_at ? formatISTTime(row.raw.last_success_at) : ''}>{ageText(m)}</span>
          );
        },
      },
      {
        key: 'duration',
        label: 'Duration',
        defaultSortDir: 'desc',
        render: (row) => (row.raw.duration_ms != null ? `${row.raw.duration_ms} ms` : '—'),
      },
    ],
    [],
  );
  const telAge = ageMin(data?.latest_backend_telemetry_at);
  const sse = data?.sse_stream || {};
  const cache = data?.cache || {};
  const dataModeDetail = formatPlatformDataMode(data?.data_platform?.platform_data_mode);
  const dataModeScopeItems = useMemo(
    () => platformDataModeScopeItems(data?.data_platform),
    [data?.data_platform],
  );
  const backendCount = useMemo(() => {
    const links = data?.dependency_links || [];
    return links.reduce((n, row) => n + (row.backends?.length || 0), 0);
  }, [data?.dependency_links]);

  const providersWithDuration = useMemo(
    () => providers.filter((p) => Number.isFinite(p.duration_ms) && p.duration_ms > 0),
    [providers],
  );

  const durationOption = useMemo(() => {
    const t = getChartTheme(isDark);
    const sem = getChartSemanticColors();
    const rows = providersWithDuration.toSorted((a, b) => (a.duration_ms || 0) - (b.duration_ms || 0));
    return {
      grid: { left: 110, right: 24, top: 8, bottom: 28 },
      tooltip: { ...baseTooltip(isDark), trigger: 'item', formatter: (p) => `${p.name}<br/>${p.value} ms (last run)` },
      xAxis: { type: 'value', name: 'ms', nameTextStyle: chartLabelStyle(isDark, 10), axisLabel: chartLabelStyle(isDark, 10), splitLine: { lineStyle: { color: t.splitColor } } },
      yAxis: { type: 'category', data: rows.map((p) => p.provider_id), axisLabel: chartLabelStyle(isDark, 11) },
      series: [{ type: 'bar', barMaxWidth: 22, data: rows.map((p) => ({ value: p.duration_ms, itemStyle: { color: p.status === 'OK' ? sem.series : sem.critical } })) }],
    };
  }, [providersWithDuration, isDark]);

  const statusPieOption = useMemo(() => {
    const sem = getChartSemanticColors();
    const ok = providers.filter((p) => p.status === 'OK').length;
    const bad = providers.length - ok;
    return {
      tooltip: { ...baseTooltip(isDark), trigger: 'item' },
      legend: { bottom: 0, textStyle: chartLabelStyle(isDark, 11) },
      series: [{
        type: 'pie', radius: ['42%', '68%'],
        label: { color: getChartTheme(isDark).textColor, fontSize: chartLabelStyle(isDark, 11).fontSize },
        data: [
          { name: 'OK', value: ok || 0, itemStyle: { color: sem.healthy } },
          { name: 'Attention', value: bad || 0, itemStyle: { color: sem.critical } },
        ].filter((d) => d.value > 0),
      }],
    };
  }, [providers, isDark]);

  if (loading && !data) return <BoneyardSkeleton layout="grid" />;
  if (error && !data) return <div className="page-stack"><ErrorState variant="panel" message={error} onRetry={load} /></div>;

  const failed = coll.failed_count ?? 0;
  const breakers = (coll.circuit_breakers_open || []).length;
  const mode = data?.collection_scheduler?.mode;
  const telTone = telAge == null ? 'bad' : telAge > STALE_MIN ? 'warn' : 'ok';
  const cacheTone = !cache.enabled ? 'off' : cache.connected ? 'ok' : 'bad';
  const cacheDetail = cache.connected
    ? (cache.latency_ms != null ? `${cache.latency_ms} ms ping` : 'Connected')
    : (cache.error || (cache.enabled ? 'Unreachable' : 'In-memory only'));
  return (
    <div className="page-stack ph-page">
      {dataModeScopeItems.length ? (
        <ScopeBanner title="Data mode" variant="warn" items={dataModeScopeItems} />
      ) : null}
      <section className="card page-panel ph-status" aria-label="Platform status" data-tour="page-platform">
        <h3 className="ph-status__title">Data store &amp; ingestion</h3>
        <div className="ph-tiles ph-tiles--4x2">
          <Tile
            title="Data store"
            tone={db.reachable ? 'ok' : 'bad'}
            value={db.reachable ? 'Connected' : 'Unreachable'}
            detail={
              db.error
                ? db.error
                : [db.reachable ? COPY.platform.dbOk : COPY.platform.dbUnreachable, db.storage].filter(Boolean).join(' · ')
            }
          />
          <Tile
            title="Collectors"
            tone={failed ? 'bad' : 'ok'}
            value={failed ? `${failed} failing` : `${providers.length - failed} of ${providers.length} OK`}
            detail={`Failed runs ${coll.dlq_recent_count ?? 0} · circuit breakers ${breakers}`}
            to="/app/admin/collectors"
            onOpen={nav}
          />
          <Tile
            title="Telemetry store"
            tone={telTone}
            value={ageText(telAge)}
            detail={data?.latest_backend_telemetry_at ? formatISTTime(data.latest_backend_telemetry_at) : 'No samples stored'}
          />
          <Tile
            title="Scheduler"
            tone={mode === 'on_demand' ? 'warn' : mode ? 'ok' : 'off'}
            value={mode === 'on_demand' ? 'On demand' : (mode || '—')}
            detail={data?.collection_scheduler?.note || 'Collection cycle control'}
            to="/app/admin/collectors"
            onOpen={nav}
          />
          <Tile
            title="Live refresh"
            tone="ok"
            value={sse.staleness_seconds != null ? `${Math.round(sse.staleness_seconds)}s stale` : 'Active'}
            detail="~5s from stored measurements"
          />
          <Tile
            title="Browser load"
            tone={vitals ? 'ok' : 'off'}
            value={vitals?.fcpMs != null ? `${vitals.fcpMs} ms FCP` : (vitals?.ttfbMs != null ? `${vitals.ttfbMs} ms TTFB` : '—')}
            detail={
              vitals
                ? [
                  vitals.ttfbMs != null ? `TTFB ${vitals.ttfbMs} ms` : null,
                  vitals.domContentLoadedMs != null ? `DOM ${vitals.domContentLoadedMs} ms` : null,
                  vitals.loadMs != null ? `Load ${vitals.loadMs} ms` : null,
                ].filter(Boolean).join(' · ') || 'This tab'
                : 'Measured after first paint'
            }
          />
          <Tile title="Response cache" tone={cacheTone} value={cache.connected ? 'Warm' : (cache.enabled ? 'Down' : 'Off')} detail={cacheDetail} />
          <Tile
            title="Registered backends"
            tone={backendCount > 0 ? 'ok' : 'warn'}
            value={String(backendCount)}
            detail={dataModeDetail || 'From discovery registry'}
            to="/app/backends/inventory"
            onOpen={nav}
          />
        </div>
      </section>

      <section className="card page-panel ph-deps" data-tour="page-platform-dependencies">
        <header className="chart-panel__head">
          <h3 className="chart-panel__title">Infrastructure dependencies</h3>
          <span className="page-hint">Green working · amber degraded · red failing · grey unknown. Numbers are active alerts.</span>
        </header>
        <DependencyGraph platformData={data} />
      </section>

      <section className="ph-providers-block">
        <div className="card page-panel ph-providers dvt-panel">
          <DataPanelToolbar
            title="Provider adapters"
            hint="Last successful collection per vendor adapter."
            layout={layout}
            onLayoutChange={setLayout}
            countLabel={`${providers.length} provider${providers.length === 1 ? '' : 's'}`}
          />
          {layout === 'grid' ? (
            <div className={`dvt-grid ph-provider-grid${providers.length <= 4 ? ' ph-provider-grid--quad' : ''}`}>
              {providers.length === 0 && <p className="page-hint" style={{ gridColumn: '1 / -1', padding: '0 14px 14px' }}>No collector runs recorded.</p>}
              {providers.map((p) => {
                const m = ageMin(p.last_success_at || p.last_run_at);
                return (
                  <article key={p.provider_id} className="dvt-card">
                    <header className="dvt-card__head">
                      <code className="dvt-card__title" style={{ fontSize: 13 }}>{p.provider_id}</code>
                      <span className={`badge ${p.status === 'OK' ? 'badge-healthy' : 'badge-critical'}`}>{p.status || <Empty />}</span>
                    </header>
                    {p.error && <p className="dvt-card__body ph-err">{summarizeOperatorError(p.error)}</p>}
                    <dl className="dvt-card__stats">
                      <div><dt>Backends</dt><dd>{p.backends_detected ?? <Empty />}</dd></div>
                      <div><dt>Last success</dt><dd>{ageText(m)}</dd></div>
                      <div><dt>Duration</dt><dd>{p.duration_ms != null ? `${p.duration_ms} ms` : '—'}</dd></div>
                    </dl>
                  </article>
                );
              })}
            </div>
          ) : (
            <EnterpriseDataTable
              rows={providerRows}
              columns={providerColumns}
              loading={loading && !data}
              searchKeys={['provider']}
              searchPlaceholder="Search providers"
              pageSize={12}
              emptyTitle="No collector runs"
              emptyMessage="No collector runs have been recorded yet. Run discovery from Administration → Integrations."
              ariaLabel="Provider adapters"
            />
          )}
        </div>

        <div className="ph-charts-row">
          <ChartPanel title="Last collection duration" titleTo="/app/admin/collectors" question="Slowest adapter on the most recent run." sourceKind="derived"
            state={providersWithDuration.length ? 'ready' : 'empty'} emptyMessage={providers.length ? 'Collectors ran but duration was not recorded.' : 'No collector runs yet.'} minHeight={220}
            tableAlternative={(
              <table className="custom-table custom-table--dense">
                <thead><tr><th>Provider</th><th>Duration (ms)</th><th>Status</th></tr></thead>
                <tbody>
                  {providers.map((p) => (
                    <tr key={p.provider_id}><td><code>{p.provider_id}</code></td><td>{p.duration_ms ?? <Empty />}</td><td>{p.status}</td></tr>
                  ))}
                </tbody>
              </table>
            )}>
            <QtECharts option={durationOption} style={{ height: Math.max(200, providers.length * 42) }} notMerge />
          </ChartPanel>
          <ChartPanel title="Adapter health mix" titleTo="/app/admin/collectors" question="OK versus attention required." sourceKind="derived"
            state={providers.length ? 'ready' : 'empty'} minHeight={260}>
            <QtECharts option={statusPieOption} style={{ height: 260 }} notMerge />
          </ChartPanel>
        </div>
      </section>

      {(data?.ingestion_quality_latest || []).length > 0 && (
        <section className="card page-panel" data-tour="page-platform-quality">
          <h3 className="chart-panel__title ph-section-title">
            Ingestion quality (latest cycle)
            <InfoTooltip label="Ingestion quality table">
              Measured row counts from the collector — rejected/duplicate counts are not inferred.
            </InfoTooltip>
          </h3>
          <table className="custom-table custom-table--dense">
            <thead>
              <tr>
                <th>Provider</th><th>Outcome</th><th>Completeness</th><th>Backends</th><th>Telemetry rows</th><th>When</th>
              </tr>
            </thead>
            <tbody>
              {(data.ingestion_quality_latest || []).map((q) => (
                <tr key={q.report_id || q.provider_id}>
                  <td><code>{q.provider_id}</code></td>
                  <td>{q.quality_outcome || q.status}</td>
                  <td>{q.completeness_pct != null ? `${q.completeness_pct}%` : '—'}</td>
                  <td>{q.received_backends ?? <Empty />}</td>
                  <td>{q.backend_telemetry_rows ?? <Empty />}</td>
                  <td>{q.timestamp ? formatISTTime(q.timestamp) : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      {timeline.length > 0 && (
        <section className="card page-panel ph-timeline">
          <h3 className="chart-panel__title">Recent platform activity</h3>
          <ul className="ph-timeline__list">
            {timeline.map((ev) => (
              <li key={`${ev.kind}-${ev.id}-${ev.at}`}>
                <span className={`badge ${ev.severity === 'CRITICAL' ? 'badge-critical' : ev.severity === 'WARNING' ? 'badge-warning' : 'badge-info'}`}>{ev.kind}</span>
                <span className="ph-timeline__title">{ev.title}</span>
                <span className="ph-timeline__meta">{ev.backend_id ? `${ev.backend_id} · ` : ''}{ev.at ? formatISTTime(ev.at) : '—'}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
};
