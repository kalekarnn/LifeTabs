import { describe, expect, it } from 'vitest';
import { computeComparison, resolveDateBounds } from './comparison.service';

describe('comparison.service', () => {
  // Local 2025-05-15 14:30:00
  const fixedNow = new Date(2025, 4, 15, 14, 30, 0, 0).getTime();

  it('resolves today bounds using local midnight and hourly granularity', () => {
    const bounds = resolveDateBounds({ preset: 'today' }, fixedNow);
    expect(bounds.granularity).toBe('hourly');
    expect(bounds.hasComparison).toBe(true);
    expect(bounds.comparisonLabel).toBe('yesterday');
    expect(new Date(bounds.start).getHours()).toBe(0);
    expect(new Date(bounds.start).getDate()).toBe(15);
    expect(bounds.end).toBe(fixedNow);
    expect(new Date(bounds.prevStart).getDate()).toBe(14);
    expect(bounds.prevEnd).toBe(bounds.start - 1);
  });

  it('resolves yesterday bounds cleanly', () => {
    const bounds = resolveDateBounds({ preset: 'yesterday' }, fixedNow);
    expect(bounds.granularity).toBe('hourly');
    expect(new Date(bounds.start).getDate()).toBe(14);
    expect(new Date(bounds.end).getDate()).toBe(14);
    expect(new Date(bounds.end).getHours()).toBe(23);
    expect(new Date(bounds.prevStart).getDate()).toBe(13);
  });

  it('resolves 7d, 30d, and 90d daily windows with equal prior comparison spans', () => {
    const b7 = resolveDateBounds({ preset: '7d' }, fixedNow);
    const b30 = resolveDateBounds({ preset: '30d' }, fixedNow);
    const b90 = resolveDateBounds({ preset: '90d' }, fixedNow);

    expect(b7.granularity).toBe('daily');
    expect(b30.granularity).toBe('daily');
    expect(b90.granularity).toBe('daily');

    expect(new Date(b7.start).getDate()).toBe(9); // May 9..15 = 7 days
    expect(b7.prevEnd).toBe(b7.start - 1);
  });

  it('resolves custom bounds and picks hourly for single-day or daily for multi-day', () => {
    const single = resolveDateBounds(
      { preset: 'custom', customStart: '2025-05-10', customEnd: '2025-05-10' },
      fixedNow
    );
    expect(single.granularity).toBe('hourly');

    const multi = resolveDateBounds(
      { preset: 'custom', customStart: '2025-05-01', customEnd: '2025-05-10' },
      fixedNow
    );
    expect(multi.granularity).toBe('daily');
    expect(multi.label).toBe('2025-05-01 to 2025-05-10');
  });

  it('disables prior period comparison for all-time range', () => {
    const allBounds = resolveDateBounds({ preset: 'all' }, fixedNow, 1700000000000);
    expect(allBounds.hasComparison).toBe(false);
    expect(allBounds.start).toBe(1700000000000);
    expect(allBounds.granularity).toBe('daily');
  });

  it('computes safe comparisons without zero-division errors', () => {
    const zeroBase = computeComparison(12, 0, 'yesterday', true);
    expect(zeroBase.percentChange).toBeNull();
    expect(zeroBase.displayLabel).toBe('No recorded visits in yesterday');

    const zeroBoth = computeComparison(0, 0, 'yesterday', true);
    expect(zeroBoth.percentChange).toBeNull();
    expect(zeroBoth.displayLabel).toBe('0 vs yesterday');

    const up = computeComparison(15, 10, 'yesterday', true);
    expect(up.delta).toBe(5);
    expect(up.percentChange).toBe(50);
    expect(up.displayLabel).toBe('+50% vs yesterday');

    const down = computeComparison(5, 10, 'yesterday', true);
    expect(down.percentChange).toBe(-50);
    expect(down.displayLabel).toBe('-50% vs yesterday');
  });
});
