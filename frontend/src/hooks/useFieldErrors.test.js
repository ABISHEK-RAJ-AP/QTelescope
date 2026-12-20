import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import React from 'react';
import { useFieldErrors } from './useFieldErrors.js';

function Probe({ problems }) {
  const f = useFieldErrors(problems);
  return React.createElement('i', { 'data-valid': String(f.valid), 'data-shown': String(f.shown('a')) });
}

describe('useFieldErrors', () => {
  it('hides errors until touched and reports validity', () => {
    const html = renderToStaticMarkup(React.createElement(Probe, { problems: { a: 'Required.' } }));
    expect(html).toContain('data-valid="false"');
    expect(html).toContain('data-shown="null"');
  });
  it('is valid when no problems', () => {
    expect(renderToStaticMarkup(React.createElement(Probe, { problems: { a: null } }))).toContain('data-valid="true"');
  });
});
