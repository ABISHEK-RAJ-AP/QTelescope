import React, { useState } from 'react';
import { ConfirmDialog } from '../../components/observability/ConfirmDialog.jsx';


export function PlatformDataModeCard({ dataMode, dataModeBusy, applyRigettiCredibleDemo, applyPlatformDataMode }) {
  const [confirm, setConfirm] = useState(null);
  return (
<section className="us-card">
              <header className="us-card__head">
                <h2 className="us-card__title">Platform data mode</h2>
                <p className="us-card__desc">
                  Demo shows the full mock catalog for walkthroughs. Live shows only data from configured provider APIs.
                  Writes <code className="us-inline-code">.env</code> and refreshes fleet when you switch.
                </p>
              </header>
              <div className="us-card__body">
                <p className="us-field__help" role="status">
                  Current:
                  {' '}
                  <strong>{dataMode?.mode === 'demo' ? 'Demo data' : 'Live only'}</strong>
                  {dataModeBusy ? ': applying…' : ''}
                  {dataMode?.mode === 'demo' && dataMode?.fleet
                    ? `: mock backends ${dataMode.fleet.mock_catalog_present}/${dataMode.fleet.mock_catalog_expected}`
                    : ''}
                </p>
                <div className="us-segmented" role="group" aria-label="Platform data mode">
                  <button
                    type="button"
                    className={`btn${dataMode?.mode === 'live' ? ' btn-primary' : ' btn-secondary'}`}
                    disabled={dataModeBusy || dataMode?.mode === 'live'}
                    onClick={() => applyPlatformDataMode('live')}
                  >
                    Live mode
                  </button>
                  <button
                    type="button"
                    className={`btn${dataMode?.mode === 'demo' ? ' btn-primary' : ' btn-secondary'}`}
                    disabled={dataModeBusy || dataMode?.mode === 'demo'}
                    onClick={() => applyPlatformDataMode('demo')}
                  >
                    Demo data
                  </button>
                </div>
                <p className="us-field__help" style={{ marginTop: 12 }}>
                  Rigetti only: removes all other backends and their alerts, then reads Rigetti live.
                </p>
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={dataModeBusy}
                  onClick={() => setConfirm({ title: 'Keep only Rigetti backends?', body: 'All other backends and their stored data are deleted from this platform. This cannot be undone.', confirm: 'Delete and switch', danger: true, onConfirm: () => { setConfirm(null); applyRigettiCredibleDemo(); } })}
                >
                  Switch to Rigetti only
                </button>
              </div>
              {confirm ? <ConfirmDialog dlg={confirm} onCancel={() => setConfirm(null)} /> : null}
            </section>
  );
}
