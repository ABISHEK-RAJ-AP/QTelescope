import React, { useEffect, useState } from 'react';
import { api } from '../../services/api';
import { Ban, Check } from 'lucide-react';
import { formatIST } from '../../utils/time.js';
import { at, hoursBetween, projectName } from './shared.js';

const STEPS = ['Requested', 'Approved', 'Checked in', 'Completed'];

/** Requests waiting for a decision, oldest first, with what an approver needs to decide. */
export function Approvals({ pending, bookings, names, usage, canManage, onMove }) {
  const rows = [...pending].sort((a, b) => a.window_start.localeCompare(b.window_start));
  const [blocked, setBlocked] = useState({});
  const key = rows.map((r) => r.reservation_id).join();
  useEffect(() => {
    let live = true;
    Promise.all(rows.map((r) => api.checkBooking({
      reservation_id: r.reservation_id, approving: true, resource_ref: r.resource_ref,
      project_id: r.project_id, window_start: r.window_start, window_end: r.window_end,
    }).then((c) => [r.reservation_id, c.violations], () => [r.reservation_id, []]))).then((all) => live && setBlocked(Object.fromEntries(all)));
    return () => { live = false; };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <section className="card gv-card" aria-label="Approvals">
      <header className="gv-card__head">
        <h3>Waiting for a decision</h3>
        <ol className="gv-steps" aria-label="Booking steps">{STEPS.map((s) => <li key={s}>{s}</li>)}</ol>
      </header>
      {!rows.length && <p className="gv-empty">Nothing to approve.</p>}
      <ul className="gv-list">
        {rows.map((r) => {
          const clashes = bookings.filter((o) => o.reservation_id !== r.reservation_id && o.resource_ref === r.resource_ref
            && ['requested', 'active'].includes(o.state) && at(o.window_start) < at(r.window_end) && at(o.window_end) > at(r.window_start));
          const quota = (usage?.quotas || []).find((q) => q.project_id === (r.project_id || '') && q.dimension === 'reservation_hours_month');
          return (
            <li key={r.reservation_id} className="gv-item">
              <div className="gv-item__head">
                <strong>{names[r.resource_ref] || r.resource_ref} · {Number(hoursBetween(r.window_start, r.window_end).toFixed(2))} h</strong>
                <span className="gv-inline">
                  {canManage && (
                    <>
                      <button type="button" className="btn btn-primary btn--xs" disabled={blocked[r.reservation_id]?.length > 0} onClick={() => onMove(r, 'active')}><Check size={14} aria-hidden /> Approve</button>
                      <button type="button" className="btn btn-secondary btn--xs" onClick={() => onMove(r, 'rejected')}><Ban size={14} aria-hidden /> Reject</button>
                    </>
                  )}
                </span>
              </div>
              <span>{formatIST(r.window_start, false)} → {formatIST(r.window_end, false)}</span>
              <span className="gv-note">{projectName(r.project_id)} · asked by {r.created_by} · {r.purpose}</span>
              {clashes.length ? <span className="gv-problem">Clashes with {clashes.length} other booking{clashes.length === 1 ? '' : 's'}: {clashes.map((o) => projectName(o.project_id)).join(', ')}</span> : <span className="gv-ok">No clash</span>}
              {blocked[r.reservation_id]?.length ? <span className="gv-problem">Cannot be approved: {blocked[r.reservation_id].join(' ')}</span> : null}
              {quota ? <span className="gv-note">Project has {quota.used} of {quota.limit} booked hours this month</span> : null}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
