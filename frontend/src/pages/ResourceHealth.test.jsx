import React from 'react';
import { cleanup, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterAll, afterEach, beforeAll, expect, it, vi } from 'vitest';
import { ThemeProvider } from '../components/ui/ThemeProvider.jsx';
import { api } from '../services/api';
import { ResourceHealth } from './ResourceHealth.jsx';

vi.mock('../services/api', () => ({
  peekApiCache: () => undefined,
  api: {
    getHealthVector: vi.fn(),
    getHealthExplainQubit: vi.fn(),
    getQubitHistory: vi.fn(),
    getQubitDetail: async () => ({}),
  },
}));
vi.mock('../components/observability/QtECharts.jsx', () => ({
  QtECharts: ({ option }) => <span>{option.series.map((s) => s.name).join(' / ')} chart</span>,
}));

beforeAll(() => vi.stubGlobal('React', React));
afterEach(cleanup);
afterAll(() => vi.unstubAllGlobals());

function showQubit(components, history) {
  const qubit = { qubit_index: 0, state: 'YELLOW', confidence: 'high' };
  api.getHealthVector.mockResolvedValue({
    backends: [{ backend_id: 'rigetti', backend_name: 'Rigetti', router: 'YELLOW', counts: { YELLOW: 1 }, qubits: [qubit] }],
  });
  api.getHealthExplainQubit.mockResolvedValue({ components });
  api.getQubitHistory.mockResolvedValue(history);
  render(
    <MemoryRouter initialEntries={['/app/resources/health?backend=rigetti&qubit=0']}>
      <ThemeProvider><ResourceHealth /></ThemeProvider>
    </MemoryRouter>,
  );
}

it('shows T2, textual confidence and near-unity fidelity in the drawer', async () => {
  showQubit([
    { id: 't2', label: 'T2 coherence', value: 18.11, unit: 'µs', status: 'INPUT' },
    { id: 'F_limit', label: 'F_limit', value: 0.9999999641807504, status: 'OK' },
    { id: 'confidence', label: 'Confidence', value: 'high', status: 'OK' },
  ], [{ timestamp: '2026-12-22T09:00:00+00:00', t2: 18.11 }]);
  const modal = within(await screen.findByRole('dialog'));
  expect(await modal.findByText('18.110 µs')).toBeInTheDocument();
  expect(modal.getByText('0.999999964')).toBeInTheDocument();
  expect(modal.getByText('High', { selector: 'b' })).toBeInTheDocument();
  expect(modal.getByText('T2 chart')).toBeInTheDocument();
});

it('keeps missing T2 distinct from plotted T1 history', async () => {
  showQubit(
    [{ id: 't2', label: 'T2 coherence', value: null, unit: 'µs', status: 'MISSING' }],
    [{ timestamp: '2026-12-22T09:00:00Z', t1: 53.08, t2: null }],
  );
  const modal = within(await screen.findByRole('dialog'));
  expect(await modal.findByText('MISSING')).toBeInTheDocument();
  expect(modal.queryByText('— µs')).toBeNull();
  expect(modal.getByText('T1 chart')).toBeInTheDocument();
  expect(modal.getByText('No stored T2 samples in this history.')).toBeInTheDocument();
});
