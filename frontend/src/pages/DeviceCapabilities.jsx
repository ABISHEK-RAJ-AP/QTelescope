import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../services/api';
import { unableToLoad } from '../constants/messages.js';
import { BoneyardSkeleton } from '../components/ui/Skeleton';
import { RefreshButton } from '../components/ui/RefreshButton.jsx';
import { EmptyState } from '../components/observability/EmptyState.jsx';
import { ErrorState } from '../components/observability/ErrorState.jsx';
import { usePageActions } from '../context/PageActionsContext.jsx';
import { buildBackendDetailsPath } from '../lib/investigationLinks.js';
import './DeviceCapabilities.css';
import { Empty } from '../components/ui/Empty.jsx';
import { DeviceSheet } from './DeviceSheet.jsx';

const STATUS_TONE = {
  IDLE: 'ok',
  BUSY: 'warn',
  CALIBRATION: 'warn',
  MAINTENANCE: 'muted',
  OFFLINE: 'bad',
  ERROR: 'bad',
};

function downloadJson(filename, obj) {
  const blob = new Blob([JSON.stringify(obj, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export const DeviceCapabilities = () => {
  const navigate = useNavigate();
  const [payload, setPayload] = useState(null);
  const [err, setErr] = useState(null);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState(null);
  const [query, setQuery] = useState('');
  const { setActions, clearActions } = usePageActions();

  const [lastRefresh, setLastRefresh] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setErr(null);
    try {
      const data = await api.getDeviceCapabilities({ include_jobs: true });
      setPayload(data);
      setLastRefresh(new Date());
      const devices = data?.devices || [];
      setSelected((prev) => {
        if (prev && devices.some((d) => d.backend_id === prev)) return prev;
        return devices[0]?.backend_id || null;
      });
    } catch (e) {
      setErr(e?.message || unableToLoad('device capabilities'));
      setPayload(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    setActions(<RefreshButton onClick={load} lastRefreshAt={lastRefresh} label="Refresh capabilities" />);
    return () => clearActions();
  }, [setActions, clearActions, load, lastRefresh]);

  const devices = payload?.devices || [];
  const active = devices.find((d) => d.backend_id === selected) || null;
  const sheet = active?.device;
  if (loading && !payload) {
    return (
      <div className="page-stack dc-page">
        <BoneyardSkeleton layout="dashboard" />
      </div>
    );
  }

  if (err && !payload) {
    return (
      <div className="page-stack dc-page">
        <ErrorState message={err} onRetry={load} />
      </div>
    );
  }

  if (!devices.length) {
    return (
      <div className="page-stack dc-page">
        <EmptyState
          title="No fleet backends"
          message="Discover or configure providers first, then revisit device capabilities."
        />
      </div>
    );
  }

  return (
    <div className="page-stack dc-page" data-tour="page-device-capabilities">

      <div className="dc-layout">
        <aside className="card dc-list" aria-label="Backends">
          <input maxLength={100} type="search" className="dc-search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Find a device" aria-label="Find a device" />
          {devices.filter((d) => `${d.device?.name} ${d.backend_id}`.toLowerCase().includes(query.toLowerCase())).map((d) => {
            const st = d.device?.status || '—';
            const tone = STATUS_TONE[st] || 'muted';
            return (
              <button
                key={d.backend_id}
                type="button"
                className={`dc-chip${selected === d.backend_id ? ' is-active' : ''}`}
                onClick={() => setSelected(d.backend_id)}
              >
                <span className="dc-chip__name">{d.device?.name || d.backend_id}</span>
                <span className={`dc-chip__status tone-${tone}`}>{st}</span>
                <span className="dc-chip__meta">
                  {d.device?.qubit_count ?? <Empty />} qubits · queue {d.device?.queue_depth ?? '—'}
                </span>
              </button>
            );
          })}
        </aside>

        <section className="dc-detail" aria-live="polite">
          {!sheet ? (
            <EmptyState title="Select a device" message="Select a backend from the list to view its capabilities." />
          ) : (
            <>
              <div className="dc-detail__head">
                <div>
                  <h3>{sheet.name}</h3>
                  <p className="dc-mono">{active.backend_id}</p>
                </div>
                <div className="dc-detail__head-actions">
                  <button
                    type="button"
                    className="btn btn-secondary"
                    title="Every device, as JSON"
                    onClick={() => downloadJson(`device-capabilities-${Date.now()}.json`, payload)}
                  >
                    Export all
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => downloadJson(`${active.backend_id}-capabilities.json`, active)}
                  >
                    Export
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => navigate(buildBackendDetailsPath(active.backend_id))}
                  >
                    Open workspace
                  </button>
                </div>
              </div>

              <DeviceSheet key={active.backend_id} active={active} />
            </>
          )}
        </section>
      </div>

    </div>
  );
};
