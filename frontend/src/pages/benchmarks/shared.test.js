import { describe, expect, it } from 'vitest';
import { formatMetric, parseResultsCsv, suppression } from './shared.js';

describe('suppression', () => {
  const row = (distance, value) => ({ backend_id: 'b', decoder: 'd', distance, value, measured_at: '2026-01-01' });
  it('divides consecutive distances only', () => {
    const [g] = suppression([row(3, 0.02), row(5, 0.01), row(9, 0.001)]);
    expect(g.factors).toEqual([{ from: 3, to: 5, value: 2 }]);
  });
});

describe('parseResultsCsv', () => {
  it('reads numbers and flags', () => {
    const [r] = parseResultsCsv('kind,backend_id,name,value,measured_at,higher_is_better\nbenchmark,b,EPLG,0.01,2026-01-01,no');
    expect(r).toMatchObject({ value: 0.01, higher_is_better: false });
  });
  it('names the bad line', () => {
    expect(() => parseResultsCsv('kind,backend_id,name,value,measured_at\nbenchmark,b,x,abc,2026-01-01')).toThrow('Line 2');
  });
});

describe('formatMetric', () => {
  it('keeps missing distinct from zero', () => {
    expect(formatMetric('error_2q', null)).toBe('—');
    expect(formatMetric('error_2q', 0)).toBe('0.00%');
  });
});

it('does not compare results from different codes or decoder settings', () => {
  const row = (distance, code, decoder_setup) => ({ backend_id: 'b', decoder: 'm', code, decoder_setup, distance, value: 0.01, measured_at: '2026-01-01' });
  const groups = suppression([row(3, 'surface', 'a'), row(5, 'other', 'a'), row(5, 'surface', 'b')]);
  expect(groups).toHaveLength(3);
  expect(groups.flatMap((g) => g.factors)).toHaveLength(0);
});
