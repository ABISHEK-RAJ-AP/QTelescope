import React from 'react';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterAll, afterEach, beforeAll, expect, it, vi } from 'vitest';
import { QueueMonitoring } from './QueueMonitoring.jsx';
import { ThemeProvider } from '../components/ui/ThemeProvider.jsx';
import { api } from '../services/api';

vi.mock('../services/api', () => ({
  api: { getQueues: vi.fn(), getQueueAnalytics: vi.fn(), getQueueSubmitHeatmap: vi.fn() },
  fetchApi: vi.fn(),
}));
vi.mock('../components/observability/QtECharts.jsx', () => ({ QtECharts: () => null }));

beforeAll(() => vi.stubGlobal('React', React));
afterEach(cleanup);
afterAll(() => vi.unstubAllGlobals());

function showQueues(path = '/app/execution/queues') {
  api.getQueues.mockResolvedValue([]);
  api.getQueueAnalytics.mockResolvedValue(null);
  render(<MemoryRouter initialEntries={[path]}><ThemeProvider><QueueMonitoring /></ThemeProvider></MemoryRouter>);
}

it('shows stored history by default and preserves a measured zero', async () => {
  api.getQueueSubmitHeatmap.mockImplementation(async (_, days) => ({
    cells: days === 90 ? [{ hour: 9, dow: 1, pending_mean: 0, samples: 1 }] : [],
  }));
  showQueues();
  const heading = await screen.findByRole('heading', { name: 'Queue depth by time of week' });
  const chart = within(heading.closest('section'));
  expect(chart.getByText('1 sampled slot')).toBeInTheDocument();
  expect(chart.getByRole('cell', { name: '0' })).toBeInTheDocument();
  fireEvent.change(chart.getByRole('combobox', { name: 'Queue heatmap time range' }), { target: { value: '14' } });
  expect(await chart.findByText('No queue depth recorded in the last 14 days.')).toBeInTheDocument();
  expect(api.getQueueSubmitHeatmap).toHaveBeenLastCalledWith(null, 14);
});

it('lets operators return to fleet history when a backend reports no depth', async () => {
  api.getQueueSubmitHeatmap.mockImplementation(async (backend) => ({
    cells: backend ? [] : [{ hour: 9, dow: 1, pending_mean: 7, samples: 2 }],
  }));
  showQueues('/app/execution/queues?backend=rigetti');
  fireEvent.click(await screen.findByRole('button', { name: 'View fleet history' }));
  expect(await screen.findByText('1 sampled slot')).toBeInTheDocument();
  expect(api.getQueueSubmitHeatmap).toHaveBeenLastCalledWith(null, 90);
});
