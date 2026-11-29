import type { PublicClient } from 'viem';
import { describe, expect, it, vi } from 'vitest';

import { TransactionRevertedError, transactionHashFromError, waitForSuccess } from './transaction';

const hash = '0x1234567890abcdef1234567890abcdef1234567890abcdef1234567890abcdef' as const;

describe('waitForSuccess', () => {
  it('accepts successful receipts', async () => {
    const receipt = { status: 'success', transactionHash: hash };
    const client = {
      waitForTransactionReceipt: vi.fn().mockResolvedValue(receipt),
    } as unknown as PublicClient;

    await expect(waitForSuccess(client, hash)).resolves.toBe(receipt);
  });

  it('rejects reverted receipts and keeps the hash', async () => {
    const client = {
      waitForTransactionReceipt: vi.fn().mockResolvedValue({ status: 'reverted', transactionHash: hash }),
    } as unknown as PublicClient;

    await expect(waitForSuccess(client, hash)).rejects.toBeInstanceOf(TransactionRevertedError);
    await expect(waitForSuccess(client, hash)).rejects.toMatchObject({ hash });
    expect(transactionHashFromError(new TransactionRevertedError(hash))).toBe(hash);
  });
});
