/** Distinguish queue depth from telemetry vs job table QUEUED counts (PRD-006). */

export const QUEUE_TELEMETRY_LABEL = 'Pending jobs (queue telemetry)';
export const QUEUE_TELEMETRY_HINT = 'From latest backend telemetry snapshot — not the same as Jobs page QUEUED count.';
export const QUEUE_TELEMETRY_AXIS = 'pending (telemetry)';
export const KPI_PENDING_HINT = 'Total pending jobs across the fleet, from each backend’s latest telemetry reading.';

export function queueChartQuestion() {
  return 'Depth from latest backend telemetry per backend — compare Jobs for execution QUEUED/RUNNING.';
}

/** Single label helper for KPIs and charts (PRD-006). */
export function queueTelemetryLabel(kind = 'pending') {
  if (kind === 'axis') return QUEUE_TELEMETRY_AXIS;
  if (kind === 'kpi') return 'Pending jobs (telemetry)';
  return QUEUE_TELEMETRY_LABEL;
}