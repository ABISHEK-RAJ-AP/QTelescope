import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../services/api';
import { useTheme } from '../../components/ui/ThemeProvider';
import { DetailDrawer } from '../../components/observability';
import { DetailModalBody, DetailModalSection } from '../../components/observability/DetailModalLayout.jsx';
import { buildBackendDetailsPath } from '../../lib/investigationLinks.js';
import { BoneyardSkeleton } from '../../components/ui/Skeleton';
import { fmt, pretty, fmtUs, HEALTH_LABEL, fmtProb } from './topologyHelpers.js';
import { QubitHistoryChart } from './QubitHistoryChart.jsx';
import { CalibrationCompare } from './CalibrationCompare.jsx';

export function QubitDetailDrawer({ open, qubit, backendId, backendLabel, modalityLabel, neighbors, onClose, onSelectNeighbor }) {
  const { resolved } = useTheme();
  const isDark = resolved === 'dark';
  const [histMetric, setHistMetric] = useState('t1');
  const [history, setHistory] = useState(null);
  const [histState, setHistState] = useState('idle');
  const [calSnapshots, setCalSnapshots] = useState(null);
  const [compareIds, setCompareIds] = useState([null, null]);
  const [activeTab, setActiveTab] = useState('metrics');

  useEffect(() => {
    if (!open || !qubit || !backendId) return;
    setHistory(null);
    setHistState('loading');
    api.getQubitHistory(backendId, qubit.qubit_index)
      .then((h) => { setHistory(h?.history || []); setHistState('ready'); })
      .catch(() => setHistState('error'));
    api.getCalibrationHistory(backendId)
      .then((r) => setCalSnapshots(r?.history || []))
      .catch(() => setCalSnapshots(null));
  }, [open, qubit?.qubit_index, backendId]);

  if (!qubit) return null;

  const TABS = [
    { key: 'metrics', label: 'Metrics' },
    { key: 'history', label: 'History' },
    { key: 'compare', label: 'Compare' },
  ];

  return (
    <DetailDrawer
      open={open}
      title={`Qubit ${qubit.qubit_index}`}
      subtitle={[backendLabel, modalityLabel].filter(Boolean).join(' · ') || backendId}
      headerAside={(
        <span className={`badge ${qubit.state === 'GREEN' ? 'badge-healthy' : qubit.state === 'YELLOW' ? 'badge-warning' : qubit.state === 'RED' ? 'badge-critical' : 'badge-info'}`}>
          {HEALTH_LABEL[qubit.state] || qubit.state || 'Unscored'}
        </span>
      )}
      onClose={onClose}
      size="xl"
      footer={(
        <Link className="btn btn-primary" to={buildBackendDetailsPath(backendId, 'qubits')}>
          Open qubit workspace
        </Link>
      )}
    >
      <DetailModalBody className="topo-drawer">
        <nav className="topo-drawer__tabs" role="tablist" aria-label="Qubit detail tabs">
          {TABS.map((t) => (
            <button
              key={t.key}
              role="tab"
              type="button"
              aria-selected={activeTab === t.key}
              className={`topo-drawer__tab${activeTab === t.key ? ' topo-drawer__tab--active' : ''}`}
              onClick={() => setActiveTab(t.key)}
            >
              {t.label}
            </button>
          ))}
        </nav>

        <div className="topo-drawer__tabpanels" data-active={activeTab}>
        {activeTab === 'metrics' && (
          <div role="tabpanel">
            <DetailModalSection title="Coherence">
              <dl className="topo-metric-grid">
                <div className="topo-metric-row">
                  <dt>T1</dt><dd>{fmtUs(qubit.t1)}</dd>
                </div>
                <div className="topo-metric-row">
                  <dt>T2</dt><dd>{fmtUs(qubit.t2)}</dd>
                </div>
                <div className="topo-metric-row">
                  <dt>Frequency</dt>
                  <dd>
                    {qubit.frequency != null
                      ? `${(qubit.frequency / 1e9).toFixed(4)} GHz`
                      : 'Unavailable on this backend'}
                  </dd>
                </div>
              </dl>
            </DetailModalSection>

            <DetailModalSection title="Fidelity">
              <dl className="topo-metric-grid">
                <div className="topo-metric-row">
                  <dt>Readout error</dt><dd>{qubit.readout_error == null ? 'Not reported' : fmtProb(qubit.readout_error, 3)}</dd>
                </div>
                <div className="topo-metric-row">
                  <dt>1Q fidelity (F_1q)</dt><dd>{qubit.F_1q == null ? 'Not reported' : fmtProb(qubit.F_1q, 3)}</dd>
                </div>
                <div className="topo-metric-row">
                  <dt>2Q fidelity (F_2q)</dt><dd>{qubit.F_2q == null ? 'Not reported' : fmtProb(qubit.F_2q, 3)}</dd>
                </div>
              </dl>
            </DetailModalSection>

            {(qubit.action || qubit.reasons?.length > 0) && (
              <DetailModalSection title="Advisory">
                {qubit.action && <p className="topo-drawer__callout">{pretty(qubit.action)}</p>}
                {qubit.reasons?.length > 0 && (
                  <ul className="topo-drawer__reasons">
                    {qubit.reasons.map((r) => <li key={r}>{String(r).replace(/_/g, ' ')}</li>)}
                  </ul>
                )}
              </DetailModalSection>
            )}

            {neighbors?.length > 0 && (
              <DetailModalSection title={`Couplings (${neighbors.length})`}>
                <div className="topo-nbrs">
                  {neighbors.map((x) => (
                    <button
                      key={x.id}
                      type="button"
                      className="topo-nbr"
                      onClick={() => onSelectNeighbor(x.id)}
                      title={`Gate error: ${fmt(x.err, 5)}`}
                    >
                      Q{x.qubit_index ?? x.id}
                      {x.err != null && <span className="topo-nbr__err" title="Gate error">{fmt(x.err, 4)}</span>}
                    </button>
                  ))}
                </div>
              </DetailModalSection>
            )}

          </div>
        )}

        {activeTab === 'history' && (
          <div role="tabpanel" className="topo-drawer__section">
            <label className="outline-field" htmlFor="hist-metric-sel">
              <span>Metric</span>
              <select
                id="hist-metric-sel"
                className="input-control"
                value={histMetric}
                onChange={(e) => setHistMetric(e.target.value)}
              >
                <option value="t1">T1</option>
                <option value="t2">T2</option>
                <option value="readout">Readout error</option>
              </select>
            </label>
            {histState === 'loading' && <BoneyardSkeleton layout="list" />}
            {histState === 'error' && <p className="page-hint">Could not load qubit history. Check ingestion retention and that this qubit index exists on the backend.</p>}
            {histState === 'ready' && history.length === 0 && (
              <p className="page-hint">No stored history for this qubit in the retention window. Current metrics may still come from the live properties feed.</p>
            )}
            {histState === 'ready' && history.length > 0 && (
              <QubitHistoryChart history={history} metric={histMetric} isDark={isDark} />
            )}
          </div>
        )}

        {activeTab === 'compare' && (
          <div role="tabpanel" className="topo-drawer__section">
            <CalibrationCompare
              snapshots={calSnapshots}
              selectedIds={compareIds}
              onSelectIds={setCompareIds}
            />
          </div>
        )}
        </div>
      </DetailModalBody>
    </DetailDrawer>
  );
}
