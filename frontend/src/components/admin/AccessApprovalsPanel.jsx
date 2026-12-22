import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { RefreshCw, UserPlus } from 'lucide-react';
import { api, invalidateApiGetCache } from '@/services/api';
import {
  isFleetUserAdmin,
  isOrgPeopleAdmin,
  roleLabel,
  rolesAssignableByActor,
} from '@/lib/permissions.js';
import { RoleMatrix } from '@/components/admin/RoleMatrix.jsx';
import { Button } from '@/components/ui/Button';
import { Field, fieldClass, selectFieldClass } from '@/components/AuthShell';
import { EmptyState, TableEmpty } from '@/components/observability/EmptyState.jsx';
import { ConfirmDialog } from '@/components/observability/ConfirmDialog.jsx';
import { CollapsibleSection } from '@/components/observability/CollapsibleSection.jsx';
import { InfoTooltip } from '@/components/observability/InfoTooltip.jsx';
import { ListPager } from '@/components/observability/ListPager.jsx';
import { useDebouncedValue } from '@/hooks/useDebouncedValue.js';
import { formatISTTime } from '@/utils/time';
import { COPY } from '@/copy/operator.js';
import '@/components/observability/confirmDialog.css';
import { Empty } from '../ui/Empty.jsx';
import { passwordProblem } from '../../lib/passwordPolicy.js';
import { emailProblem } from '../../lib/validators.js';

const TEST_USER = /^(chg_|mail_|mfa_|e2e_)/i;
const USER_SORTS = [
  { key: 'username', label: 'Username' },
  { key: 'role', label: 'Role' },
  { key: 'mfa', label: 'MFA' },
  { key: 'org', label: 'Organisation' },
];
const ACCOUNT_STATUS_LABEL = {
  active: 'Active',
  pending_admin: 'Pending approval',
  rejected: 'Rejected',
  suspended: 'Suspended',
};

const INVITE_HELP = `${COPY.auth.accessInviteSubtitle} Pick organisation from the toolbar (fleet) or use your fixed org scope.`;
const MATRIX_HELP =
  'Capability matrix for built-in roles. Assign roles in Directory; custom roles live under Security when enabled.';

function sessionUser() {
  try {
    return JSON.parse(localStorage.getItem('quantum_user') || 'null');
  } catch {
    return null;
  }
}

function resolveOrgForInvite(me, orgFilter, inviteOrgPick) {
  if (isOrgPeopleAdmin(me)) return (me.org || '').trim();
  const scoped = (orgFilter || '').trim();
  if (scoped) return scoped;
  return (inviteOrgPick || '').trim();
}

const QUEUE_TAB_HELP =
  'Pending and rejected self-registrations. Approve, reject, or assign roles before members can sign in.';
const DIRECTORY_TAB_HELP =
  'Searchable roster for your organisation scope. Change roles, MFA, suspend, or export members.';

function PeopleTabBar({ tab, onTab, pendingCount }) {
  const items = [
    { id: 'queue', label: 'Approvals', badge: pendingCount || null },
    { id: 'directory', label: 'Directory' },
  ];
  return (
    <div className="admin-people-tabs-wrap">
      <div className="admin-people-tabs" role="tablist" aria-label="People views">
        {items.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            className={`admin-people-tabs__btn${tab === t.id ? ' admin-people-tabs__btn--on' : ''}`}
            onClick={() => onTab(t.id)}
          >
            {t.label}
            {t.badge ? <span className="admin-people-tabs__badge">{t.badge}</span> : null}
          </button>
        ))}
      </div>
      <InfoTooltip
        label={tab === 'queue' ? 'Approvals' : 'Directory'}
        align="start"
      >
        {tab === 'queue' ? QUEUE_TAB_HELP : DIRECTORY_TAB_HELP}
      </InfoTooltip>
    </div>
  );
}

function PendingCard({ user, roleOptions, canEdit, busy, onRole, onApprove, onReject }) {
  const [draftRole, setDraftRole] = useState(user.role || 'Operator');
  useEffect(() => {
    setDraftRole(user.role || 'Operator');
  }, [user.role]);

  const metaLine = [user.email, user.org].filter(Boolean).join(' · ') || user.username;

  return (
    <article className="admin-access-card admin-access-card--pending">
      <h4 className="admin-access-card__name">{user.full_name || user.username}</h4>
      <span className="badge badge-warning admin-access-card__badge">Pending approval</span>
      <p className="admin-access-card__meta-line" title={metaLine}>{metaLine}</p>
      {user.created_at ? (
        <p className="admin-access-card__submitted">Submitted {formatISTTime(user.created_at)}</p>
      ) : (
        <p className="admin-access-card__submitted admin-access-card__submitted--empty" aria-hidden />
      )}
      {canEdit ? (
        <footer className="admin-access-card__footer">
          <label className="admin-access-card__role-row">
            <span className="admin-access-card__role-label">Role</span>
            <select
              className="input-control admin-access-card__role-select"
              value={draftRole}
              disabled={busy}
              aria-label="Assign role before approval"
              onChange={(e) => onRole(user.username, e.target.value)}
            >
              {roleOptions.map((r) => (
                <option key={r.id || r.role} value={r.id || r.role}>
                  {r.label || roleLabel(r.id || r.role)}
                </option>
              ))}
            </select>
          </label>
          <div className="admin-access-card__btns">
            <button type="button" className="btn btn-primary btn--sm" disabled={busy} onClick={() => onApprove(user.username)}>
              Approve
            </button>
            <button type="button" className="btn btn-ghost btn--sm" disabled={busy} onClick={() => onReject(user.username)}>
              Reject
            </button>
          </div>
        </footer>
      ) : null}
    </article>
  );
}

function RejectedCard({ user, canEdit, busy, onReopen }) {
  return (
    <article className="admin-access-card admin-access-card--muted">
      <header className="admin-access-card__head">
        <div>
          <h4 className="admin-access-card__name">{user.full_name || user.username}</h4>
          <p className="admin-access-card__meta">{user.email || user.username}</p>
          {user.org ? <p className="admin-access-card__org">{user.org}</p> : null}
        </div>
        <span className="badge badge-offline">Rejected</span>
      </header>
      {canEdit ? (
        <button type="button" className="btn btn-secondary btn--sm" disabled={busy} onClick={() => onReopen(user.username)}>
          Re-open
        </button>
      ) : null}
    </article>
  );
}

export function AccessApprovalsPanel({ canEdit, onNotice }) {
  const me = sessionUser();
  const fleetAdmin = isFleetUserAdmin(me);
  const [rows, setRows] = useState([]);
  const [roles, setRoles] = useState([]);
  const [policy, setPolicy] = useState(null);
  const [orgFilter, setOrgFilter] = useState(isOrgPeopleAdmin(me) ? (me.org || '') : '');
  const [busy, setBusy] = useState('');
  const [loading, setLoading] = useState(true);
  const [confirm, setConfirm] = useState(null);
  const [tab, setTab] = useState('queue');
  const [inviteOpen, setInviteOpen] = useState(false);
  useEffect(() => {
    if (!inviteOpen) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') setInviteOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [inviteOpen]);
  const [inviteOrgPick, setInviteOrgPick] = useState('');
  const [invite, setInvite] = useState({
    username: '',
    email: '',
    full_name: '',
    role: 'Operator',
    password: '',
  });
  const [inviteFieldErr, setInviteFieldErr] = useState({});
  const [inviteErr, setInviteErr] = useState('');
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebouncedValue(search, 300);
  const [sortKey, setSortKey] = useState('username');
  const [showTestAccounts, setShowTestAccounts] = useState(false);
  const [dirPage, setDirPage] = useState(1);
  const DIR_PAGE = 20;

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [users, catalog, reg] = await Promise.all([
        api.listUsers(),
        api.getRolesCatalog().catch(() => ({ roles: [] })),
        api.getRegistrationOptions().catch(() => ({})),
      ]);
      setRows(users || []);
      setRoles(catalog?.roles || []);
      setPolicy(reg);
    } catch (e) {
      onNotice?.({ type: 'error', text: e?.message || 'Could not load people data.' });
    } finally {
      setLoading(false);
    }
  }, [onNotice]);

  useEffect(() => { load(); }, [load]);

  const scopedRows = useMemo(() => {
    if (isOrgPeopleAdmin(me) && me.org) {
      const key = me.org.trim().toLowerCase();
      return rows.filter((u) => (u.org || '').toLowerCase() === key);
    }
    if (!fleetAdmin || !orgFilter.trim()) return rows;
    const key = orgFilter.trim().toLowerCase();
    return rows.filter((u) => (u.org || '').toLowerCase() === key);
  }, [rows, fleetAdmin, orgFilter, me]);

  const orgChoices = useMemo(() => {
    const seen = new Set();
    const out = [];
    rows.forEach((u) => {
      const org = (u.org || '').trim();
      if (!org) return;
      const key = org.toLowerCase();
      if (seen.has(key)) return;
      seen.add(key);
      out.push(org);
    });
    return out.sort((a, b) => a.localeCompare(b));
  }, [rows]);

  const pending = useMemo(
    () => scopedRows.filter((u) => (u.account_status || 'active') === 'pending_admin'),
    [scopedRows],
  );
  const rejected = useMemo(
    () => scopedRows.filter((u) => (u.account_status || '') === 'rejected'),
    [scopedRows],
  );


  const roleOptions = useMemo(() => {
    const seen = new Set();
    const catalog = (roles || []).filter((r) => {
      const id = r.id || r.role;
      if (!id || seen.has(id)) return false;
      seen.add(id);
      return true;
    });
    const allowed = rolesAssignableByActor(me);
    if (!allowed) return catalog;
    return catalog.filter((r) => allowed.has(r.id || r.role));
  }, [roles, me]);

  const directoryRows = useMemo(() => {
    const q = debouncedSearch.trim().toLowerCase();
    let list = showTestAccounts ? scopedRows : scopedRows.filter((u) => !TEST_USER.test(u.username || ''));
    if (q) {
      list = list.filter((u) => (
        `${u.username} ${u.full_name || ''} ${u.email || ''} ${u.role || ''} ${u.org || ''}`.toLowerCase().includes(q)
      ));
    }
    return list.toSorted((a, b) => {
      if (sortKey === 'mfa') {
        return Number(Boolean(b.mfa_enabled)) - Number(Boolean(a.mfa_enabled))
          || String(a.username).localeCompare(String(b.username));
      }
      if (sortKey === 'role') {
        return roleLabel(a.role).localeCompare(roleLabel(b.role)) || String(a.username).localeCompare(String(b.username));
      }
      if (sortKey === 'org') {
        return String(a.org || '').localeCompare(String(b.org || '')) || String(a.username).localeCompare(String(b.username));
      }
      return String(a.username).localeCompare(String(b.username));
    });
  }, [scopedRows, debouncedSearch, sortKey, showTestAccounts]);

  useEffect(() => { setDirPage(1); }, [debouncedSearch, sortKey, orgFilter]);
  const dirPages = Math.max(1, Math.ceil(directoryRows.length / DIR_PAGE));
  const dirPageSafe = Math.min(dirPage, dirPages);
  const pageUsers = directoryRows.slice((dirPageSafe - 1) * DIR_PAGE, dirPageSafe * DIR_PAGE);
  const hiddenTestUsers = scopedRows.filter((u) => TEST_USER.test(u.username || '')).length;

  const applyRole = async (username, role) => {
    const next = (role || '').trim();
    if (!next) return;
    setBusy(`role:${username}`);
    const prev = rows;
    setRows((list) => list.map((u) => (u.username === username ? { ...u, role: next } : u)));
    try {
      await api.assignUserRole(username, next);
      onNotice?.({ type: 'success', text: `${username} is now ${roleLabel(next)}.` });
    } catch (e) {
      setRows(prev);
      onNotice?.({ type: 'error', text: e?.message || 'Role update failed.' });
    } finally {
      setBusy('');
      setConfirm(null);
    }
  };

  const requestRoleChange = (username, nextRole) => {
    if (!canEdit) return;
    const current = rows.find((u) => u.username === username)?.role;
    const next = (nextRole || '').trim();
    if (!next || current === next) return;
    setConfirm({
      kind: 'role',
      username,
      nextRole: next,
      prevRole: current,
      title: 'Change role?',
      body: `Update ${username} from ${roleLabel(current) || current || '—'} to ${roleLabel(next) || next}. Permissions take effect on next sign-in.`,
    });
  };

  const onRole = (username, role) => requestRoleChange(username, role);

  const applyStatus = async (username, accountStatus) => {
    setBusy(`status:${username}`);
    const prev = rows;
    setRows((list) => list.map((u) => (u.username === username ? { ...u, account_status: accountStatus } : u)));
    try {
      await api.setUserAccountStatus(username, accountStatus);
      const msg = accountStatus === 'active'
        ? `${username} is active.`
        : accountStatus === 'suspended'
          ? `${username} suspended.`
          : accountStatus === 'rejected'
            ? `${username} rejected.`
            : accountStatus === 'pending_admin'
              ? `${username} back in queue.`
              : `${username} updated.`;
      onNotice?.({ type: 'success', text: msg });
    } catch (e) {
      setRows(prev);
      onNotice?.({ type: 'error', text: e?.message || 'Status update failed.' });
    } finally {
      setBusy('');
      setConfirm(null);
    }
  };

  const requestStatusChange = (username, accountStatus, { title, body } = {}) => {
    if (!canEdit) return;
    if (accountStatus === 'active' && !title) {
      applyStatus(username, accountStatus);
      return;
    }
    setConfirm({ username, accountStatus, title, body });
  };

  const validateInvite = () => {
    const next = {};
    if (invite.username.trim().length < 3) next.username = 'Use at least 3 characters.';
    { const ep = emailProblem(invite.email, { required: true }); if (ep) next.email = ep; }
    { const pp = passwordProblem(invite.password || '', invite.username.trim()); if (pp) next.password = pp; }
    const orgForInvite = resolveOrgForInvite(me, orgFilter, inviteOrgPick);
    if (!orgForInvite) next.org = 'Choose an organisation.';
    setInviteFieldErr(next);
    return Object.keys(next).length === 0;
  };

  const submitInvite = async (e) => {
    e.preventDefault();
    setInviteErr('');
    if (!canEdit) return;
    if (!validateInvite()) {
      setInviteErr(fleetAdmin && !orgFilter.trim() && !inviteOrgPick
        ? 'Choose an organisation in the toolbar or in the invite form.'
        : 'Check highlighted fields.');
      return;
    }
    setBusy('invite');
    const orgForInvite = resolveOrgForInvite(me, orgFilter, inviteOrgPick);
    try {
      const res = await api.inviteUser({
        username: invite.username.trim(),
        email: invite.email.trim(),
        full_name: invite.full_name.trim(),
        org: orgForInvite,
        role: invite.role,
        password: invite.password,
      });
      onNotice?.({ type: 'success', text: res?.message || `${invite.username.trim()} invited.` });
      setInvite({
        username: '',
        email: '',
        full_name: '',
        role: invite.role,
        password: '',
      });
      setInviteFieldErr({});
      setInviteOpen(false);
      await load();
      setTab('directory');
    } catch (err) {
      setInviteErr(err?.message || 'Invite failed.');
    } finally {
      setBusy('');
    }
  };

  const generateTempPassword = () => {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
    let out = '';
    for (let i = 0; i < 12; i += 1) out += chars[Math.floor(Math.random() * chars.length)];
    setInvite((s) => ({ ...s, password: out }));
  };

  const scopeOrgLabel = isOrgPeopleAdmin(me)
    ? (me.org || 'Your organisation')
    : (orgFilter.trim() || 'All organisations');
  const canInviteMembers = canEdit && (isOrgPeopleAdmin(me) || (fleetAdmin && orgFilter.trim()));

  return (
    <div className="admin-access admin-people" data-tour="page-admin-access">
      <header className="card admin-people-toolbar reg-cert-panel">
        <div className="admin-people-toolbar__row">
          <PeopleTabBar tab={tab} onTab={setTab} pendingCount={pending.length} />
          <div className="admin-people-toolbar__actions">
            <div className="admin-people-scope-block">
              <span className="admin-people-scope-block__label qt-title-with-help">
                <span className="admin-people-scope-block__text">Organisation scope</span>
                <InfoTooltip label="Organisation scope" align="start">
                  Limits the queue, directory, and invites to one organisation. Fleet admins can pick any org or all.
                </InfoTooltip>
              </span>
              {fleetAdmin ? (
                <label className="admin-people-scope outline-field">
                  <span className="visually-hidden">Organisation scope</span>
                  <select
                    className="input-control"
                    value={orgFilter}
                    onChange={(e) => setOrgFilter(e.target.value)}
                    aria-label="Organisation scope"
                  >
                    <option value="">All organisations</option>
                    {orgChoices.map((org) => (
                      <option key={org} value={org}>{org}</option>
                    ))}
                  </select>
                </label>
              ) : (
                <span className="admin-people-scope-readout badge badge-info">{scopeOrgLabel}</span>
              )}
            </div>
            <button
              type="button"
              className="btn btn-secondary btn--sm"
              disabled={loading}
              onClick={() => { invalidateApiGetCache(''); load(); }}
              aria-label="Refresh"
            >
              <RefreshCw size={14} aria-hidden className={loading ? 'admin-access-spin' : undefined} />
            </button>
            {canInviteMembers ? (
              <button
                type="button"
                className="btn btn-primary btn--sm"
                onClick={() => {
                  setInviteErr('');
                  setInviteOpen(true);
                }}
              >
                <UserPlus size={14} aria-hidden />
                Invite member
              </button>
            ) : null}
          </div>
        </div>
        {policy?.require_admin_approval ? (
          <p className="admin-people-muted admin-people-toolbar__hint" role="status">
            Admin approval is required before a new member can sign in.
          </p>
        ) : null}
      </header>

      {tab === 'queue' && (
        <>
          <CollapsibleSection
            id="admin-pending-h"
            title="Approval queue"
            defaultOpen={pending.length > 0}
            className="card admin-people-panel"
            help={COPY.auth.accessPendingSubtitle}
            titleAside={<span className="badge badge-warning">{pending.length}</span>}
          >
            {loading && pending.length === 0 ? (
              <p className="admin-people-muted">Loading…</p>
            ) : pending.length === 0 ? (
              <EmptyState
                variant="inline"
                compact
                align="start"
                title="Queue empty"
                message="Verified self-registrations appear here when admin approval is on."
              />
            ) : (
              <div className="admin-access-grid">
                {pending.map((u) => (
                  <PendingCard
                    key={u.username}
                    user={u}
                    roleOptions={roleOptions.length ? roleOptions : [{ id: 'Operator', label: 'Operator' }]}
                    canEdit={canEdit}
                    busy={busy === u.username || busy === `status:${u.username}`}
                    onRole={onRole}
                    onApprove={(name) => requestStatusChange(name, 'active')}
                    onReject={(name) => requestStatusChange(name, 'rejected', {
                      title: 'Reject registration?',
                      body: `${name} will not be able to sign in unless the registration is re-opened.`,
                    })}
                  />
                ))}
              </div>
            )}
          </CollapsibleSection>

          {rejected.length > 0 ? (
            <CollapsibleSection
              id="admin-rejected-h"
              title="Rejected"
              defaultOpen={false}
              className="card admin-people-panel"
              help={COPY.auth.accessRejectedSubtitle}
              titleAside={<span className="badge badge-offline">{rejected.length}</span>}
            >
              <div className="admin-access-grid">
                {rejected.map((u) => (
                  <RejectedCard
                    key={u.username}
                    user={u}
                    canEdit={canEdit}
                    busy={busy === `status:${u.username}`}
                    onReopen={(name) => requestStatusChange(name, 'pending_admin', {
                      title: 'Re-open registration?',
                      body: `${name} returns to the pending queue for another review.`,
                    })}
                  />
                ))}
              </div>
            </CollapsibleSection>
          ) : null}
        </>
      )}

      {tab === 'directory' && (
        <section className="card admin-people-panel" aria-labelledby="admin-dir-h">
          <PeopleTitleRow id="admin-dir-h" className="admin-people-panel__head">
            <h3 className="admin-card-title">Directory</h3>
            <InfoTooltip label="User directory" align="start">
              Search and sort the directory. Assign roles, suspend accounts, or approve queue entries for the organisation shown in the toolbar.
            </InfoTooltip>
          </PeopleTitleRow>
          <div className="admin-users-toolbar">
            <label className="admin-users-search outline-field">
              <span className="visually-hidden">Search</span>
              <input maxLength={100}
                type="search"
                className="input-control"
                placeholder="Name, email, role, org…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </label>
            <label className="outline-field admin-people-sort">
              <span className="visually-hidden">Sort</span>
              <select className="input-control" value={sortKey} onChange={(e) => setSortKey(e.target.value)} aria-label="Sort">
                {USER_SORTS.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
              </select>
            </label>
            {hiddenTestUsers > 0 ? (
              <label className="admin-people-check">
                <input type="checkbox" checked={showTestAccounts} onChange={(e) => setShowTestAccounts(e.target.checked)} />
                Test ({hiddenTestUsers})
              </label>
            ) : null}
            <span className="admin-users-count" role="status">{directoryRows.length} shown</span>
          </div>
          <div className="table-container">
            <table className="custom-table">
              <thead>
                <tr>
                  <th>User</th>
                  <th>Role</th>
                  <th>MFA</th>
                  <th>Org</th>
                  <th>Status</th>
                  {canEdit ? <th aria-label="Actions" /> : null}
                </tr>
              </thead>
              <tbody>
                {directoryRows.length === 0 ? (
                  <TableEmpty colSpan={canEdit ? 6 : 5} title="No users" message="No user accounts exist in this scope yet. Invite a user or change the scope." />
                ) : pageUsers.map((u) => {
                  const st = u.account_status || 'active';
                  return (
                    <tr key={u.username}>
                      <td>
                        <div>{u.full_name || u.username}</div>
                        <div className="al-sub">{u.email || u.username}</div>
                      </td>
                      <td>
                        {canEdit && st !== 'pending_admin' && st !== 'rejected' ? (
                          <select
                            className="input-control admin-users-role-select"
                            value={u.role || 'Operator'}
                            disabled={busy === u.username || busy === `role:${u.username}`}
                            aria-label={`Role for ${u.username}`}
                            onChange={(e) => onRole(u.username, e.target.value)}
                          >
                            {[
                              ...roleOptions,
                              ...(u.role && !roleOptions.some((r) => (r.id || r.role) === u.role)
                                ? [{ id: u.role, label: roleLabel(u.role) }]
                                : []),
                            ].map((r) => (
                              <option key={r.id || r.role} value={r.id || r.role}>{r.label || roleLabel(r.id || r.role) || r.id}</option>
                            ))}
                          </select>
                        ) : (roleLabel(u.role) || u.role || '—')}
                      </td>
                      <td>{u.mfa_enabled ? 'On' : 'Off'}</td>
                      <td>{u.org || <Empty />}</td>
                      <td>{ACCOUNT_STATUS_LABEL[st] || st}</td>
                      {canEdit ? (
                        <td>
                          {st === 'pending_admin' ? (
                            <div className="admin-users-status-actions">
                              <button type="button" className="btn btn--sm btn--primary" disabled={busy === `status:${u.username}`} onClick={() => requestStatusChange(u.username, 'active')}>Approve</button>
                              <button type="button" className="btn btn--sm btn--ghost" disabled={busy === `status:${u.username}`} onClick={() => requestStatusChange(u.username, 'rejected', { title: 'Reject registration?', body: `${u.username} will not be able to sign in unless the registration is re-opened.` })}>Reject</button>
                            </div>
                          ) : st === 'active' ? (
                            <button type="button" className="btn btn--sm btn--ghost" disabled={busy === `status:${u.username}`} onClick={() => requestStatusChange(u.username, 'suspended', { title: 'Suspend account?', body: `${u.username} will be blocked from signing in until the account is reactivated.` })}>Suspend</button>
                          ) : st === 'suspended' ? (
                            <button type="button" className="btn btn--sm btn--primary" disabled={busy === `status:${u.username}`} onClick={() => requestStatusChange(u.username, 'active')}>Reactivate</button>
                          ) : st === 'rejected' ? (
                            <button type="button" className="btn btn--sm btn--secondary" disabled={busy === `status:${u.username}`} onClick={() => requestStatusChange(u.username, 'pending_admin', { title: 'Re-open registration?', body: 'The registration returns to the pending queue for another review.' })}>Re-open</button>
                          ) : '—'}
                        </td>
                      ) : null}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {directoryRows.length > DIR_PAGE ? (
            <ListPager page={dirPageSafe} pages={dirPages} onPage={setDirPage} />
          ) : null}
        </section>
      )}

      {inviteOpen && canInviteMembers ? createPortal(
        <div
          className="confirm-dialog-backdrop"
          role="presentation"
          onClick={() => busy !== 'invite' && setInviteOpen(false)}
        >
          <div
            className="confirm-dialog invite-member-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="admin-invite-modal-h"
            onClick={(e) => e.stopPropagation()}
          >
            <PeopleTitleRow className="admin-people-panel__head">
              <h3 id="admin-invite-modal-h" className="admin-card-title">Invite member</h3>
              <InfoTooltip label="Invite operator">{INVITE_HELP}</InfoTooltip>
            </PeopleTitleRow>
            {!isOrgPeopleAdmin(me) && fleetAdmin && !orgFilter.trim() ? (
              <p className="admin-people-muted admin-people-invite-scope-hint">Set organisation scope in the toolbar or pick below.</p>
            ) : (
              <p className="admin-people-muted admin-people-invite-scope-hint">
                Org: <strong>{resolveOrgForInvite(me, orgFilter, inviteOrgPick) || scopeOrgLabel}</strong>
              </p>
            )}
            <form className="admin-access-invite__form admin-access-invite__form--modal" onSubmit={submitInvite} noValidate>
              <div className="admin-access-invite__row">
                <Field label="Username" forId="inv-username" error={typeof inviteFieldErr.username === 'string' ? inviteFieldErr.username : undefined}>
                  <input maxLength={200}
                    id="inv-username"
                    className={`${fieldClass}${inviteFieldErr.username ? ' auth-field--invalid qt-shake' : ''}`}
                    value={invite.username}
                    onChange={(e) => setInvite((s) => ({ ...s, username: e.target.value }))}
                    autoComplete="off"
                    required
                  />
                </Field>
                <Field label="Email" forId="inv-email" error={typeof inviteFieldErr.email === 'string' ? inviteFieldErr.email : undefined}>
                  <input maxLength={254}
                    id="inv-email"
                    type="email"
                    className={`${fieldClass}${inviteFieldErr.email ? ' auth-field--invalid qt-shake' : ''}`}
                    value={invite.email}
                    onChange={(e) => setInvite((s) => ({ ...s, email: e.target.value }))}
                    required
                  />
                </Field>
              </div>
              <div className="admin-access-invite__row">
                <Field label="Full name" forId="inv-name">
                  <input maxLength={200}
                    id="inv-name"
                    className={fieldClass}
                    value={invite.full_name}
                    onChange={(e) => setInvite((s) => ({ ...s, full_name: e.target.value }))}
                  />
                </Field>
                <Field label="Role" forId="inv-role">
                  <select
                    id="inv-role"
                    className={selectFieldClass}
                    value={invite.role}
                    onChange={(e) => setInvite((s) => ({ ...s, role: e.target.value }))}
                  >
                    {(roleOptions.length ? roleOptions : [{ id: 'Operator' }, { id: 'Researcher' }]).map((r) => (
                      <option key={r.id || r.role} value={r.id || r.role}>
                        {r.label || roleLabel(r.id || r.role)}
                      </option>
                    ))}
                  </select>
                </Field>
              </div>
              {fleetAdmin && !isOrgPeopleAdmin(me) && !orgFilter.trim() ? (
                <Field label="Organisation" forId="inv-org-pick" error={typeof inviteFieldErr.org === 'string' ? inviteFieldErr.org : undefined}>
                  <select
                    id="inv-org-pick"
                    className={`${selectFieldClass}${inviteFieldErr.org ? ' auth-field--invalid qt-shake' : ''}`}
                    value={inviteOrgPick}
                    onChange={(e) => setInviteOrgPick(e.target.value)}
                    required
                  >
                    <option value="">Select organisation…</option>
                    {orgChoices.map((org) => (
                      <option key={org} value={org}>{org}</option>
                    ))}
                  </select>
                </Field>
              ) : null}
              <Field label="Temporary password" forId="inv-pass" error={typeof inviteFieldErr.password === 'string' ? inviteFieldErr.password : undefined}>
                <div className="admin-access-invite__pass-row">
                  <input maxLength={128}
                    id="inv-pass"
                    type="password"
                    className={`${fieldClass}${inviteFieldErr.password ? ' auth-field--invalid qt-shake' : ''}`}
                    value={invite.password}
                    onChange={(e) => setInvite((s) => ({ ...s, password: e.target.value }))}
                    autoComplete="new-password"
                    required
                  />
                  <button type="button" className="btn btn-secondary btn--sm" onClick={generateTempPassword}>
                    Generate
                  </button>
                </div>
              </Field>
              {inviteErr ? <p className="auth-field-error qt-shake" role="alert">{inviteErr}</p> : null}
              <div className="confirm-dialog__actions invite-member-modal__actions">
                <button type="button" className="btn btn-secondary" disabled={busy === 'invite'} onClick={() => setInviteOpen(false)}>
                  Cancel
                </button>
                <Button type="submit" className="auth-cta" disabled={busy === 'invite'}>
                  {busy === 'invite' ? 'Creating…' : 'Create account'}
                </Button>
              </div>
            </form>
          </div>
        </div>,
        document.body,
      ) : null}

      <CollapsibleSection
        id="admin-rbac-h"
        title="Role matrix"
        defaultOpen={false}
        className="card admin-people-panel"
        help={MATRIX_HELP}
      >
        <RoleMatrix canEditAccess={canEdit} compact />
      </CollapsibleSection>

      <ConfirmDialog
        dlg={confirm ? {
          title: confirm.title,
          body: confirm.body,
          confirm: confirm.kind === 'role' ? 'Change role' : 'Confirm',
          danger: confirm.kind !== 'role'
            && (confirm.accountStatus === 'rejected' || confirm.accountStatus === 'suspended'),
          onConfirm: () => (
            confirm.kind === 'role'
              ? applyRole(confirm.username, confirm.nextRole)
              : applyStatus(confirm.username, confirm.accountStatus)
          ),
        } : null}
        busy={Boolean(confirm && (
          busy === `status:${confirm.username}` || busy === `role:${confirm.username}`
        ))}
        onCancel={() => setConfirm(null)}
      />
    </div>
  );
}

function PeopleTitleRow({ className = '', id, children }) {
  return <div className={`admin-people-title-row ${className}`.trim()} {...(id ? { id } : {})}>{children}</div>;
}