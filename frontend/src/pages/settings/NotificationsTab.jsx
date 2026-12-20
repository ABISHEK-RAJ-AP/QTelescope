import { Toggle } from '../../components/ui/Toggle.jsx';
import { NOTIFY_GROUPS } from './settingsHelpers.js';

export function NotificationsTab({ prefs, patchPref }) {
  return (
<section className="us-card">
              <header className="us-card__head">
                <h2 className="us-card__title">Notification preferences</h2>
                <p className="us-card__desc">
                  Choose what appears in the notification panel. Toggles save immediately.
                  Email delivery uses the same choices when outbound mail is configured.
                </p>
              </header>
              <div className="us-card__body">
                {NOTIFY_GROUPS.map((group) => (
                  <div key={group.title} className="us-notify-group">
                    <h3 className="us-notify-group__title">{group.title}</h3>
                    <ul className="us-toggle-list">
                      {group.rows.map(([key, label, hint]) => (
                        <li key={key} className="us-toggle-row">
                          <div className="us-toggle-row__copy">
                            <strong>{label}</strong>
                            <p>{hint}</p>
                          </div>
                          <Toggle
                            className="us-toggle-row__switch"
                            checked={prefs[key] !== false}
                            aria-label={label}
                            onChange={(on) => patchPref({ [key]: on })}
                          />
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </section>
  );
}
