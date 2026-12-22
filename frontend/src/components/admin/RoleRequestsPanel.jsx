import React, { useCallback, useEffect, useState } from 'react';
import { api, invalidateApiGetCache } from '../../services/api.js';
import { roleLabel } from '../../lib/permissions.js';
import { formatIST } from '../../utils/time.js';
import { notifyError, notifySuccess } from '../../lib/toast.js';
import { ConfirmDialog } from '../observability/ConfirmDialog.jsx';
import '../settings/access.css';

/** Role requests waiting for this administrator. Hidden when there are none. */
export function RoleRequestsPanel() {
  const [rows, setRows] = useState([]);
  const [dlg, setDlg] = useState(null);
  const load = useCallback(() => api.getRoleRequests().then((d) => setRows(d.queue)).catch((e) => notifyError(e.message)), []);
  useEffect(() => { load(); }, [load]);

  const decide = async (row, approve, comment) => {
    setDlg(null);
    try {
      await api.decideRoleRequest(row.id, { approve, comment: comment || '' });
      invalidateApiGetCache('');
      notifySuccess(approve ? `${row.username} is now ${roleLabel(row.role)}.` : 'Request refused.');
    } catch (e) {
      notifyError(e.message);
    }
    load();
  };

  if (!rows.length) return null;
  return (
    <section className="card access-card" aria-label="Role requests">
      <h3>Role requests ({rows.length})</h3>
      {rows.map((r) => (
        <div key={r.id} className="access-row">
          <div>
            <strong>{r.username}</strong>: {roleLabel(r.from_role)} to {roleLabel(r.role)}
            <p>{r.reason}</p>
            <span className="access-count">{formatIST(r.created_at, false)}</span>
          </div>
          <span className="access-row__actions">
            <button type="button" className="btn btn-primary btn--xs" onClick={() => setDlg({ title: `Give ${r.username} the ${roleLabel(r.role)} role?`, body: 'It applies from their next sign-in.', confirm: 'Approve', onConfirm: () => decide(r, true) })}>Approve</button>
            <button type="button" className="btn btn-secondary btn--xs" onClick={() => setDlg({ title: 'Refuse request', body: `${r.username} will see your reason.`, input: 'Reason', required: true, confirm: 'Refuse', onConfirm: (text) => decide(r, false, text) })}>Refuse</button>
          </span>
        </div>
      ))}
      {dlg ? <ConfirmDialog dlg={dlg} onCancel={() => setDlg(null)} /> : null}
    </section>
  );
}
