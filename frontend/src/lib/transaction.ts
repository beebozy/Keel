import type { PublicClient } from 'viem';

export class TransactionRevertedError extends Error {
  constructor(readonly hash: `0x${string}`) {
    super('Transaction reverted on-chain. No state was changed.');
    this.name = 'TransactionRevertedError';
  }
}

export async function waitForSuccess(client: PublicClient, hash: `0x${string}`) {
  const receipt = await client.waitForTransactionReceipt({ hash });
  if (receipt.status !== 'success') throw new TransactionRevertedError(hash);
  return receipt;
}

export function transactionHashFromError(error: unknown): `0x${string}` | undefined {
  return error instanceof TransactionRevertedError ? error.hash : undefined;
}
