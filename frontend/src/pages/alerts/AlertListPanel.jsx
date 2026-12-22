import React from 'react';
import { BackendNavLink } from './BackendNavLink.jsx';
import { EnterpriseDataTable } from '../../components/observability/EnterpriseDataTable.jsx';
import { formatObservedVsThreshold, formatObservedVsThresholdGroup } from '../../lib/alertSemantics.js';
import { formatIST } from '../../utils/time';
import { StatusBadge, SevBadge } from '../opsShared.jsx';
import { ListPager } from '../../components/observability/ListPager.jsx';
import { formatBackendTitle } from '../../lib/displayLabels.js';
import { Breakdown } from './Breakdown.jsx';
import { SEVERITIES, STATUSES } from './alertsHelpers.js';
import { FilterBar } from '../../components/ds/FilterBar.jsx';
import { ChevronDown, CheckCircle2, ChevronRight, PanelRightOpen, Eye, MessageSquare, Info } from 'lucide-react';
import { IconAction } from '../../components/ui/IconAction.jsx';
import { ViewModeToggle } from '../../components/observability/DataViewToolbar.jsx';
import { qubitOf, sevRank } from '../opsHelpers.js';
import { TableEmpty } from '../../components/observability/EmptyState.jsx';

function Handled({ alert }) {
  const notes = alert.comment_count || 0;
  if (!alert.acknowledged_by && !notes) return null;
  return (
    <div className="al-sub al-handled">
      {alert.acknowledged_by ? <span>by {alert.acknowledged_by}</span> : null}
      {notes ? <span title={`${notes} note${notes === 1 ? '' : 's'}`}><MessageSquare size={11} aria-hidden /> {notes}</span> : null}
    </div>
  );
}

export function AlertListPanel({ CHILD_PAGE, alerts, applySevF, applyStatusF, backends, bulk, childPage, clearFilters, curPage, expanded, filtersActive, grouped, hasMoreAlerts, listCountLabel, listLayout, loadMoreAlerts, loadingMore, openAlert, openBackend, pageRows, pages, perms, query, rowActions, rows, scopeBackend, setBackend, setChildPage, setGrouped, setListLayout, setPage, setQuery, setSort, sevF, sort, sortTh, statusF, stopRow, toggleBackendFilter, toggleExpand }) {
  return (
          <section className="card al-card al-card--list" aria-label="Alert list" data-tour="page-alert-filters">
            <FilterBar
              className="al-toolbar filter-bar--inline"
              search={query}
              onSearchChange={setQuery}
              searchPlaceholder="Search alerts, backends, qubits, rules…"
              searchLabel="Search alerts"
              count={listCountLabel}
              actions={(
                <>
                  {filtersActive ? (
                    <button type="button" className="btn btn-secondary btn--xs" onClick={clearFilters}>Clear filters</button>
                  ) : null}
                  <button type="button" className={`btn btn-secondary btn--xs${grouped ? ' is-active' : ''}`} aria-pressed={grouped} onClick={() => setGrouped((g) => !g)}>
                    {grouped ? 'Grouped by rule' : 'Show every alert'}
                  </button>
                  <ViewModeToggle value={listLayout} onChange={setListLayout} />
                </>
              )}
            >
              <label className="outline-field">
                <span>Sort</span>
                <select
                  className="input-control"
                  value={`${sort.key}:${sort.dir}`}
                  aria-label="Sort alerts"
                  onChange={(e) => {
                    const [key, dir] = e.target.value.split(':');
                    setSort({ key, dir });
                  }}
                >
                  <option value="severity:asc">Severity (critical first)</option>
                  <option value="severity:desc">Severity (low first)</option>
                  <option value="latest:desc">Latest detected</option>
                  <option value="latest:asc">Oldest detected</option>
                  <option value="backend:asc">Backend (A–Z)</option>
                  <option value="type:asc">Rule (A–Z)</option>
                </select>
              </label>
              <label className="outline-field">
                <span>Severity</span>
                <select className="input-control" value={sevF} onChange={(e) => applySevF(e.target.value)} aria-label="Filter by severity">
                  <option value="ALL">All</option>
                  {SEVERITIES.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </label>
              <label className="outline-field">
                <span>Status</span>
                <select className="input-control" value={statusF} onChange={(e) => applyStatusF(e.target.value)} aria-label="Filter by status">
                  <option value="ALL">All</option>
                  {STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </label>
              <label className="outline-field">
                <span>Backend</span>
                <select className="input-control" value={scopeBackend} onChange={(e) => setBackend(e.target.value)}>
                  <option value="">All ({backends.length})</option>
                  {backends.map((b) => <option key={b} value={b}>{b}</option>)}
                </select>
              </label>
            </FilterBar>

            {listLayout === 'grid' ? (
              <div className="dvt-grid al-alert-grid">
                {pageRows.length === 0 ? (
                  <div style={{ gridColumn: '1 / -1' }}><TableEmpty as="block" title={alerts.length === 0 ? 'No alerts recorded' : 'No alerts match filters'} message={alerts.length === 0 ? 'No alerts in the store.' : `Filters exclude all ${alerts.length} stored alerts.`} action={alerts.length ? <button type="button" className="btn btn-secondary btn--xs" onClick={clearFilters}>Clear filters</button> : undefined} /></div>
                ) : pageRows.map((g) => {
                  const multi = grouped && g.count > 1;
                  const a = g.items[0];
                  return (
                    <article
                      key={g.key}
                      className={`dvt-card al-alert-card${!multi ? ' dvt-card--clickable' : ''}`}
                      data-severity={g.worst}
                      tabIndex={!multi ? 0 : undefined}
                      role={!multi ? 'button' : undefined}
                      onClick={!multi ? () => openAlert(a.alert_id) : undefined}
                      onKeyDown={!multi ? (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openAlert(a.alert_id); } } : undefined}
                    >
                      <header className="dvt-card__head">
                        <div>
                          <h4 className="dvt-card__title">{g.type}</h4>
                          <p className="dvt-card__meta">
                            <BackendNavLink
                              backendId={g.backend}
                              label={formatBackendTitle({ backend_id: g.backend })}
                              onOpen={openBackend}
                              onFilter={toggleBackendFilter}
                              stopRow={stopRow}
                            />
                            {multi ? ` · ${g.count} alerts` : ''}
                          </p>
                        </div>
                        <SevBadge severity={g.worst} />
                      </header>
                      <dl className="dvt-card__stats">
                        <div><dt>Signal</dt><dd>{formatObservedVsThresholdGroup(g)}</dd></div>
                        <div><dt>Latest</dt><dd>{formatIST(g.latestIso, false)}</dd></div>
                      </dl>
                      <footer className="dvt-card__foot al-card-foot" onClick={stopRow} onKeyDown={stopRow}>
                        {multi ? (
                          <div className="al-card-actions">
                            {g.open.length > 0 && perms.canAckAlerts && (
                              <button type="button" className="al-icon-btn" title={`Acknowledge ${g.open.length}`} aria-label={`Acknowledge ${g.open.length}`} onClick={() => bulk('acknowledge', g.open)}>
                                <Eye size={16} aria-hidden />
                                <span className="al-icon-btn__n">{g.open.length}</span>
                              </button>
                            )}
                            {g.unresolved.length > 0 && perms.canResolveAlerts && (
                              <button type="button" className="al-icon-btn al-icon-btn--primary" title={`Resolve ${g.unresolved.length}`} aria-label={`Resolve ${g.unresolved.length}`} onClick={() => bulk('resolve', g.unresolved)}>
                                <CheckCircle2 size={16} aria-hidden />
                                <span className="al-icon-btn__n">{g.unresolved.length}</span>
                              </button>
                            )}
                          </div>
                        ) : (
                          <div className="al-card-actions">
                            <button type="button" className="al-icon-btn" title="Open details" aria-label="Open details" onClick={() => openAlert(a.alert_id)}>
                              <PanelRightOpen size={16} aria-hidden />
                            </button>
                            {rowActions(a)}
                          </div>
                        )}
                      </footer>
                    </article>
                  );
                })}
                {hasMoreAlerts ? (
                  <footer className="al-list-foot al-list-foot--grid">
                    <button type="button" className="btn btn-secondary btn--xs" disabled={loadingMore} onClick={loadMoreAlerts}>
                      {loadingMore ? 'Loading…' : 'Load older'}
                    </button>
                  </footer>
                ) : null}
              </div>
            ) : !grouped ? (
              <EnterpriseDataTable
                rows={rows.map((g) => {
                  const a = g.items[0];
                  return {
                    id: a.alert_id,
                    alert_id: a.alert_id,
                    severity_rank: sevRank(g.worst),
                    severity: g.worst,
                    type: g.type,
                    backend: g.backend,
                    status: a.status,
                    observed: formatObservedVsThreshold(a),
                    latest_sort: g.latest,
                    latest: formatIST(g.latestIso, false),
                    qubit: qubitOf(a) || '',
                    _alert: a,
                  };
                })}
                columns={[
                  {
                    key: 'severity_rank',
                    label: 'Severity',
                    defaultSortDir: 'asc',
                    render: (row) => <SevBadge severity={row.severity} />,
                  },
                  {
                    key: 'type',
                    label: 'Rule',
                    render: (row) => (
                      <>
                        <b>{row.type}</b>
                        {row.qubit ? <div className="al-sub">{row.qubit}</div> : null}
                      </>
                    ),
                  },
                  {
                    key: 'backend',
                    label: 'Backend',
                    render: (row) => (
                      <BackendNavLink
                        backendId={row.backend}
                        label={formatBackendTitle({ backend_id: row.backend })}
                        onOpen={openBackend}
                        onFilter={toggleBackendFilter}
                        stopRow={stopRow}
                      />
                    ),
                  },
                  {
                    key: 'status',
                    label: 'Status',
                    render: (row) => <><StatusBadge status={row.status} /><Handled alert={row._alert} /></>,
                  },
                  { key: 'observed', label: 'Signal', className: 'al-nowrap' },
                  { key: 'latest_sort', label: 'Latest detected (IST)', defaultSortDir: 'desc', render: (row) => row.latest },
                  {
                    key: 'alert_id',
                    label: 'Actions',
                    sortable: false,
                    render: (row) => (
                      <div className="dvt-actions al-actions" onClick={stopRow} onKeyDown={stopRow}>
                        <button type="button" className="btn btn-secondary btn--xs" onClick={() => openAlert(row.alert_id)}>Details</button>
                        {rowActions(row._alert)}
                      </div>
                    ),
                  },
                ]}
                hideToolbar
                pageSize={15}
                initialSort={{ key: 'severity_rank', dir: 'asc' }}
                ariaLabel="Alerts"
                onRowClick={(row) => openAlert(row.alert_id)}
                tableClassName="custom-table al-table"
                hideToolbarCount
                emptyTitle={alerts.length === 0 ? 'No alerts recorded' : 'No alerts match filters'}
                emptyMessage={alerts.length === 0 ? 'No alerts in the store.' : `Filters exclude all ${alerts.length} stored alerts.`}
              />
            ) : (
            <div className="table-container">
              <table className="custom-table al-table">
                <thead>
                  <tr>
                    <th className="al-narrow"><span className="sr-only">Expand</span></th>
                    {sortTh('severity', 'Severity')}
                    {sortTh('type', 'Rule')}
                    {sortTh('backend', 'Backend')}
                    {sortTh('count', 'Alerts')}
                    <th>Signal</th>
                    {sortTh('latest', 'Latest detected (IST)')}
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {pageRows.length === 0 ? (
                    <TableEmpty
                      colSpan={8}
                      title={alerts.length === 0 ? 'No alerts recorded' : 'No alerts match filters'}
                      message={alerts.length === 0 ? 'No alerts in the store.' : `Filters exclude all ${alerts.length} stored alerts.`}
                      action={alerts.length ? <button type="button" className="btn btn-secondary btn--xs" onClick={clearFilters}>Clear filters</button> : undefined}
                    />
                  ) : pageRows.map((g) => {
                    const multi = grouped && g.count > 1;
                    const a = g.items[0];
                    const open = expanded.has(g.key);
                    return (
                      <React.Fragment key={g.key}>
                        <tr
                          className={multi ? 'al-group-row' : 'al-row-clickable'}
                          tabIndex={!multi ? 0 : undefined}
                          role={!multi ? 'button' : undefined}
                          onClick={!multi ? () => openAlert(a.alert_id) : undefined}
                          onKeyDown={!multi ? (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openAlert(a.alert_id); } } : undefined}
                        >
                          <td>{multi && (
                            <button type="button" className="al-twist" aria-expanded={open} aria-label={`${open ? 'Collapse' : 'Expand'} ${g.count} alerts for ${g.backend} ${g.type}`} onClick={(e) => { stopRow(e); toggleExpand(g.key); }}>
                              {open ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                            </button>
                          )}</td>
                          <td><SevBadge severity={g.worst} />{multi && <div className="al-sub"><Breakdown counts={g.sev} order={SEVERITIES} /></div>}</td>
                          <td><b>{g.type}</b>{!multi && qubitOf(a) && <div className="al-sub">{qubitOf(a)}</div>}</td>
                          <td>
                            <BackendNavLink
                              backendId={g.backend}
                              label={formatBackendTitle({ backend_id: g.backend })}
                              onOpen={openBackend}
                              onFilter={toggleBackendFilter}
                              stopRow={stopRow}
                            />
                          </td>
                          <td>{multi ? <><b>{g.count}</b><div className="al-sub"><Breakdown counts={g.st} order={STATUSES} /></div></> : <><StatusBadge status={a.status} /><Handled alert={a} /></>}</td>
                          <td className="al-nowrap">{formatObservedVsThresholdGroup(g)}</td>
                          <td className="al-nowrap">{formatIST(g.latestIso, false)}</td>
                          <td>
                            <div className="dvt-actions al-actions" onClick={stopRow} onKeyDown={stopRow}>
                              {multi ? (
                                <>
                                  {g.open.length > 0 && perms.canAckAlerts && (
                                    <IconAction icon={Eye} label={`Acknowledge ${g.open.length}`} count={g.open.length} tone="primary" onClick={() => bulk('acknowledge', g.open)} />
                                  )}
                                  {g.unresolved.length > 0 && perms.canResolveAlerts && (
                                    <IconAction icon={CheckCircle2} label={`Resolve ${g.unresolved.length}`} count={g.unresolved.length} tone="ok" onClick={() => bulk('resolve', g.unresolved)} />
                                  )}
                                </>
                              ) : (
                                <>
                                  <IconAction icon={Info} label="Details" onClick={(e) => { stopRow(e); openAlert(a.alert_id); }} />
                                  {rowActions(a)}
                                </>
                              )}
                            </div>
                          </td>
                        </tr>
                        {multi && open && (() => {
                          const kids = g.items.toSorted((x, y) => sevRank(x.severity) - sevRank(y.severity) || String(x.resource_id).localeCompare(String(y.resource_id), undefined, { numeric: true }));
                          const cpages = Math.max(1, Math.ceil(kids.length / CHILD_PAGE));
                          const cp = Math.min(childPage[g.key] || 1, cpages);
                          const shown = kids.slice((cp - 1) * CHILD_PAGE, cp * CHILD_PAGE);
                          return (
                            <>
                              {shown.map((c) => (
                                <tr
                                  key={c.alert_id}
                                  className="al-child-row al-row-clickable"
                                  tabIndex={0}
                                  role="button"
                                  onClick={() => openAlert(c.alert_id)}
                                  onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openAlert(c.alert_id); } }}
                                >
                                  <td />
                                  <td><SevBadge severity={c.severity} /></td>
                                  <td>{qubitOf(c) || c.resource_type}<div className="al-sub">{c.alert_id}</div></td>
                                  <td />
                                  <td><StatusBadge status={c.status} /><Handled alert={c} /></td>
                                  <td className="al-nowrap">{formatObservedVsThreshold(c)}</td>
                                  <td className="al-nowrap">{formatIST(c.detected_at, false)}</td>
                                  <td><div className="dvt-actions al-actions" onClick={stopRow} onKeyDown={stopRow}><IconAction icon={Info} label="Details" onClick={() => openAlert(c.alert_id)} />{rowActions(c)}</div></td>
                                </tr>
                              ))}
                              {cpages > 1 && (
                                <tr className="al-child-row">
                                  <td colSpan={8}>
                                    <ListPager
                                      page={cp}
                                      pages={cpages}
                                      onPage={(n) => setChildPage((p) => ({ ...p, [g.key]: n }))}
                                    />
                                  </td>
                                </tr>
                              )}
                            </>
                          );
                        })()}
                      </React.Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
            )}
            {listLayout === 'grid' && pages > 1 && <ListPager page={curPage} pages={pages} onPage={setPage} />}
            {listLayout !== 'grid' && hasMoreAlerts ? (
              <footer className="al-list-foot">
                <button type="button" className="btn btn-secondary btn--xs" disabled={loadingMore} onClick={loadMoreAlerts}>
                  {loadingMore ? 'Loading…' : 'Load older'}
                </button>
              </footer>
            ) : null}
          </section>
  );
}
