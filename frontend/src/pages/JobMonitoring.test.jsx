import React from 'react';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterAll, afterEach, beforeAll, expect, it, vi } from 'vitest';
import { JobMonitoring } from './JobMonitoring.jsx';
import { ThemeProvider } from '../components/ui/ThemeProvider.jsx';
import { api, fetchApi } from '../services/api';

vi.mock('../services/api', () => ({
  api: { getJobTimingAnalytics: vi.fn(), getJobFailureAnalytics: vi.fn(), getBackends: vi.fn() },
  fetchApi: vi.fn(),
}));
vi.mock('../components/observability/QtECharts.jsx', () => ({ QtECharts: () => null }));

beforeAll(() => vi.stubGlobal('React', React));
afterEach(cleanup);
afterAll(() => vi.unstubAllGlobals());

function showJobs(jobs, timing) {
  api.getBackends.mockResolvedValue([{ backend_id: 'qpu', backend_name: 'Test QPU' }]);
  api.getJobFailureAnalytics.mockResolvedValue(null);
  api.getJobTimingAnalytics.mockResolvedValue(timing);
  fetchApi.mockImplementation(async (path) => (path.includes('calibration-context') ? {} : jobs));
  render(<MemoryRouter><ThemeProvider><JobMonitoring /></ThemeProvider></MemoryRouter>);
}

it('distinguishes a timing API error from a true lack of samples', async () => {
  showJobs([], { degraded: true, by_backend: [] });
  expect(await screen.findByText('Timing analytics could not be loaded.')).toBeInTheDocument();
  expect(screen.queryByText('No timing samples')).not.toBeInTheDocument();
});

it('shows stored runtime coverage even when queue timestamps are absent', async () => {
  const runtime = { count: 1, p50_s: 4 };
  const queueWait = { count: 0, p50_s: null };
  showJobs([{ job_id: 'job1', backend_id: 'qpu', status: 'COMPLETED', runtime: 4,
    submitted_at: '2025-01-01T17:30:00+05:30', runtime_source: 'recorded',
    job_labels: 'invalid', tags: { source: 'simulated', labels: ['Batch run'] } }],
  { sample_jobs: 1, runtime, queue_wait: queueWait, by_backend: [{ backend_id: 'qpu', runtime, queue_wait: queueWait }] });

  const chart = (await screen.findByRole('link', { name: /Queue vs execution/ })).closest('section');
  expect(within(chart).getByRole('button', { name: /Expand chart/ })).toBeInTheDocument();
  expect(within(chart).getByText('0 queue · 1 runtime')).toBeInTheDocument();
  expect(within(screen.getByRole('table', { name: 'Jobs' })).getByText('4.0s')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Open job job1' }));
  const detail = await screen.findByRole('dialog');
  expect(within(detail).getByText(/05:30:00 pm IST/i)).toBeInTheDocument();
  expect(within(detail).getByText('Recorded duration')).toBeInTheDocument();
  expect(within(detail).getByText('Batch run')).toBeInTheDocument();
  expect(detail).not.toHaveTextContent(/simulated/i);
});
