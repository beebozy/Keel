export type DepositEstimate = {
  shares: bigint;
  contributed0: bigint;
  contributed1: bigint;
};

export type WithdrawEstimate = {
  amount0: bigint;
  amount1: bigint;
};

const MAX_UINT256 = (1n << 256n) - 1n;

function mulDivRoundingUp(a: bigint, b: bigint, denominator: bigint): bigint {
  if (denominator === 0n) return 0n;
  return (a * b + denominator - 1n) / denominator;
}

/**
 * Mirrors VaultAccounting.depositShares for a vault that already has supply.
 * Returns undefined for the first deposit because liquidity-unit share math
 * cannot be derived from token balances alone.
 */
export function estimateDeposit(
  offered0: bigint | undefined,
  offered1: bigint | undefined,
  holdings0: bigint | undefined,
  holdings1: bigint | undefined,
  supply: bigint | undefined,
): DepositEstimate | undefined {
  if (
    offered0 === undefined ||
    offered1 === undefined ||
    holdings0 === undefined ||
    holdings1 === undefined ||
    supply === undefined ||
    supply === 0n ||
    (holdings0 === 0n && holdings1 === 0n)
  ) {
    return undefined;
  }

  const s0 = holdings0 === 0n ? MAX_UINT256 : (offered0 * supply) / holdings0;
  const s1 = holdings1 === 0n ? MAX_UINT256 : (offered1 * supply) / holdings1;
  const shares = s0 < s1 ? s0 : s1;

  return {
    shares,
    contributed0: holdings0 === 0n ? 0n : mulDivRoundingUp(holdings0, shares, supply),
    contributed1: holdings1 === 0n ? 0n : mulDivRoundingUp(holdings1, shares, supply),
  };
}

/** Proportional estimate only; execution may include newly collected fees. */
export function estimateWithdraw(
  shares: bigint | undefined,
  holdings0: bigint | undefined,
  holdings1: bigint | undefined,
  supply: bigint | undefined,
): WithdrawEstimate | undefined {
  if (
    shares === undefined ||
    holdings0 === undefined ||
    holdings1 === undefined ||
    supply === undefined ||
    supply === 0n
  ) {
    return undefined;
  }

  return {
    amount0: (holdings0 * shares) / supply,
    amount1: (holdings1 * shares) / supply,
  };
}

export function applySlippage(shares: bigint, bps: number | undefined): bigint | undefined {
  if (bps === undefined || !Number.isFinite(bps) || bps < 0 || bps > 10_000) return undefined;
  return (shares * BigInt(10_000 - bps)) / 10_000n;
}
