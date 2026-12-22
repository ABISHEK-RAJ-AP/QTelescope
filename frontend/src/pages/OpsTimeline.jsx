import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { QtECharts } from '../components/observability/QtECharts.jsx';
import { X } from 'lucide-react';
import { FilterBar } from '../components/ds/FilterBar.jsx';
import { ChartPanel } from '../components/observability/ChartPanel.jsx';
import { DetailDrawer } from '../components/observability/DetailDrawer.jsx';
import { DetailModalBody, DetailModalSection } from '../components/observability/DetailModalLayout.jsx';
import { TableEmpty } from '../components/observability/EmptyState.jsx';
import { ErrorState } from '../components/observability/ErrorState.jsx';
import { getChartTheme, baseTooltip, getSeverityChartColors, getChartSemanticColors } from '../components/observability/chartTheme.js';
import { useTheme } from '../components/ui/ThemeProvider';
import { useAppScope } from '../hooks/useAppScope.js';
import { api, fetchApiCached } from '../services/api';
import { formatIST, formatISTTime } from '../utils/time';
import { BoneyardSkeleton } from '../components/ui/Skeleton';
import { useDebouncedValue } from '../hooks/useDebouncedValue.js';
import { RefreshButton } from '../components/ui/RefreshButton.jsx';
import { usePageActions } from '../context/PageActionsContext.jsx';
import { buildBackendDetailsPath } from '../lib/investigationLinks.js';
import { SevBadge, StatusBadge } from './opsShared.jsx';
import { dropAlertsCoveredByIncidents, sevRank, toMs } from './opsHelpers.js';
import { SortableTh, ViewModeToggle } from '../components/observability/DataViewToolbar.jsx';
import { ListPager } from '../components/observability/ListPager.jsx';
import { sortCopy } from '../lib/sortCopy.js';
import { backendNameForId, kindLabel, timelineEventHeadline } from '../lib/opsTimelineDisplay.js';
import { OpsTimelineEventCard } from './OpsTimelineEventCard.jsx';
import './OpsTimeline.css';

const LIMIT = 120; // server cap 200; smaller = faster swim-lane chart
const CHART_MAX_HEIGHT = 480;
const KINDS = ['alert', 'incident', 'collector_failure'];
const KIND_SYMBOL = { alert: 'circle', incident: 'diamond', collector_failure: 'triangle' };
/** Group key uses "#" for numbers; say it in words on screen. */
const groupHeadline = (tpl) => tpl
  .replace(/\b(Coupling|Qubit) #(–#)?/g, '$1s')
  .replace(/\bQ#/g, 'Multiple qubits')
  .replace(/#/g, '…');

const ROWS = 25;

export const OpsTimeline = () => {
  const nav = useNavigate();
  const { resolved } = useTheme();
  const isDark = resolved === 'dark';
  const t = getChartTheme(isDark);
  const { backend: scopeBackend, setBackend, alertId, setAlertId } = useAppScope();
  const [sp, setSp] = useSearchParams();
  const at = sp.get('at') || '';
  const { setActions, clearActions } = usePageActions();

  const [events, setEvents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [lastRefresh, setLastRefresh] = useState(null);
  const [kinds, setKinds] = useState(() => new Set(KINDS));
  const [sev, setSev] = useState('ALL');
  const [query, setQuery] = useState('');
  const debouncedQuery = useDebouncedValue(query, 300);
  const [selected, setSelected] = useState(null); // lane|at bucket key (chart)
  const [picked, setPicked] = useState(null); // grouped table row opened in the drawer
  const [page, setPage] = useState(1);
  const [layout, setLayout] = useState('table');
  const [sort, setSort] = useState({ key: 'at', dir: 'desc' });
  const [backends, setBackends] = useState([]);
  const [chartMount, setChartMount] = useState(false);
  const [flippedIds, setFlippedIds] = useState(() => new Set());

  const flipKey = (e) => `${e.kind}:${e.id}`;
  const toggleFlip = (e) => setFlippedIds((prev) => {
    const next = new Set(prev);
    const k = flipKey(e);
    if (next.has(k)) next.delete(k);
    else next.add(k);
    return next;
  });

  const load = useCallback(({ force = false } = {}) => {
    const path = `/operations/timeline?limit=${LIMIT}`;
    return fetchApiCached(path, { ttlMs: 20_000, force })
      .then((r) => { setEvents(r?.events || []); setError(null); setLastRefresh(new Date()); })
      .catch((e) => setError(e?.message || 'Request failed'))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    let cancelled = false;
    api.getBackendsCached(60_000).then((list) => { if (!cancelled) setBackends(list || []); }).catch(() => { if (!cancelled) setBackends([]); });
    return () => { cancelled = true; };
  }, []);
  useEffect(() => {
    if (loading) {
      setChartMount(false);
      return undefined;
    }
    if (typeof window !== 'undefined' && 'requestIdleCallback' in window) {
      const id = window.requestIdleCallback(() => { if (!loading) setChartMount(true); }, { timeout: 600 });
      return () => window.cancelIdleCallback(id);
    }
    const t = window.setTimeout(() => setChartMount(true), 80);
    return () => window.clearTimeout(t);
  }, [loading, events.length]);
  useEffect(() => {
    setActions(<RefreshButton onClick={() => load({ force: true })} lastRefreshAt={lastRefresh} label="Refresh timeline" />);
    return () => clearActions();
  }, [load, lastRefresh, setActions, clearActions]);
  useEffect(() => setPage(1), [kinds, sev, debouncedQuery, scopeBackend, alertId]);

  const filtered = useMemo(() => {
    const q = debouncedQuery.trim().toLowerCase();
    return dropAlertsCoveredByIncidents(events).filter((e) => (
      kinds.has(e.kind)
      && (sev === 'ALL' || e.severity === sev)
      && (!scopeBackend || !e.backend_id || e.backend_id === scopeBackend)
      && (!alertId || e.id === alertId || e.correlation_id === alertId)
      && (!q || [e.title, e.summary, e.id, e.backend_id].some((f) => String(f || '').toLowerCase().includes(q)))
    ));
  }, [events, kinds, sev, scopeBackend, alertId, debouncedQuery]);

  const sorted = useMemo(() => {
    const list = filtered.slice();
    const mul = sort.dir === 'asc' ? 1 : -1;
    list.sort((a, b) => {
      let c = 0;
      if (sort.key === 'severity') c = sevRank(a.severity) - sevRank(b.severity);
      else if (sort.key === 'kind') c = String(a.kind).localeCompare(String(b.kind));
      else if (sort.key === 'backend') {
        c = backendNameForId(a.backend_id, backends).localeCompare(backendNameForId(b.backend_id, backends));
      }
      else c = (toMs(a.at) ?? 0) - (toMs(b.at) ?? 0);
      return c * mul;
    });
    return list;
  }, [filtered, sort, backends]);

  const eventPages = Math.max(1, Math.ceil(sorted.length / ROWS));
  const eventPage = Math.min(page, eventPages);
  const pageEvents = sorted.slice((eventPage - 1) * ROWS, eventPage * ROWS);

  // A collector run raises one alert per qubit. Show each burst once instead of 100 identical rows.
  const groups = useMemo(() => {
    const map = new Map();
    sorted.forEach((e) => {
      const tpl = String(timelineEventHeadline(e)).replace(/(?<![A-Za-z\d])\d+(?![A-Za-z\d])/g, '#');
      const key = `${e.kind}|${e.backend_id}|${e.severity}|${e.status}|${tpl}|${Math.floor((toMs(e.at) ?? 0) / 3_600_000)}`;
      if (!map.has(key)) map.set(key, { key, tpl, first: e, items: [] });
      map.get(key).items.push(e);
    });
    return [...map.values()];
  }, [sorted]);
  const groupPages = Math.max(1, Math.ceil(groups.length / ROWS));
  const groupPage = Math.min(page, groupPages);
  const pageGroups = groups.slice((groupPage - 1) * ROWS, groupPage * ROWS);

  const stats = useMemo(() => {
    const ms = filtered.map((e) => toMs(e.at)).filter((m) => m != null);
    const byBackend = new Map();
    filtered.forEach((e) => byBackend.set(e.backend_id, (byBackend.get(e.backend_id) || 0) + 1));
    const top = [...byBackend.entries()].sort((a, b) => b[1] - a[1])[0];
    return {
      critical: filtered.filter((e) => e.severity === 'CRITICAL').length,
      warning: filtered.filter((e) => e.severity === 'WARNING').length,
      open: filtered.filter((e) => e.status === 'ACTIVE').length,
      from: ms.length ? Math.min(...ms) : null,
      to: ms.length ? Math.max(...ms) : null,
      top,
    };
  }, [filtered]);

  const laneForEvent = useCallback((e) => `${backendNameForId(e.backend_id, backends)} · ${kindLabel(e.kind)}`, [backends]);

  // lanes = backend · kind; events at identical timestamp share a bucket (batch detections)
  const { lanes, buckets } = useMemo(() => {
    const map = new Map();
    filtered.forEach((e) => {
      const lane = laneForEvent(e);
      const key = `${lane}|${e.at}`;
      if (!map.has(key)) map.set(key, { key, lane, kind: e.kind, at: e.at, ms: toMs(e.at), items: [] });
      map.get(key).items.push(e);
    });
    const b = [...map.values()].map((x) => ({
      ...x,
      worst: x.items.toSorted((p, q) => sevRank(p.severity) - sevRank(q.severity))[0].severity,
    }));
    return { lanes: sortCopy([...new Set(b.map((x) => x.lane))]), buckets: b };
  }, [filtered, laneForEvent]);

  const chartGridLeft = useMemo(() => {
    const longest = lanes.reduce((m, l) => Math.max(m, String(l).length), 12);
    return Math.min(280, Math.max(128, Math.ceil(longest * 7.2)));
  }, [lanes]);

  const bucketByKey = useMemo(() => new Map(buckets.map((b) => [b.key, b])), [buckets]);
  const sel = picked || (selected ? bucketByKey.get(selected) : null);
  const closeDrawer = () => { setSelected(null); setPicked(null); };
  const atMs = toMs(at);

  const span = useMemo(() => {
    const ms = buckets.map((b) => b.ms).filter((m) => m != null);
    if (!ms.length) return {};
    const lo = Math.min(...ms); const hi = Math.max(...ms);
    const pad = Math.max((hi - lo) * 0.06, 60000);
    return { min: lo - pad, max: hi + pad };
  }, [buckets]);

  const option = useMemo(() => {
    const sevColor = getSeverityChartColors();
    const sem = getChartSemanticColors();
    return {
    grid: { left: chartGridLeft, right: 24, top: 20, bottom: 56, containLabel: false },
    tooltip: {
      ...baseTooltip(isDark), trigger: 'item',
      formatter: (p) => {
        const b = p.data.bucket;
        return `<b>${b.lane}</b><br/>${formatIST(b.at)} (IST)<br/>${b.items.length} event(s) · worst ${b.worst}<br/><i>Click for details</i>`;
      },
    },
    dataZoom: [{ type: 'inside' }, { type: 'slider', height: 20, bottom: 8, textStyle: { color: t.textColor, fontSize: 12 } }],
    xAxis: {
      type: 'time',
      ...span,
      // Same zone as the table below, whatever the browser is set to.
      axisLabel: { color: t.textColor, fontSize: 12, hideOverlap: true, formatter: (ms) => formatISTTime(new Date(ms), false).replace(' IST', '') },
      name: 'IST',
      axisLine: { lineStyle: { color: t.axisLine } },
      splitLine: { lineStyle: { color: t.splitColor } },
    },
    yAxis: {
      type: 'category',
      data: lanes,
      inverse: true,
      axisLabel: { color: t.textColor, width: chartGridLeft - 16, overflow: 'truncate', fontSize: 12, lineHeight: 16 },
      axisLine: { lineStyle: { color: t.axisLine } },
      splitLine: { show: true, lineStyle: { color: t.splitColor } },
    },
    series: [{
      type: 'scatter',
      label: { show: true, color: '#fff', fontSize: 11, fontWeight: 700, formatter: (p) => (p.data.bucket.items.length > 1 ? String(p.data.bucket.items.length) : '') },
      data: buckets.map((b) => ({
        value: [b.ms, b.lane],
        bucket: b,
        symbol: KIND_SYMBOL[b.kind] || 'circle',
        symbolSize: Math.min(44, 14 + Math.sqrt(b.items.length) * 5),
        itemStyle: { color: sevColor[b.worst] || sevColor.INFO, borderColor: b.key === selected ? t.tooltipText : 'transparent', borderWidth: 2, opacity: 0.9 },
      })),
      markLine: atMs ? { silent: true, symbol: 'none', lineStyle: { color: sem.info, type: 'dashed' }, label: { formatter: 'focus', color: t.textColor }, data: [{ xAxis: atMs }] } : undefined,
    }],
  };
  }, [buckets, lanes, selected, atMs, isDark, t, span, chartGridLeft]);

  const toggleKind = (k) => setKinds((s) => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n; });
  const clearAt = () => setSp((p) => { const n = new URLSearchParams(p); n.delete('at'); return n; }, { replace: true });
  const reset = () => { setKinds(new Set(KINDS)); setSev('ALL'); setQuery(''); setBackend(''); setAlertId(''); clearAt(); };

  const linkFor = (e) => (e.kind === 'incident'
    ? { label: 'Open incident', to: { pathname: '/app/alerts/incidents' } }
    : e.kind === 'alert'
      ? { label: 'Open alert', to: { pathname: '/app/alerts', search: `?alert=${encodeURIComponent(e.id)}` } }
      : null);

  if (loading) return <BoneyardSkeleton layout="timeline" />;
  if (error && !events.length) return <ErrorState message={error} onRetry={load} />;

  const state = events.length === 0 ? 'empty' : filtered.length === 0 ? 'empty' : 'ready';
  const kindCounts = KINDS.map((k) => [k, events.filter((e) => e.kind === k).length]);
  const pagesNow = layout === 'grid' ? eventPages : groupPages;
  const pageNow = layout === 'grid' ? eventPage : groupPage;
  const countLabel = [
    `${filtered.length} matching`,
    ...(pagesNow > 1 ? [`page ${pageNow} of ${pagesNow}`] : []),
  ].join(' · ');
  const chartProvenance = `Swim-lane plots all ${filtered.length} matching events in the loaded window (up to ${LIMIT}). The list below shows ${ROWS} events per page. Event-type counts are for the loaded window, not the current filter.`;

  return (
    <div className="page-stack ops-tl">
      {error && <p className="ot-note ot-note--warn" role="alert">Refresh failed: {error}. Showing previous data.</p>}

      <section className="ot-stats" aria-label="Summary of matching events">
        <div className="ot-stat"><span className="ot-stat__label">Events</span><strong className="ot-stat__value">{filtered.length}</strong><span className="ot-stat__sub">{groups.length} distinct{stats.from != null ? ` · ${formatIST(stats.from, false)}${stats.to !== stats.from ? ` → ${formatIST(stats.to, false)}` : ''}` : ''}</span></div>
        <div className="ot-stat ot-stat--crit"><span className="ot-stat__label">Critical</span><strong className="ot-stat__value">{stats.critical}</strong><span className="ot-stat__sub">{stats.warning} warning</span></div>
        <div className="ot-stat"><span className="ot-stat__label">Still active</span><strong className="ot-stat__value">{stats.open}</strong><span className="ot-stat__sub">not yet resolved</span></div>
        <div className="ot-stat"><span className="ot-stat__label">Busiest backend</span><strong className="ot-stat__value ot-stat__value--text">{stats.top ? backendNameForId(stats.top[0], backends) : '—'}</strong><span className="ot-stat__sub">{stats.top ? `${stats.top[1]} events` : 'No events'}</span></div>
      </section>

      <FilterBar
        className="card ot-filter-bar filter-bar--inline"
        search={query}
        onSearchChange={setQuery}
        searchPlaceholder="Search title, id…"
        searchLabel="Search events"
        count={countLabel}
        actions={(
          <>
            {atMs && (
              <button type="button" className="btn btn-secondary btn--xs" onClick={clearAt} title={`Clear time focus ${formatIST(at)}`}>
                <X size={12} aria-hidden /> Clear time focus
              </button>
            )}
            <button type="button" className="btn btn-secondary btn--xs" onClick={reset}>Reset</button>
            <ViewModeToggle value={layout} onChange={setLayout} />
          </>
        )}
      >
        <label className="ot-filter-field ot-filter-field--backend outline-field">
          <span>Backend</span>
          <select className="input-control ot-backend-select" value={scopeBackend || ''} onChange={(e) => setBackend(e.target.value)} aria-label="Backend scope">
            <option value="">All backends</option>
            {backends.map((b) => (
              <option key={b.backend_id} value={b.backend_id}>{b.backend_name || b.backend_id}</option>
            ))}
          </select>
        </label>
        <div className="ot-kinds" role="group" aria-label="Event types (counts in loaded window)">
          {kindCounts.map(([k, n]) => (
            <button key={k} type="button" className="ot-chip" aria-pressed={kinds.has(k)} onClick={() => toggleKind(k)} title="Count in loaded window, not filtered">
              <span className={`ot-glyph ot-glyph--${k}`} aria-hidden /> {kindLabel(k)} ({n})
            </button>
          ))}
        </div>
        <label className="ot-filter-field outline-field">
          <span>Severity</span>
          <select className="input-control" value={sev} onChange={(e) => setSev(e.target.value)}>
            <option value="ALL">All</option>
            <option value="CRITICAL">Critical</option>
            <option value="WARNING">Warning</option>
            <option value="INFO">Info</option>
          </select>
        </label>
        {alertId ? (
          <span className="ot-alert-pill" title="Scoped from URL">
            Alert <code>{alertId}</code>
            <button type="button" className="btn btn-secondary btn--xs" onClick={() => setAlertId('')}>Clear</button>
          </span>
        ) : null}
      </FilterBar>

      <ChartPanel
        title="Event swim-lanes"
        titleTo="/app/alerts"
        question="Chronological view by backend and event type."
        help="One lane per backend and event type. Shape = type; colour = worst severity. Click a marker for details."
        sourceKind="live"
        asOf={lastRefresh?.toISOString()}
        provenanceDetail={chartProvenance}
        state={state}
        emptyTitle={events.length === 0 ? 'Timeline empty' : 'No matching events'}
        emptyMessage={events.length === 0 ? 'No alerts, incidents, or collector events on record.' : 'Filters exclude all events. Reset filters to view all.'}
        minHeight={Math.min(CHART_MAX_HEIGHT, Math.max(220, lanes.length * 52 + 90))}
      >
        {chartMount ? (
          <QtECharts
            option={option}
            style={{ height: Math.min(CHART_MAX_HEIGHT, Math.max(220, lanes.length * 52 + 90)) }}
            lazyUpdate
            onEvents={{ click: (p) => { if (p?.data?.bucket) { setPicked(null); setSelected(p.data.bucket.key); } } }}
          />
        ) : (
          <div className="ot-chart-placeholder" role="status" aria-live="polite">Loading chart…</div>
        )}
      </ChartPanel>
      <section className="card ot-table dvt-panel" aria-label="Events">
        {layout === 'grid' ? (
          <div className="dvt-grid ot-events-grid">
            {sorted.length === 0 ? (
              <div style={{ gridColumn: '1 / -1', padding: '8px 14px' }}><TableEmpty as="block" title={events.length === 0 ? 'Timeline empty' : 'No matching events'} message={events.length === 0 ? 'Nothing recorded yet.' : 'Adjust filters.'} /></div>
            ) : pageEvents.map((e) => {
              const key = `${laneForEvent(e)}|${e.at}`;
              return (
                <OpsTimelineEventCard
                  key={flipKey(e)}
                  event={e}
                  backends={backends}
                  flipped={flippedIds.has(flipKey(e))}
                  onFlip={() => toggleFlip(e)}
                  onDetails={() => { setPicked(null); setSelected(key); }}
                  selected={selected === key}
                />
              );
            })}
          </div>
        ) : (
          <div className="table-container">
            <table className="custom-table">
              <thead>
                <tr>
                  <SortableTh sort={sort} sortKey="at" onToggle={setSort} defaultDir="desc">When (IST)</SortableTh>
                  <SortableTh sort={sort} sortKey="kind" onToggle={setSort} defaultDir="asc">Type</SortableTh>
                  <SortableTh sort={sort} sortKey="severity" onToggle={setSort} defaultDir="asc">Severity</SortableTh>
                  <th>Title</th>
                  <SortableTh sort={sort} sortKey="backend" onToggle={setSort} defaultDir="asc">Backend</SortableTh>
                  <th>Status</th>
                  <th>Open</th>
                </tr>
              </thead>
              <tbody>
                {sorted.length === 0 ? (
                  <TableEmpty colSpan={7} title={events.length === 0 ? 'Timeline empty' : 'No matching events'} message={events.length === 0 ? 'Nothing recorded yet.' : 'Adjust filters.'} />
                ) : pageGroups.map((g) => {
                  const e = g.first;
                  const many = g.items.length > 1;
                  const open = () => {
                    setSelected(null);
                    setPicked({ key: g.key, lane: laneForEvent(e), at: e.at, items: g.items });
                  };
                  return (
                    <tr key={g.key} className={picked?.key === g.key ? 'ot-row--sel' : undefined}>
                      <td className="ot-nowrap">{formatIST(e.at, false)}</td>
                      <td>{kindLabel(e.kind)}</td>
                      <td><SevBadge severity={e.severity} /></td>
                      <td className="ot-title-cell">
                        {many ? <><span className="ot-count">{g.items.length}×</span> {groupHeadline(g.tpl)}</> : timelineEventHeadline(e)}
                      </td>
                      <td>{backendNameForId(e.backend_id, backends)}</td>
                      <td>{e.status ? <StatusBadge status={e.status} /> : '—'}</td>
                      <td><button type="button" className="btn btn-secondary btn--xs" onClick={open}>{many ? `View ${g.items.length}` : 'Details'}</button></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <div className="ot-pager-wrap">
          {(layout === 'grid' ? sorted.length : groups.length) > ROWS ? (
            <p className="ot-pager-hint">{`Showing ${(pageNow - 1) * ROWS + 1}–${Math.min(pageNow * ROWS, layout === 'grid' ? sorted.length : groups.length)} of ${layout === 'grid' ? sorted.length : groups.length} ${layout === 'grid' ? 'matching events' : 'groups'}`}</p>
          ) : null}
          <ListPager page={pageNow} pages={pagesNow} onPage={setPage} />
        </div>
      </section>

      <DetailDrawer
        open={!!sel}
        onClose={closeDrawer}
        title={sel ? `${sel.items.length} event${sel.items.length === 1 ? '' : 's'}` : 'Events'}
        subtitle={sel ? `${sel.lane} · ${formatIST(sel.at)}` : undefined}
        size="lg"
      >
        {sel && (
          <DetailModalBody>
            <DetailModalSection title="Events at this time">
              <ul className="ot-list">
                {sel.items.toSorted((a, b) => sevRank(a.severity) - sevRank(b.severity)).map((e) => {
                  const l = linkFor(e);
                  return (
                    <li key={`${e.kind}-${e.id}`}>
                      <div className="ot-list__head"><SevBadge severity={e.severity} />{e.status && <StatusBadge status={e.status} />}</div>
                      <div>{timelineEventHeadline(e)}</div>
                      <div className="ot-list__id">{e.id}</div>
                      {l && <button type="button" className="fs-link" onClick={() => nav(l.to)}>{l.label}</button>}
                    </li>
                  );
                })}
              </ul>
            </DetailModalSection>
            {sel.items[0].backend_id && (
              <DetailModalSection title="Investigate">
                <button type="button" className="btn btn-primary" onClick={() => nav(buildBackendDetailsPath(sel.items[0].backend_id))}>Open backend workspace</button>
              </DetailModalSection>
            )}
          </DetailModalBody>
        )}
      </DetailDrawer>
    </div>
  );
};
