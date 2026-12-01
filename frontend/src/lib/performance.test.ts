import { describe, expect, it } from 'vitest';

import {
  buildNavSeries,
  decodeEpochRecord,
  decodeOraclePrice,
  findFirstPositiveShare,
  hodlPercentSeries,
  hodlValue1e18,
  percentOf,
  type EpochRecord,
} from './performance';

const DAY = 86_400;

const epoch = (overrides: Partial<EpochRecord> = {}): EpochRecord => ({
  epoch: 0n,
  timestamp: 1_700_000_000n,
  blockNumber: 1_000n,
  value1e18: 1_000n * 10n ** 18n,
  sharePrice1e18: 10n ** 18n,
  drawdownBps: 0,
  mode: 0,
  oracleValued: true,
  ...overrides,
});

describe('performance decoding', () => {
  it('decodes the public epochRecords getter as an array', () => {
    const record = decodeEpochRecord([
      7n,
      1_700_000_000n,
      12_345n,
      9_000n * 10n ** 18n,
      1_010n * 10n ** 15n,
      25,
      1,
      true,
    ]);

    expect(record).toEqual({
      epoch: 7n,
      timestamp: 1_700_000_000n,
      blockNumber: 12_345n,
      value1e18: 9_000n * 10n ** 18n,
      sharePrice1e18: 1_010n * 10n ** 15n,
      drawdownBps: 25,
      mode: 1,
      oracleValued: true,
    });
  });

  it('decodes getEpoch as an object and rejects malformed records', () => {
    expect(
      decodeEpochRecord({
        epoch: 2n,
        timestamp: 1_700_000_000n,
        blockNumber: 44n,
        value1e18: 1n,
        sharePrice1e18: 2n,
        drawdownBps: 0n,
        mode: 0n,
        oracleValued: false,
      }),
    ).toMatchObject({ epoch: 2n, mode: 0, oracleValued: false });

    expect(decodeEpochRecord(undefined)).toBeUndefined();
    expect(decodeEpochRecord([1n, 2n])).toBeUndefined();
    expect(decodeEpochRecord({ epoch: 1n })).toBeUndefined();
  });

  it('decodes getPrice as an object and as an array', () => {
    expect(decodeOraclePrice({ priceX18: 1_000n, updatedAt: 55n, valid: true })).toEqual({
      priceX18: 1_000n,
      updatedAt: 55n,
      valid: true,
    });
    expect(decodeOraclePrice([1_000n, 55n, true])).toEqual({
      priceX18: 1_000n,
      updatedAt: 55n,
      valid: true,
    });
    expect(decodeOraclePrice({ priceX18: 1_000n })).toBeUndefined();
  });
});

describe('nav series', () => {
  it('skips a zero-share epoch and starts at the first funded epoch', () => {
    const records = [
      epoch({ epoch: 0n, timestamp: 0n, sharePrice1e18: 0n }),
      epoch({ epoch: 1n, timestamp: BigInt(DAY), sharePrice1e18: 100n * 10n ** 18n }),
      epoch({ epoch: 2n, timestamp: BigInt(DAY * 2), sharePrice1e18: 110n * 10n ** 18n }),
    ];

    expect(findFirstPositiveShare(records)).toBe(1);
    expect(buildNavSeries(records)).toEqual({
      baseIndex: 1,
      points: [
        {
          timestamp: DAY,
          keel: 100,
          hodl: undefined,
          mode: 0,
          oracleValued: true,
        },
        {
          timestamp: DAY * 2,
          keel: 110,
          hodl: undefined,
          mode: 0,
          oracleValued: true,
        },
      ],
    });
  });

  it('aligns HODL values with the same base epoch', () => {
    const records = [
      epoch({ epoch: 0n, sharePrice1e18: 0n }),
      epoch({ epoch: 1n, sharePrice1e18: 100n }),
      epoch({ epoch: 2n, sharePrice1e18: 105n }),
    ];

    expect(buildNavSeries(records, [undefined, 100, 102])?.points.map((point) => point.hodl)).toEqual([
      100,
      102,
    ]);
  });

  it('returns undefined when no epoch has a positive share price', () => {
    expect(buildNavSeries([epoch({ sharePrice1e18: 0n })])).toBeUndefined();
  });
});

describe('basket valuation', () => {
  it('keeps four decimals so a sub-percent move is visible', () => {
    expect(percentOf(1_007_000_000_000_000_000n, 10n ** 18n)).toBe(100.7);
  });

  it('values both legs without truncating the smaller one', () => {
    // 0.01 WBTC at 35 WETH plus 0.5 WETH = 0.85 WETH.
    expect(
      hodlValue1e18(
        1_000_000n,
        500_000_000_000_000_000n,
        8,
        18,
        35n * 10n ** 18n,
      ),
    ).toBe(850_000_000_000_000_000n);
  });

  it('normalizes a constant basket at the first valid price', () => {
    const series = hodlPercentSeries(1_000_000n, 5n * 10n ** 17n, 8, 18, [
      35n * 10n ** 18n,
      36n * 10n ** 18n,
      undefined,
    ]);

    expect(series[0]).toBe(100);
    expect(series[1]).toBeCloseTo(101.1765, 3);
    expect(series[2]).toBeUndefined();
  });
});
