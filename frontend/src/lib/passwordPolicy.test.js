import { describe, expect, it } from 'vitest';
import { passwordProblem } from './passwordPolicy.js';

describe('passwordProblem', () => {
  it('accepts a reasonable password', () => {
    expect(passwordProblem('secret12', 'alice')).toBeNull();
    expect(passwordProblem('correct horse battery staple')).toBeNull();
  });
  it('rejects short, common, username and low-variety passwords', () => {
    expect(passwordProblem('abc123')).toMatch(/at least 8/);
    expect(passwordProblem('Password123')).toMatch(/common/);
    expect(passwordProblem('operator7', 'Operator7')).toMatch(/username/);
    expect(passwordProblem('aaaaaaaa')).toMatch(/distinct/);
  });
});
