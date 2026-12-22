import { describe, expect, it } from 'vitest';
import { budget, countQasm, estimate } from './circuit.js';

const bell = 'OPENQASM 2.0; include "qelib1.inc"; qreg q[2]; creg c[2]; h q[0]; cx q[0],q[1]; measure q -> c;';

describe('countQasm', () => {
  it('counts a Bell pair', () => {
    expect(countQasm(bell)).toEqual({ n_qubits: 2, n_one_qubit_gates: 1, n_two_qubit_gates: 1, depth: 2 });
  });
  it('expands a gate applied to a whole register', () => {
    expect(countQasm('qubit[3] q; h q;').n_one_qubit_gates).toBe(3);
  });
  it('refuses what it cannot count', () => {
    expect(() => countQasm('qreg q[1]; gate g a { h a; }')).toThrow();
    expect(() => countQasm('qreg q[1]; h q[4];')).toThrow('outside');
  });
});

describe('estimate', () => {
  const errors = { one_qubit: 0.001, two_qubit: 0.01, readout: 0.02 };
  it('is missing when an error rate is missing', () => {
    expect(estimate({ ...errors, readout: null }, { n1: 1, n2: 1, n: 2 })).toBeNull();
  });
  it('splits failure across sources', () => {
    const parts = budget(errors, { n1: 0, n2: 100, n: 2 });
    expect(parts.find((p) => p.label === '2-qubit gates').pct).toBeGreaterThan(90);
  });
});
