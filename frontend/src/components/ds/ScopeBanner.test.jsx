import React from 'react';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ScopeBanner } from './ScopeBanner.jsx';

describe('ScopeBanner', () => {
  it('shows plain-string items, so the mock data warning is never an empty box', () => {
    render(<ScopeBanner items={['Mock catalog enabled', { term: 'Mode', detail: 'simulated' }]} />);
    expect(screen.getByText('Mock catalog enabled')).toBeTruthy();
    expect(screen.getByText('simulated')).toBeTruthy();
  });
});
