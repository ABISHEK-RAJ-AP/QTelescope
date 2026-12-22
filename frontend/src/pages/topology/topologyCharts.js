import { getChartTheme, baseTooltip } from '../../components/observability';
import { getChartInkColor, getChartSemanticColors } from '../../components/observability/chartTheme.js';
import { distributionStats, heatColor, scaleRatio, sciFmt } from '../../lib/calibrationScale.js';
import { CALIBRATION_MODES, STATE_SYMBOL, stateColors, fmt, fmtUs, qubitMetricValue, metricColor } from './topologyHelpers.js';

export function buildGraphOption({ qubits, positions, graph, colorMode, isDark, selectedId, big, neighbors, qStats, linkStats }) {
    if (!qubits.length) return null;
    const th = getChartTheme(isDark);
    const data = qubits.map((q, i) => ({
      id: q.id, name: `Q${q.qubit_index}`, x: positions[i]?.[0] ?? 0, y: positions[i]?.[1] ?? 0, q,
      symbol: STATE_SYMBOL[q.state] || 'circle',
      symbolSize: q.id === selectedId ? 32 : big ? 20 : 28,
      itemStyle: {
        color: metricColor(q, colorMode, qStats),
        borderColor: q.id === selectedId ? th.tooltipText : 'transparent',
        borderWidth: q.id === selectedId ? 3 : 0,
      },
    }));
    const sem = getChartSemanticColors();
    const links = (graph?.links || []).map((l) => {
      const err = l.gate_error;
      let color = th.axisLine;
      if (err != null && linkStats.n > 0) {
        color = heatColor(scaleRatio(err, linkStats, false), sem);
      } else if (err != null && err > 0.03) color = stateColors().RED;
      return {
        source: String(l.source), target: String(l.target), gate_error: err,
        lineStyle: {
          width: err != null ? 1.5 + Math.min(err * 100, 3.5) : 1.25,
          color,
          opacity: 0.92,
        },
      };
    });
    return {
      animation: false,
      tooltip: {
        ...baseTooltip(isDark),
        trigger: 'item',
        formatter: (p) => {
          if (p.dataType === 'edge') {
            const err = p.data.gate_error;
            const high = err != null && err > 0.03;
            return [
              '<b>Coupling</b>',
              `Q${p.data.source} ↔ Q${p.data.target}`,
              `2Q gate error: ${fmt(err, 4)}${high ? ' · elevated' : ''}`,
              err == null ? '<i>Gate error not supplied by provider</i>' : '',
              'Click a qubit node to inspect it',
            ].filter(Boolean).join('<br/>');
          }
          const q = p.data.q;
          const nbr = (neighbors.get(q.id) || []).length;
          const lines = [
            `<b>Q${q.qubit_index}</b> · ${q.state}`,
            `T1 ${fmtUs(q.t1)} · T2 ${fmtUs(q.t2)}`,
            `Readout error: ${fmt(q.readout_error, 5)}`,
          ];
          if (q.F_1q != null) lines.push(`1Q fidelity: ${fmt(q.F_1q, 4)}`);
          if (q.F_2q != null) lines.push(`2Q fidelity: ${fmt(q.F_2q, 4)}`);
          if (q.action) lines.push(`<i>${q.action}</i>`);
          if (q.reasons?.length) lines.push(`Note: ${q.reasons[0]}${q.reasons.length > 1 ? ` (+${q.reasons.length - 1} more)` : ''}`);
          lines.push(`${nbr} coupling${nbr === 1 ? '' : 's'} · click to inspect`);
          return lines.join('<br/>');
        },
      },
      series: [{
        type: 'graph', layout: 'none', roam: true, data, links, zoom: 1,
        label: { show: true, position: 'inside', fontSize: big ? 10 : 12, color: getChartInkColor(), formatter: (p) => p.name.slice(1) },
        emphasis: { focus: 'adjacency', lineStyle: { width: 4 } },
        scaleLimit: { min: 0.3, max: 10 },
      }],
    };
}

export function buildBarOption({ qubits, colorMode, barSort, isDark, big, qStats }) {
    if (!CALIBRATION_MODES.has(colorMode) || !qubits.length) return null;
    const th = getChartTheme(isDark);
    const sem = getChartSemanticColors();
    const higher = colorMode === 't1' || colorMode === 't2';
    const yName = colorMode === 'readout' ? 'Readout assignment error' : colorMode === 't1' ? 'T1 (µs)' : 'T2 (µs)';
    let rows = qubits.map((q) => ({
      idx: q.qubit_index,
      v: qubitMetricValue(q, colorMode),
      id: q.id,
      state: q.state,
    }));
    if (barSort === 'value_desc') {
      rows = rows.toSorted((a, b) => (b.v ?? -Infinity) - (a.v ?? -Infinity));
    } else if (barSort === 'value_asc') {
      rows = rows.toSorted((a, b) => (a.v ?? Infinity) - (b.v ?? Infinity));
    } else {
      rows = rows.toSorted((a, b) => a.idx - b.idx);
    }
    const stats = qStats.n ? qStats : distributionStats(rows.map((r) => r.v));
    const med = stats.median;
    return {
      animation: false,
      grid: { left: 56, right: 24, top: 36, bottom: big ? 72 : 48 },
      tooltip: {
        ...baseTooltip(isDark),
        trigger: 'axis',
        axisPointer: { type: 'shadow' },
        formatter: (items) => {
          const p = items?.[0];
          if (!p) return '';
          const row = rows[p.dataIndex];
          const v = row?.v;
          return [
            `<b>Qubit ${row?.idx ?? '?'}</b> · ${row?.state || 'UNKNOWN'}`,
            `${yName}: ${v == null ? '—' : (colorMode === 'readout' ? sciFmt(v) : fmtUs(v))}`,
            med != null ? `Fleet median: ${colorMode === 'readout' ? sciFmt(med) : fmtUs(med)}` : '',
          ].filter(Boolean).join('<br/>');
        },
      },
      xAxis: {
        type: 'category',
        name: 'Qubit',
        nameLocation: 'middle',
        nameGap: big ? 56 : 28,
        data: rows.map((r) => r.idx),
        axisLabel: { color: th.textColor, fontSize: big ? 10 : 12, interval: big ? Math.floor(rows.length / 24) : 0 },
        axisLine: { lineStyle: { color: th.axisLine } },
      },
      yAxis: {
        type: 'value',
        name: yName,
        nameTextStyle: { color: th.textColor },
        axisLabel: {
          color: th.textColor,
          formatter: (v) => (colorMode === 'readout' ? sciFmt(v) : fmtUs(v)),
        },
        splitLine: { lineStyle: { color: th.splitColor } },
      },
      series: [{
        type: 'bar',
        data: rows.map((r) => ({
          value: r.v,
          itemStyle: {
            color: r.v == null ? sem.unknown : heatColor(scaleRatio(r.v, stats, higher), sem),
          },
        })),
        markLine: med != null ? {
          silent: true,
          symbol: 'none',
          lineStyle: { color: th.tooltipText, type: 'dashed', width: 1 },
          label: { formatter: 'Median', color: th.textColor, fontSize: 12 },
          data: [{ yAxis: med }],
        } : undefined,
      }],
    };
}
