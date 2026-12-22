import { ArrowRight } from 'lucide-react';
import { IconAction } from '../../components/ui/IconAction.jsx';
import React from 'react';
import { BackendNavLink } from './BackendNavLink.jsx';
import { EnterpriseDataTable } from '../../components/observability/EnterpriseDataTable.jsx';
import { formatIST, formatActivity } from '../../utils/time';
import { FilterBar } from '../../components/ds/FilterBar.jsx';
import { StatusBadge, SevBadge } from '../opsShared.jsx';
import { ListPager } from '../../components/observability/ListPager.jsx';
import { ViewModeToggle } from '../../components/observability/DataViewToolbar.jsx';
import { sevRank, toMs } from '../opsHelpers.js';
import { TableEmpty } from '../../components/observability/EmptyState.jsx';
import { parseIncidentTitle } from '../../lib/incidentUi.js';
import { formatBackendTitle } from '../../lib/displayLabels.js';

export function IncidentsPanel({ alerts, filteredIncidents, incActions, incCur, incLayout, incPages, incQuery, incRows, incidents, openBackend, openIncident, setIncLayout, setIncPage, setIncQuery, stopRow, toggleBackendFilter }) {
  return (
        <section className="card al-card al-incidents-panel" aria-label="Incidents" data-tour="page-incidents">
          <FilterBar
            className="filter-bar--inline al-inc-filter"
            search={incQuery}
            onSearchChange={setIncQuery}
            searchPlaceholder="Search incidents…"
            searchLabel="Search incidents"
            count={`${filteredIncidents.length} of ${incidents.length} incident${incidents.length === 1 ? '' : 's'}`}
            actions={<ViewModeToggle value={incLayout} onChange={setIncLayout} />}
          />
          {incidents.length === 0 ? (
            <div className="al-pad"><TableEmpty as="block" title="No incidents" message="Incidents are created when rules escalate alerts." /></div>
          ) : filteredIncidents.length === 0 ? (
            <div className="al-pad"><TableEmpty as="block" title="No matches" message="Try a different search term or clear the filters." action={<button type="button" className="btn btn-secondary btn--xs" onClick={() => setIncQuery('')}>Clear search</button>} /></div>
          ) : incLayout === 'table' ? (
            <div className="al-pad al-pad--table">
              <EnterpriseDataTable
                hideToolbar
                rows={filteredIncidents.map((inc) => {
                  const { backendLabel, rule } = parseIncidentTitle(inc.title);
                  return {
                    id: inc.incident_id,
                    backend_id: inc.backend_id,
                    backend: formatBackendTitle({ backend_id: inc.backend_id, backend_name: backendLabel !== inc.backend_id ? backendLabel : undefined }),
                    rule: rule || inc.backend_id,
                    severity_rank: sevRank(inc.severity),
                    severity: inc.severity,
                    status: inc.status,
                    alerts_label: `${inc.alert_count} (${inc.active_alert_count ?? 0} active)`,
                    alert_count: inc.alert_count,
                    owner: inc.owner || inc.acknowledged_by || 'No owner',
                    detected_sort: toMs(inc.first_detected_at) ?? 0,
                    detected: formatIST(inc.first_detected_at, false),
                    _inc: inc,
                  };
                })}
                columns={[
                  {
                    key: 'backend',
                    label: 'Backend',
                    render: (row) => (
                      <BackendNavLink
                        backendId={row.backend_id}
                        label={row.backend}
                        onOpen={openBackend}
                        onFilter={toggleBackendFilter}
                        stopRow={stopRow}
                      />
                    ),
                  },
                  { key: 'rule', label: 'Rule' },
                  {
                    key: 'severity_rank',
                    label: 'Severity',
                    defaultSortDir: 'asc',
                    render: (row) => <SevBadge severity={row.severity} />,
                  },
                  {
                    key: 'status',
                    label: 'Status',
                    render: (row) => <StatusBadge status={row.status} />,
                  },
                  { key: 'alerts_label', label: 'Alerts' },
                  { key: 'owner', label: 'Owner' },
                  { key: 'detected_sort', label: 'Detected', defaultSortDir: 'desc', render: (row) => row.detected },
                  {
                    key: 'id',
                    label: 'Actions',
                    sortable: false,
                    render: (row) => (
                      <div className="dvt-actions al-actions" onClick={stopRow} onKeyDown={stopRow}>
                        {incActions(row._inc)}
                        <IconAction icon={ArrowRight} label="Open" onClick={() => openIncident(row.id)} />
                      </div>
                    ),
                  },
                ]}
                pageSize={15}
                initialSort={{ key: 'detected_sort', dir: 'desc' }}
                ariaLabel="Incidents"
                onRowClick={(row) => openIncident(row.id)}
                tableClassName="custom-table al-table"
              />
            </div>
          ) : (
            <div className="al-inc-grid al-pad">
              {incRows.map((inc) => {
                const { backendLabel, rule } = parseIncidentTitle(inc.title);
                const activeNow = alerts.filter(
                  (a) => a.backend_id === inc.backend_id && String(inc.title).endsWith(a.alert_type) && a.status === 'ACTIVE',
                ).length;
                const activity = formatActivity(inc.last_detected_at);
                const headline = String(rule || inc.title || inc.backend_id || 'Incident').replace(/_/g, ' ');
                const backend = formatBackendTitle({ backend_id: inc.backend_id, backend_name: backendLabel !== inc.backend_id ? backendLabel : undefined });
                return (
                  <article
                    key={inc.incident_id}
                    className="card al-inc-card dvt-card--clickable"
                    tabIndex={0}
                    role="button"
                    onClick={() => openIncident(inc.incident_id)}
                    onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openIncident(inc.incident_id); } }}
                  >
                    <header className="al-inc-card__head">
                      <div>
                        <span className="al-inc-card__title">{headline}</span>
                        <p className="al-inc-card__meta">
                          <BackendNavLink
                            backendId={inc.backend_id}
                            label={backend}
                            onOpen={openBackend}
                            onFilter={toggleBackendFilter}
                            stopRow={stopRow}
                          />
                          {' · '}{inc.alert_count} alerts · {activeNow} active · {activity}
                        </p>
                      </div>
                      <div className="al-inc-card__badges">
                        <SevBadge severity={inc.severity} />
                        <StatusBadge status={inc.status} />
                      </div>
                    </header>
                    <dl className="al-inc-card__stats">
                      <div><dt>Owner</dt><dd>{inc.owner || inc.acknowledged_by || 'No owner'}</dd></div>
                      <div><dt>Last activity</dt><dd className="al-nowrap" title={formatIST(inc.last_detected_at, false)}>{activity}</dd></div>
                    </dl>
                    <footer className="al-inc-card__foot" onClick={stopRow} onKeyDown={stopRow}>
                      <IconAction icon={ArrowRight} label="Open workspace" onClick={() => openIncident(inc.incident_id)} />
                      <div className="al-actions">{incActions(inc)}</div>
                    </footer>
                  </article>
                );
              })}
            </div>
          )}
          {incLayout === 'grid' && <ListPager page={incCur} pages={incPages} onPage={setIncPage} />}
        </section>
  );
}
