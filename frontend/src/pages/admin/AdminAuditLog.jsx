import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api } from '../../services/api';
import { TableEmpty } from '../../components/observability/EmptyState.jsx';
import { ListPager } from '../../components/observability/ListPager.jsx';
import { fmtTime, Notice } from './adminShared.jsx';
import { Empty } from '../../components/ui/Empty.jsx';

/* ----------------------------- Logs explorer ----------------------------- */
function isoWindow(hours, anchorIso) {
  const end = anchorIso ? new Date(anchorIso.includes('Z') ? anchorIso : `${anchorIso}Z`) : new Date();
  const start = new Date(end.getTime() - (Number(hours) || 24) * 3.6e6);
  return { since: start.toISOString(), until: end.toISOString() };
}

const LOG_PAGE = 50;

export function AdminAuditLog() {
  const [params] = useSearchParams();
  const [source, setSource] = useState(params.get('source') === 'audit' ? 'audit' : 'app');
  const [q, setQ] = useState(params.get('q') || '');
  const [action, setAction] = useState('');
  const [actor, setActor] = useState('');
  const [requestId, setRequestId] = useState(params.get('requestId') || '');
  const [backendId, setBackendId] = useState(params.get('backend') || '');
  const [rows, setRows] = useState([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [logPage, setLogPage] = useState(1);

  const search = useCallback(async () => {
    setBusy(true);
    setErr('');
    try {
      if (source === 'audit') {
        const res = await api.getAuditLog({
          limit: 150,
          q: q.trim() || undefined,
          action: action.trim() || undefined,
          actor: actor.trim() || undefined,
        });
        setRows(res?.events || []);
      } else {
        const { since, until } = isoWindow(params.get('hours') || 24, params.get('at') || undefined);
        const res = await api.getAppLogs({
          limit: 150,
          q: q.trim() || undefined,
          requestId: requestId.trim() || undefined,
          backendId: backendId.trim() || undefined,
          since,
          until,
        });
        setRows(res?.events || []);
      }
    } catch (e) {
      const msg = e?.status === 404
        ? 'Application log API not available on this backend — restart API from the latest codebase.'
        : (e?.message || 'Search failed');
      setErr(msg);
      setRows([]);
    } finally {
      setBusy(false);
    }
  }, [source, q, action, actor, requestId, backendId, params]);

  useEffect(() => { search(); }, [search]);
  useEffect(() => { setLogPage(1); }, [source, q, action, actor, requestId, backendId]);

  const logPages = Math.max(1, Math.ceil(rows.length / LOG_PAGE));
  const logPg = Math.min(logPage, logPages);
  const pageRows = rows.slice((logPg - 1) * LOG_PAGE, logPg * LOG_PAGE);

  return (
    <div className="card admin-kv-card" data-tour="page-admin-audit-log">
      <h3 className="admin-card-title">Logs explorer</h3>
      <p className="page-hint" style={{ marginBottom: 12 }}>
        Audit events and application logs. Secrets are redacted.
      </p>
      <div className="admin-actions" style={{ flexWrap: 'wrap', gap: 8, marginBottom: 12 }}>
        <label className="outline-field">
          <span>Source</span>
          <select className="input-control" value={source} onChange={(e) => setSource(e.target.value)} aria-label="Log source">
            <option value="app">Application</option>
            <option value="audit">Audit</option>
          </select>
        </label>
        <label className="outline-field">
          <span>Text</span>
          <input maxLength={100} className="input-control" placeholder="Message" aria-label="Search text" value={q} onChange={(e) => setQ(e.target.value)} />
        </label>
        {source === 'audit' ? (
          <>
            <label className="outline-field">
              <span>Action</span>
              <input maxLength={200} className="input-control" placeholder="Prefix" aria-label="Action prefix" value={action} onChange={(e) => setAction(e.target.value)} />
            </label>
            <label className="outline-field">
              <span>Actor</span>
              <input maxLength={200} className="input-control" aria-label="Actor" value={actor} onChange={(e) => setActor(e.target.value)} />
            </label>
          </>
        ) : (
          <>
            <label className="outline-field">
              <span>Request</span>
              <input maxLength={200} className="input-control" placeholder="ID" aria-label="Request ID" value={requestId} onChange={(e) => setRequestId(e.target.value)} />
            </label>
            <label className="outline-field">
              <span>Backend</span>
              <input maxLength={200} className="input-control" placeholder="ID" aria-label="Backend ID" value={backendId} onChange={(e) => setBackendId(e.target.value)} />
            </label>
          </>
        )}
        <button type="button" className="btn btn-primary btn--xs" disabled={busy} onClick={search}>{busy ? 'Loading…' : 'Search'}</button>
      </div>
      {err && <Notice note={{ type: 'error', text: err }} />}
      <div className="table-container" style={{ border: 'none' }}>
        <table className="custom-table admin-table">
          <thead>
            <tr>
              {source === 'audit'
                ? <><th>Time</th><th>Action</th><th>Actor</th><th>Resource</th><th>Detail</th></>
                : <><th>Time</th><th>Severity</th><th>Component</th><th>Request</th><th>Message</th></>}
            </tr>
          </thead>
          <tbody>
            {source === 'audit' ? pageRows.map((ev, i) => (
              <tr key={`${ev.timestamp}-${ev.action}-${i}`}>
                <td className="admin-sub">{fmtTime(ev.timestamp)}</td>
                <td><code>{ev.action}</code></td>
                <td>{ev.actor || <Empty />}</td>
                <td className="admin-sub">{ev.resource_type ? `${ev.resource_type}:${ev.resource_id || ''}` : '—'}</td>
                <td className="admin-sub admin-err-cell" style={{ maxWidth: 280 }}>{ev.detail && Object.keys(ev.detail).length ? JSON.stringify(ev.detail) : '—'}</td>
              </tr>
            )) : pageRows.map((ev, i) => (
              <tr key={`${ev.timestamp}-${ev.event_code}-${i}`}>
                <td className="admin-sub">{fmtTime(ev.timestamp)}</td>
                <td>{ev.severity}</td>
                <td><code>{ev.component}</code>{ev.provider_id ? <span className="admin-sub"> · {ev.provider_id}</span> : null}</td>
                <td className="admin-sub">{ev.request_id || <Empty reason="Not recorded" />}</td>
                <td className="admin-sub" style={{ maxWidth: 320 }}>{ev.message}</td>
              </tr>
            ))}
            {rows.length === 0 && !busy && <TableEmpty colSpan={5} title="No events" message="No audit events match the current filters." />}
          </tbody>
        </table>
      </div>
      <div className="admin-log-footer">
        <span className="admin-sub" role="status">
          {rows.length === 0
            ? (busy ? 'Loading…' : 'No rows')
            : `Showing ${(logPg - 1) * LOG_PAGE + 1}–${Math.min(logPg * LOG_PAGE, rows.length)} of ${rows.length}${rows.length >= 150 ? ' (newest 150 loaded; narrow filters for older)' : ''}`}
        </span>
        {rows.length > 0 && logPages > 1 ? (
          <ListPager page={logPg} pages={logPages} onPage={setLogPage} />
        ) : null}
      </div>
    </div>
  );
}
