import { InfoTooltip } from '../../components/observability/InfoTooltip.jsx';
import { getChartSemanticColors } from '../../components/observability/chartTheme.js';
import { sciFmt } from '../../lib/calibrationScale.js';

export function CalibrationScaleLegend({ title, metricLabel, stats, tip }) {
  const sem = getChartSemanticColors();
  const gradient = `linear-gradient(90deg, ${sem.info} 0%, ${sem.critical} 100%)`;
  const n = stats?.n ?? 0;
  return (
    <div className="topo-scale" aria-label={`${title}: ${metricLabel}`}>
      <div className="topo-scale__head">
        <span className="topo-scale__title">{title}</span>
        <span className="topo-scale__metric">{metricLabel}</span>
        {tip ? (
          <InfoTooltip label={`About ${metricLabel}`} align="end">
            <p style={{ margin: 0, maxWidth: 280 }}>{tip}</p>
          </InfoTooltip>
        ) : null}
      </div>
      <div
        className="topo-scale__bar"
        style={{ background: gradient }}
        role="img"
        aria-hidden={!n}
      >
        <span className="topo-scale__tick topo-scale__tick--min" />
        <span className="topo-scale__tick topo-scale__tick--med" />
        <span className="topo-scale__tick topo-scale__tick--max" />
      </div>
      <dl className="topo-scale__stats">
        <div><dt>Median</dt><dd className="font-mono">{n ? sciFmt(stats.median) : '—'}</dd></div>
        <div><dt>Min</dt><dd className="font-mono">{n ? sciFmt(stats.min) : '—'}</dd></div>
        <div><dt>Max</dt><dd className="font-mono">{n ? sciFmt(stats.max) : '—'}</dd></div>
      </dl>
    </div>
  );
}

/** Freshness badge */
/** Qubit history mini-chart */
