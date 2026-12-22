import React from 'react';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterAll, afterEach, beforeAll, expect, it, vi } from 'vitest';
import { DataSourceBadge } from '../components/observability/DataSourceBadge.jsx';
import { ProvenanceChip } from '../components/observability/ProvenanceChip.jsx';
import { BackendInventory } from './BackendInventory.jsx';

vi.mock('../services/api', () => ({
  api: {
    getBackends: async () => [
      { backend_id: 'ibm_brisbane', backend_name: 'IBM Brisbane', provider_id: 'ibm_quantum' },
      { backend_id: 'ionq_forte', backend_name: 'IonQ Forte', provider_id: 'ionq_quantum' },
      { backend_id: 'rigetti_cepheus', backend_name: 'Rigetti Cepheus', provider_id: 'rigetti_quantum' },
    ],
    getHealthVector: async () => ({ backends: [] }),
    getQueues: async () => [],
    getAlertsSummary: async () => ({ by_backend: {} }),
    getBackendsStatusAll: async () => [],
  },
  peekApiCache: () => undefined,
  invalidateApiGetCache: vi.fn(),
  fetchApi: async () => ({
    collectors: { providers: [
      { provider_id: 'ibm_quantum', lineage: 'simulated' },
      { provider_id: 'ionq_quantum', lineage: 'mock_catalog' },
      { provider_id: 'rigetti_quantum', lineage: 'live' },
    ] },
  }),
}));

beforeAll(() => vi.stubGlobal('React', React));
afterEach(cleanup);
afterAll(() => vi.unstubAllGlobals());

it('keeps demo-sourced backends in both inventory layouts without source badges', async () => {
  render(<MemoryRouter><BackendInventory /></MemoryRouter>);
  const source = await screen.findByRole('combobox', { name: 'Source' });
  expect(await within(source).findByRole('option', { name: 'Live ingest' })).toBeTruthy();
  expect(within(source).getAllByRole('option')).toHaveLength(2);
  for (const layout of ['Table', 'Grid']) {
    fireEvent.click(screen.getByTitle(layout));
    expect(screen.getByRole('button', { name: 'Preview IBM Brisbane' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Preview IonQ Forte' })).toBeTruthy();
    expect(screen.queryAllByText(/^(simulated|demo catalog)$/i)).toHaveLength(0);
  }
  expect(screen.getByText('Live ingest', { selector: 'span' })).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Preview IBM Brisbane' }));
  const preview = await screen.findByRole('dialog', { name: 'IBM Brisbane' });
  expect(within(preview).queryByText('Data source')).toBeNull();
});

it('suppresses synthetic provenance at the shared badge boundary', () => {
  render(
    <>
      <DataSourceBadge kind="simulated" showDemo />
      <DataSourceBadge kind="simulated:ibm_quantum" />
      <DataSourceBadge kind="mock-catalog" showDemo />
      <ProvenanceChip kind="simulated:param_hpc" compact />
      <ProvenanceChip kind="mock-catalog" detail="Catalog source" />
      <DataSourceBadge kind="live" showHelp={false} />
    </>,
  );
  expect(screen.getByText('Live')).toBeTruthy();
  expect(screen.queryAllByText(/^(simulated|demo catalog|unknown)$/i)).toHaveLength(0);
  expect(screen.queryByLabelText(/unknown data|source or freshness/i)).toBeNull();
  expect(screen.queryByText('Catalog source')).toBeNull();
});
