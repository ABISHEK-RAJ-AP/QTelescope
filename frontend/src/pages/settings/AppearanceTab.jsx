import { THEME_OPTIONS } from './settingsHelpers.js';

export function AppearanceTab({ saving, prefs, setPrefs, theme, prefsDirty, savePrefs, pickTheme }) {
  return (
<section className="us-card">
              <header className="us-card__head">
                <h2 className="us-card__title">Appearance</h2>
                <p className="us-card__desc">
                  Theme is saved to your account. Accessibility options (text size, motion) are in the Accessibility section.
                </p>
              </header>
              <div className="us-card__body">
                <div className="us-theme-grid">
                  {THEME_OPTIONS.map(({ id, label, hint, icon: Icon }) => (
                    <button
                      key={id}
                      type="button"
                      className={`us-theme-tile${(theme || prefs.theme || 'light') === id ? ' is-active' : ''}`}
                      onClick={() => pickTheme(id)}
                    >
                      <strong><Icon size={14} style={{ verticalAlign: -2, marginRight: 6 }} aria-hidden />{label}</strong>
                      <span>{hint}</span>
                    </button>
                  ))}
                </div>
                <div className="us-field us-field--narrow" style={{ marginTop: 20 }}>
                  <label htmlFor="us-density">Display density</label>
                  <select
                    id="us-density"
                    value={prefs.display_density || 'comfortable'}
                    onChange={(e) => setPrefs({ ...prefs, display_density: e.target.value })}
                  >
                    <option value="comfortable">Comfortable</option>
                    <option value="compact">Compact</option>
                  </select>
                </div>
              </div>
              <div className="us-actions us-actions--inset">
                {prefsDirty ? <p className="us-actions__hint" role="status">Unsaved appearance changes</p> : null}
                <button type="button" className="btn btn-primary" disabled={saving || !prefsDirty} onClick={savePrefs}>
                  {saving ? 'Saving…' : 'Save appearance'}
                </button>
              </div>
            </section>
  );
}
