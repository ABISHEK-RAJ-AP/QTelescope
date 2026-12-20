import React from 'react';
import { formatBackendTitle } from '../../lib/displayLabels.js';
import { CollapsibleSection } from '../../components/observability/CollapsibleSection.jsx';
import { STATUSES, SEVERITIES } from './alertsHelpers.js';
import { SevBadge } from '../opsShared.jsx';

export function AlertSummaryPanel({ applySevF, applyStatusF, scopeBackend, setBackend, sevF, sevTotal, stats, statusF }) {
  return (
          <section className="al-summary" aria-label="Alert summary">
            <CollapsibleSection id="al-matrix-h" title="Severity × status" defaultOpen help="Click a cell to filter the table to that severity and status. Matrix counts use the loaded alert slice only (newest 500 by default) — fleet totals are in the scope banner and KPI row." className="card al-card al-pad">
              <table className="al-matrix">
                <thead><tr><th scope="col"><span className="sr-only">Severity</span></th>{STATUSES.map((s) => <th key={s} scope="col">{s.toLowerCase()}</th>)}</tr></thead>
                <tbody>
                  {SEVERITIES.filter((s) => sevTotal(s) > 0 || s !== 'INFO').map((s) => (
                    <tr key={s}>
                      <th scope="row"><SevBadge severity={s} /></th>
                      {STATUSES.map((st) => {
                        const n = stats.m[`${s}|${st}`] || 0;
                        const on = sevF === s && statusF === st;
                        return (
                          <td key={st}>
                            <button type="button" className="al-cell" aria-pressed={on} disabled={!n} title={`Filter: ${s} ${st}`} onClick={() => { applySevF(on ? 'ALL' : s); applyStatusF(on ? 'ALL' : st); }}>{n}</button>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </CollapsibleSection>
            <CollapsibleSection id="al-backend-h" title="Active alerts by backend" defaultOpen help="Share of currently ACTIVE alerts. Click a backend to filter the list. Red = critical, amber = warning." className="card al-card al-pad">
              {stats.byBackend.length === 0 ? <p className="page-hint">No active alerts.</p> : (
                <ul className="al-rank">
                  {stats.byBackend.map((b) => (
                    <li key={b.id}>
                      <button type="button" className="al-rank__row" aria-pressed={scopeBackend === b.id} onClick={() => setBackend(scopeBackend === b.id ? '' : b.id)} title="Filter table to this backend">
                        <span className="al-rank__name">{formatBackendTitle({ backend_id: b.id })}</span>
                        <span className="al-rank__bar" aria-hidden>
                          <span className="al-rank__seg al-rank__seg--crit" style={{ width: `${(b.CRITICAL / stats.byBackend[0].total) * 100}%` }} />
                          <span className="al-rank__seg al-rank__seg--warn" style={{ width: `${(b.WARNING / stats.byBackend[0].total) * 100}%` }} />
                        </span>
                        <span className="al-rank__n">{b.CRITICAL} crit · {b.WARNING} warn</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </CollapsibleSection>
          </section>
  );
}
