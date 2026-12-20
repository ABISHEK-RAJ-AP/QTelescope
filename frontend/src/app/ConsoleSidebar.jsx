import { Settings, LogOut, ChevronLeft, ChevronRight, ChevronDown } from 'lucide-react';
import { Link } from 'react-router-dom';
import { navChildActive, goStateForNavChild } from '../appSidebarNav.js';
import { NAV_HELP_PRIMARY, navChildGoState, navChildIsActive, navBranchIsActive, defaultBranchGoState } from '../appPrimaryNav.js';
import { QtTeleScopeMark } from '../components/brand/QtTeleScopeMark.jsx';
import { visibleAdminNav } from '../lib/permissions.js';

function initialsFor(user) {
  const n = user?.full_name || user?.username || '?';
  const parts = String(n).trim().split(/\s+/);
  if (parts.length >= 2) return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  return String(n).slice(0, 2).toUpperCase();
}

export function ConsoleSidebar({ currentUser, collapsed, setCollapsed, hoverExpand, setHoverExpand, mobileNavOpen, setMobileNavOpen, mobileShell, mainTopic, telemetrySubTab, consoleHomePath, setLogoutDlg, expandedBranches, setExpandedBranches, go, tourSidebarOpen, effectiveCollapsed, shellNavState, navGroups, displayName }) {
  const adminNav = visibleAdminNav(currentUser);
  const adminItem = adminNav.length
    ? { id: 'admin', label: 'Administration', icon: Settings, children: adminNav }
    : null;

  const toggleBranch = (id) => {
    setExpandedBranches((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const resolveChildGo = (item, child) => (
    child.target ? navChildGoState(item.id, child) : goStateForNavChild(item, child)
  );
  const resolveChildActive = (item, child) => (
    child.target ? navChildIsActive(item.id, child, shellNavState) : navChildActive(item, child, shellNavState)
  );

  const renderNavItem = (item) => {
    const Icon = item.icon;
    const hasChildren = !!item.children?.length;
    const branchActive = hasChildren && navBranchIsActive(item.id, shellNavState);
    const leafActive = !hasChildren && (
      item.id === 'compare'
        ? mainTopic === 'telemetry' && telemetrySubTab === 'compare'
        : mainTopic === item.id
    );
    const expanded = hasChildren && expandedBranches.has(item.id);

    if (effectiveCollapsed && hasChildren) {
      return (
        <button
          type="button"
          key={item.id}
          data-tour={`nav-${item.id}`}
          className={`nav-item ${branchActive ? 'active' : ''}`}
          title={NAV_HELP_PRIMARY[item.id] || item.label}
          onClick={() => go(defaultBranchGoState(item.id, item.children))}
        >
          <span className="nav-icon">
            <Icon size={18} color={item.id === 'alerts' && item.badge > 0 ? '#e11d48' : 'currentColor'} />
          </span>
        </button>
      );
    }

    return (
      <div key={item.id} className="nav-branch">
        <button
          type="button"
          data-tour={`nav-${item.id}`}
          className={`nav-item ${hasChildren ? 'nav-item--parent' : ''} ${leafActive || (hasChildren && branchActive && !expanded) ? 'active' : ''}`}
          onClick={() => {
            if (hasChildren) {
              if (!expanded) {
                setExpandedBranches((p) => new Set(p).add(item.id));
                go(defaultBranchGoState(item.id, item.children));
              } else {
                toggleBranch(item.id);
              }
            } else if (item.id === 'compare') {
              go({ mainTopic: 'telemetry', telemetrySubTab: 'compare' });
            } else {
              go({ mainTopic: item.id });
            }
          }}
          title={NAV_HELP_PRIMARY[item.id] || item.label}
        >
          <span className="nav-icon">
            <Icon size={18} color={item.id === 'alerts' && item.badge > 0 ? '#e11d48' : 'currentColor'} />
          </span>
          <span className={`nav-label${effectiveCollapsed ? ' nav-label--collapsed' : ''}`}>{item.label}</span>
          {hasChildren && !effectiveCollapsed && (
            <span className="nav-chevron" aria-hidden>
              {expanded ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
            </span>
          )}
          {!effectiveCollapsed && item.badge > 0 && (
            <span
              className={`sidebar-alert-badge${item.badgeVariant === 'critical' ? ' sidebar-alert-badge--critical' : ''}`}
              title={item.badgeTitle || `${item.badge} alerts`}
            >
              {item.badgeVariant === 'critical' ? `${item.badge} crit` : item.badge}
            </span>
          )}
        </button>
        {hasChildren && expanded && !effectiveCollapsed && (
          <div className="nav-sub-list" role="group" aria-label={`${item.label} pages`}>
            {item.children.map((child) => (
              <button
                type="button"
                key={child.value}
                className={`nav-sub-item ${resolveChildActive(item, child) ? 'active' : ''}`}
                onClick={() => {
                  go(resolveChildGo(item, child));
                  if (mobileShell) setMobileNavOpen(false);
                }}
              >
                {child.label}
              </button>
            ))}
          </div>
        )}
      </div>
    );
  };

  return (
      <aside
        id="console-sidebar"
        className={`sidebar${collapsed && !tourSidebarOpen ? ' sidebar-collapsed' : ''}${hoverExpand && collapsed && !tourSidebarOpen ? ' sidebar-hover-expanded' : ''}${mobileNavOpen ? ' sidebar--mobile-open' : ''}`}
        onMouseEnter={() => { if (collapsed && !mobileShell) setHoverExpand(true); }}
        onMouseLeave={() => setHoverExpand(false)}
        onFocusCapture={() => { if (collapsed && !mobileShell) setHoverExpand(true); }}
        onBlurCapture={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget)) setHoverExpand(false);
        }}
      >
        <Link
          to={consoleHomePath}
          className="sidebar-header"
          title="Console home"
          aria-label="Console home"
        >
          <div className="sidebar-header__stack">
            <QtTeleScopeMark
              size={effectiveCollapsed ? 48 : 40}
              className={`sidebar-logo-mark${effectiveCollapsed ? ' sidebar-logo-mark--icon-only' : ''}`}
              decorative
            />
          </div>
        </Link>

        <nav className="sidebar-nav" id="console-sidebar-nav" data-tour="sidebar-nav">
          {navGroups.map((group, idx) => (
            <div key={group.label || `nav-console-${idx}`}>
              {group.label && !effectiveCollapsed ? (
                <div className="nav-group-label">{group.label}</div>
              ) : null}
              {group.items.map((item) => renderNavItem(item))}
            </div>
          ))}
          {adminItem ? (
            <div key="admin">
              {renderNavItem(adminItem)}
            </div>
          ) : null}
        </nav>

        <div className="sidebar-footer">
          <button
            type="button"
            className="nav-item sidebar-collapse-toggle"
            onClick={() => setCollapsed((v) => !v)}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            <span className="nav-icon">
              {collapsed ? <ChevronRight size={18} /> : <ChevronLeft size={18} />}
            </span>
            {!effectiveCollapsed && <span className="nav-label">Collapse</span>}
          </button>

          <button
            type="button"
            className="sidebar-footer__profile"
            title={`${displayName} — account settings`}
            onClick={() => go({ mainTopic: 'settings' })}
          >
            <div className="sidebar-footer__avatar">{initialsFor(currentUser)}</div>
            {!effectiveCollapsed && (
              <div className="sidebar-footer__meta">
                <div className="sidebar-footer__name">{displayName}</div>
                <div className="sidebar-footer__role">{currentUser.role_label || currentUser.role}</div>
              </div>
            )}
            {!effectiveCollapsed && (
              <span
                role="button"
                tabIndex={0}
                className="sidebar-footer__logout"
                onClick={(e) => { e.stopPropagation(); setLogoutDlg(true); }}
                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); setLogoutDlg(true); } }}
                aria-label="Sign out"
                title="Sign out"
              >
                <LogOut size={16} />
              </span>
            )}
          </button>
        </div>
      </aside>
  );
}
