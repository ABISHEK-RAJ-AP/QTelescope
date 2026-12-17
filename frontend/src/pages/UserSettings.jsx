import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Accessibility, Bell, Database, Download, Monitor, Moon, RotateCcw, Send, Shield, SlidersHorizontal, Sun, User,
} from 'lucide-react';
import { api } from '../services/api';
import { notifyError, notifySuccess } from '../lib/toast.js';
import { unableToLoad } from '../constants/messages.js';
import { formatIST } from '../utils/time';
import { BoneyardSkeleton } from '../components/ui/Skeleton';
import { ErrorState } from '../components/observability/ErrorState.jsx';
import { useTheme } from '../components/ui/ThemeProvider';
import { writeDensity } from '../utils/uiPreferences.js';
import { can, roleLabel } from '../lib/permissions.js';
import { Toggle } from '../components/ui/Toggle.jsx';
import { ConfirmDialog } from '../components/observability/ConfirmDialog.jsx';
import { MfaTotpEnrollModal } from '../components/settings/MfaTotpEnrollModal.jsx';
import { SettingsPasswordField } from '../components/settings/SettingsPasswordField.jsx';
import { AlertChannelsPanel } from '../components/settings/AlertChannelsPanel.jsx';
import { A11yPanel } from '../components/shell/A11yPanel.jsx';
import { loadA11yPrefs } from '../lib/accessibilityPrefs.js';
import { cacheWorkspacePrefs } from '../lib/userLandingPrefs.js';
import './UserSettings.css';

const THEME_OPTIONS = [
  { id: 'light', label: 'Light', hint: 'Light appearance', icon: Sun },
  { id: 'dark', label: 'Dark', hint: 'Dark appearance', icon: Moon },
  { id: 'system', label: 'System', hint: 'Follow system appearance', icon: Monitor },
];

const NAV_GROUPS = [
  {
    title: 'Account',
    items: [
      { id: 'profile', label: 'Personal information', icon: User },
      { id: 'security', label: 'Security', icon: Shield },
    ],
  },
  {
    title: 'Personalization',
    items: [
      { id: 'notifications', label: 'Notifications', icon: Bell },
      { id: 'appearance', label: 'Appearance', icon: Sun },
      { id: 'workspace', label: 'Workspace', icon: SlidersHorizontal },
      { id: 'accessibility', label: 'Accessibility', icon: Accessibility },
    ],
  },
  {
    title: 'Data',
    items: [
      { id: 'privacy', label: 'Data & privacy', icon: Database },
    ],
  },
];

const PREF_DEFAULTS = {
  timezone: 'Asia/Kolkata', date_format: 'ist', display_density: 'comfortable', landing_page: 'overview', default_alerts_view: 'alerts',
  notify_critical: true, notify_warning: true, notify_incidents: true, notify_comments: true,
};

const NOTIFY_GROUPS = [
  {
    title: 'Critical & operational',
    rows: [
      ['notify_critical', 'Critical alerts', 'Critical quantum hardware and fleet health events.'],
      ['notify_warning', 'Warning alerts', 'Degraded qubits and calibration aging.'],
      ['notify_incidents', 'Incidents', 'Assignments, status changes, and escalations.'],
    ],
  },
  {
    title: 'Collaboration',
    rows: [
      ['notify_comments', 'Comments', 'Thread replies and investigation notes.'],
    ],
  },
];

function initials(name, username) {
  const parts = String(name || username || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  return String(username || 'U').slice(0, 2).toUpperCase();
}

function profileSnapshot(p) {
  return JSON.stringify({
    full_name: p?.full_name || '',
    email: p?.email || '',
    org: p?.org || '',
    designation: p?.designation || '',
  });
}

function prefsSnapshot(p, theme) {
  return JSON.stringify({
    timezone: p?.timezone || 'Asia/Kolkata',
    date_format: p?.date_format || 'ist',
    display_density: p?.display_density || 'comfortable',
    landing_page: p?.landing_page || 'overview',
    default_alerts_view: p?.default_alerts_view || 'alerts',
    theme: theme || p?.theme || 'light',
  });
}

export function UserSettings({ currentUser, onUserUpdate }) {
  const { theme, setTheme } = useTheme();
  const [tab, setTab] = useState('profile');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [profile, setProfile] = useState(null);
  const [profileBaseline, setProfileBaseline] = useState('');
  const [prefs, setPrefs] = useState({});
  const [prefsBaseline, setPrefsBaseline] = useState('');
  const [mfa, setMfa] = useState({ enabled: false });
  const [enroll, setEnroll] = useState(null);
  const [otp, setOtp] = useState('');
  const [mfaEnrollBusy, setMfaEnrollBusy] = useState(false);
  const [backups, setBackups] = useState(null);
  const [sessions, setSessions] = useState([]);
  const [sessionsBusy, setSessionsBusy] = useState(false);
  const [sessionConfirm, setSessionConfirm] = useState(null);
  const [pwCurrent, setPwCurrent] = useState('');
  const [pwNew, setPwNew] = useState('');
  const [pwConfirm, setPwConfirm] = useState('');
  const [pwBusy, setPwBusy] = useState(false);
  const [a11y, setA11y] = useState(() => loadA11yPrefs());
  const [dataMode, setDataMode] = useState(null);
  const [dataModeBusy, setDataModeBusy] = useState(false);

  const canManagePlatformData = can(currentUser, 'platform:manage');
  const isAdmin = ['Admin', 'SuperAdmin', 'PlatformAdmin'].includes(currentUser?.role);
  const [resetOpen, setResetOpen] = useState(false);

  const exportMyData = () => {
    const { token: _t, ...safeProfile } = profile || {};
    const blob = new Blob([JSON.stringify({ exported_at: new Date().toISOString(), profile: safeProfile, preferences: prefs, sessions: sessions.map(({ id: _i, ...rest }) => rest) }, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = Object.assign(document.createElement('a'), { href: url, download: `qtelescope-account-${profile?.username || 'me'}.json` });
    a.click();
    URL.revokeObjectURL(url);
  };

  const resetPrefs = async () => {
    try {
      const p = await api.patchUserPreferences({ ...PREF_DEFAULTS, theme: 'light' });
      setPrefs(p); setPrefsBaseline(prefsSnapshot(p, p.theme)); cacheWorkspacePrefs(p);
      if (p.display_density) writeDensity(p.display_density);
      setTheme('light');
      notifySuccess('Preferences reset to defaults.');
    } catch (e) { notifyError(e?.message || 'Reset failed.'); } finally { setResetOpen(false); }
  };

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const platformModePromise = canManagePlatformData
        ? api.getPlatformDataMode().catch(() => null)
        : Promise.resolve(null);
      const [me, p, m, sess, dm] = await Promise.all([
        api.getUserProfile(),
        api.getUserPreferences().catch(() => ({})),
        api.getMfaStatus().catch(() => ({ enabled: false })),
        api.getMySessions().catch(() => ({ sessions: [] })),
        platformModePromise,
      ]);
      setProfile(me);
      setProfileBaseline(profileSnapshot(me));
      const pref = p || {};
      setPrefs(pref);
      setPrefsBaseline(prefsSnapshot(pref, pref.theme));
      cacheWorkspacePrefs(pref);
      if (pref.theme) setTheme(pref.theme);
      if (pref.display_density) writeDensity(pref.display_density);
      setMfa(m || { enabled: false });
      setSessions(sess?.sessions || []);
      setDataMode(dm);
    } catch (e) {
      notifyError(e?.message || unableToLoad('account settings'));
    } finally {
      setLoading(false);
    }
  }, [setTheme, canManagePlatformData]);

  const applyRigettiCredibleDemo = async () => {
    if (!canManagePlatformData || dataModeBusy) return;
    setDataModeBusy(true);
    try {
      const res = await api.applyRigettiDemoProfile(true);
      setDataMode((prev) => ({ ...prev, mode: 'live', enable_mock_data: false }));
      const names = (res.backends || []).join(', ') || 'none';
      notifySuccess(`Rigetti credible demo applied. Fleet: ${names}`);
      if (!res.backends?.length) {
        notifyError('No Rigetti backends found after setup. Check the QCS connection, then ask your administrator to re-run the Rigetti demo preparation.');
      }
    } catch (e) {
      notifyError(e?.message || 'Could not apply Rigetti demo profile.');
    } finally {
      setDataModeBusy(false);
    }
  };

  const applyPlatformDataMode = async (mode) => {
    if (!canManagePlatformData || dataModeBusy) return;
    setDataModeBusy(true);
    try {
      const res = await api.setPlatformDataMode(mode, true);
      setDataMode((prev) => ({ ...prev, mode: res.mode, enable_mock_data: res.enable_mock_data }));
      notifySuccess(
        mode === 'demo'
          ? 'Demo data mode on — mock fleet may appear after fleet refresh completes.'
          : 'Live mode on — UI lists provider-backed backends only.',
      );
      if (res.fleet_apply && res.fleet_apply.ok === false) {
        const step = res.fleet_apply.failed_step || 'fleet script';
        notifyError(`Fleet refresh failed (${step}). Check the server log or ask your administrator to reseed the demo fleet.`);
      } else if (mode === 'demo' && res.fleet && !res.fleet.mock_catalog_complete) {
        const missing = (res.fleet.mock_backend_ids_missing || []).join(', ');
        notifyError(missing
          ? `Demo seed incomplete — missing: ${missing}. Ask your administrator to reseed the demo fleet.`
          : 'Demo seed incomplete — ask your administrator to reseed the demo fleet.');
      }
    } catch (e) {
      notifyError(e?.message || 'Could not update platform data mode.');
    } finally {
      setDataModeBusy(false);
    }
  };

  useEffect(() => { load(); }, [load]);

  const avatar = useMemo(
    () => initials(profile?.full_name, profile?.username),
    [profile?.full_name, profile?.username],
  );

  const profileDirty = profile && profileBaseline !== profileSnapshot(profile);
  const prefsDirty = prefsBaseline !== prefsSnapshot(prefs, theme);

  const saveProfile = async () => {
    setSaving(true);
    try {
      const updated = await api.patchUserProfile({
        full_name: profile.full_name,
        email: profile.email,
        org: profile.org,
        designation: profile.designation,
      });
      setProfile(updated);
      setProfileBaseline(profileSnapshot(updated));
      onUserUpdate?.({ ...currentUser, full_name: updated.full_name, email: updated.email, org: updated.org });
      notifySuccess('Profile saved.');
    } catch (e) {
      notifyError(e?.message || 'Save failed.');
    } finally {
      setSaving(false);
    }
  };

  const savePrefs = async () => {
    setSaving(true);
    try {
      const payload = { ...prefs, theme: theme || prefs.theme };
      const p = await api.patchUserPreferences(payload);
      setPrefs(p);
      setPrefsBaseline(prefsSnapshot(p, p.theme));
      cacheWorkspacePrefs(p);
      if (p.display_density) writeDensity(p.display_density);
      if (p.theme) setTheme(p.theme);
      notifySuccess('Preferences saved.');
    } catch (e) {
      notifyError(e?.message || 'Save failed.');
    } finally {
      setSaving(false);
    }
  };

  const patchPref = async (patch) => {
    const merged = { ...prefs, ...patch, theme: theme || prefs.theme };
    setPrefs(merged);
    try {
      const p = await api.patchUserPreferences(merged);
      setPrefs(p);
      setPrefsBaseline(prefsSnapshot(p, p.theme));
      cacheWorkspacePrefs(p);
      if (p.display_density) writeDensity(p.display_density);
    } catch (e) {
      notifyError(e?.message || 'Could not save preference.');
      await load();
    }
  };

  const pickTheme = (id) => {
    setTheme(id);
    setPrefs((prev) => ({ ...prev, theme: id }));
  };

  const startMfa = async () => {
    try {
      const r = await api.startMfaEnroll();
      setEnroll(r);
      setBackups(null);
      setOtp('');
    } catch (e) {
      notifyError(e?.message || 'Could not start two-factor setup.');
    }
  };

  const cancelMfaEnroll = () => {
    setEnroll(null);
    setOtp('');
  };

  const confirmMfa = async () => {
    setMfaEnrollBusy(true);
    try {
      const r = await api.confirmMfaEnroll(otp);
      setMfa({ enabled: true });
      setBackups(r.backup_codes || []);
      setEnroll(null);
      setOtp('');
      notifySuccess('Two-factor authentication enabled.');
    } catch (e) {
      notifyError(e?.message || 'Invalid code.');
    } finally {
      setMfaEnrollBusy(false);
    }
  };

  const disableMfa = async () => {
    try {
      await api.disableMfa(otp);
      setMfa({ enabled: false });
      setOtp('');
      notifySuccess('Two-factor authentication disabled.');
    } catch (e) {
      notifyError(e?.message || 'Could not disable two-factor authentication.');
    }
  };

  const displayRole = profile?.role_label
    || roleLabel(profile?.role || currentUser?.role)
    || profile?.role
    || currentUser?.role;
  const otherSessionCount = useMemo(
    () => sessions.filter((s) => !s.current).length,
    [sessions],
  );

  const createdLabel = profile?.created_at ? formatIST(profile.created_at) : null;

  if (loading) return <BoneyardSkeleton layout="settings" />;
  if (!profile) {
    return <ErrorState variant="panel" message={unableToLoad('account settings')} onRetry={load} />;
  }

  return (
    <div className="page-stack us-page">
      <section className="us-status" aria-label="Account at a glance">
        <div className="us-status__tile"><span className="us-status__label">Role</span><strong className="us-status__value">{displayRole}</strong></div>
        <div className="us-status__tile"><span className="us-status__label">Organization</span><strong className="us-status__value">{profile.org || 'Not set'}</strong></div>
        <button type="button" className={`us-status__tile us-status__tile--btn${mfa?.enabled ? ' is-ok' : ' is-warn'}`} onClick={() => setTab('security')}>
          <span className="us-status__label">Two-factor</span>
          <strong className="us-status__value">{mfa?.enabled ? 'On' : 'Off'}</strong>
          <span className="us-status__sub">{mfa?.enabled ? 'Authenticator app active' : 'Set up in Security'}</span>
        </button>
        <button type="button" className="us-status__tile us-status__tile--btn" onClick={() => setTab('security')}>
          <span className="us-status__label">Other sessions</span>
          <strong className="us-status__value">{otherSessionCount}</strong>
          <span className="us-status__sub">{otherSessionCount ? "Review in Security" : "Only this device"}</span>
        </button>
      </section>

      <div className="us-shell">
        <aside className="us-sidebar">
          <div className="us-identity">
            <div className="us-avatar" aria-hidden>{avatar}</div>
            <h2 className="us-identity__name">{profile.full_name || profile.username}</h2>
            <p className="us-identity__meta">@{profile.username}</p>
            <p className="us-identity__meta">
              {profile.email || 'No email address added'}
            </p>
            <span className="us-role" title={displayRole}>{displayRole}</span>
          </div>
          <nav className="us-nav" aria-label="Settings sections">
            {NAV_GROUPS.map((g) => (isAdmin && g.title === 'Personalization'
              ? { ...g, items: [g.items[0], { id: 'delivery', label: 'Alert delivery', icon: Send }, ...g.items.slice(1)] }
              : g)).map((group) => (
              <div key={group.title} className="us-nav__group">
                <p className="us-nav__group-title">{group.title}</p>
                {group.items.map(({ id, label, icon: Icon }) => (
                  <button
                    key={id}
                    type="button"
                    className={`us-nav__btn${tab === id ? ' is-active' : ''}`}
                    aria-current={tab === id ? 'page' : undefined}
                    onClick={() => setTab(id)}
                  >
                    <Icon size={18} aria-hidden />
                    {label}
                  </button>
                ))}
              </div>
            ))}
          </nav>
        </aside>

        <div className="us-main">
          {tab === 'profile' && (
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
          )}

          {tab === 'security' && (
            <>
              <section className="us-card">
                <header className="us-card__head">
                  <h2 className="us-card__title">Change password</h2>
                  <p className="us-card__desc">
                    Changing your password signs you out of other active sessions. Use at least 6 characters;
                    confirmation must match.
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
                    <SettingsPasswordField
                      id="us-pw-confirm"
                      label="Confirm new password"
                      autoComplete="new-password"
                      value={pwConfirm}
                      onChange={(e) => setPwConfirm(e.target.value)}
                    />
                  </div>
                </div>
                <div className="us-actions us-actions--inset">
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={pwBusy || !pwCurrent || !pwNew}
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
                        <input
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
          )}

          {tab === 'notifications' && (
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
          )}

          {tab === 'appearance' && (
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
          )}

          {tab === 'workspace' && (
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
          )}

          {tab === 'workspace' && canManagePlatformData && (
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
          )}

          {tab === 'delivery' && isAdmin && <AlertChannelsPanel />}

          {tab === 'privacy' && (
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
          )}

          {tab === 'accessibility' && (
            <section className="us-card us-a11y-embed">
              <header className="us-card__head">
                <h2 className="us-card__title">Accessibility</h2>
                <p className="us-card__desc">
                  These settings apply in this browser and sync with the accessibility menu in the header.
                </p>
              </header>
              <div className="us-card__body">
                <A11yPanel settings={a11y} onChange={setA11y} onClose={() => {}} />
              </div>
            </section>
          )}
        </div>
      </div>

      {resetOpen && (
        <ConfirmDialog danger dlg={{ title: 'Reset all preferences?', body: 'Theme, density, time zone, landing page and notification toggles return to defaults. Your profile and security settings stay as they are.', confirm: 'Reset preferences', onConfirm: resetPrefs }} onCancel={() => setResetOpen(false)} />
      )}

      {enroll ? (
        <MfaTotpEnrollModal
          enroll={enroll}
          otp={otp}
          onOtpChange={setOtp}
          onConfirm={confirmMfa}
          onCancel={cancelMfaEnroll}
          confirming={mfaEnrollBusy}
        />
      ) : null}

      {sessionConfirm?.type === 'all' && (
        <ConfirmDialog
          danger
          busy={sessionsBusy}
          dlg={{
            title: 'Sign out all other sessions?',
            body: 'Every other browser or client using your account will lose access. This device stays signed in.',
            confirm: 'Yes, sign them out',
            onConfirm: async () => {
              setSessionsBusy(true);
              try {
                const res = await api.revokeOtherSessions();
                notifySuccess(`Revoked ${res.revoked || 0} other session(s).`);
                setSessionConfirm(null);
                await load();
              } catch (e) {
                notifyError(e?.message || 'Revoke failed.');
              } finally {
                setSessionsBusy(false);
              }
            },
          }}
          onCancel={() => !sessionsBusy && setSessionConfirm(null)}
        />
      )}
    </div>
  );
}