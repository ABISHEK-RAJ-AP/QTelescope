import { api } from '../../services/api';
import { notifyError, notifySuccess } from '../../lib/toast.js';
import { formatIST } from '../../utils/time';
import { SettingsPasswordField } from '../../components/settings/SettingsPasswordField.jsx';
import { passwordProblem } from '../../lib/passwordPolicy.js';

export function SecurityTab({ mfa, enroll, otp, setOtp, backups, sessions, sessionsBusy, setSessionConfirm, pwCurrent, setPwCurrent, pwNew, setPwNew, pwConfirm, setPwConfirm, pwBusy, setPwBusy, load, startMfa, disableMfa, otherSessionCount }) {
  const newPwProblem = passwordProblem(pwNew);
  return (
<>
              <section className="us-card">
                <header className="us-card__head">
                  <h2 className="us-card__title">Change password</h2>
                  <p className="us-card__desc">
                    Changing your password signs you out of other active sessions. Use at least 8 characters that are not
                    a common password; confirmation must match.
                  </p>
                </header>
                <div className="us-card__body">
                  <div className="us-grid us-grid--narrow">
                    <SettingsPasswordField
                      id="us-pw-current"
                      label="Current password"
                      autoComplete="current-password"
                      value={pwCurrent}
                      onChange={(e) => setPwCurrent(e.target.value)}
                    />
                    <SettingsPasswordField
                      id="us-pw-new"
                      label="New password"
                      autoComplete="new-password"
                      value={pwNew}
                      onChange={(e) => setPwNew(e.target.value)}
                    />
                    {pwNew && newPwProblem ? <p className="us-hint us-hint--error" role="status">{newPwProblem}</p> : null}
                    <SettingsPasswordField
                      id="us-pw-confirm"
                      label="Confirm new password"
                      autoComplete="new-password"
                      value={pwConfirm}
                      onChange={(e) => setPwConfirm(e.target.value)}
                    />
                    {pwConfirm && pwConfirm !== pwNew ? <p className="us-hint us-hint--error" role="status">Passwords do not match.</p> : null}
                  </div>
                </div>
                <div className="us-actions us-actions--inset">
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={pwBusy || !pwCurrent || !pwNew || Boolean(newPwProblem) || pwNew !== pwConfirm}
                    onClick={async () => {
                      setPwBusy(true);
                      try {
                        await api.changePassword({
                          current_password: pwCurrent,
                          new_password: pwNew,
                          confirm_password: pwConfirm,
                        });
                        setPwCurrent('');
                        setPwNew('');
                        setPwConfirm('');
                        notifySuccess('Password updated.');
                        await load();
                      } catch (e) {
                        notifyError(e?.message || 'Password change failed.');
                      } finally {
                        setPwBusy(false);
                      }
                    }}
                  >
                    {pwBusy ? 'Updating…' : 'Update password'}
                  </button>
                </div>
              </section>

              <section className="us-card">
                <header className="us-card__head">
                  <h2 className="us-card__title">Two-factor authentication</h2>
                  <p className="us-card__desc">
                    Protect your account using a verification code from an authenticator app.
                  </p>
                </header>
                <div className="us-card__body">
                  {!mfa.enabled && !enroll && (
                    <button type="button" className="btn btn-primary" onClick={startMfa}>
                      Set up two-factor authentication
                    </button>
                  )}
                  {mfa.enabled && (
                    <div className="us-mfa-status">
                      <p>
                        Two-factor authentication is <strong>enabled</strong>
                        {mfa.enrolled_at ? ` since ${mfa.enrolled_at}` : ''}.
                      </p>
                      <div className="us-field us-field--narrow">
                        <label htmlFor="us-mfa-disable-code">Authenticator code to disable</label>
                        <input maxLength={200}
                          id="us-mfa-disable-code"
                          inputMode="numeric"
                          className="us-mfa-enroll__otp"
                          value={otp}
                          onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 8))}
                          placeholder="000000"
                        />
                      </div>
                      <button type="button" className="btn btn-secondary" onClick={disableMfa}>
                        Disable two-factor authentication
                      </button>
                    </div>
                  )}
                  {backups && (
                    <div className="us-mfa-box">
                      <p><strong>Save these recovery codes once.</strong> They will not be shown again.</p>
                      <div className="us-backups">{backups.map((c) => <code key={c}>{c}</code>)}</div>
                    </div>
                  )}
                </div>
              </section>

              <section className="us-card us-sessions-card" data-tour="page-settings-sessions">
                <header className="us-card__head">
                  <h2 className="us-card__title">Devices and sessions</h2>
                  <p className="us-card__desc">
                    When the session limit is reached, older sessions are automatically signed out.
                  </p>
                </header>
                <div className="us-card__body">
                  {sessions.length === 0 ? (
                    <p className="page-hint">Session details appear after a normal sign-in.</p>
                  ) : (
                    <>
                      {sessions.filter((s) => s.current).map((s) => (
                        <div key={s.session_id} className="us-session-current">
                          <strong>This device</strong>
                          <span className="page-hint">
                            Signed in {formatIST(new Date((s.created_at || 0) * 1000).toISOString())}
                            {' · '}
                            Expires {formatIST(new Date((s.expires_at || 0) * 1000).toISOString())}
                          </span>
                        </div>
                      ))}
                      {otherSessionCount > 0 ? (
                        <div className="us-session-others">
                          <p className="page-hint">
                            {otherSessionCount === 1
                              ? 'One other active session'
                              : `${otherSessionCount} other active sessions`}
                          </p>
                          <button
                            type="button"
                            className="btn btn-secondary btn--sm"
                            disabled={sessionsBusy}
                            onClick={() => setSessionConfirm({ type: 'all' })}
                          >
                            Sign out other devices
                          </button>
                        </div>
                      ) : (
                        <p className="page-hint">No other active sessions.</p>
                      )}
                    </>
                  )}
                </div>
              </section>
            </>
  );
}
