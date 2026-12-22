import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { QtECharts } from '../components/observability/QtECharts.jsx';
import { Download, Upload, Inbox, FileJson, Settings } from 'lucide-react';
import { api } from '../services/api';
import { BoneyardSkeleton } from '../components/ui/Skeleton';
import { RefreshButton } from '../components/ui/RefreshButton.jsx';
import { useTheme } from '../components/ui/ThemeProvider';
import { ChartPanel } from '../components/observability/ChartPanel.jsx';
import { InfoTooltip } from '../components/observability/InfoTooltip.jsx';
import { EmptyState } from '../components/observability/EmptyState.jsx';
import { getChartTheme, baseTooltip } from '../components/observability/chartTheme.js';
import { buildBackendDetailsPath } from '../lib/investigationLinks.js';
import { usePageActions } from '../context/PageActionsContext.jsx';
import { formatISTTime } from '../utils/time';
import './EnvironmentPage.css';
import { Empty } from '../components/ui/Empty.jsx';
import { formatEnvChannel } from '../lib/displayLabels.js';

const downloadJson = (filename, obj) => {
  const blob = new Blob([JSON.stringify(obj, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
};

const SOURCE_LABEL = {
  calibration_snapshot: 'Derived from calibration snapshot',
  vendor_calibration: 'Vendor calibration properties',
  import: 'Imported file',
  rest: 'REST ingest',
  inbox: 'Facility inbox',
};
const sourceLabel = (s) => SOURCE_LABEL[s] || s || 'Unknown source';
const sourceTone = (s) => (s === 'calibration_snapshot' || s === 'vendor_calibration' ? 'derived' : 'imported');

const ts = (s) => (s && !/[zZ]|[+-]\d\d:?\d\d$/.test(s) ? `${s}Z` : s);
const age = (s) => {
  const ms = Date.now() - new Date(ts(s)).getTime();
  if (!Number.isFinite(ms)) return '—';
  const h = ms / 3.6e6;
  if (h < 1) return `${Math.max(1, Math.round(ms / 6e4))} min ago`;
  return h < 48 ? `${Math.round(h)} h ago` : `${Math.round(h / 24)} d ago`;
};
const STALE_HOURS = 24;
const isStale = (s) => (Date.now() - new Date(ts(s)).getTime()) / 3.6e6 > STALE_HOURS;

// 295000 mK is room temperature, not a cryostat reading: say so instead of a bare number.
function display(sample) {
  if (sample.channel === 'cryo_temp_mK' && sample.value >= 1000) {
    return { text: `${(sample.value / 1000).toFixed(0)} K`, note: 'Room temperature, not a cryostat reading' };
  }
  return { text: `${Number(sample.value)} ${sample.unit || ''}`.trim(), note: null };
}

export const EnvironmentPage = () => {
  const nav = useNavigate();
  const { resolved } = useTheme();
  const [data, setData] = useState({ samples: [], channels: [] });
  const [msg, setMsg] = useState(null);
  const [ingestStatus, setIngestStatus] = useState(null);
  const [adapterStatus, setAdapterStatus] = useState(null);
  const [backends, setBackends] = useState([]);
  const [loading, setLoading] = useState(true);
  const [lastRefresh, setLastRefresh] = useState(null);
  const [channel, setChannel] = useState(null);
  const fileRef = useRef(null);
  const { setActions, clearActions } = usePageActions();

  const load = useCallback(() => Promise.all([
    api.getEnvironment().then(setData),
    api.getEnvironmentIngestStatus().then(setIngestStatus).catch(() => null),
    api.getEnvironmentAdapterStatus().then(setAdapterStatus).catch(() => null),
    api.getBackends().then(setBackends).catch(() => []),
  ]).then(() => setLastRefresh(new Date())).catch(console.error).finally(() => setLoading(false)), []);

  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    setActions(<RefreshButton onClick={load} lastRefreshAt={lastRefresh} label="Refresh environment" />);
    return () => clearActions();
  }, [load, lastRefresh, setActions, clearActions]);

  const samples = useMemo(() => data.samples || [], [data]);
  const channels = useMemo(() => data.channels || [], [data]);
  const backendIds = useMemo(
    () => [...new Set([...backends.map((b) => b.backend_id), ...samples.map((s) => s.backend_id)])],
    [backends, samples],
  );
  const backendName = (id) => backends.find((b) => b.backend_id === id)?.backend_name || id;

  const latest = useMemo(() => {
    const m = {};
    samples.forEach((s) => {
      const k = `${s.backend_id}|${s.channel}`;
      if (!m[k] || new Date(ts(s.timestamp)) > new Date(ts(m[k].timestamp))) m[k] = s;
    });
    return m;
  }, [samples]);

  const activeChannel = channel || channels.find((c) => samples.some((s) => s.channel === c)) || channels[0];
  const series = useMemo(() => {
    const groups = {};
    samples.filter((s) => s.channel === activeChannel && !(s.channel === 'cryo_temp_mK' && s.value >= 1000)).forEach((s) => {
      const k = `${backendName(s.backend_id)} · ${sourceLabel(s.source)}`;
      (groups[k] = groups[k] || []).push([new Date(ts(s.timestamp)).getTime(), s.value]);
    });
    return Object.entries(groups).map(([name, d]) => ({ name, data: d.sort((a, b) => a[0] - b[0]) }));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [samples, activeChannel, backends]);

  const option = useMemo(() => {
    const t = getChartTheme(resolved === 'dark');
    const unit = samples.find((s) => s.channel === activeChannel)?.unit || '';
    return {
      grid: { left: 56, right: 16, top: 36, bottom: 32 },
      legend: { textStyle: { color: t.textColor }, top: 0, type: 'scroll' },
      tooltip: baseTooltip(resolved === 'dark'),
      xAxis: { type: 'time', axisLabel: { color: t.textColor }, axisLine: { lineStyle: { color: t.axisLine } } },
      yAxis: { type: 'value', name: unit, nameTextStyle: { color: t.textColor }, scale: true, axisLabel: { color: t.textColor }, splitLine: { lineStyle: { color: t.splitColor } } },
      series: series.map((s) => ({ ...s, type: 'line', symbolSize: 8, lineStyle: { width: 2 } })),
    };
  }, [series, resolved, activeChannel, samples]);

  const onFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const { assertImportSize } = await import('../lib/clientVitals.js');
      assertImportSize(file.size);
      const res = await api.importEnvironment(JSON.parse(await file.text()));
      setMsg(`Imported ${res.imported} samples.`);
      load();
    } catch (err) {
      setMsg(String(err));
    }
  };

  if (loading) return <BoneyardSkeleton layout="table-plain" />;

  const covered = Object.keys(latest).length;
  const mqttStatus = ingestStatus?.mqtt_subscriber || 'DISABLED';
  const cryoStatus = adapterStatus?.vendor_cryo_rf_adapter || ingestStatus?.vendor_cryo_rf_adapter || 'IDLE';
  const paths = ingestStatus ? [
    ['REST ingest', ingestStatus.rest_ingest],
    ['JSON import', ingestStatus.file_import],
    ['Inbox scan', ingestStatus.inbox_scan],
    ['MQTT', mqttStatus],
    ['Vendor cryo/RF adapter', cryoStatus],
  ] : [];

  return (
    <div className="page-stack">
      <section className="card page-panel env-sources" role="status">
        <div className="env-sources__row">
          <h3 className="chart-panel__title env-sources__title">
            Facility sensors
            <InfoTooltip label="How these samples arrive">
              <p style={{ margin: '0 0 8px' }}>Facility telemetry is pushed or imported, not streamed from hardware.</p>
              <p style={{ margin: '0 0 8px' }}>{covered} of {backendIds.length * channels.length} backend/channel pairs have a sample. Values labelled derived come from calibration snapshots, not facility sensors.</p>
              <ul style={{ margin: 0, paddingLeft: 18 }}>
                {paths.map(([label, status]) => <li key={label}>{label}: {status}</li>)}
              </ul>
            </InfoTooltip>
          </h3>
          <span className="env-coverage">{covered} / {backendIds.length * channels.length} sampled</span>
          <span className="env-coverage" title="Live facility feed over MQTT">MQTT: {{ LIVE: 'connected', DISABLED: 'not set up', CONNECTING: 'connecting', ERROR: 'not connected', NEEDS_CLIENT: 'client missing', STOPPED: 'stopped' }[mqttStatus] || mqttStatus}</span>
          {ingestStatus?.inbox_pending_files > 0 && (
            <span className="env-coverage">{ingestStatus.inbox_pending_files} inbox pending</span>
          )}
        </div>
        <div className="env-icon-bar" role="toolbar" aria-label="Environment data actions">
          <button type="button" className="env-icon-btn" title="Scan facility inbox" aria-label="Scan inbox" onClick={async () => {
            const res = await api.scanEnvironmentInbox();
            setMsg(`Inbox: ${res.files_processed} file(s), ${res.records_added} record(s).`);
            load();
          }}><Inbox size={18} aria-hidden /><span>Scan inbox</span></button>
          <button type="button" className="env-icon-btn" title="Import JSON file" aria-label="Import JSON" onClick={() => fileRef.current?.click()}><Upload size={18} aria-hidden /><span>Import</span></button>
          <button type="button" className="env-icon-btn" title="Download import template" aria-label="Download template" onClick={async () => downloadJson('environment_template.json', await api.getEnvironmentTemplate())}><FileJson size={18} aria-hidden /><span>Template</span></button>
          <button type="button" className="env-icon-btn" title="Export all samples" aria-label="Export JSON" onClick={async () => downloadJson('environment_export.json', await api.exportEnvironment())}><Download size={18} aria-hidden /><span>Export</span></button>
          <button type="button" className="env-icon-btn" title="Collector settings" aria-label="Admin collectors" onClick={() => nav('/app/admin/collectors')}><Settings size={18} aria-hidden /><span>Settings</span></button>
          <input ref={fileRef} type="file" accept="application/json" hidden onChange={onFile} />
        </div>
        {msg && <p className="page-status-msg" role="status">{msg}</p>}
      </section>

      <section className="card env-matrix-details" style={{ padding: 0 }}>
        <div className="env-matrix-head">
          <h3 className="chart-panel__title env-sources__title">
            Latest reading by channel
            <InfoTooltip label="What each cell shows">
              Imported values came from a file or API push. Derived values come from calibration snapshots, not facility sensors.
              A dash means no sample. Stale: older than {STALE_HOURS} h. Facility channels have no alert thresholds.
            </InfoTooltip>
          </h3>
        </div>
        <div className="env-matrix-wrap">
          <table className="env-matrix">
            <thead>
              <tr>
                <th scope="col">Channel</th>
                {backendIds.map((id) => (
                  <th scope="col" key={id}>
                    <button type="button" className="env-link" onClick={() => nav({ pathname: buildBackendDetailsPath(id), search: `?backend=${encodeURIComponent(id)}` })}>{backendName(id)}</button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {channels.map((c) => (
                <tr key={c}>
                  <th scope="row">{formatEnvChannel(c)}</th>
                  {backendIds.map((id) => {
                    const s = latest[`${id}|${c}`];
                    if (!s) return <td key={id} className="env-cell env-cell--none" aria-label="No sample reported" title="No sample reported">—</td>;
                    const d = display(s);
                    const stale = isStale(s.timestamp);
                    return (
                      <td key={id} className={`env-cell env-cell--${sourceTone(s.source)}${stale ? ' env-cell--stale' : ''}`}>
                        <button type="button" className="env-cell__btn" onClick={() => setChannel(c)} title={`${sourceLabel(s.source)} · ${formatISTTime(s.timestamp)}`}>
                          <span className="env-cell__val">{d.text}</span>
                          <span className="env-cell__meta">{sourceTone(s.source) === 'derived' ? 'derived' : 'imported'} · {age(s.timestamp)}{stale ? ' · stale' : ''}</span>
                          {d.note && <span className="env-cell__warn">{d.note}</span>}
                        </button>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <ChartPanel
        title={`History: ${activeChannel ? formatEnvChannel(activeChannel) : '—'}`}
        question="Channel history split by backend and source."
        sourceKind="imported"
        state={series.some((s) => s.data.length) ? 'ready' : 'empty'}
        emptyTitle="No plottable samples"
        emptyMessage="No readings for this channel yet. Room-temperature derived values are excluded from the cryostat axis."
        minHeight={360}
        actions={(
          <select aria-label="Channel" value={activeChannel || ''} onChange={(e) => setChannel(e.target.value)} className="env-select">
            {channels.map((c) => <option key={c} value={c}>{formatEnvChannel(c)}</option>)}
          </select>
        )}
        tableAlternative={(
          <table className="custom-table custom-table--dense">
            <thead><tr><th>Time</th><th>Backend</th><th>Channel</th><th>Value</th><th>Unit</th><th>Source</th></tr></thead>
            <tbody>
              {samples.map((s, i) => (
                <tr key={i}>
                  <td>{s.timestamp ? formatISTTime(s.timestamp) : '—'}</td><td>{s.backend_id}</td><td>{formatEnvChannel(s.channel)}</td>
                  <td>{s.value}</td><td>{s.unit || <Empty />}</td><td>{sourceLabel(s.source)}</td>
                </tr>
              ))}
              {samples.length === 0 && <tr><td colSpan={6}><EmptyState variant="inline" compact title="No samples" message="No environment readings yet. Import a JSON file or send readings through the API." /></td></tr>}
            </tbody>
          </table>
        )}
      >
        <QtECharts option={option} style={{ height: 360, width: '100%' }} notMerge />
      </ChartPanel>
    </div>
  );
};
