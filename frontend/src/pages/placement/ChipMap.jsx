import React, { useEffect, useMemo, useState } from 'react';
import { api } from '../../services/api.js';
import { SkeletonBlock } from '../../components/ui/Skeleton.jsx';
import { InlineAlert } from '../../components/observability/InlineAlert.jsx';

const SIZE = 520;

/** A ring for fully connected machines; otherwise couplers pull neighbours together. Same input, same picture. */
function layout(ids, edges) {
  const n = ids.length;
  const ring = edges.length > n * 4 || !edges.length;
  const at = new Map(ids.map((id, i) => {
    if (ring) {
      const a = (i / n) * 2 * Math.PI;
      return [id, [Math.cos(a), Math.sin(a)]];
    }
    const side = Math.ceil(Math.sqrt(n));
    return [id, [(i % side) / side, Math.floor(i / side) / side]];
  }));
  if (!ring) {
    const k = 1 / Math.sqrt(n);
    for (let step = 0; step < 250; step += 1) {
      const push = new Map(ids.map((id) => [id, [0, 0]]));
      for (let i = 0; i < n; i += 1) {
        for (let j = i + 1; j < n; j += 1) {
          const a = at.get(ids[i]);
          const b = at.get(ids[j]);
          const dx = a[0] - b[0] || 1e-4;
          const dy = a[1] - b[1] || 1e-4;
          const f = (k * k) / (dx * dx + dy * dy);
          push.get(ids[i])[0] += dx * f; push.get(ids[i])[1] += dy * f;
          push.get(ids[j])[0] -= dx * f; push.get(ids[j])[1] -= dy * f;
        }
      }
      for (const [s, t] of edges) {
        const a = at.get(s);
        const b = at.get(t);
        if (!a || !b) continue;
        const dx = a[0] - b[0];
        const dy = a[1] - b[1];
        const f = Math.sqrt(dx * dx + dy * dy) / k;
        push.get(s)[0] -= dx * f; push.get(s)[1] -= dy * f;
        push.get(t)[0] += dx * f; push.get(t)[1] += dy * f;
      }
      const heat = 0.05 * (1 - step / 250);
      for (const id of ids) {
        const [px, py] = push.get(id);
        const len = Math.sqrt(px * px + py * py) || 1;
        const p = at.get(id);
        p[0] += (px / len) * Math.min(len, heat);
        p[1] += (py / len) * Math.min(len, heat);
      }
    }
  }
  const xs = [...at.values()].map((p) => p[0]);
  const ys = [...at.values()].map((p) => p[1]);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const fit = (v, lo, hi) => 20 + ((v - lo) / (hi - lo || 1)) * (SIZE - 40);
  return { ring, at: new Map([...at].map(([id, [x, y]]) => [id, [fit(x, x0, x1), fit(y, y0, y1)]])) };
}

export function ChipMap({ backendId, chosen }) {
  const [state, setState] = useState({ data: null, error: '' });
  useEffect(() => {
    let live = true;
    setState({ data: null, error: '' });
    api.getBackendTopology(backendId)
      .then((data) => live && setState({ data, error: '' }))
      .catch((e) => live && setState({ data: null, error: e.message }));
    return () => { live = false; };
  }, [backendId]);

  const graph = useMemo(() => {
    if (!state.data) return null;
    const nodes = state.data.nodes || [];
    const ids = nodes.map((x) => x.qubit_index);
    const edges = (state.data.edges || state.data.links || []).map((e) => [Number(e.source ?? e.source_qubit), Number(e.target ?? e.target_qubit)]);
    return { nodes, edges, ...layout(ids, edges) };
  }, [state.data]);

  if (state.error) return <InlineAlert tone="error">{state.error}</InlineAlert>;
  if (!graph) return <SkeletonBlock height={320} />;
  if (!graph.nodes.length) return <p className="pa-note">This backend has not sent a qubit list.</p>;
  const picked = new Set(chosen);
  const r = graph.nodes.length > 80 ? 7 : 11;
  const lines = graph.ring ? graph.edges.filter(([a, b]) => picked.has(a) && picked.has(b)) : graph.edges;
  return (
    <figure className="pa-chip">
      <svg viewBox={`0 0 ${SIZE} ${SIZE}`} role="img" aria-label={`Qubit map. Suggested qubits: ${chosen.join(', ')}`}>
        {lines.map(([a, b]) => {
          const p = graph.at.get(a);
          const q = graph.at.get(b);
          return p && q ? <line key={`${a}-${b}`} x1={p[0]} y1={p[1]} x2={q[0]} y2={q[1]} className={picked.has(a) && picked.has(b) ? 'is-picked' : ''} /> : null;
        })}
        {graph.nodes.map((node) => {
          const [x, y] = graph.at.get(node.qubit_index);
          const bad = /red|degrad|fault|quarant/i.test(`${node.health_status} ${node.status}`);
          return (
            <g key={node.qubit_index} className={picked.has(node.qubit_index) ? 'is-picked' : bad ? 'is-bad' : ''}>
              <circle cx={x} cy={y} r={r} />
              <text x={x} y={y + 3}>{node.qubit_index}</text>
              <title>{`Qubit ${node.qubit_index}: ${node.health_status}${node.readout_error != null ? `, readout error ${(node.readout_error * 100).toFixed(2)}%` : ''}`}</title>
            </g>
          );
        })}
      </svg>
      <figcaption className="pa-note"><span className="pa-key pa-key--picked" /> Suggested <span className="pa-key pa-key--bad" /> Degraded <span className="pa-key" /> Other{graph.ring ? '. All qubits connect to each other, so only links among the suggested ones are drawn.' : '.'}</figcaption>
    </figure>
  );
}
