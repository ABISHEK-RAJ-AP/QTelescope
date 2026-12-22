import { useMemo } from 'react';
import { ExpandableChart } from '../../components/observability/ExpandableChart.jsx';
import { getChartTheme, baseTooltip } from '../../components/observability';
import { getChartSemanticColors } from '../../components/observability/chartTheme.js';
import { formatISTTime } from '../../utils/time';
import { fmt } from './topologyHelpers.js';

export function QubitHistoryChart({ history, metric, isDark }) {
  const th = getChartTheme(isDark);
  const sem = getChartSemanticColors();

  const option = useMemo(() => {
    if (!history?.length) return null;
    const metricKey = metric === 't1' ? 't1_us' : metric === 't2' ? 't2_us' : 'readout_error';
    const pts = history.filter((h) => h[metricKey] != null);
    if (!pts.length) return null;

    return {
      animation: false,
      grid: { left: 48, right: 12, top: 10, bottom: 36 },
      tooltip: {
        ...baseTooltip(isDark),
        trigger: 'axis',
        formatter: (params) => {
          const p = params[0];
          return `${p.axisValue}<br/>${p.seriesName}: ${fmt(p.value, 3)}`;
        },
      },
      xAxis: {
        type: 'category',
        data: pts.map((h) => h.collected_at ? formatISTTime(h.collected_at).slice(0, 16) : '—'),
        axisLabel: { color: th.textColor, fontSize: 9, interval: 'auto', rotate: 25 },
        axisLine: { lineStyle: { color: th.axisLine } },
      },
      yAxis: {
        type: 'value',
        axisLabel: { color: th.textColor, fontSize: 9 },
        splitLine: { lineStyle: { color: th.splitColor } },
      },
      series: [{
        name: metric.toUpperCase(),
        type: 'line',
        data: pts.map((h) => h[metricKey]),
        smooth: true,
        showSymbol: pts.length < 20,
        lineStyle: { color: sem.accent, width: 2 },
        itemStyle: { color: sem.accent },
        areaStyle: { color: `${sem.accent}22` },
      }],
    };
  }, [history, metric, th, isDark, sem]);

  if (!option) return <p className="topo-hist-empty">No historical data for {metric.toUpperCase()}.</p>;
  return <ExpandableChart title="Qubit history" option={option} height={200} notMerge />;
}

/** Calibration comparison panel */
