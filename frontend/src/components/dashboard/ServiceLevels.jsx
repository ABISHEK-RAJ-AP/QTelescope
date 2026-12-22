import React, { useEffect, useMemo, useState } from 'react';
import { api } from '../../services/api';
import { QtECharts } from '../observability/QtECharts.jsx';
import { getChartTheme, baseTooltip, getChartSemanticColors } from '../observability/chartTheme.js';
import { useTheme } from '../ui/ThemeProvider';
import { Empty } from '../ui/Empty.jsx';
import './ServiceLevels.css';

const span = (s) => (s >= 3600 ? `${(s / 3600).toFixed(1)} h` : s >= 60 ? `${(s / 60).toFixed(1)} min` : `${Math.round(s)} s`);
const show = (v, format) => (v == null ? <Empty /> : format ? format(v) : v);

const COLUMNS = [
  ['Healthy qubits', 'Qubits passing health thresholds, of those with enough data to score', (r) => (r.healthy_qubits == null ? <Empty /> : `${r.healthy_qubits}/${r.scored_qubits}`)],
  ['Largest group', 'Most healthy qubits joined by couplers', (r) => show(r.largest_group)],
  ['Availability', 'Operational share of sampled time. Gaps in sampling count as neither up nor down', (r) => show(r.availability_pct, (v) => <>{v.toFixed(1)}%<small>{Math.round(r.coverage_pct)}% sampled</small></>)],
  ['Outages', 'Separate periods seen as not operational', (r) => (r.availability_pct == null ? <Empty /> : r.outage_count)],
  ['Repair time', 'Average length of finished outages', (r) => show(r.mttr_seconds, span)],
  ['Jobs', 'Jobs submitted in the period', (r) => r.jobs],
  ['Success', 'Completed out of completed plus failed', (r) => show(r.success_pct, (v) => `${v}%`)],
  ['Queue wait', 'Median and longest time from submit to start', (r) => show(r.queue_wait_median_s, (v) => <>{span(v)}<small>longest {span(r.queue_wait_max_s)}</small></>)],
];

export function ServiceLevels() {
  const [days, setDays] = useState(7);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const { resolved } = useTheme();

  useEffect(() => {
    let live = true;
    setError('');
    api.getServiceLevels(days)
      .then((d) => live && setData(d))
      .catch((e) => live && setError(e.message || 'Could not load service levels.'));
    return () => { live = false; };
  }, [days]);

  const option = useMemo(() => {
    if (!data?.daily?.some((d) => d.completed || d.failed)) return null;
    const t = getChartTheme(resolved === 'dark');
    const colors = getChartSemanticColors(resolved === 'dark');
    const bar = (name, key, color) => ({ name, type: 'bar', stack: 'jobs', barMaxWidth: 28, itemStyle: { color }, data: data.daily.map((d) => d[key]) });
    return {
      tooltip: { ...baseTooltip(t), trigger: 'axis' },
      legend: { top: 0, textStyle: { color: t.textColor } },
      grid: { left: 40, right: 12, top: 32, bottom: 28 },
      xAxis: { type: 'category', data: data.daily.map((d) => d.date.slice(5).split('-').reverse().join('/')), axisLabel: { color: t.textColor, hideOverlap: true } },
      yAxis: { type: 'value', minInterval: 1, axisLabel: { color: t.textColor }, splitLine: { lineStyle: { color: t.splitColor } } },
      series: [bar('Completed', 'completed', colors.healthy), bar('Failed', 'failed', colors.critical)],
    };
  }, [data, resolved]);

  return (
    <section className="card sl" aria-labelledby="sl-title">
      <header className="sl__head">
        <h2 id="sl-title">Service levels</h2>
        <select aria-label="Service level period" value={days} onChange={(e) => setDays(Number(e.target.value))}>
          {[1, 7, 30, 90].map((d) => <option key={d} value={d}>{d === 1 ? 'Last 24 hours' : `Last ${d} days`}</option>)}
        </select>
      </header>
      {error ? <p role="alert">{error}</p> : !data ? <p>Loading…</p> : (
        <>
          <div className="sl__scroll">
            <table className="custom-table">
              <thead><tr><th scope="col">Backend</th>{COLUMNS.map(([h, hint]) => <th key={h} scope="col" title={hint}>{h}</th>)}</tr></thead>
              <tbody>
                {data.backends.map((r) => (
                  <tr key={r.backend_id}><th scope="row">{r.backend_name}</th>{COLUMNS.map(([h, , cell]) => <td key={h}>{cell(r)}</td>)}</tr>
                ))}
              </tbody>
            </table>
          </div>
          {option ? (
            <>
              <h3 className="sl__sub">Jobs per day</h3>
              <QtECharts option={option} style={{ height: 220, width: '100%' }} />
            </>
          ) : null}
        </>
      )}
    </section>
  );
}
