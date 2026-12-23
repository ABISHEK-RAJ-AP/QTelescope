import React, { useEffect, useMemo, useState } from 'react';
import { api } from '../../services/api';
import { QtECharts } from '../observability/QtECharts.jsx';
import { getChartTheme, baseTooltip, getChartSemanticColors } from '../observability/chartTheme.js';
import { useTheme } from '../ui/ThemeProvider';
import { Empty } from '../ui/Empty.jsx';
import './ServiceLevels.css';

const span = (s) => (s >= 3600 ? `${(s / 3600).toFixed(1)} h` : s >= 60 ? `${(s / 60).toFixed(1)} min` : `${Math.round(s)} s`);
const show = (v, format) => (v == null ? <Empty /> : format ? format(v) : v);

const PERIODS = [[1, '24 h'], [7, '7 days'], [30, '30 days'], [90, '90 days']];
const tone = (pct, good, fair) => (pct == null ? '' : pct >= good ? ' is-good' : pct >= fair ? ' is-fair' : ' is-poor');

function Stat({ label, hint, value, sub }) {
  return (
    <div title={hint}>
      <dt>{label}</dt>
      <dd>{value}{sub ? <small>{sub}</small> : null}</dd>
    </div>
  );
}

function BackendLevels({ r }) {
  return (
    <article className="sl-card" aria-label={r.backend_name}>
      <header>
        <h3>{r.backend_name}</h3>
      </header>
      <div className={`sl-hero${tone(r.availability_pct, 99, 95)}`} title="Operational share of sampled time. Gaps in sampling count as neither up nor down">
        <b>{r.availability_pct == null ? <Empty /> : `${r.availability_pct.toFixed(1)}%`}</b>
        <span>available{r.coverage_pct != null ? ` · ${Math.round(r.coverage_pct)}% sampled` : ''}</span>
        <div className="sl-meter" aria-hidden><i style={{ width: `${r.availability_pct || 0}%` }} /></div>
      </div>
      <dl>
        <Stat label="Healthy qubits" hint="Qubits passing health thresholds, of those with enough data to score" value={r.healthy_qubits == null ? <Empty /> : `${r.healthy_qubits}/${r.scored_qubits}`} />
        <Stat label="Largest group" hint="Most healthy qubits joined by couplers" value={show(r.largest_group)} />
        <Stat label="Success" hint="Completed out of completed plus failed" value={show(r.success_pct, (v) => `${v}%`)} />
        <Stat label="Jobs" hint="Jobs submitted in the period" value={r.jobs} />
        <Stat label="Queue wait" hint="Median and longest time from submit to start" value={show(r.queue_wait_median_s, span)} sub={r.queue_wait_max_s != null ? `max ${span(r.queue_wait_max_s)}` : null} />
        <Stat label="Outages" hint="Separate periods seen as not operational, and their average length" value={r.availability_pct == null ? <Empty /> : r.outage_count} sub={r.mttr_seconds != null ? `${span(r.mttr_seconds)} to repair` : null} />
      </dl>
    </article>
  );
}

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

  const sum = (key) => (data?.daily || []).reduce((total, d) => total + (d[key] || 0), 0);

  return (
    <section className="card sl" aria-labelledby="sl-title">
      <header className="sl__head">
        <h2 id="sl-title">Service levels</h2>
        <div className="sl-periods" role="group" aria-label="Service level period">
          {PERIODS.map(([d, label]) => <button key={d} type="button" aria-pressed={days === d} onClick={() => setDays(d)}>{label}</button>)}
        </div>
      </header>
      {error ? <p role="alert">{error}</p> : !data ? <p>Loading…</p> : (
        <>
          <div className="sl-grid">
            {data.backends.map((r) => <BackendLevels key={r.backend_id} r={r} />)}
          </div>
          {option ? (
            <div className="sl-jobs">
              <header>
                <h3 className="sl__sub">Jobs per day</h3>
                <span><b>{sum('completed')}</b> completed · <b>{sum('failed')}</b> failed</span>
              </header>
              <QtECharts option={option} style={{ height: 190, width: '100%' }} />
            </div>
          ) : null}
        </>
      )}
    </section>
  );
}
