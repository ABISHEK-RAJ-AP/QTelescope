import { describe, expect, it } from 'vitest';

/** Pure helper mirroring AlertsEvents list_scope banner copy (DI-04). */
function alertScopeBannerItems(scope, loaded, hasMore) {
  if (!scope) return null;
  const limit = scope.limit_default ?? 500;
  const stored = scope.total_in_db;
  const activeDb = scope.total_active;
  return [
    `Fleet DB: ${activeDb} active · ${stored ?? '—'} stored.`,
    `Table loads newest ${limit} alerts (${loaded} in memory${hasMore ? '; use Load older' : ''}).`,
  ];
}

describe('alert list scope banner', () => {
  it('mentions fleet totals vs loaded slice', () => {
    const items = alertScopeBannerItems(
      { limit_default: 500, total_active: 87, total_in_db: 210 },
      193,
      true,
    );
    expect(items[0]).toContain('87 active');
    expect(items[0]).toContain('210 stored');
    expect(items[1]).toContain('193 in memory');
    expect(items[1]).toContain('Load older');
  });

  it('returns null without summary scope', () => {
    expect(alertScopeBannerItems(null, 0, false)).toBeNull();
  });
});