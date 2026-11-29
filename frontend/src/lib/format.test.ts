import { describe, expect, it } from 'vitest';
import { padHex, stringToHex } from 'viem';

import {
  bytes32Label,
  describeTransactionError,
  formatAmount,
  formatInteger,
  modeLabel,
  parseAmount,
  reasonCopy,
  shortAddress,
} from './format';

describe('formatters', () => {
  it('formats token amounts and integers', () => {
    expect(formatAmount(1_250_000n, 6, 2)).toBe('1.25');
    expect(formatAmount(21_469_197_511n, 18, 6)).toBe('0.0000000214692');
    expect(formatAmount(undefined, 18)).toBe('—');
    expect(formatInteger(1_234_567n)).toBe('1,234,567');
    expect(shortAddress('0x1234567890abcdef1234567890abcdef12345678', 4)).toBe('0x1234…5678');
  });

  it('parses decimal amounts safely', () => {
    expect(parseAmount('1.25', 6)).toBe(1_250_000n);
    expect(parseAmount(' 0.000001 ', 6)).toBe(1n);
    expect(parseAmount('1.0000001', 6)).toBeUndefined();
    expect(parseAmount('', 6)).toBeUndefined();
  });

  it('decodes reason codes and mode labels', () => {
    const none = padHex(stringToHex('NONE'), { size: 32 });
    expect(bytes32Label(none)).toBe('NONE');
    expect(reasonCopy(none)).toBe('Input passed every validation check.');
    expect(modeLabel(2)).toBe('STATIC');
    expect(modeLabel(9)).toBe('UNKNOWN');
  });

  it('maps known transaction errors to plain language', () => {
    expect(describeTransactionError({ shortMessage: 'execution reverted: NotCurator()' })).toContain('restricted');
    expect(describeTransactionError({ shortMessage: 'execution reverted: InvalidModeTransition()' })).toContain('Step-up only works from RULE_BASED or STATIC');
    expect(describeTransactionError({ shortMessage: 'execution reverted: NotHealthyLongEnough()' })).toContain('healthy blocks');
    expect(describeTransactionError({ shortMessage: 'execution reverted: CooldownActive()' })).toContain('cooldown');
    expect(describeTransactionError({ shortMessage: 'execution reverted: EpochTooSoon()' })).toContain('interval');
    expect(describeTransactionError({ shortMessage: 'ERC20: subtraction underflow' })).toContain('balance or allowance');
    expect(describeTransactionError({ message: 'User rejected the request.' })).toContain('rejected');
  });
});
