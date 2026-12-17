/** Every /app link written in the source must land on a real page, not a silent fallback. */
import { describe, expect, it } from 'vitest';
import { buildAppPath, parseAppPath } from './appNav.js';
import { ALERTS_NAV, EXECUTION_NAV, RESOURCES_NAV, TELEMETRY_NAV, goStateForNavChild } from './appSidebarNav.js';

const sources = import.meta.glob(['./**/*.{js,jsx}', '!./**/*.test.{js,jsx}'], { query: '?raw', import: 'default', eager: true });

describe('internal links', () => {
  it('every literal /app path is a real destination', () => {
    const bad = [];
    for (const [file, text] of Object.entries(sources)) {
      for (const [, path] of text.matchAll(/['"`](\/app\/[a-z0-9\-/]*[a-z0-9])(?=['"`?#])/g)) {
        const parsed = parseAppPath(path);
        const canonical = buildAppPath(parsed);
        if (parsed.unmatched || (path !== canonical && !['/app/onboarding', '/app/admin'].includes(path))) bad.push(`${file}: ${path} -> ${canonical}`);
      }
    }
    expect(bad).toEqual([]);
  });

  it('every sidebar child round-trips', () => {
    for (const [value, items] of [['telemetry', TELEMETRY_NAV], ['execution', EXECUTION_NAV], ['resources', RESOURCES_NAV], ['alerts', ALERTS_NAV]]) {
      for (const child of items) {
        const state = goStateForNavChild({ value }, child);
        const path = buildAppPath(state);
        const back = parseAppPath(path);
        expect(buildAppPath(back), path).toBe(path);
      }
    }
  });
});
