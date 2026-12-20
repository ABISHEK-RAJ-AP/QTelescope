

export function PlatformDataModeCard({ dataMode, dataModeBusy, applyRigettiCredibleDemo, applyPlatformDataMode }) {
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
                  {dataModeBusy ? ' — applying…' : ''}
                  {dataMode?.mode === 'demo' && dataMode?.fleet
                    ? ` — mock backends ${dataMode.fleet.mock_catalog_present}/${dataMode.fleet.mock_catalog_expected}`
                    : ''}
                </p>
                <div className="us-segmented" role="group" aria-label="Platform data mode">
                  <button
                    type="button"
                    className={`btn${dataMode?.mode === 'live' ? ' btn-primary' : ' btn-ghost'}`}
                    disabled={dataModeBusy || dataMode?.mode === 'live'}
                    onClick={() => applyPlatformDataMode('live')}
                  >
                    Live mode
                  </button>
                  <button
                    type="button"
                    className={`btn${dataMode?.mode === 'demo' ? ' btn-primary' : ' btn-ghost'}`}
                    disabled={dataModeBusy || dataMode?.mode === 'demo'}
                    onClick={() => applyPlatformDataMode('demo')}
                  >
                    Demo data
                  </button>
                </div>
                <p className="us-field__help" style={{ marginTop: 12 }}>
                  External Rigetti (Cepheus-108Q) pitch: live QCS ISA only — no mock IBM/IonQ peers, orphan alerts cleaned, discovery re-run.
                </p>
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={dataModeBusy}
                  onClick={applyRigettiCredibleDemo}
                >
                  Apply Rigetti 108Q credible demo
                </button>
              </div>
            </section>
  );
}
