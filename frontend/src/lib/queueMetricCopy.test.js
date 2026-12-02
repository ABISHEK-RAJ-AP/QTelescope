import { describe, expect, it } from 'vitest';
import {
  KPI_PENDING_HINT,
  QUEUE_TELEMETRY_AXIS,
  queueChartQuestion,
  queueTelemetryLabel,
} from './queueMetricCopy.js';

describe('queueTelemetryLabel', () => {
  it('returns KPI wording', () => {
    expect(queueTelemetryLabel('kpi')).toBe('Pending jobs (telemetry)');
  });

  it('returns axis wording', () => {
    expect(queueTelemetryLabel('axis')).toBe(QUEUE_TELEMETRY_AXIS);
  });

  it('defaults to full telemetry label', () => {
    expect(queueTelemetryLabel()).toMatch(/telemetry/i);
  });
});

describe('queue metric copy', () => {
  it('distinguishes telemetry from jobs table', () => {
    expect(KPI_PENDING_HINT).toMatch(/telemetry/i);
    expect(queueChartQuestion()).toMatch(/Jobs/i);
  });
});