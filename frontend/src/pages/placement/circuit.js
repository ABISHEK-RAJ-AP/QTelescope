/** Gate counts for common circuits and OpenQASM text, and the arithmetic behind the estimate. */

export const PRESETS = [
  { id: 'bell', label: 'Bell pair', fields: () => ({ n_qubits: 2, n_one_qubit_gates: 1, n_two_qubit_gates: 1, depth: 2 }) },
  { id: 'ghz', label: 'GHZ state', fields: (n) => ({ n_qubits: n, n_one_qubit_gates: 1, n_two_qubit_gates: n - 1, depth: n }) },
  { id: 'qaoa', label: 'QAOA ring, 1 layer', fields: (n) => ({ n_qubits: n, n_one_qubit_gates: 3 * n, n_two_qubit_gates: 2 * n, depth: 2 * n + 3 }) },
  { id: 'qft', label: 'Fourier transform', fields: (n) => ({ n_qubits: n, n_one_qubit_gates: n + (3 * n * (n - 1)) / 2, n_two_qubit_gates: n * (n - 1), depth: 4 * n }) },
];

/** Counts as written, before the compiler adds routing. Refuses constructs it cannot count. */
export function countQasm(text) {
  const src = text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  if (/[{}]|\b(gate|def|for|while|if)\b/.test(src)) throw new Error('Custom gates, loops and conditions cannot be counted. Flatten the circuit first.');
  const registers = {};
  const level = {};
  let one = 0;
  let two = 0;
  for (const raw of src.split(';')) {
    const line = raw.trim();
    if (!line || /^(OPENQASM|include|creg|bit|barrier|measure|reset)\b/i.test(line) || line.includes('=')) continue;
    let m = line.match(/^qreg\s+(\w+)\[(\d+)\]$/) || null;
    if (m) { registers[m[1]] = Number(m[2]); continue; }
    m = line.match(/^qubit(?:\[(\d+)\])?\s+(\w+)$/);
    if (m) { registers[m[2]] = Number(m[1] || 1); continue; }
    m = line.match(/^[a-zA-Z_]\w*\s*(?:\((?:[^()]|\([^()]*\))*\))?\s*(.+)$/);
    if (!m) throw new Error(`Could not read: ${line.slice(0, 60)}`);
    const operands = m[1].split(',').map((o) => {
      const q = o.trim().match(/^(\w+)(?:\[(\d+)\])?$/);
      if (!q || !(q[1] in registers)) throw new Error(`Unknown qubit: ${o.trim().slice(0, 30)}`);
      if (q[2] !== undefined) {
        if (Number(q[2]) >= registers[q[1]]) throw new Error(`${o.trim()} is outside its register.`);
        return [`${q[1]}${q[2]}`];
      }
      return Array.from({ length: registers[q[1]] }, (_, i) => `${q[1]}${i}`);
    });
    const times = Math.max(...operands.map((o) => o.length));
    for (let i = 0; i < times; i += 1) {
      const used = operands.map((o) => o[o.length === 1 ? 0 : i]);
      if (used.length === 1) one += 1;
      else if (used.length === 2) two += 1;
      else { two += 6; one += 9; } // a three-qubit gate compiles to about this
      const next = 1 + Math.max(...used.map((q) => level[q] || 0));
      used.forEach((q) => { level[q] = next; });
    }
  }
  const qubits = Object.values(registers).reduce((a, b) => a + b, 0);
  if (!qubits || !(one + two)) throw new Error('No qubit register or gates found.');
  return { n_qubits: qubits, n_one_qubit_gates: one, n_two_qubit_gates: two, depth: Math.max(1, ...Object.values(level)) };
}

export function estimate(errors, { n1, n2, n }) {
  const { one_qubit: a, two_qubit: b, readout: c } = errors || {};
  if (a == null || b == null || c == null) return null;
  return (1 - a) ** Math.max(n1, 1) * (1 - b) ** Math.max(n2, 0) * (1 - c) ** Math.max(n, 1);
}

/** Share of the expected failure owed to each error source, in percent. */
export function budget(errors, { n1, n2, n }) {
  if (estimate(errors, { n1, n2, n }) == null) return null;
  const parts = [
    ['1-qubit gates', Math.max(n1, 1) * -Math.log(1 - errors.one_qubit)],
    ['2-qubit gates', Math.max(n2, 0) * -Math.log(1 - errors.two_qubit)],
    ['Readout', Math.max(n, 1) * -Math.log(1 - errors.readout)],
  ];
  const total = parts.reduce((s, [, v]) => s + v, 0);
  return parts.map(([label, v]) => ({ label, pct: total ? Math.round((v / total) * 100) : 0 }));
}
