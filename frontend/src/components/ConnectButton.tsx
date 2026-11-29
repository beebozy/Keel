import { useAccount, useConnect, useDisconnect, useSwitchChain } from 'wagmi';

export function ConnectButton() {
  const { address, isConnected, chainId } = useAccount();
  const { connectors, connect, isPending } = useConnect();
  const { disconnect } = useDisconnect();
  const { switchChain } = useSwitchChain();

  if (!isConnected) {
    const injected = connectors[0];
    return (
      <button
        type="button"
        className="buttonPrimary"
        disabled={!injected || isPending}
        onClick={() => injected && connect({ connector: injected })}
      >
        Connect wallet
      </button>
    );
  }

  if (chainId !== 11155111) {
    return (
      <button type="button" className="buttonPrimary" onClick={() => switchChain({ chainId: 11155111 })}>
        Switch to Sepolia
      </button>
    );
  }

  return (
    <button type="button" className="buttonSecondary" onClick={() => disconnect()}>
      {address ? `${address.slice(0, 6)}…${address.slice(-4)}` : 'Connected'}
    </button>
  );
}
