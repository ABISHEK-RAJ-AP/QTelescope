import React from 'react';
import { cleanup, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterAll, afterEach, beforeAll, expect, it, vi } from 'vitest';
import { ThemeProvider } from '../components/ui/ThemeProvider.jsx';
import { api } from '../services/api';
import { BackendDetails } from './BackendDetails.jsx';

vi.mock('../services/api', () => ({
  api: {
    getBackendDetail: vi.fn(),
    getBackendStatus: vi.fn(),
    getBackendQubits: vi.fn(),
    getBackendCalibration: vi.fn(),
    getCalibrationHistory: vi.fn(),
    getBackendConnectivity: vi.fn(),
    getJobs: vi.fn(),
    getBackendQueue: vi.fn(),
    getBackendTelemetry: vi.fn(),
    getHealthVector: vi.fn(),
    getBackendAvailability: vi.fn(),
    getBackendCalibrationCadence: vi.fn(),
    getIngestionQuality: vi.fn().mockResolvedValue(null),
  },
  fetchApi: vi.fn().mockResolvedValue([]),
}));
vi.mock('../components/observability/QtECharts.jsx', () => ({ QtECharts: () => null }));

beforeAll(() => vi.stubGlobal('React', React));
afterEach(cleanup);
afterAll(() => vi.unstubAllGlobals());

it('renders Execution jobs with current, legacy, and unlabelled metadata', async () => {
  api.getBackendDetail.mockResolvedValue({
    backend_id: 'qpu', backend_name: 'Test QPU', provider_id: 'ibm_quantum', qubit_count: 2,
  });
  api.getJobs.mockResolvedValue([
    { job_id: 'current', status: 'COMPLETED', runtime: 0, job_labels: ['Batch', 'VQE'], tags: { labels: ['Old label'], source: 'simulated' } },
    { job_id: 'legacy', status: 'COMPLETED', tags: ['Legacy'] },
    { job_id: 'nested', status: 'COMPLETED', job_labels: 'invalid', tags: { labels: ['Nested', null, { invalid: true }, ''] } },
    { job_id: 'unlabelled', status: 'QUEUED', tags: { source: 'simulated' } },
    { job_id: 'missing', status: 'QUEUED' },
  ]);
  render(<MemoryRouter><ThemeProvider><BackendDetails backendId="qpu" workspaceTab="execution" /></ThemeProvider></MemoryRouter>);

  const table = await screen.findByRole('table', { name: 'Recent jobs' });
  const row = (id) => within(within(table).getByRole('row', { name: new RegExp(`^${id}\\b`) }));
  expect(row('current').getByRole('cell', { name: 'Batch, VQE' })).toBeInTheDocument();
  expect(row('current').getByRole('cell', { name: '0.0 s' })).toBeInTheDocument();
  expect(row('legacy').getByRole('cell', { name: 'Legacy', exact: true })).toBeInTheDocument();
  expect(row('nested').getByRole('cell', { name: 'Nested', exact: true })).toBeInTheDocument();
  expect(row('unlabelled').getByRole('cell', { name: 'No labels' })).toBeInTheDocument();
  expect(row('missing').getByRole('cell', { name: 'No labels' })).toBeInTheDocument();
  expect(table).not.toHaveTextContent(/simulated|Old label/);
});
