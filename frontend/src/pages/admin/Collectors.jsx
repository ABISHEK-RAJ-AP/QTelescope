import { useEffect, useState } from 'react';
import { api } from '../../services/api';
import { TableEmpty } from '../../components/observability/EmptyState.jsx';
import { ConfirmDialog } from '../../components/observability/ConfirmDialog.jsx';
import { Toggle } from '../../components/ui/Toggle.jsx';
import { summarizeOperatorError } from '../../utils/operatorFault.js';
import { fmtTime, errText, Stage, Notice, adminToast } from './adminShared.jsx';
import { Empty } from '../../components/ui/Empty.jsx';

/* ----------------------------- Collectors ----------------------------- */
export function Collectors({ schedules, health, dlq, scheduler, canEdit, reload }) {
  const [dlqDetail, setDlqDetail] = useState(null);
  const [edits, setEdits] = useState({}); // category -> {interval, enabled}
  const [running, setRunning] = useState(false);
  const [purgingDlq, setPurgingDlq] = useState(false);
  const [collectorConfirm, setCollectorConfirm] = useState(null);
  const [executions, setExecutions] = useState([]);
  const [qualityReports, setQualityReports] = useState([]);
  const [telemetryApiErr, setTelemetryApiErr] = useState('');
  const reason = canEdit ? undefined : 'Admin role required';

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [ex, iq] = await Promise.all([
          api.getCollectorExecutions({ limit: 50 }),
          api.getIngestionQuality(25),
        ]);
        if (!cancelled) {
          setExecutions(ex?.executions || []);
          setQualityReports(iq?.reports || []);
          setTelemetryApiErr('');
        }
      } catch (e) {
        if (!cancelled) {
          setExecutions([]);
          setQualityReports([]);
          const status = e?.status;
          setTelemetryApiErr(
            status === 404
              ? 'Collector history APIs missing on this API build — restart the backend from the latest repo (admin collector-executions / ingestion-quality).'
              : (e?.message || 'Could not load collector telemetry tables.'),
          );
        }
      }
    })();
    return () => { cancelled = true; };
  }, [health, dlq, reload]);

  const runCollectionNow = async () => {
    setRunning(true);
    try {
      const r = await api.runCollection();
      adminToast({
        type: 'success',
        text: `Collection finished — ${r?.total_backends_discovered ?? 0} backend(s) across providers.`,
      });
      await reload();
    } catch (e) {
      adminToast({ type: 'error', text: errText(e) });
    } finally {
      setRunning(false);
    }
  };

  const purgeDlq = async () => {
    setPurgingDlq(true);
    try {
      const r = await api.purgeCollectorDlq();
      adminToast({ type: 'success', text: `Failed-run history cleared (${r?.entries_removed ?? 0} entries).` });
      await reload();
    } catch (e) {
      adminToast({ type: 'error', text: errText(e) });
    } finally {
      setPurgingDlq(false);
    }
  };

  const cur = (s) => edits[s.category] ?? { interval: String(s.interval_seconds), enabled: !!s.enabled };
  const isDirty = (s) => { const c = edits[s.category]; return !!c && (c.interval !== String(s.interval_seconds) || c.enabled !== !!s.enabled); };
  const intervalErr = (s) => { const n = Number(cur(s).interval); return Number.isInteger(n) && n >= 10 && n <= 86400 ? null : 'Whole seconds, 10–86400'; };
  const patch = (s, p) => setEdits((e) => ({ ...e, [s.category]: { ...cur(s), ...p } }));
  const save = async (s, snapshot) => {
    const c = snapshot ?? cur(s);
    if (intervalErr(s)) return;
    try {
      await api.updateSchedule({ category: s.category, interval_seconds: Number(c.interval), enabled: c.enabled });
      setEdits((e) => { const n = { ...e }; delete n[s.category]; return n; });
      adminToast({ type: 'success', text: `${s.category} schedule saved.` });
      await reload();
    } catch (e) { adminToast({ type: 'error', text: errText(e) }); }
  };

  const onEnabledChange = (s, v) => {
    const next = { ...cur(s), enabled: v };
    patch(s, { enabled: v });
    if (canEdit) save(s, next);
  };

  const onIntervalBlur = (s) => {
    if (!canEdit || !isDirty(s) || intervalErr(s)) return;
    save(s);
  };
  const failures = dlq?.failures || [];

  return (
    <>
      <div className="card" style={{ padding: 0 }} data-tour="page-admin-collectors">
        <div className="admin-pad admin-actions" style={{ justifyContent: 'space-between' }}>
          <div>
            <h3 className="admin-card-title" style={{ marginBottom: 4 }}>Collection schedules</h3>
            <p className="admin-sub">
              {scheduler?.driver_label || 'Collection driver'} · {scheduler?.enabled ? 'running' : 'idle'}
              {scheduler?.tick_seconds ? ` · tick ${scheduler.tick_seconds}s` : ''}
              . Intervals auto-save on blur.
            </p>
          </div>
          <button type="button" className="btn btn-secondary btn--xs" disabled={!canEdit || running} title={reason} onClick={() => setCollectorConfirm('run')}>
            {running ? 'Collecting…' : 'Run collection now'}
          </button>
        </div>
        <div className="table-container" style={{ border: 'none' }}>
          <table className="custom-table admin-table">
            <thead><tr><th>Category</th><th>Interval (s)</th><th>Enabled</th><th>Last run</th><th>Status</th></tr></thead>
            <tbody>
              {schedules.map((s) => {
                const c = cur(s);
                const err = isDirty(s) ? intervalErr(s) : null;
                const last = scheduler?.schedules?.find((x) => x.category === s.category)?.last_run;
                return (
                  <tr key={s.category}>
                    <td><strong>{s.category}</strong></td>
                    <td>
                      <input
                        type="number"
                        min="10"
                        max="86400"
                        className="input-control admin-num"
                        value={c.interval}
                        disabled={!canEdit}
                        aria-invalid={!!err}
                        onChange={(e) => patch(s, { interval: e.target.value })}
                        onBlur={() => onIntervalBlur(s)}
                      />
                      {err && <div className="admin-field-error">{err}</div>}
                    </td>
                    <td>
                      <Toggle checked={c.enabled} disabled={!canEdit} label={c.enabled ? 'On' : 'Off'} onChange={(v) => onEnabledChange(s, v)} />
                    </td>
                    <td className="admin-sub">{fmtTime(last)}</td>
                    <td className="admin-sub">
                      {isDirty(s) && !err ? <span className="admin-dirty">Pending…</span> : null}
                    </td>
                  </tr>
                );
              })}
              {schedules.length === 0 && <TableEmpty colSpan={5} title="No schedules" message="No collection schedules are configured yet." />}
            </tbody>
          </table>
        </div>
      </div>

      <div className="card" style={{ padding: 0 }}>
        <h3 className="admin-card-title admin-pad">Per-provider last run</h3>
        <div className="table-container" style={{ border: 'none' }}>
          <table className="custom-table admin-table">
            <thead><tr><th>Provider</th><th>Status</th><th>Last success</th><th>Last run</th><th>Duration</th><th>Last error</th></tr></thead>
            <tbody>
              {health.map((h) => (
                <tr key={h.provider_id}>
                  <td><strong>{h.provider_id}</strong></td>
                  <td><Stage ok={h.status === 'OK'} label={h.status} /></td>
                  <td className="admin-sub">{fmtTime(h.last_success_at)}</td>
                  <td className="admin-sub">{fmtTime(h.last_run_at)}</td>
                  <td>{h.duration_ms != null ? `${h.duration_ms} ms` : '—'}</td>
                  <td className="admin-sub admin-err-cell">{h.error || <Empty reason="No error recorded" show />}</td>
                </tr>
              ))}
              {health.length === 0 && <TableEmpty colSpan={6} title="No collector runs" message="Run discovery from Integrations to populate run history." />}
            </tbody>
          </table>
        </div>
      </div>

      {telemetryApiErr && (
        <Notice note={{ type: 'error', text: telemetryApiErr }} />
      )}

      <div className="card" style={{ padding: 0 }}>
        <h3 className="admin-card-title admin-pad">Run history (30-day window, newest 50)</h3>
        <div className="table-container" style={{ border: 'none' }}>
          <table className="custom-table admin-table">
            <thead><tr><th>Time</th><th>Provider</th><th>Trigger</th><th>Status</th><th>Backends</th><th>Duration</th><th>Lineage</th></tr></thead>
            <tbody>
              {executions.map((e) => (
                <tr key={e.execution_id}>
                  <td className="admin-sub">{fmtTime(e.timestamp)}</td>
                  <td>{e.provider_id}</td>
                  <td className="admin-sub">{e.trigger_type || 'scheduled'}</td>
                  <td><Stage ok={e.status === 'OK'} label={e.status} /></td>
                  <td>{e.backends_detected ?? <Empty />}</td>
                  <td>{e.duration_ms != null ? `${e.duration_ms} ms` : '—'}</td>
                  <td className="admin-sub">{e.lineage && !/simulat|mock/i.test(e.lineage) ? e.lineage : <Empty reason="No source lineage recorded" />}</td>
                </tr>
              ))}
              {executions.length === 0 && <TableEmpty colSpan={7} title="No execution history" message="Runs are recorded after discovery or scheduled collection." />}
            </tbody>
          </table>
        </div>
      </div>

      <div className="card" style={{ padding: 0 }}>
        <h3 className="admin-card-title admin-pad">Ingestion quality (recent)</h3>
        <div className="table-container" style={{ border: 'none' }}>
          <table className="custom-table admin-table">
            <thead><tr><th>Time</th><th>Provider</th><th>Outcome</th><th>Completeness</th><th>Backends</th><th>Telemetry rows</th></tr></thead>
            <tbody>
              {qualityReports.map((r) => (
                <tr key={r.report_id}>
                  <td className="admin-sub">{fmtTime(r.timestamp)}</td>
                  <td>{r.provider_id}</td>
                  <td>{r.quality_outcome || r.status}</td>
                  <td>{r.completeness_pct != null ? `${r.completeness_pct}%` : '—'}</td>
                  <td>{r.received_backends ?? <Empty />}</td>
                  <td>{r.backend_telemetry_rows ?? <Empty />}</td>
                </tr>
              ))}
              {qualityReports.length === 0 && <TableEmpty colSpan={6} title="No quality reports" message="Quality snapshots appear after collector runs." />}
            </tbody>
          </table>
        </div>
      </div>

      <div className="card" style={{ padding: 0 }}>
        <h3 className="admin-card-title admin-pad">Dead-letter queue (recent failures)</h3>
        <div className="table-container" style={{ border: 'none' }}>
          <table className="custom-table admin-table">
            <thead><tr><th>Time</th><th>Provider</th><th>Status</th><th>Error</th></tr></thead>
            <tbody>
              {failures.map((f) => {
                const summary = summarizeOperatorError(f.error) || '—';
                const hasRaw = f.error && summary !== String(f.error).trim();
                return (
                  <tr key={f.id}>
                    <td className="admin-sub">{fmtTime(f.at)}</td>
                    <td>{f.provider_id}</td>
                    <td>{f.status}</td>
                    <td className="admin-err-cell">
                      <span>{summary}</span>
                      {hasRaw ? (
                        <button type="button" className="btn btn-secondary btn--xs" style={{ marginLeft: 8 }} onClick={() => setDlqDetail(f)}>
                          View details
                        </button>
                      ) : null}
                    </td>
                  </tr>
                );
              })}
              {failures.length === 0 && <TableEmpty colSpan={4} title="No failed runs" message="No failed collector runs are waiting for review." />}
            </tbody>
          </table>
        </div>
        <div className="admin-pad admin-actions" style={{ paddingTop: 0 }}>
          <button type="button" className="btn btn-secondary" disabled={!canEdit || purgingDlq || failures.length === 0} title={reason} onClick={() => setCollectorConfirm('purge')}>
            {purgingDlq ? 'Clearing…' : 'Clear failed-run history'}
          </button>
          <span className="admin-sub">Removes stored failure records on this server. Does not replay collection jobs.</span>
        </div>
      </div>
      {collectorConfirm === 'run' && (
        <ConfirmDialog
          dlg={{
            title: 'Run collection now?',
            body: 'Queries every configured provider and refreshes backend telemetry. This adds request load on vendor APIs.',
            confirm: 'Run collection',
            onConfirm: async () => {
              setCollectorConfirm(null);
              await runCollectionNow();
            },
          }}
          busy={running}
          onCancel={() => !running && setCollectorConfirm(null)}
        />
      )}
      {collectorConfirm === 'purge' && (
        <ConfirmDialog
          danger
          dlg={{
            title: 'Clear failed-run history?',
            body: 'Permanently removes the stored collector failure records on this server. This cannot be undone.',
            confirm: 'Clear history',
            onConfirm: async () => {
              setCollectorConfirm(null);
              await purgeDlq();
            },
          }}
          busy={purgingDlq}
          onCancel={() => !purgingDlq && setCollectorConfirm(null)}
        />
      )}
      {dlqDetail ? (
        <ConfirmDialog
          dlg={{
            title: `Collector failure · ${dlqDetail.provider_id}`,
            body: dlqDetail.error || 'No detail recorded.',
            confirm: 'Close',
            onConfirm: () => setDlqDetail(null),
          }}
          busy={false}
          onCancel={() => setDlqDetail(null)}
        />
      ) : null}
    </>
  );
}
