import React, { useMemo } from 'react';
import { Download } from 'lucide-react';
import { QtECharts } from '../../components/observability/QtECharts.jsx';
import { useTheme } from '../../components/ui/ThemeProvider';
import { baseTooltip, chartLabelStyle, getChartSemanticColors, getChartTheme } from '../../components/observability/chartTheme.js';
import { projectName } from './shared.js';

export function Usage({ usage, days, onDays, onExport }) {
  const { resolved } = useTheme();
  const isDark = resolved === 'dark';
  const option = useMemo(() => {
    const theme = getChartTheme(isDark);
    const colors = getChartSemanticColors();
    const rows = usage?.daily || [];
    const axis = { axisLabel: chartLabelStyle(isDark, 11), splitLine: { lineStyle: { color: theme.splitColor } } };
    return {
      tooltip: { ...baseTooltip(isDark), trigger: 'axis' },
      legend: { bottom: 0, textStyle: chartLabelStyle(isDark, 11) },
      grid: { left: 48, right: 48, top: 30, bottom: 56 },
      xAxis: { type: 'category', data: rows.map((r) => r.date), ...axis },
      yAxis: [
        { type: 'value', name: 'hours', ...axis },
        { type: 'value', name: 'jobs', ...axis, splitLine: { show: false } },
      ],
      series: [
        { name: 'Booked hours used', type: 'bar', barMaxWidth: 22, itemStyle: { color: colors.series }, data: rows.map((r) => r.booked_hours) },
        { name: 'Jobs', type: 'line', yAxisIndex: 1, itemStyle: { color: colors.warn }, data: rows.map((r) => r.jobs) },
      ],
    };
  }, [usage, isDark]);

  return (
    <div className="gv-stack">
      <section className="card gv-card" aria-label="Usage by day">
        <header className="gv-card__head">
          <h3>Usage by day</h3>
          <div className="gv-inline">
            <select value={days} onChange={(e) => onDays(Number(e.target.value))} aria-label="Period">
              <option value={7}>Last 7 days</option><option value={30}>Last 30 days</option><option value={90}>Last 90 days</option><option value={366}>Last year</option>
            </select>
            <button type="button" className="btn btn-secondary btn--xs" onClick={onExport}><Download size={14} aria-hidden /> CSV</button>
          </div>
        </header>
        {usage?.daily?.length ? <QtECharts option={option} style={{ height: 280, width: '100%' }} notMerge /> : <p className="gv-empty">Nothing metered in this period.</p>}
      </section>
      <section className="card gv-card" aria-label="Usage by project">
        <header className="gv-card__head">
          <h3>By project</h3>
          {!usage?.priced && <span className="gv-note">Set a rate card to see cost estimates.</span>}
        </header>
        <div className="gv-scroll">
          <table className="gv-table">
            <thead><tr><th>Project</th><th className="num">Booked hours used</th><th className="num">Jobs</th><th className="num">QPU seconds</th><th className="num">Shots</th><th className="num">Estimate</th></tr></thead>
            <tbody>
              {(usage?.projects || []).map((p) => (
                <tr key={p.project_id}>
                  <td>{projectName(p.project_id)}</td>
                  <td className="num">{p.booked_hours}</td>
                  <td className="num">{p.jobs}</td>
                  <td className="num">{p.qpu_seconds}</td>
                  <td className="num">{p.shots || '—'}</td>
                  <td className="num">{p.estimated_cost == null ? '—' : `${usage.currency} ${p.estimated_cost.toLocaleString('en-IN')}`}</td>
                </tr>
              ))}
              {!usage?.projects?.length && <tr><td colSpan={6} className="gv-empty">Nothing metered in this period.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
