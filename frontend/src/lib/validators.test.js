import { describe, expect, it } from 'vitest';
import { emailProblem, maxLengthProblem, intProblem, quietHoursProblem, urlProblem, webhookProblem } from './validators.js';

describe('validators', () => {
  it('email', () => {
    expect(emailProblem('')).toBeNull();
    expect(emailProblem('', { required: true })).toMatch(/Enter an email/);
    expect(emailProblem('a@b')).toMatch(/valid email/);
    expect(emailProblem('ops@example.org')).toBeNull();
  });
  it('webhook mirrors the server rules', () => {
    const allowed = ['hooks.slack.com'];
    expect(webhookProblem('', allowed)).toMatch(/Enter the webhook/);
    expect(webhookProblem('hooks.slack.com/x', allowed)).toMatch(/full URL/);
    expect(webhookProblem('http://hooks.slack.com/x', allowed)).toMatch(/https/);
    expect(webhookProblem('https://evil.example/x', allowed)).toMatch(/not an allowed host/);
    expect(webhookProblem('https://hooks.slack.com/services/T/B/x', allowed)).toBeNull();
    expect(webhookProblem('http://localhost:9000/hook', allowed)).toBeNull();
  });
  it('quiet hours and length', () => {
    expect(quietHoursProblem('22:00', '22:00')).toMatch(/different/);
    expect(quietHoursProblem('25:00', '07:00')).toMatch(/HH:MM/);
    expect(quietHoursProblem('22:00', '07:00')).toBeNull();
    expect(maxLengthProblem('abc', 2, 'Name')).toMatch(/Name must be 2/);
  });
  it('generic url', () => {
    expect(urlProblem('')).toBeNull();
    expect(urlProblem('', { required: true })).toMatch(/Enter the URL/);
    expect(urlProblem('qpu.example.org')).toMatch(/full URL/);
    expect(urlProblem('ftp://x.example')).toMatch(/http/);
    expect(urlProblem('https://qpu.example.org/api')).toBeNull();
  });
  it('integer range', () => {
    const o = { min: 1, max: 512, label: 'Qubits' };
    expect(intProblem('', o)).toMatch(/required/);
    expect(intProblem('2.5', o)).toMatch(/whole number/);
    expect(intProblem('0', o)).toMatch(/at least 1/);
    expect(intProblem('513', o)).toMatch(/at most 512/);
    expect(intProblem('64', o)).toBeNull();
  });
});
