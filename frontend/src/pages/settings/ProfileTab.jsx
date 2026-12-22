

import { emailProblem, maxLengthProblem } from '../../lib/validators.js';

export function ProfileTab({ saving, profile, setProfile, profileDirty, saveProfile, createdLabel }) {
  const emailErr = emailProblem(profile.email);
  const nameErr = maxLengthProblem(profile.full_name, 120, 'Display name');
  const invalid = Boolean(emailErr || nameErr);
  return (
<section className="us-card" aria-labelledby="us-profile-h">
              <header className="us-card__head">
                <h2 id="us-profile-h" className="us-card__title">Personal information</h2>
                <p className="us-card__desc">
                  Your profile identifies you in operational activity, comments, and audit records.
                </p>
              </header>
              <div className="us-card__body">
                  <div className="us-grid us-grid--profile">
                    <div className="us-field">
                      <label htmlFor="us-username">Username</label>
                      <input id="us-username" value={profile.username || ''} readOnly aria-readonly="true" className="us-locked" />
                    </div>
                    <div className="us-field">
                      <label htmlFor="us-full-name">Display name</label>
                      <input maxLength={200}
                        id="us-full-name"
                        value={profile.full_name || ''}
                        onChange={(e) => setProfile({ ...profile, full_name: e.target.value })}
                        placeholder="Name shown in the console"
                        aria-invalid={Boolean(nameErr)}
                      />
                      {nameErr ? <span className="us-field__error" role="alert">{nameErr}</span> : null}
                    </div>
                    <div className="us-field">
                      <label htmlFor="us-email">Email address</label>
                      <input maxLength={254}
                        id="us-email"
                        type="email"
                        value={profile.email || ''}
                        onChange={(e) => setProfile({ ...profile, email: e.target.value })}
                        placeholder="you@organisation.example"
                        aria-invalid={Boolean(emailErr)}
                        aria-describedby={emailErr ? 'us-email-err' : undefined}
                      />
                      {emailErr ? <span id="us-email-err" className="us-field__error" role="alert">{emailErr}</span> : null}
                    </div>
                    <div className="us-field">
                      <label htmlFor="us-org">Organization</label>
                      <input
                        id="us-org"
                        value={profile.org || ''}
                        readOnly={!['Admin', 'SuperAdmin', 'PlatformAdmin'].includes(profile.role)}
                        onChange={(e) => setProfile({ ...profile, org: e.target.value })}
                        placeholder="Institution or team"
                      />
                    </div>
                    <div className="us-field">
                      <label htmlFor="us-designation">Designation</label>
                      <input maxLength={200}
                        id="us-designation"
                        value={profile.designation || ''}
                        onChange={(e) => setProfile({ ...profile, designation: e.target.value })}
                        placeholder="Operations engineer"
                      />
                    </div>
                    <div className="us-field">
                      <label htmlFor="us-created">Account created</label>
                      <input id="us-created" value={createdLabel || 'Not recorded'} readOnly aria-readonly="true" className="us-locked" />
                    </div>
                  </div>
                </div>
              <div className="us-actions us-actions--inset">
                {profileDirty ? (
                  <p className="us-actions__hint" role="status">Unsaved changes</p>
                ) : (
                  <p className="us-actions__hint">Changes apply to your account.</p>
                )}
                <button type="button" className="btn btn-primary" disabled={saving || !profileDirty || invalid} onClick={saveProfile}>
                  {saving ? 'Saving…' : 'Save changes'}
                </button>
              </div>
            </section>
  );
}
