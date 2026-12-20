

export function ProfileTab({ saving, profile, setProfile, profileDirty, saveProfile, createdLabel }) {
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
                    <div className="us-field us-field--readonly">
                      <span className="us-field__label">Username</span>
                      <p className="us-readonly-value">{profile.username}</p>
                    </div>
                    <div className="us-field">
                      <label htmlFor="us-full-name">Display name</label>
                      <input
                        id="us-full-name"
                        value={profile.full_name || ''}
                        onChange={(e) => setProfile({ ...profile, full_name: e.target.value })}
                        placeholder="Name shown in the console"
                      />
                    </div>
                    <div className="us-field">
                      <label htmlFor="us-email">Email address</label>
                      <input
                        id="us-email"
                        type="email"
                        value={profile.email || ''}
                        onChange={(e) => setProfile({ ...profile, email: e.target.value })}
                        placeholder="you@organisation.example"
                      />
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
                      <input
                        id="us-designation"
                        value={profile.designation || ''}
                        onChange={(e) => setProfile({ ...profile, designation: e.target.value })}
                        placeholder="Operations engineer"
                      />
                    </div>
                    <div className="us-field us-field--readonly">
                      <span className="us-field__label">Account created</span>
                      <p className="us-readonly-value">{createdLabel || 'Not recorded'}</p>
                    </div>
                  </div>
                </div>
              <div className="us-actions us-actions--inset">
                {profileDirty ? (
                  <p className="us-actions__hint" role="status">Unsaved changes</p>
                ) : (
                  <p className="us-actions__hint">Changes apply to your account.</p>
                )}
                <button type="button" className="btn btn-primary" disabled={saving || !profileDirty} onClick={saveProfile}>
                  {saving ? 'Saving…' : 'Save changes'}
                </button>
              </div>
            </section>
  );
}
