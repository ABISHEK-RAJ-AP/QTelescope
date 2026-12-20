import { Download, RotateCcw } from 'lucide-react';
import { formatIST } from '../../utils/time';

export function PrivacyTab({ profile, sessions, setResetOpen, exportMyData }) {
  return (
<section className="us-card">
              <header className="us-card__head">
                <h2 className="us-card__title">Data &amp; privacy</h2>
                <p className="us-card__desc">What Q-TeleScope stores about your account, and how to take a copy or start over.</p>
              </header>
              <div className="us-card__body">
                <ul className="us-toggle-list">
                  <li className="us-toggle-row">
                    <div className="us-toggle-row__copy"><strong>Download my account data</strong><p>Profile, preferences and active session list as a JSON file. Passwords and tokens are never included.</p></div>
                    <button type="button" className="btn btn-secondary btn--sm" onClick={exportMyData}><Download size={14} aria-hidden /> Download</button>
                  </li>
                  <li className="us-toggle-row">
                    <div className="us-toggle-row__copy"><strong>Reset preferences</strong><p>Restores theme, density, time zone, landing page and notification toggles to defaults. Your profile is not changed.</p></div>
                    <button type="button" className="btn btn-secondary btn--sm" onClick={() => setResetOpen(true)}><RotateCcw size={14} aria-hidden /> Reset</button>
                  </li>
                </ul>
                <dl className="us-meta">
                  <div><dt>Account created</dt><dd>{profile.created_at ? formatIST(profile.created_at) : 'Not recorded'}</dd></div>
                  <div><dt>Active sessions</dt><dd>{sessions.length}</dd></div>
                </dl>
              </div>
            </section>
  );
}
