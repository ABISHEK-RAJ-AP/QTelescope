import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, useLocation, useNavigate } from 'react-router-dom';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { AlertDetailPage } from './AlertDetailPage.jsx';
import { TemporalReplay } from './TemporalReplay.jsx';
import { ThemeProvider } from '../components/ui/ThemeProvider.jsx';
import { api } from '../services/api';
import { ConsoleContent } from '../app/ConsoleContent.jsx';
import { useConsoleNav } from '../app/useConsoleNav.js';
import { AlertWorkspaceNav } from './alerts/AlertWorkspaceNav.jsx';

vi.mock('../services/api', () => ({
  api: { getAlert: vi.fn(), getBackends: vi.fn(), getReplayTimeline: vi.fn() },
}));
vi.mock('../components/observability/QtECharts.jsx', () => ({ QtECharts: () => null }));

// Vitest's JSX transform expects React in scope for some shared UI components.
beforeAll(() => vi.stubGlobal('React', React));
afterEach(cleanup);
afterAll(() => vi.unstubAllGlobals());

describe('alert investigation', () => {
  it('renders a low-coherence threshold alert without crashing', async () => {
    api.getAlert.mockResolvedValue({
      alert_id: 'a1', backend_id: 'qpu', alert_type: 'LOW_T1', resource_type: 'QUBIT',
      severity: 'WARNING', status: 'ACTIVE', current_value: 20, threshold_value: 40,
    });
    render(<MemoryRouter><AlertDetailPage alertId="a1" /></MemoryRouter>);
    expect(await screen.findByText('Below threshold')).toBeInTheDocument();
  });

  it('reports the direction and unit of an above-limit alert', async () => {
    api.getAlert.mockResolvedValue({
      alert_id: 'a2', backend_id: 'qpu', alert_type: 'HIGH_QUEUE_WAIT', resource_type: 'QUEUE',
      severity: 'WARNING', status: 'ACTIVE', current_value: 42, threshold_value: 30,
    });
    render(<MemoryRouter><AlertDetailPage alertId="a2" /></MemoryRouter>);
    expect(await screen.findByText('Above threshold')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: /Observed 42.* s versus threshold 30.* s/ })).toBeInTheDocument();
    expect(screen.queryByText('T1 coherence (µs)')).not.toBeInTheDocument();
  });

  it('offers independent links to warnings and incidents from an alert detail', async () => {
    const url = '/app/alerts/detail/a2?backend=qpu&alert=a2';
    render(
      <MemoryRouter initialEntries={[url]}>
        <ConsoleContent mainTopic="alerts" alertsView="alerts" selectedAlertId="a2"
          currentUser={{ role: 'Admin' }} location={{ pathname: '/app/alerts/detail/a2' }} />
      </MemoryRouter>,
    );
    expect(await screen.findByRole('link', { name: 'Warnings' }))
      .toHaveAttribute('href', '/app/alerts?backend=qpu&view=alerts&severity=WARNING&status=ACTIVE');
    expect(screen.getByRole('link', { name: 'Incidents' }))
      .toHaveAttribute('href', '/app/alerts/incidents?backend=qpu');
  });

  it('switches from incidents to warnings even when incidents are the saved default', async () => {
    function Workspace() {
      const location = useLocation();
      const navigate = useNavigate();
      const { alertsView, setSavedAlertsView } = useConsoleNav(location, navigate);
      return (
        <>
          <AlertWorkspaceNav view={alertsView} />
          <button type="button" onClick={() => setSavedAlertsView('incidents')}>Load saved preference</button>
        </>
      );
    }

    api.getBackends.mockResolvedValue([]);
    render(<MemoryRouter initialEntries={['/app/alerts/incidents']}><Workspace /></MemoryRouter>);
    expect(screen.getByRole('link', { name: 'Incidents' })).toHaveAttribute('aria-current', 'page');
    fireEvent.click(screen.getByRole('link', { name: 'Warnings' }));
    fireEvent.click(screen.getByRole('button', { name: 'Load saved preference' }));
    expect(screen.getByRole('link', { name: 'Warnings' })).toHaveAttribute('aria-current', 'page');
    fireEvent.click(screen.getByRole('link', { name: 'Active alerts' }));
    expect(screen.getByRole('link', { name: 'Active alerts' })).toHaveAttribute('aria-current', 'page');
  });
});

describe('stored replay', () => {
  function showReplay(frames) {
    api.getBackends.mockResolvedValue([{ backend_id: 'qpu' }]);
    api.getReplayTimeline.mockResolvedValue({ frame_count: frames.length, frames });
    render(
      <MemoryRouter initialEntries={['/app/telemetry/replay?backend=qpu']}>
        <ThemeProvider><TemporalReplay /></ThemeProvider>
      </MemoryRouter>,
    );
  }

  it('explains a single stored frame and flags a future timestamp', async () => {
    showReplay([{ at: new Date(Date.now() + 5.5 * 3600000).toISOString() }]);
    expect(await screen.findByText(/Only one telemetry sample is stored/)).toBeInTheDocument();
    expect(screen.getByText(/timestamp is ahead of the current time/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Play' })).toBeDisabled();
    expect(screen.getByRole('slider')).toBeDisabled();
  });

  it('starts on the newest stored frame and can step backward', async () => {
    const now = Date.now();
    showReplay([{ at: new Date(now - 600000).toISOString() }, { at: new Date(now - 300000).toISOString() }]);
    await screen.findByText(/Frame 2\/2/);
    fireEvent.click(screen.getByRole('button', { name: 'Previous frame' }));
    expect(screen.getByText(/Frame 1\/2/)).toBeInTheDocument();
  });
});
