import { formatUnits, hexToString, parseUnits, type Address, type Hex } from 'viem';

export function shortAddress(address?: Address | string | null, size = 6): string {
  if (!address) return '—';
  if (address.length <= size * 2 + 2) return address;
  return `${address.slice(0, size + 2)}…${address.slice(-size)}`;
}

export function formatAmount(
  value: bigint | undefined,
  decimals: number,
  maximumFractionDigits = 6,
): string {
  if (value === undefined) return '—';
  const formatted = formatUnits(value, decimals);
  const number = Number(formatted);
  if (!Number.isFinite(number)) return formatted;
  const rounded = new Intl.NumberFormat('en-US', {
    maximumFractionDigits,
  }).format(number);
  // Small share amounts can round to zero at the default precision. Show their
  // significant digits instead of hiding a real balance behind "0".
  if (number !== 0 && rounded === '0') {
    return new Intl.NumberFormat('en-US', {
      maximumSignificantDigits: 6,
    }).format(number);
  }
  return rounded;
}

export function formatInteger(value: bigint | number | undefined): string {
  if (value === undefined) return '—';
  return new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 }).format(value);
}

export function bytes32Label(raw?: Hex | string | null): string {
  if (!raw || raw === '0x') return 'UNAVAILABLE';
  try {
    const decoded = hexToString(raw as Hex).replace(/\0/g, '').trim();
    return decoded || 'UNKNOWN';
  } catch {
    return 'UNKNOWN';
  }
}

export const MODES = ['ADAPTIVE', 'RULE_BASED', 'STATIC', 'EXIT'] as const;

export function modeLabel(mode?: number): string {
  if (mode === undefined || mode < 0 || mode > 3) return 'UNKNOWN';
  return MODES[mode];
}

const REASON_COPY: Record<string, string> = {
  NONE: 'Input passed every validation check.',
  POOL_JUMP: 'Pool price moved beyond the allowed threshold.',
  ORACLE_FAIL: 'The oracle could not be read.',
  ORACLE_INVALID: 'The oracle returned an invalid value.',
  ORACLE_STALE: 'The oracle value is older than the permitted age.',
  DEVIATION: 'Oracle and pool prices disagree beyond tolerance.',
  NO_REBALANCE: 'The rebalance condition was not satisfied in time.',
  DRAWDOWN: 'Share-price drawdown exceeded the configured limit.',
  CURATOR: 'The curator intentionally reduced permitted complexity.',
  STEP_UP: 'Health conditions allowed restored execution.',
  NOT_NEEDED: 'Evaluation found no required change.',
  NO_POSITION: 'The vault has no active range to manage.',
  MOVE_TOO_LARGE: 'The proposed move exceeded the allowed range.',
  ALREADY_CENTERED: 'The position is already within acceptable bounds.',
  OUT_OF_BOUNDS: 'A position or input exceeded its configured boundary.',
};

export function reasonCopy(raw?: Hex | string | null): string {
  const label = bytes32Label(raw);
  return REASON_COPY[label] ?? `Reason code: ${label}.`;
}

export function formatUnixTimestamp(value: bigint | number | undefined): string {
  if (value === undefined) return '—';
  const seconds = typeof value === 'bigint' ? Number(value) : value;
  if (!seconds) return '—';
  return new Date(seconds * 1000).toLocaleString('en-US', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

export function parseAmount(input: string, decimals: number): bigint | undefined {
  const trimmed = input.trim();
  if (!/^(?:\d+\.?\d*|\.\d+)$/.test(trimmed)) return undefined;
  const fraction = trimmed.includes('.') ? trimmed.split('.')[1] ?? '' : '';
  if (fraction.length > decimals) return undefined;
  try {
    return parseUnits(trimmed, decimals);
  } catch {
    return undefined;
  }
}

export function describeTransactionError(error: unknown): string {
  if (!error || typeof error !== 'object') return 'Transaction failed.';
  const candidate = error as { shortMessage?: string; message?: string; cause?: unknown };
  const raw = candidate.shortMessage ?? candidate.message ?? 'Transaction failed.';

  if (/SlippageExceeded/i.test(raw)) return 'Estimated shares fell below your minShares setting.';
  if (/DepositRejected/i.test(raw)) return 'The vault rejected the deposit based on its current risk state.';
  if (/EpochTooSoon/i.test(raw)) return 'The epoch interval has not elapsed yet.';
  if (/TooSoon|CooldownActive/i.test(raw)) return 'The action is still inside its cooldown window.';
  if (/NotHealthyLongEnough/i.test(raw)) return 'Not enough healthy blocks yet. Run evaluate() in distinct blocks, then retry.';
  if (/Unhealthy/i.test(raw)) return 'The oracle check is unhealthy. Retry while the validated oracle reason is NONE.';
  if (/NotCurator|NotOwner/i.test(raw)) return 'This action is restricted to its configured owner.';
  if (/InvalidModeTransition/i.test(raw)) {
    return 'That mode transition is not allowed. Step-up only works from RULE_BASED or STATIC; step down first.';
  }
  if (/UnwindNotAllowed/i.test(raw)) return 'Unwind is only available in EXIT mode or to the curator.';
  if (/InsufficientAllowance/i.test(raw)) return 'Token allowance is too low. Approve the vault first.';
  if (/subtraction underflow/i.test(raw)) return 'Token balance or allowance was too low; the transfer could not be made.';
  if (/InsufficientBalance/i.test(raw)) return 'Your token balance is too low.';
  if (/User rejected/i.test(raw)) return 'Transaction rejected in wallet.';

  return raw.split('\n')[0] ?? 'Transaction failed.';
}
