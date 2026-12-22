import React, { useState } from 'react';
import { FileCode2 } from 'lucide-react';
import { DetailDrawer } from '../../components/observability/DetailDrawer.jsx';
import { InlineAlert } from '../../components/observability/InlineAlert.jsx';
import { PRESETS, countQasm } from './circuit.js';

/** Fill the descriptor from a known circuit or from OpenQASM. The text stays in the browser. */
export function CircuitInput({ qubits, onFill }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const read = () => {
    try { onFill(countQasm(text)); setOpen(false); setError(''); } catch (e) { setError(e.message); }
  };
  const n = Math.min(512, Math.max(2, Number(qubits) || 2));
  return (
    <div className="pa-presets">
      <span className="pa-note">Start from</span>
      {PRESETS.map((p) => <button key={p.id} type="button" className="pa-preset" onClick={() => onFill(p.fields(n))}>{p.label}</button>)}
      <button type="button" className="pa-preset" onClick={() => setOpen(true)}><FileCode2 size={14} aria-hidden /> OpenQASM</button>
      {open ? (
        <DetailDrawer
          open
          size="lg"
          title="Count gates from OpenQASM"
          subtitle="Read in your browser; the circuit is not uploaded."
          onClose={() => setOpen(false)}
          footer={(
            <>
              <button type="button" className="btn btn-secondary" onClick={() => setOpen(false)}>Cancel</button>
              <button type="button" className="btn btn-primary" disabled={!text.trim()} onClick={read}>Use counts</button>
            </>
          )}
        >
          <textarea className="input-control pa-qasm" rows={12} maxLength={200000} aria-label="OpenQASM" value={text} placeholder={'qreg q[2];\nh q[0];\ncx q[0],q[1];'} onChange={(e) => setText(e.target.value)} />
          <p className="pa-note">Counts are as written; a compiler usually adds gates to match the chip.</p>
          {error ? <InlineAlert tone="error">{error}</InlineAlert> : null}
        </DetailDrawer>
      ) : null}
    </div>
  );
}
