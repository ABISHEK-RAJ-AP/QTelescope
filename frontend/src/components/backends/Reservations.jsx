import React, { useEffect, useState } from 'react';
import { api } from '../../services/api';
import { formatIST } from '../../utils/time';

/** Booked windows from the site scheduler. Renders nothing when the source serves none. */
export function Reservations({ backendId }) {
  const [rows, setRows] = useState([]);
  useEffect(() => {
    let live = true;
    api.getReservations(backendId).then((d) => live && setRows(d.reservations || [])).catch(() => live && setRows([]));
    return () => { live = false; };
  }, [backendId]);
  if (!rows.length) return null;
  return (
    <section className="card bd-panel" aria-label="Reservations">
      <h3>Reservations</h3>
      <table className="bk-table">
        <thead><tr><th scope="col">From</th><th scope="col">To</th><th scope="col">Held by</th><th scope="col">Purpose</th></tr></thead>
        <tbody>
          {rows.slice(0, 8).map((r) => (
            <tr key={r.id || `${r.start}-${r.holder}`}><td>{formatIST(r.start, false)}</td><td>{formatIST(r.end, false)}</td><td>{r.holder || '—'}</td><td>{r.purpose || '—'}</td></tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
