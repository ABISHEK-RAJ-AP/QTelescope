import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { Maximize2 } from 'lucide-react';
import { ChartExpandModal } from './ChartExpandModal.jsx';
import { QtECharts } from './QtECharts.jsx';
import './ExpandableChart.css';

/** A chart with an expand button, for drawers and tiles that do not use ChartPanel. */
export function ExpandableChart({ title, height = 260, ...chart }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="xc">
      <button type="button" className="xc__btn" aria-label={`Expand chart: ${title}`} title="Expand" onClick={(e) => { e.stopPropagation(); setOpen(true); }}>
        <Maximize2 size={14} aria-hidden />
      </button>
      <QtECharts {...chart} style={{ height, width: '100%' }} />
      {open && createPortal(
        <ChartExpandModal title={title} onClose={() => setOpen(false)}>
          <QtECharts {...chart} style={{ height: '65vh', width: '100%' }} />
        </ChartExpandModal>,
        document.body,
      )}
    </div>
  );
}
