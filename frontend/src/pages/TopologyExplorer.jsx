import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { QtECharts } from '../components/observability/QtECharts.jsx';
import { X, Network, Table2, BarChart2 } from 'lucide-react';
import { api } from '../services/api';
import { RefreshButton } from '../components/ui/RefreshButton.jsx';
import { useTheme } from '../components/ui/ThemeProvider';
import { usePageActions } from '../context/PageActionsContext.jsx';
import { ChartPanel, EmptyState, getChartTheme, baseTooltip } from '../components/observability';
import { InfoTooltip } from '../components/observability/InfoTooltip.jsx';
import { getChartInkColor, getChartSemanticColors } from '../components/observability/chartTheme.js';
import { unableToLoad } from '../constants/messages.js';
import { buildBackendDetailsPath } from '../lib/investigationLinks.js';
import { BoneyardSkeleton } from '../components/ui/Skeleton';
import { distributionStats, heatColor, scaleRatio, sciFmt } from '../lib/calibrationScale.js';
import './TopologyExplorer.css';
import { CalibrationScaleLegend } from './topology/CalibrationScaleLegend.jsx';
import { QubitDetailDrawer } from './topology/QubitDetailDrawer.jsx';
import { CALIBRATION_MODES, QUBIT_METRIC_TIPS, LINK_METRIC_TIP, STATE_SYMBOL, stateColors, LEGACY, fmt, fmtUs, COLOR_MODES, layoutNodes, qubitMetricValue, metricColor } from './topology/topologyHelpers.js';

export const TopologyExplorer = () => {
  const [params] = useSearchParams();
  const { resolved } = useTheme();
  const isDark = resolved === 'dark';
  const [backends, setBackends] = useState([]);
  const [backendId, setBackendId] = useState('');
  const [graph, setGraph] = useState(null);
  const [vector, setVector] = useState(null);
  const [colorMode, setColorMode] = useState('state');
  const [selectedId, setSelectedId] = useState(params.get('qubit') ? String(params.get('qubit')) : null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [viewMode, setViewMode] = useState('graph'); // graph | bars | table
  const [barSort, setBarSort] = useState('index'); // index | value_desc | value_asc
  const [loadState, setLoadState] = useState('loading');
  const [lastRefresh, setLastRefresh] = useState(null);
  const chartRef = useRef(null);
  const { setActions, clearActions } = usePageActions();

  useEffect(() => {
    api.getBackends().then((b) => {
      setBackends(b || []);
      if (b?.length) setBackendId(b.find((x) => x.backend_id === params.get('backend'))?.backend_id || b[0].backend_id);
      else setLoadState('empty');
    }).catch(() => setLoadState('error'));
  }, []);

  const load = useCallback(() => {
    if (!backendId) return;
    setLoadState('loading');
    Promise.all([
      api.getBackendTopology(backendId),
      api.getHealthVector().catch(() => null),
    ])
      .then(([g, v]) => {
        setGraph(g);
        setVector(v);
        setSelectedId(null);
        setDrawerOpen(false);
        setLastRefresh(new Date());
        setLoadState(g?.nodes?.length ? 'ready' : 'empty');
      })
      .catch(() => setLoadState('error'));
  }, [backendId]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    setActions(<RefreshButton onClick={load} lastRefreshAt={lastRefresh} label="Refresh topology" />);
    return () => clearActions();
  }, [load, lastRefresh, setActions, clearActions]);

  const qubits = useMemo(() => {
    if (!graph?.nodes) return [];
    const hv = vector?.backends?.find((b) => b.backend_id === backendId)?.qubits || [];
    const byIdx = new Map(hv.map((q) => [q.qubit_index, q]));
    return graph.nodes.map((n) => {
      const h = byIdx.get(n.qubit_index);
      return {
        id: n.id, qubit_index: n.qubit_index, status: n.status,
        t1: h?.t1 ?? n.t1_us, t2: h?.t2 ?? n.t2_us,
        readout_error: h?.readout_error ?? n.readout_error,
        frequency: n.frequency,
        cal_age_hours: n.calibration_age_hours ?? null,
        state: h?.state || LEGACY[n.health_status] || 'UNKNOWN',
        reasons: h?.reasons || [], action: h?.action,
        F_2q: h?.F_2q, F_1q: h?.F_1q,
      };
    });
  }, [graph, vector, backendId]);

  const filteredQubits = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return qubits;
    return qubits.filter((x) => `q${x.qubit_index}`.includes(q) || String(x.qubit_index).includes(q) || x.state.toLowerCase().includes(q));
  }, [qubits, search]);

  const positions = useMemo(() => (graph ? layoutNodes(graph.nodes, graph.links || []) : []), [graph]);

  const neighbors = useMemo(() => {
    const idxById = new Map(qubits.map((q) => [String(q.id), q.qubit_index]));
    const m = new Map();
    (graph?.links || []).forEach((l) => {
      const s = String(l.source);
      const t = String(l.target);
      const pick = (id) => ({ id, qubit_index: idxById.get(id), err: l.gate_error });
      m.set(s, [...(m.get(s) || []), pick(t)]);
      m.set(t, [...(m.get(t) || []), pick(s)]);
    });
    return m;
  }, [graph, qubits]);

  const selectedQubit = qubits.find((q) => q.id === selectedId);
  const big = qubits.length > 40;

  const qubitMetricLabel = COLOR_MODES.find((m) => m.value === colorMode)?.label || 'Metric';
  const qStats = useMemo(() => {
    if (!CALIBRATION_MODES.has(colorMode)) return { min: null, max: null, median: null, n: 0 };
    return distributionStats(qubits.map((q) => qubitMetricValue(q, colorMode)));
  }, [qubits, colorMode]);

  const linkStats = useMemo(
    () => distributionStats((graph?.links || []).map((l) => l.gate_error)),
    [graph],
  );

  const linkCoverage = useMemo(() => {
    const links = graph?.links || [];
    const withErr = links.filter((l) => l.gate_error != null).length;
    return { total: links.length, withErr };
  }, [graph]);

  const tableSummary = useMemo(() => ({
    t1: distributionStats(qubits.map((q) => q.t1)),
    t2: distributionStats(qubits.map((q) => q.t2)),
    ro: distributionStats(qubits.map((q) => q.readout_error)),
  }), [qubits]);

  const tableRows = useMemo(() => {
    const list = filteredQubits.length ? filteredQubits : qubits;
    return list.toSorted((a, b) => a.qubit_index - b.qubit_index);
  }, [filteredQubits, qubits]);

  const topoTableView = useMemo(() => (
    <div className="topo-table-wrap topo-table-wrap--primary">
      <dl className="topo-table-summary" aria-label="Column summary statistics">
        <div><dt>T1 median</dt><dd className="font-mono">{tableSummary.t1.n ? fmtUs(tableSummary.t1.median) : '—'}</dd></div>
        <div><dt>T2 median</dt><dd className="font-mono">{tableSummary.t2.n ? fmtUs(tableSummary.t2.median) : '—'}</dd></div>
        <div><dt>Readout median</dt><dd className="font-mono">{tableSummary.ro.n ? sciFmt(tableSummary.ro.median) : '—'}</dd></div>
        <div><dt>2Q error median</dt><dd className="font-mono">{linkStats.n ? sciFmt(linkStats.median) : '—'}</dd></div>
      </dl>
      <div className="table-container topo-qtable-container">
        <table className="custom-table custom-table--dense topo-qtable">
          <thead>
            <tr>
              <th scope="col" className="topo-qtable__qubit">Qubit</th>
              <th scope="col" className="topo-qtable__state">State</th>
              <th scope="col" className="topo-qtable__num">T1</th>
              <th scope="col" className="topo-qtable__num">T2</th>
              <th scope="col" className="topo-qtable__num">Readout error</th>
              <th scope="col" className="topo-qtable__num">1Q fidelity</th>
              <th scope="col" className="topo-qtable__num">2Q fidelity</th>
              <th scope="col" className="topo-qtable__couplings">Couplings</th>
            </tr>
          </thead>
          <tbody>
            {tableRows.map((q) => (
              <tr
                key={q.id}
                className={q.id === selectedId ? 'topo-row-sel' : ''}
                style={{ cursor: 'pointer' }}
                onClick={() => { setSelectedId(q.id); setDrawerOpen(true); }}
              >
                <td className="topo-qtable__qubit">
                  <button type="button" className="topo-nbr" aria-label={`Inspect qubit ${q.qubit_index}`}>Q{q.qubit_index}</button>
                </td>
                <td className="topo-qtable__state">
                  <span className={`badge ${q.state === 'GREEN' ? 'badge-healthy' : q.state === 'YELLOW' ? 'badge-warning' : q.state === 'RED' ? 'badge-critical' : 'badge-info'}`}>
                    {q.state}
                  </span>
                </td>
                <td className="font-mono topo-qtable__num">{fmtUs(q.t1)}</td>
                <td className="font-mono topo-qtable__num">{fmtUs(q.t2)}</td>
                <td className="font-mono topo-qtable__num">{fmt(q.readout_error, 5)}</td>
                <td className="font-mono topo-qtable__num">{fmt(q.F_1q, 4)}</td>
                <td className="font-mono topo-qtable__num">{fmt(q.F_2q, 4)}</td>
                <td className="topo-qtable__couplings">{(neighbors.get(q.id) || []).length}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {filteredQubits.length === 0 && search && (
        <EmptyState variant="inline" compact title="No qubits match" message={`No results for "${search}"`} />
      )}
    </div>
  ), [tableRows, filteredQubits.length, search, selectedId, tableSummary, linkStats, neighbors]);

  const option = useMemo(() => {
    if (!qubits.length) return null;
    const th = getChartTheme(isDark);
    const data = qubits.map((q, i) => ({
      id: q.id, name: `Q${q.qubit_index}`, x: positions[i]?.[0] ?? 0, y: positions[i]?.[1] ?? 0, q,
      symbol: STATE_SYMBOL[q.state] || 'circle',
      symbolSize: q.id === selectedId ? 32 : big ? 20 : 28,
      itemStyle: {
        color: metricColor(q, colorMode, qStats),
        borderColor: q.id === selectedId ? th.tooltipText : 'transparent',
        borderWidth: q.id === selectedId ? 3 : 0,
      },
    }));
    const sem = getChartSemanticColors();
    const links = (graph?.links || []).map((l) => {
      const err = l.gate_error;
      let color = th.axisLine;
      if (err != null && linkStats.n > 0) {
        color = heatColor(scaleRatio(err, linkStats, false), sem);
      } else if (err != null && err > 0.03) color = stateColors().RED;
      return {
        source: String(l.source), target: String(l.target), gate_error: err,
        lineStyle: {
          width: err != null ? 1.5 + Math.min(err * 100, 3.5) : 1.25,
          color,
          opacity: 0.92,
        },
      };
    });
    return {
      animation: false,
      tooltip: {
        ...baseTooltip(isDark),
        trigger: 'item',
        formatter: (p) => {
          if (p.dataType === 'edge') {
            const err = p.data.gate_error;
            const high = err != null && err > 0.03;
            return [
              '<b>Coupling</b>',
              `Q${p.data.source} ↔ Q${p.data.target}`,
              `2Q gate error: ${fmt(err, 4)}${high ? ' · elevated' : ''}`,
              err == null ? '<i>Gate error not supplied by provider</i>' : '',
              'Click a qubit node to inspect it',
            ].filter(Boolean).join('<br/>');
          }
          const q = p.data.q;
          const nbr = (neighbors.get(q.id) || []).length;
          const lines = [
            `<b>Q${q.qubit_index}</b> · ${q.state}`,
            `T1 ${fmtUs(q.t1)} · T2 ${fmtUs(q.t2)}`,
            `Readout error: ${fmt(q.readout_error, 5)}`,
          ];
          if (q.F_1q != null) lines.push(`1Q fidelity: ${fmt(q.F_1q, 4)}`);
          if (q.F_2q != null) lines.push(`2Q fidelity: ${fmt(q.F_2q, 4)}`);
          if (q.action) lines.push(`<i>${q.action}</i>`);
          if (q.reasons?.length) lines.push(`Note: ${q.reasons[0]}${q.reasons.length > 1 ? ` (+${q.reasons.length - 1} more)` : ''}`);
          lines.push(`${nbr} coupling${nbr === 1 ? '' : 's'} · click to inspect`);
          return lines.join('<br/>');
        },
      },
      series: [{
        type: 'graph', layout: 'none', roam: true, data, links, zoom: 1,
        label: { show: true, position: 'inside', fontSize: big ? 8 : 11, color: getChartInkColor(), formatter: (p) => p.name.slice(1) },
        emphasis: { focus: 'adjacency', lineStyle: { width: 4 } },
        scaleLimit: { min: 0.3, max: 10 },
      }],
    };
  }, [qubits, positions, graph, colorMode, isDark, selectedId, big, neighbors, qStats, linkStats]);

  const barOption = useMemo(() => {
    if (!CALIBRATION_MODES.has(colorMode) || !qubits.length) return null;
    const th = getChartTheme(isDark);
    const sem = getChartSemanticColors();
    const higher = colorMode === 't1' || colorMode === 't2';
    const yName = colorMode === 'readout' ? 'Readout assignment error' : colorMode === 't1' ? 'T1 (µs)' : 'T2 (µs)';
    let rows = qubits.map((q) => ({
      idx: q.qubit_index,
      v: qubitMetricValue(q, colorMode),
      id: q.id,
      state: q.state,
    }));
    if (barSort === 'value_desc') {
      rows = rows.toSorted((a, b) => (b.v ?? -Infinity) - (a.v ?? -Infinity));
    } else if (barSort === 'value_asc') {
      rows = rows.toSorted((a, b) => (a.v ?? Infinity) - (b.v ?? Infinity));
    } else {
      rows = rows.toSorted((a, b) => a.idx - b.idx);
    }
    const stats = qStats.n ? qStats : distributionStats(rows.map((r) => r.v));
    const med = stats.median;
    return {
      animation: false,
      grid: { left: 56, right: 24, top: 36, bottom: big ? 72 : 48 },
      tooltip: {
        ...baseTooltip(isDark),
        trigger: 'axis',
        axisPointer: { type: 'shadow' },
        formatter: (items) => {
          const p = items?.[0];
          if (!p) return '';
          const row = rows[p.dataIndex];
          const v = row?.v;
          return [
            `<b>Qubit ${row?.idx ?? '?'}</b> · ${row?.state || 'UNKNOWN'}`,
            `${yName}: ${v == null ? '—' : (colorMode === 'readout' ? sciFmt(v) : fmtUs(v))}`,
            med != null ? `Fleet median: ${colorMode === 'readout' ? sciFmt(med) : fmtUs(med)}` : '',
          ].filter(Boolean).join('<br/>');
        },
      },
      xAxis: {
        type: 'category',
        name: 'Qubit',
        nameLocation: 'middle',
        nameGap: big ? 56 : 28,
        data: rows.map((r) => r.idx),
        axisLabel: { color: th.textColor, fontSize: big ? 9 : 11, interval: big ? Math.floor(rows.length / 24) : 0 },
        axisLine: { lineStyle: { color: th.axisLine } },
      },
      yAxis: {
        type: 'value',
        name: yName,
        nameTextStyle: { color: th.textColor },
        axisLabel: {
          color: th.textColor,
          formatter: (v) => (colorMode === 'readout' ? sciFmt(v) : fmtUs(v)),
        },
        splitLine: { lineStyle: { color: th.splitColor } },
      },
      series: [{
        type: 'bar',
        data: rows.map((r) => ({
          value: r.v,
          itemStyle: {
            color: r.v == null ? sem.unknown : heatColor(scaleRatio(r.v, stats, higher), sem),
          },
        })),
        markLine: med != null ? {
          silent: true,
          symbol: 'none',
          lineStyle: { color: th.tooltipText, type: 'dashed', width: 1 },
          label: { formatter: 'Median', color: th.textColor, fontSize: 11 },
          data: [{ yAxis: med }],
        } : undefined,
      }],
    };
  }, [qubits, colorMode, barSort, isDark, big, qStats]);

  const onEvents = useMemo(() => ({
    click: (p) => {
      if (p.dataType === 'node') {
        setSelectedId(p.data.id);
        setDrawerOpen(true);
      }
    },
  }), []);

  // ponytail: publish graph node screen coords for launch-film Playwright hover (convertToPixel + layout drift)
  useEffect(() => {
    if ((viewMode !== 'graph' && viewMode !== 'bars') || loadState !== 'ready' || !qubits.length) return undefined;
    const publish = () => {
      const inst = chartRef.current?.getEchartsInstance?.();
      if (!inst) return false;
      const data = inst.getOption()?.series?.[0]?.data;
      if (!data?.length) return false;
      const rect = inst.getDom().getBoundingClientRect();
      const picks = [...new Set([0, Math.floor(data.length / 3), Math.floor((2 * data.length) / 3)])].slice(0, 3);
      const nodes = picks.map((dataIndex) => {
        const d = data[dataIndex];
        const xy = inst.convertToPixel({ seriesIndex: 0 }, [d.x, d.y]);
        return { dataIndex, name: d.name, x: rect.left + xy[0], y: rect.top + xy[1] };
      });
      window.__QT_FILM_TOPO_NODES__ = { ts: Date.now(), nodes };
      window.__QT_FILM_TOPO_TIP__ = (dataIndex) => {
        inst.dispatchAction({ type: 'highlight', seriesIndex: 0, dataIndex });
        inst.dispatchAction({ type: 'showTip', seriesIndex: 0, dataIndex });
      };
      return true;
    };
    let tries = 0;
    const id = setInterval(() => {
      if (publish() || tries++ > 50) clearInterval(id);
    }, 120);
    return () => clearInterval(id);
  }, [viewMode, loadState, qubits.length, option, selectedId]);

  const backendMeta = backends.find((b) => b.backend_id === backendId);
  const backendName = backendMeta?.backend_name;
  const backendModality = backendMeta?.qpu_modality;
  const hvTime = vector ? 'live health vector applied' : 'health vector unavailable — topology fields only';

  if (loadState === 'loading' && !graph?.nodes?.length && backendId) {
    return <BoneyardSkeleton layout="grid" />;
  }

  return (
    <div className="page-stack">
      {/* Toolbar */}
      <div className="card topo-toolbar">
        <label className="outline-field">
          <span>Backend</span>
          <select
            className="input-control"
            value={backendId}
            onChange={(e) => setBackendId(e.target.value)}
            aria-label="Select backend"
          >
            {backends.map((b) => <option key={b.backend_id} value={b.backend_id}>{b.backend_name}</option>)}
          </select>
        </label>

        <label className="outline-field">
          <span>Color by</span>
          <select
            className="input-control"
            value={colorMode}
            onChange={(e) => setColorMode(e.target.value)}
            aria-label="Color qubits by metric"
          >
            {COLOR_MODES.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
          </select>
        </label>

        {viewMode === 'bars' && (
          <label className="outline-field">
            <span>Sort</span>
            <select
              className="input-control"
              value={barSort}
              onChange={(e) => setBarSort(e.target.value)}
              aria-label="Sort qubits"
            >
              <option value="index">Numerical (ascending)</option>
              <option value="value_desc">Metric (high → low)</option>
              <option value="value_asc">Metric (low → high)</option>
            </select>
          </label>
        )}

        <label className="outline-field topo-search" role="search">
          <span>Find qubit</span>
          <input
            className="input-control topo-search__input"
            placeholder="Index or state"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label="Find qubit by index or state"
          />
          {search && (
            <button type="button" className="topo-search__clear" onClick={() => setSearch('')} aria-label="Clear search">
              <X size={12} />
            </button>
          )}
        </label>

        {/* View mode toggle */}
        <div className="topo-view-toggle" role="group" aria-label="View mode">
          <button
            type="button"
            className={`btn btn-secondary topo-view-btn${viewMode === 'graph' ? ' topo-view-btn--active' : ''}`}
            onClick={() => setViewMode('graph')}
            aria-pressed={viewMode === 'graph'}
            title="Graph"
            aria-label="Graph"
          >
            <Network size={16} aria-hidden />
          </button>
          <button
            type="button"
            className={`btn btn-secondary topo-view-btn${viewMode === 'bars' ? ' topo-view-btn--active' : ''}`}
            onClick={() => setViewMode('bars')}
            aria-pressed={viewMode === 'bars'}
            title="Graph view"
            aria-label="Per-qubit bar graph"
          >
            <BarChart2 size={16} aria-hidden />
          </button>
          <button
            type="button"
            className={`btn btn-secondary topo-view-btn${viewMode === 'table' ? ' topo-view-btn--active' : ''}`}
            onClick={() => setViewMode('table')}
            aria-pressed={viewMode === 'table'}
            title="Table"
            aria-label="Table"
          >
            <Table2 size={16} aria-hidden />
          </button>
        </div>

        {graph && (
          <InfoTooltip label="Coupling map">
            <p style={{ margin: 0 }}>
              {String(graph.qpu_modality || 'Unspecified').replace(/_/g, ' ')} · {String(graph.topology_type || 'Unspecified').replace(/_/g, ' ')} · {graph.node_count} qubits · {graph.edge_count} couplings
              {graph.topology_type === 'all_to_all' ? ' · fully connected' : ''}
              {linkCoverage.total > 0
                ? ` · ${linkCoverage.withErr}/${linkCoverage.total} couplings with two-qubit gate error samples`
                : ''}
            </p>
          </InfoTooltip>
        )}
      </div>

      {graph?.topology_type === 'all_to_all' && qubits.length > 0 && (
        <p className="page-hint topo-all-to-all" role="note">
          Fully connected backend — vendor API may report zero coupling edges while all qubit pairs are routable. Use the table or bar view for per-qubit metrics; coupling colours apply only when edges are ingested.
        </p>
      )}

      {(viewMode === 'graph' || viewMode === 'bars') && loadState === 'ready' && qubits.length > 0 && (
        <div className="card topo-scale-row">
          <CalibrationScaleLegend
            title="Qubit"
            metricLabel={qubitMetricLabel}
            stats={CALIBRATION_MODES.has(colorMode) ? qStats : tableSummary.ro}
            tip={QUBIT_METRIC_TIPS[colorMode] || 'Choose T1, T2, or Readout error for a calibration scale. Health state uses rule-based colours only.'}
          />
          <CalibrationScaleLegend
            title="Coupling"
            metricLabel="2Q gate error"
            stats={linkStats}
            tip={LINK_METRIC_TIP}
          />
        </div>
      )}

      {/* Main workspace */}
      <div className={`topo-workspace${viewMode === 'graph' || viewMode === 'bars' ? ' topo-workspace--wide' : ''}`}>
        <ChartPanel
          title={
            viewMode === 'table'
              ? `Qubit metrics${backendName ? ` — ${backendName}` : ''}`
              : viewMode === 'bars'
                ? `Per-qubit calibration graph${backendName ? ` — ${backendName}` : ''}`
                : `QPU coupling graph${backendName ? ` — ${backendName}` : ''}`
          }
          titleTo={backendId ? buildBackendDetailsPath(backendId, 'qubits') : '/app/backends/inventory'}
          question={
            viewMode === 'table'
              ? 'Fleet medians and per-qubit properties from the latest topology and health vector. Click a row to inspect.'
              : viewMode === 'bars'
                ? 'Bar height is the selected qubit metric from the latest properties snapshot. Dashed line = fleet median; colours follow the same min–max scale as the map.'
                : 'Qubit nodes coloured by selected metric. Shapes indicate health state. Coupling colour follows 2Q gate error scale.'
          }
          sourceKind="measured"
          asOf={lastRefresh?.toLocaleTimeString()}
          provenanceDetail={`${hvTime}. Layout is computed (spring model); physical chip coordinates are not provided by this backend's API. Missing metrics shown as grey/unknown — not as failures.`}
          state={loadState === 'ready' ? 'ready' : loadState}
          emptyTitle="No topology"
          emptyMessage="This backend reports no qubits or couplings. This may indicate the collector has not completed a discovery run."
          errorMessage={unableToLoad('backend topology')}
          onRetry={load}
          minHeight={viewMode === 'table' ? 320 : 560}
          expandable={viewMode !== 'table'}
          tableAlternative={viewMode !== 'table' ? topoTableView : undefined}
        >
          {viewMode === 'table' && topoTableView}

          {viewMode === 'graph' && (
            <div className="topo-canvas" data-tour="page-topology-graph">
              {option && (
                <QtECharts
                  ref={chartRef}
                  option={option}
                  onEvents={onEvents}
                  notMerge
                  style={{ height: '100%', width: '100%' }}
                />
              )}
            </div>
          )}

          {viewMode === 'bars' && (
            <div className="topo-canvas topo-canvas--bars" data-tour="page-topology-bars">
              {!CALIBRATION_MODES.has(colorMode) ? (
                <EmptyState
                  variant="panel"
                  title="Select a calibration metric"
                  message="Choose T1, T2, or Readout error under Qubit to render the per-qubit distribution graph."
                />
              ) : barOption ? (
                <QtECharts option={barOption} notMerge style={{ height: '100%', width: '100%' }} />
              ) : null}
            </div>
          )}

          {/* Legend */}
          {viewMode === 'graph' && (
            <div className="topo-legend" role="note" aria-label="Colour legend">
              {colorMode === 'state' ? (
                <>
                  <span><i className="topo-swatch" style={{ background: stateColors().GREEN }} aria-hidden /> Green ● healthy</span>
                  <span><i className="topo-swatch topo-swatch--rot" style={{ background: stateColors().YELLOW }} aria-hidden /> Yellow ◆ attention</span>
                  <span><i className="topo-swatch" style={{ background: stateColors().RED }} aria-hidden /> Red ▲ degraded</span>
                  <span><i className="topo-swatch" style={{ background: stateColors().UNKNOWN }} aria-hidden /> Grey ■ unknown (not failed)</span>
                </>
              ) : CALIBRATION_MODES.has(colorMode) ? (
                <span>Qubit colour = min→max scale for {qubitMetricLabel.toLowerCase()} (blue best · red worst on this backend). Grey = no sample.</span>
              ) : colorMode === 'freq' ? (
                <span>Cyan = within normal range (3.5–7 GHz) · Amber = outside range · Grey = no measurement</span>
              ) : (
                <span>Green = fresh (&lt;12 h) · Amber = aging (12–24 h) · Red = stale (&gt;24 h) · Grey = no timestamp</span>
              )}
              <span>
                Coupling colour = 2Q gate error scale · width also scales with error
                {linkCoverage.total > 0
                  ? ` · ${linkCoverage.withErr}/${linkCoverage.total} couplings coloured by ingested 2Q error`
                  : ''}
              </span>
              <span>Scroll to zoom · drag to pan · synthetic layout (no chip coordinates in API)</span>
            </div>
          )}
        </ChartPanel>
      </div>

      {/* Qubit detail drawer */}
      <QubitDetailDrawer
        open={drawerOpen}
        qubit={selectedQubit}
        backendId={backendId}
        backendLabel={backendName || backendId}
        modalityLabel={backendModality ? String(backendModality).replace(/_/g, ' ') : null}
        neighbors={neighbors.get(selectedId) || []}
        onClose={() => setDrawerOpen(false)}
        onSelectNeighbor={(id) => setSelectedId(id)}
      />
    </div>
  );
};
