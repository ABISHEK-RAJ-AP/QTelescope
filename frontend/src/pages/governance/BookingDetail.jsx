import React from 'react';
import { InlineAlert } from '../../components/observability/InlineAlert.jsx';
import { DetailDrawer } from '../../components/observability/DetailDrawer.jsx';
import { formatIST } from '../../utils/time.js';
import { STATE_LABEL, canCheckIn, hoursBetween, isOver, phase, projectName } from './shared.js';

const LABELS = { active: 'Approve', released: 'Release', cancelled: 'Cancel booking', rejected: 'Reject' };

export function BookingDetail({ row, names, device, transitions, canManage, onClose, onMove, onCheckIn }) {
  const next = canManage ? (transitions[row.state] || []).filter((s) => !isOver(row) || s === 'cancelled') : [];
  return (
    <DetailDrawer
      open
      title={names[row.resource_ref] || row.resource_ref}
      subtitle={`${projectName(row.project_id)} · ${phase(row)}`}
      onClose={onClose}
      footer={next.length || (canManage && canCheckIn(row)) ? (
        <>
          {next.map((state) => (
            <button key={state} type="button" className={`btn ${state === 'active' ? 'btn-primary' : 'btn-secondary'}`} onClick={() => { onClose(); onMove(row, state); }}>{LABELS[state]}</button>
          ))}
          {canManage && canCheckIn(row) ? <button type="button" className="btn btn-primary" onClick={() => { onClose(); onCheckIn(row); }}>Check in</button> : null}
        </>
      ) : null}
    >
      <dl className="gv-review">
        <div><dt>From</dt><dd>{formatIST(row.window_start, false)}</dd></div>
        <div><dt>To</dt><dd>{formatIST(row.window_end, false)}</dd></div>
        <div><dt>Length</dt><dd>{Number(hoursBetween(row.window_start, row.window_end).toFixed(2))} h</dd></div>
        <div><dt>Purpose</dt><dd>{row.purpose}</dd></div>
        <div><dt>Requested by</dt><dd>{row.created_by}</dd></div>
      </dl>
      {row.state === 'active' && !isOver(row) ? (
        <InlineAlert tone="info" title="How to use this booking">
          <span style={{ whiteSpace: 'pre-wrap' }}>{device?.access_instructions || (device?.contact ? `No instructions yet. Ask ${device.contact}.` : 'No instructions yet. Ask your administrator.')}</span>
        </InlineAlert>
      ) : null}
      <h4 className="gv-sub">History</h4>
      <ol className="gv-history">
        {(row.history || []).map((h) => (
          <li key={h.at}><strong>{STATE_LABEL[h.state]}</strong> <span className="gv-note">{h.actor} · {formatIST(h.at, false)}</span>{h.comment ? <span>{h.comment}</span> : null}</li>
        ))}
        {row.checked_in_at ? <li><strong>Checked in</strong> <span className="gv-note">{row.checked_in_by} · {formatIST(row.checked_in_at, false)}</span></li> : null}
      </ol>
    </DetailDrawer>
  );
}
