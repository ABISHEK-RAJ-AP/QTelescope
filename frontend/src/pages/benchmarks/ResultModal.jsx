import React, { useState } from 'react';
import { Upload } from 'lucide-react';
import { DetailDrawer } from '../../components/observability/DetailDrawer.jsx';
import { InlineAlert } from '../../components/observability/InlineAlert.jsx';
import { CSV_HEADER, parseResultsCsv } from './shared.js';

const today = () => new Date().toISOString().slice(0, 10);
const NAMES = ['Quantum volume', 'CLOPS', 'EPLG', 'Algorithmic qubits', 'Median 2Q fidelity', 'Application score'];

export function ResultModal({ kind, backends, onClose, onSave }) {
  const qec = kind === 'qec';
  const [mode, setMode] = useState('one');
  const [form, setForm] = useState({ backend_id: backends[0]?.backend_id || '', name: qec ? 'Logical error per round' : '', value: '', unit: '', higher_is_better: !qec, measured_at: today(), source: '', distance: 3, rounds: '', decoder: '', latency_us: '', code: '', decoder_setup: '', shots: '' });
  const [csv, setCsv] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const items = mode === 'csv' ? parseResultsCsv(csv) : [{
        ...form, kind, value: Number(form.value),
        distance: qec ? Number(form.distance) : null,
        rounds: qec && form.rounds ? Number(form.rounds) : null,
        latency_us: qec && form.latency_us ? Number(form.latency_us) : null,
        shots: qec && form.shots ? Number(form.shots) : null,
      }];
      await onSave(items);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  return (
    <DetailDrawer
      open
      size="lg"
      title={qec ? 'Add error correction result' : 'Add benchmark result'}
      subtitle="Results measured elsewhere, kept beside the calibration figures."
      onClose={onClose}
      footer={(
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose}>Cancel</button>
          <button type="submit" form="bm-form" className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
        </>
      )}
    >
      <div className="bm-seg" role="group" aria-label="How to add">
        {[['one', 'One result'], ['csv', 'Import CSV']].map(([id, label]) => <button key={id} type="button" aria-pressed={mode === id} className={mode === id ? 'is-active' : ''} onClick={() => setMode(id)}>{label}</button>)}
      </div>
      <form id="bm-form" onSubmit={submit}>
        {mode === 'csv' ? (
          <div className="bm-form">
            <label className="bm-wide">CSV file
              <input type="file" accept=".csv,text/csv" onChange={(e) => e.target.files[0]?.text().then(setCsv)} />
            </label>
            <label className="bm-wide">Or paste it
              <textarea required rows={8} maxLength={200000} value={csv} placeholder={CSV_HEADER} onChange={(e) => setCsv(e.target.value)} />
            </label>
            <p className="bm-wide bm-note"><Upload size={13} aria-hidden /> Up to 500 rows. kind is benchmark or qec. Backends: {backends.map((b) => b.backend_id).join(', ')}.</p>
          </div>
        ) : (
          <div className="bm-form">
            <label>Backend<select required value={form.backend_id} onChange={set('backend_id')}>{backends.map((b) => <option key={b.backend_id} value={b.backend_id}>{b.name}</option>)}</select></label>
            {qec ? <label>Decoder<input maxLength={80} value={form.decoder} placeholder="e.g. PyMatching" onChange={set('decoder')} /></label>
              : <label>Benchmark<input required maxLength={80} list="bm-names" value={form.name} onChange={set('name')} /><datalist id="bm-names">{NAMES.map((n) => <option key={n} value={n} />)}</datalist></label>}
            <label>{qec ? 'Logical error per round (0 to 1)' : 'Value'}<input required type="number" step="any" min={qec ? 0 : undefined} max={qec ? 1 : undefined} value={form.value} onChange={set('value')} /></label>
            {qec ? (
              <>
                <label>Code and experiment<input maxLength={80} value={form.code} placeholder="e.g. rotated surface, Z memory" onChange={set('code')} /></label>
                <label>Decoder settings<input maxLength={120} value={form.decoder_setup} placeholder="Version, options, decoding graph" onChange={set('decoder_setup')} /></label>
                <label>Shots<input type="number" min={1} value={form.shots} onChange={set('shots')} /></label>
                <label>Code distance<input required type="number" min={2} max={199} value={form.distance} onChange={set('distance')} /></label>
                <label>Rounds<input type="number" min={1} value={form.rounds} onChange={set('rounds')} /></label>
                <label>Decoder latency per round (µs)<input type="number" min={0} step="any" value={form.latency_us} onChange={set('latency_us')} /></label>
              </>
            ) : (
              <>
                <label>Unit<input maxLength={24} value={form.unit} onChange={set('unit')} /></label>
                <label className="bm-check"><input type="checkbox" checked={form.higher_is_better} onChange={(e) => setForm({ ...form, higher_is_better: e.target.checked })} />Higher is better</label>
              </>
            )}
            <label>Measured on<input required type="date" max={today()} value={form.measured_at} onChange={set('measured_at')} /></label>
            <label className="bm-wide">Where it came from<input maxLength={200} value={form.source} placeholder="Run id, paper or provider report" onChange={set('source')} /></label>
          </div>
        )}
      </form>
      {error ? <InlineAlert tone="error">{error}</InlineAlert> : null}
    </DetailDrawer>
  );
}
