import React, { useCallback, useEffect, useState } from 'react';
import { api } from '../../services/api.js';
import { listPermissionsForRole, roleLabel } from '../../lib/permissions.js';
import { formatIST } from '../../utils/time.js';
import { notifySuccess } from '../../lib/toast.js';
import { InlineAlert } from '../observability/InlineAlert.jsx';
import { ErrorState } from '../observability/ErrorState.jsx';
import { SkeletonRows } from '../ui/Skeleton.jsx';
import './access.css';

const TONE = { pending: 'warning', approved: 'success', refused: 'error' };
const LABEL = { pending: 'Waiting for an administrator', approved: 'Approved. Sign out and in again to use it.', refused: 'Refused' };

/** What I can do now, and how to ask for more. */
export function AccessPanel({ role }) {
  const [data, setData] = useState(null);
  const [form, setForm] = useState({ role: '', reason: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => api.getRoleRequests().then((d) => { setData(d); setError(''); }).catch((e) => setError(e.message)), []);
  useEffect(() => { load(); }, [load]);

  if (error && !data) return <ErrorState message={error} onRetry={load} />;
  if (!data) return <SkeletonRows rows={5} />;
  const pending = data.mine.some((r) => r.state === 'pending');

  const send = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api.requestRole(form);
      notifySuccess('Request sent.');
      setForm({ role: '', reason: '' });
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="page-stack">
      <section className="card access-card">
        <h3>Your role: {roleLabel(role)}</h3>
        <ul className="access-perms">{listPermissionsForRole(role).map((p) => <li key={p}>{p}</li>)}</ul>
      </section>
      <section className="card access-card">
        <h3>Request a different role</h3>
        {pending ? <InlineAlert tone="info">You have a request waiting. You can send another once it is decided.</InlineAlert> : (
          <form onSubmit={send} className="access-form">
            <label>Role
              <select required value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
                <option value="">Choose a role</option>
                {data.requestable.filter((r) => r.id !== role).map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
              </select>
            </label>
            <label>Why you need it
              <textarea required minLength={10} maxLength={500} rows={3} value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} />
              <span className="access-count">{form.reason.length} / 500, at least 10</span>
            </label>
            {error ? <InlineAlert tone="error">{error}</InlineAlert> : null}
            <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? 'Sending…' : 'Send request'}</button>
          </form>
        )}
        {data.mine.map((r) => (
          <InlineAlert key={r.id} tone={TONE[r.state]} title={`${roleLabel(r.role)}: ${LABEL[r.state]}`}>
            <span>{formatIST(r.created_at, false)}{r.decided_by ? ` · decided by ${r.decided_by}` : ''}{r.comment ? ` · ${r.comment}` : ''}</span>
          </InlineAlert>
        ))}
      </section>
    </div>
  );
}
