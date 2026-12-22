import { Toggle } from '../../components/ui/Toggle.jsx';
import { governancePreviewOn, setGovernancePreview } from '../../lib/previewFlags.js';


export function WorkspaceTab({ saving, prefs, setPrefs, prefsDirty, savePrefs }) {
  return (
<>
<section className="us-card">
              <header className="us-card__head">
                <h2 className="us-card__title">Workspace preferences</h2>
                <p className="us-card__desc">
                  Time zone and defaults apply across dashboards and tables after you save.
                </p>
              </header>
              <div className="us-card__body">
                <div className="us-grid">
                  <div className="us-field">
                    <label htmlFor="us-tz">Time zone</label>
                    <input
                      id="us-tz"
                      value={prefs.timezone || 'Asia/Kolkata'}
                      onChange={(e) => setPrefs({ ...prefs, timezone: e.target.value })}
                      placeholder="Asia/Kolkata"
                    />
                  </div>
                  <div className="us-field">
                    <label htmlFor="us-date">Date format</label>
                    <select
                      id="us-date"
                      value={prefs.date_format || 'ist'}
                      onChange={(e) => setPrefs({ ...prefs, date_format: e.target.value })}
                    >
                      <option value="ist">IST (en-IN)</option>
                      <option value="iso">ISO 8601</option>
                    </select>
                  </div>
                  <div className="us-field us-field--select">
                    <label htmlFor="us-landing">Default landing page</label>
                    <select
                      id="us-landing"
                      value={prefs.landing_page || 'overview'}
                      onChange={(e) => setPrefs({ ...prefs, landing_page: e.target.value })}
                    >
                      <option value="overview">Fleet overview</option>
                      <option value="alerts">Alerts workspace</option>
                      <option value="operations">Operator console</option>
                    </select>
                    <span className="us-field__help">Choose which page opens when you use Home in the shell.</span>
                  </div>
                  <div className="us-field us-field--select">
                    <label htmlFor="us-alerts-tab">Alerts workspace default tab</label>
                    <select
                      id="us-alerts-tab"
                      value={prefs.default_alerts_view || 'alerts'}
                      onChange={(e) => setPrefs({ ...prefs, default_alerts_view: e.target.value })}
                    >
                      <option value="alerts">Active alerts</option>
                      <option value="incidents">Open incidents</option>
                    </select>
                  </div>
                </div>
              </div>
              <div className="us-actions us-actions--inset">
                {prefsDirty ? <p className="us-actions__hint" role="status">Unsaved workspace changes</p> : null}
                <button type="button" className="btn btn-primary" disabled={saving || !prefsDirty} onClick={savePrefs}>
                  {saving ? 'Saving…' : 'Save workspace'}
                </button>
              </div>
            </section>
<section className="us-card">
  <header className="us-card__head">
    <h2 className="us-card__title">Preview features</h2>
    <p className="us-card__desc">Built but not part of the standard product. Applies to this browser only; the page reloads.</p>
  </header>
  <div className="us-card__body">
    <Toggle
      checked={governancePreviewOn()}
      onChange={(on) => { setGovernancePreview(on); window.location.reload(); }}
      label="Reservations, quotas and metering"
    />
  </div>
</section>
</>
  );
}
