import { useReadContract } from 'wagmi';

import { guardHookAbi } from '../abis/IGuardHook.abi';
import { vaultAbi } from '../abis/Vault.abi';
import type { Deployment } from '../config/deployments';

const REFRESH_MS = 12_000;

export function useKeelReads(deployment: Deployment) {
  const vaultAddress = deployment.vault;
  const hookAddress = deployment.hook;

  const describe = useReadContract({
    address: hookAddress,
    abi: guardHookAbi,
    functionName: 'describe',
    query: { refetchInterval: REFRESH_MS },
  });

  const validatedOraclePrice = useReadContract({
    address: hookAddress,
    abi: guardHookAbi,
    functionName: 'validatedOraclePrice',
    query: { refetchInterval: REFRESH_MS },
  });

  const oracleReason = useReadContract({
    address: hookAddress,
    abi: guardHookAbi,
    functionName: 'oracleReason',
    query: { refetchInterval: REFRESH_MS },
  });

  const epochCount = useReadContract({
    address: vaultAddress,
    abi: vaultAbi,
    functionName: 'epochCount',
    query: { refetchInterval: REFRESH_MS },
  });

  const epochInterval = useReadContract({
    address: vaultAddress,
    abi: vaultAbi,
    functionName: 'epochInterval',
    query: { refetchInterval: REFRESH_MS },
  });

  const lastEpochTimestamp = useReadContract({
    address: vaultAddress,
    abi: vaultAbi,
    functionName: 'lastEpochTimestamp',
    query: { refetchInterval: REFRESH_MS },
  });

  const totalSupply = useReadContract({
    address: vaultAddress,
    abi: vaultAbi,
    functionName: 'totalSupply',
    query: { refetchInterval: REFRESH_MS },
  });

  const totalAssets0 = useReadContract({
    address: vaultAddress,
    abi: vaultAbi,
    functionName: 'totalAssets0',
    query: { refetchInterval: REFRESH_MS },
  });

  const totalAssets1 = useReadContract({
    address: vaultAddress,
    abi: vaultAbi,
    functionName: 'totalAssets1',
    query: { refetchInterval: REFRESH_MS },
  });

  const idle0 = useReadContract({
    address: vaultAddress,
    abi: vaultAbi,
    functionName: 'idle0',
    query: { refetchInterval: REFRESH_MS },
  });

  const idle1 = useReadContract({
    address: vaultAddress,
    abi: vaultAbi,
    functionName: 'idle1',
    query: { refetchInterval: REFRESH_MS },
  });

  const feesAccrued0 = useReadContract({
    address: vaultAddress,
    abi: vaultAbi,
    functionName: 'feesAccrued0',
    query: { refetchInterval: REFRESH_MS },
  });

  const feesAccrued1 = useReadContract({
    address: vaultAddress,
    abi: vaultAbi,
    functionName: 'feesAccrued1',
    query: { refetchInterval: REFRESH_MS },
  });

  const tickLower = useReadContract({
    address: vaultAddress,
    abi: vaultAbi,
    functionName: 'tickLower',
    query: { refetchInterval: REFRESH_MS },
  });

  const tickUpper = useReadContract({
    address: vaultAddress,
    abi: vaultAbi,
    functionName: 'tickUpper',
    query: { refetchInterval: REFRESH_MS },
  });

  const liquidity = useReadContract({
    address: vaultAddress,
    abi: vaultAbi,
    functionName: 'liquidity',
    query: { refetchInterval: REFRESH_MS },
  });

  const isLoading = [
    describe,
    validatedOraclePrice,
    oracleReason,
    epochCount,
    epochInterval,
    lastEpochTimestamp,
    totalSupply,
    totalAssets0,
    totalAssets1,
    idle0,
    idle1,
    feesAccrued0,
    feesAccrued1,
    tickLower,
    tickUpper,
    liquidity,
  ].some((query) => query.isPending);

  const isError = [
    describe,
    validatedOraclePrice,
    oracleReason,
    epochCount,
    epochInterval,
    lastEpochTimestamp,
    totalSupply,
    totalAssets0,
    totalAssets1,
    idle0,
    idle1,
    feesAccrued0,
    feesAccrued1,
    tickLower,
    tickUpper,
    liquidity,
  ].some((query) => query.isError);

  return {
    describe,
    validatedOraclePrice,
    oracleReason,
    epochCount,
    epochInterval,
    lastEpochTimestamp,
    totalSupply,
    totalAssets0,
    totalAssets1,
    idle0,
    idle1,
    feesAccrued0,
    feesAccrued1,
    tickLower,
    tickUpper,
    liquidity,
    isLoading,
    isError,
    refetchAll: () => {
      void describe.refetch();
      void validatedOraclePrice.refetch();
      void oracleReason.refetch();
      void epochCount.refetch();
      void totalSupply.refetch();
    },
  };
}

export type KeelReads = ReturnType<typeof useKeelReads>;
