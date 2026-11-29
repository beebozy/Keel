import { describe, expect, it } from 'vitest';

import { applySlippage, estimateDeposit, estimateWithdraw } from './estimate';

describe('estimateDeposit', () => {
  it('is unavailable for a first deposit', () => {
    expect(estimateDeposit(10n, 10n, 0n, 0n, 0n)).toBeUndefined();
    expect(estimateDeposit(10n, 10n, 1n, 1n, undefined)).toBeUndefined();
  });

  it('uses the tighter side and rounds contributions up', () => {
    const estimate = estimateDeposit(100n, 100n, 1_000n, 2_000n, 1_000n);
    expect(estimate).toEqual({ shares: 50n, contributed0: 50n, contributed1: 100n });
  });

  it('ignores the empty side of a one-sided position', () => {
    const estimate = estimateDeposit(10n, 100n, 0n, 2_000n, 1_000n);
    expect(estimate).toEqual({ shares: 50n, contributed0: 0n, contributed1: 100n });
  });

  it('mirrors mulDivRoundingUp for awkward ratios', () => {
    const estimate = estimateDeposit(1n, 100n, 3n, 100n, 7n);
    expect(estimate).toEqual({ shares: 2n, contributed0: 1n, contributed1: 29n });
  });
});

describe('estimateWithdraw', () => {
  it('is proportional and unavailable without supply', () => {
    expect(estimateWithdraw(100n, 1_000n, 2_000n, 1_000n)).toEqual({
      amount0: 100n,
      amount1: 200n,
    });
    expect(estimateWithdraw(100n, 1_000n, 2_000n, undefined)).toBeUndefined();
  });
});

describe('applySlippage', () => {
  it('rejects invalid basis points and floors the result', () => {
    expect(applySlippage(1_000n, 50)).toBe(995n);
    expect(applySlippage(1_000n, 10_001)).toBeUndefined();
    expect(applySlippage(1_000n, Number.NaN)).toBeUndefined();
  });
});
