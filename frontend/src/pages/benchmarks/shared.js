export const METRICS = {
  error_2q: { label: '2-qubit gate error', unit: '%', better: 'low' },
  error_1q: { label: '1-qubit gate error', unit: '%', better: 'low' },
  readout_error: { label: 'Readout error', unit: '%', better: 'low' },
  t1_us: { label: 'T1', unit: 'µs', better: 'high' },
  t2_us: { label: 'T2', unit: 'µs', better: 'high' },
};

export function formatMetric(key, value) {
  if (value == null) return '—';
  if (METRICS[key].unit === '%') return `${(value * 100).toPrecision(3)}%`;
  return value >= 1e6 ? `${(value / 1e6).toPrecision(3)} s` : `${value.toPrecision(3)} µs`;
}

/**
 * Error suppression between consecutive code distances: rate(d) / rate(d + 2).
 * Above 1 means a bigger code is helping. Uses the newest result per distance.
 */
export function suppression(rows) {
  const groups = {};
  for (const r of rows) {
    const key = JSON.stringify([r.backend_id, r.code || '', r.decoder || 'unnamed', r.decoder_setup || '']);
    groups[key] ||= {};
    const at = groups[key][r.distance];
    if (!at || at.measured_at < r.measured_at) groups[key][r.distance] = r;
  }
  return Object.entries(groups).map(([key, byDistance]) => {
    const [backend_id, code, decoder, setup] = JSON.parse(key);
    const points = Object.values(byDistance).sort((a, b) => a.distance - b.distance);
    const factors = points.slice(1).flatMap((p, i) => (p.distance - points[i].distance === 2 && p.value > 0
      ? [{ from: points[i].distance, to: p.distance, value: points[i].value / p.value }] : []));
    return { backend_id, code, decoder, setup, points, factors };
  });
}

export const CSV_HEADER = 'kind,backend_id,name,value,unit,higher_is_better,measured_at,source,distance,rounds,decoder,latency_us,code,decoder_setup,shots';

/** Plain CSV: no quoted commas. Returns rows ready to send; throws with the line number. */
export function parseResultsCsv(text) {
  const lines = text.split(/\r?\n/).filter((l) => l.trim());
  if (lines.length < 2) throw new Error('Add a header line and at least one result.');
  const head = lines[0].split(',').map((h) => h.trim());
  for (const need of ['kind', 'backend_id', 'name', 'value', 'measured_at']) {
    if (!head.includes(need)) throw new Error(`The header is missing "${need}".`);
  }
  return lines.slice(1).map((line, i) => {
    const cells = line.split(',').map((c) => c.trim());
    if (cells.length > head.length) throw new Error(`Line ${i + 2}: more values than columns (commas inside a value are not supported).`);
    const row = {};
    head.forEach((h, j) => { if (cells[j]) row[h] = cells[j]; });
    for (const k of ['value', 'distance', 'rounds', 'latency_us', 'shots']) {
      if (row[k] === undefined) continue;
      row[k] = Number(row[k]);
      if (!Number.isFinite(row[k])) throw new Error(`Line ${i + 2}: ${k} is not a number.`);
    }
    if (row.higher_is_better !== undefined) row.higher_is_better = !/^(false|0|no)$/i.test(row.higher_is_better);
    return row;
  });
}
