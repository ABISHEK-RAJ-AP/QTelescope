import React from 'react';
import { EmptyState } from '../../components/observability';
import { sciFmt } from '../../lib/calibrationScale.js';
import { fmt, fmtUs } from './topologyHelpers.js';

export function QubitTable({ tableRows, filteredCount, search, selectedId, tableSummary, linkStats, neighbors, onSelect }) {
  return (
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
                onClick={() => onSelect(q.id)}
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
      {filteredCount === 0 && search && (
        <EmptyState variant="inline" compact title="No qubits match" message={`No results for "${search}"`} />
      )}
    </div>
  );
}
