import React from 'react';
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { Empty } from './Empty.jsx';

describe('Empty', () => {
  it('renders a dash with a screen-reader reason', () => {
    const html = renderToStaticMarkup(<Empty />);
    expect(html).toContain('—');
    expect(html).toContain('sr-only">Not reported');
  });
  it('renders worded text when requested', () => {
    const html = renderToStaticMarkup(<Empty show label="Not acknowledged" />);
    expect(html).toContain('Not acknowledged');
    expect(html).not.toContain('—');
  });
});
