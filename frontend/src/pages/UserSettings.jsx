import { useCallback, useEffect, useMemo, useState } from 'react';
import { Send } from 'lucide-react';
import { api } from '../services/api';
import { notifyError, notifySuccess } from '../lib/toast.js';
import { unableToLoad } from '../constants/messages.js';
import { formatIST } from '../utils/time';
import { BoneyardSkeleton } from '../components/ui/Skeleton';
import { ErrorState } from '../components/observability/ErrorState.jsx';
import { useTheme } from '../components/ui/ThemeProvider';
import { writeDensity } from '../utils/uiPreferences.js';
import { can, roleLabel } from '../lib/permissions.js';
import { ConfirmDialog } from '../components/observability/ConfirmDialog.jsx';
import { MfaTotpEnrollModal } from '../components/settings/MfaTotpEnrollModal.jsx';
import { AlertChannelsPanel } from '../components/settings/AlertChannelsPanel.jsx';
import { loadA11yPrefs } from '../lib/accessibilityPrefs.js';
import { cacheWorkspacePrefs } from '../lib/userLandingPrefs.js';
import './UserSettings.css';
import { ProfileTab } from './settings/ProfileTab.jsx';
import { SecurityTab } from './settings/SecurityTab.jsx';
import { NotificationsTab } from './settings/NotificationsTab.jsx';
import { AppearanceTab } from './settings/AppearanceTab.jsx';
import { WorkspaceTab } from './settings/WorkspaceTab.jsx';
import { PlatformDataModeCard } from './settings/PlatformDataModeCard.jsx';
import { PrivacyTab } from './settings/PrivacyTab.jsx';
import { AccessibilityTab } from './settings/AccessibilityTab.jsx';
import { NAV_GROUPS, PREF_DEFAULTS, initials, profileSnapshot, prefsSnapshot } from './settings/settingsHelpers.js';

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
            <ProfileTab saving={saving} profile={profile} setProfile={setProfile} profileDirty={profileDirty} saveProfile={saveProfile} createdLabel={createdLabel} />
          )}
          {tab === 'security' && (
            <SecurityTab mfa={mfa} enroll={enroll} otp={otp} setOtp={setOtp} backups={backups} sessions={sessions} sessionsBusy={sessionsBusy} setSessionConfirm={setSessionConfirm} pwCurrent={pwCurrent} setPwCurrent={setPwCurrent} pwNew={pwNew} setPwNew={setPwNew} pwConfirm={pwConfirm} setPwConfirm={setPwConfirm} pwBusy={pwBusy} setPwBusy={setPwBusy} load={load} startMfa={startMfa} disableMfa={disableMfa} otherSessionCount={otherSessionCount} />
          )}
          {tab === 'notifications' && (
            <NotificationsTab prefs={prefs} patchPref={patchPref} />
          )}
          {tab === 'appearance' && (
            <AppearanceTab saving={saving} prefs={prefs} setPrefs={setPrefs} theme={theme} prefsDirty={prefsDirty} savePrefs={savePrefs} pickTheme={pickTheme} />
          )}
          {tab === 'workspace' && (
            <WorkspaceTab saving={saving} prefs={prefs} setPrefs={setPrefs} prefsDirty={prefsDirty} savePrefs={savePrefs} />
          )}
          {tab === 'workspace' && canManagePlatformData && (
            <PlatformDataModeCard dataMode={dataMode} dataModeBusy={dataModeBusy} applyRigettiCredibleDemo={applyRigettiCredibleDemo} applyPlatformDataMode={applyPlatformDataMode} />
          )}
          {tab === 'delivery' && isAdmin && <AlertChannelsPanel />}
          {tab === 'privacy' && (
            <PrivacyTab profile={profile} sessions={sessions} setResetOpen={setResetOpen} exportMyData={exportMyData} />
          )}
          {tab === 'accessibility' && (
            <AccessibilityTab a11y={a11y} setA11y={setA11y} />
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
            confirm: 'Sign out other sessions',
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