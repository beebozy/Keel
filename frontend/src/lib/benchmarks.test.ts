import { describe, expect, it } from 'vitest';

import {
  calculateMetrics,
  cleanSeries,
  formatMetricPercent,
  normalizeSeries,
  parseNormalizedSeries,
  parsePackSeries,
  referenceWindow,
  REFERENCE_BENCHMARKS,
  type BenchmarkDefinition,
} from './benchmarks';

const DAY = 86_400;

describe('calculateMetrics', () => {
  it('computes total return and drawdown from share prices', () => {
    const metrics = calculateMetrics([
      { timestamp: 0, value: 100 },
      { timestamp: DAY, value: 80 },
      { timestamp: DAY * 2, value: 120 },
    ]);

    expect(metrics).toBeDefined();
    expect(metrics?.totalReturnPct).toBeCloseTo(20);
    expect(metrics?.maxDrawdownPct).toBeCloseTo(-20);
    expect(metrics?.days).toBe(2);
  });

  it('requires two valid points and positive timestamps', () => {
    expect(calculateMetrics([{ timestamp: 0, value: 100 }])).toBeUndefined();
    expect(
      calculateMetrics([
        { timestamp: DAY, value: 100 },
        { timestamp: DAY, value: 110 },
      ]),
    ).toBeUndefined();
  });

  it('does not annualize a short epoch window', () => {
    const short = calculateMetrics([
      { timestamp: DAY * 10, value: 100 },
      { timestamp: DAY * 12, value: 101 },
    ]);
    const long = calculateMetrics([
      { timestamp: DAY * 10, value: 100 },
      { timestamp: DAY * 50, value: 105 },
    ]);

    expect(short?.totalReturnPct).toBeCloseTo(1);
    expect(short?.annualizedReturnPct).toBeUndefined();
    expect(long?.annualizedReturnPct).toBeGreaterThan(0);
  });

  it('only reports volatility when multiple return intervals exist', () => {
    const two = calculateMetrics([
      { timestamp: 0, value: 100 },
      { timestamp: DAY, value: 110 },
    ]);
    const three = calculateMetrics([
      { timestamp: 0, value: 100 },
      { timestamp: DAY, value: 110 },
      { timestamp: DAY * 2, value: 105 },
    ]);

    expect(two?.annualizedVolatilityPct).toBeUndefined();
    expect(three?.annualizedVolatilityPct).toBeGreaterThan(0);
  });
});

describe('series helpers', () => {
  it('cleans, sorts and normalizes series', () => {
    const cleaned = cleanSeries([
      { timestamp: DAY, value: 110 },
      { timestamp: 0, value: 100 },
      { timestamp: DAY * 2, value: Number.NaN },
    ]);
    expect(cleaned.map((point) => point.value)).toEqual([100, 110]);

    expect(normalizeSeries(cleaned)).toEqual([
      { timestamp: 0, value: 100 },
      { timestamp: DAY, value: 110 },
    ]);
  });

  it('parses normalized external payloads with seconds or milliseconds', () => {
    const parsed = parseNormalizedSeries({
      points: [
        { ts: 1_700_000_000_000, sharePrice: '1.2' },
        { ts: 1_700_086_400, value: 1.3 },
        { ts: 1_700_172_800, nav: 0 },
      ],
    });

    expect(parsed).toEqual([
      { timestamp: 1_700_000_000, value: 1.2 },
      { timestamp: 1_700_086_400, value: 1.3 },
    ]);
  });

  it('never renders zero as an available percentage', () => {
    expect(formatMetricPercent(undefined)).toBe('—');
    expect(formatMetricPercent(Number.NaN)).toBe('—');
    expect(formatMetricPercent(0)).toBe('0.00%');
  });
});

describe('reference pack', () => {
  const definition = REFERENCE_BENCHMARKS.find(
    (entry) => entry.id === 'yearn-wbtc',
  ) as BenchmarkDefinition;

  it('anchors the reference window to the latest completed UTC day', () => {
    const anchor = 1_700_000_000 + 12_345;
    const window = referenceWindow(anchor);
    expect(window.to).toBe(Math.floor(anchor / DAY) * DAY);
    expect(window.to - window.from).toBe(30 * DAY);
  });

  it('parses a pack row and filters it to the shared window', () => {
    const series = parsePackSeries(
      definition,
      {
        quality: 'HISTORICAL',
        sourceLabel: 'Yearn test',
        sourceUrl: 'https://example.com/yearn',
        note: 'test note',
        points: [
          { timestamp: DAY, value: 99 },
          { timestamp: DAY * 2, value: 100 },
          { timestamp: DAY * 3, value: 101 },
        ],
      },
      DAY * 2,
      DAY * 3,
    );

    expect(series).toMatchObject({
      points: [
        { timestamp: DAY * 2, value: 100 },
        { timestamp: DAY * 3, value: 101 },
      ],
      quality: 'HISTORICAL',
      sourceLabel: 'Yearn test',
      sourceUrl: 'https://example.com/yearn',
      note: 'test note',
    });
  });

  it('does not claim a row with fewer than two in-window points', () => {
    expect(
      parsePackSeries(definition, { points: [{ timestamp: DAY, value: 100 }] }, 0, DAY * 2),
    ).toBeUndefined();
    expect(parsePackSeries(definition, undefined, 0, DAY * 2)).toBeUndefined();
  });
});
