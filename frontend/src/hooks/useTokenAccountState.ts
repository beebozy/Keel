import { erc20Abi } from 'viem';
import { useAccount, useReadContract } from 'wagmi';

import type { Deployment } from '../config/deployments';

export function useTokenAccountState(deployment: Deployment) {
  const { address } = useAccount();
  const enabled = Boolean(address);
  const args = address ? ([address] as const) : undefined;

  const balance0 = useReadContract({
    address: deployment.token0.address,
    abi: erc20Abi,
    functionName: 'balanceOf',
    args,
    query: { enabled, refetchInterval: 12_000, refetchOnWindowFocus: true, retry: 2 },
  });

  const balance1 = useReadContract({
    address: deployment.token1.address,
    abi: erc20Abi,
    functionName: 'balanceOf',
    args,
    query: { enabled, refetchInterval: 12_000, refetchOnWindowFocus: true, retry: 2 },
  });

  const allowance0 = useReadContract({
    address: deployment.token0.address,
    abi: erc20Abi,
    functionName: 'allowance',
    args: address ? [address, deployment.vault] : undefined,
    query: { enabled, refetchInterval: 12_000, refetchOnWindowFocus: true, retry: 2 },
  });

  const allowance1 = useReadContract({
    address: deployment.token1.address,
    abi: erc20Abi,
    functionName: 'allowance',
    args: address ? [address, deployment.vault] : undefined,
    query: { enabled, refetchInterval: 12_000, refetchOnWindowFocus: true, retry: 2 },
  });

  const shares = useReadContract({
    address: deployment.vault,
    abi: erc20Abi,
    functionName: 'balanceOf',
    args,
    query: { enabled, refetchInterval: 12_000, refetchOnWindowFocus: true, retry: 2 },
  });

  return {
    balance0,
    balance1,
    allowance0,
    allowance1,
    shares,
    refetchAll: () => {
      void balance0.refetch();
      void balance1.refetch();
      void allowance0.refetch();
      void allowance1.refetch();
      void shares.refetch();
    },
  };
}
