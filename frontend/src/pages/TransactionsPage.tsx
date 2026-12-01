import { useState } from 'react';
import { erc20Abi, formatUnits, type Address } from 'viem';
import { useAccount, useChainId, usePublicClient, useWriteContract } from 'wagmi';

import { ConnectButton } from '../components/ConnectButton';
import { guardHookWriteAbi, vaultWriteAbi } from '../data/writeAbis';
import type { Deployment } from '../config/deployments';
import { useKeelReads } from '../hooks/useKeelReads';
import { useTokenAccountState } from '../hooks/useTokenAccountState';
import { applySlippage, estimateDeposit, estimateWithdraw } from '../lib/estimate';
import {
  describeTransactionError,
  formatAmount,
  formatUnixTimestamp,
  modeLabel,
  parseAmount,
} from '../lib/format';
import { transactionHashFromError, waitForSuccess } from '../lib/transaction';

type Props = { deployment: Deployment };

type TxPhase = 'idle' | 'approving' | 'submitting' | 'waiting' | 'done' | 'error';

type TxState = {
  phase: TxPhase;
  message: string;
  hash?: `0x${string}`;
};

function explorerUrl(hash: `0x${string}`): string {
  return `https://sepolia.etherscan.io/tx/${hash}`;
}

export function TransactionsPage({ deployment }: Props) {
  const { address } = useAccount();
  const chainId = useChainId();
  const publicClient = usePublicClient();
  const { writeContractAsync } = useWriteContract();
  const reads = useKeelReads(deployment);
  const tokens = useTokenAccountState(deployment);

  const [amount0Input, setAmount0Input] = useState('');
  const [amount1Input, setAmount1Input] = useState('');
  const [slippageInput, setSlippageInput] = useState('50');
  const [sharesInput, setSharesInput] = useState('');
  const [tx, setTx] = useState<TxState>({ phase: 'idle', message: '' });

  const correctChain = chainId === 11155111;
  const busy = tx.phase === 'approving' || tx.phase === 'submitting' || tx.phase === 'waiting';

  const amount0 = parseAmount(amount0Input, deployment.token0.decimals);
  const amount1 = parseAmount(amount1Input, deployment.token1.decimals);
  const withdrawShares = parseAmount(sharesInput, 18);
  const shareBalance = tokens.shares.data;
  const shareBalanceExact = shareBalance === undefined ? undefined : formatUnits(shareBalance, 18);
  const shareStatus = !address
    ? 'connect'
    : !correctChain
      ? 'wrong-chain'
      : tokens.shares.isError
        ? 'error'
        : shareBalance === 0n
          ? 'empty'
          : 'ready';
  const slippageBps = Number.parseInt(slippageInput || '0', 10);
  const validSlippage = Number.isFinite(slippageBps) && slippageBps >= 0 && slippageBps <= 10_000;

  const holdings0 = reads.totalAssets0.data ?? undefined;
  const holdings1 = reads.totalAssets1.data ?? undefined;
  const supply = reads.totalSupply.data ?? undefined;
  const currentMode = reads.describe.data?.mode;
  const stepUpAvailable = currentMode !== undefined && currentMode !== 0 && currentMode !== 3;
  const stepUpBlockedReason =
    currentMode === 0
      ? 'ADAPTIVE is already the most permissive mode; there is no higher rung.'
      : currentMode === 3
        ? 'EXIT is terminal; no step-up is possible.'
        : undefined;
  const stepUpState =
    currentMode === 0
      ? 'Blocked: ADAPTIVE'
      : currentMode === 3
        ? 'Blocked: EXIT'
        : currentMode === undefined
          ? 'Reading mode'
          : 'Health-gated';

  const epochCount = reads.epochCount.data;
  const lastEpochTimestamp = reads.lastEpochTimestamp.data;
  const epochInterval = reads.epochInterval.data;
  const nextEpochAt =
    lastEpochTimestamp !== undefined && epochInterval !== undefined
      ? lastEpochTimestamp + BigInt(epochInterval)
      : undefined;
  const closeEligible =
    epochCount === 0n ||
    (nextEpochAt !== undefined && BigInt(Math.floor(Date.now() / 1_000)) >= nextEpochAt);
  const closeEpochState =
    epochCount === undefined
      ? 'Reading epoch state'
      : closeEligible
        ? 'Eligible now'
        : nextEpochAt !== undefined
          ? `Available ${formatUnixTimestamp(nextEpochAt)}`
          : 'Waiting for interval';

  const depositEstimate = estimateDeposit(amount0, amount1, holdings0, holdings1, supply);
  const minShares = depositEstimate
    ? applySlippage(depositEstimate.shares, validSlippage ? slippageBps : undefined)
    : undefined;
  const withdrawEstimate = estimateWithdraw(withdrawShares, holdings0, holdings1, supply);
  const insufficientBalance0 =
    depositEstimate !== undefined &&
    tokens.balance0.data !== undefined &&
    depositEstimate.contributed0 > tokens.balance0.data;
  const insufficientBalance1 =
    depositEstimate !== undefined &&
    tokens.balance1.data !== undefined &&
    depositEstimate.contributed1 > tokens.balance1.data;
  const insufficientBalance = insufficientBalance0 || insufficientBalance1;

  async function wait(hash: `0x${string}`) {
    if (!publicClient) throw new Error('RPC client unavailable.');
    setTx({ phase: 'waiting', message: 'Waiting for confirmation…', hash });
    await waitForSuccess(publicClient, hash);
    reads.refetchAll();
    tokens.refetchAll();
  }

  function fail(error: unknown) {
    setTx({
      phase: 'error',
      message: describeTransactionError(error),
      hash: transactionHashFromError(error),
    });
  }

  async function approveIfNeeded(token: Address, allowance: bigint | undefined, amount: bigint, symbol: string) {
    if (amount === 0n) return;
    if (allowance !== undefined && allowance >= amount) return;
    setTx({ phase: 'approving', message: `Approving ${symbol} for the vault…` });
    const hash = await writeContractAsync({
      address: token,
      abi: erc20Abi,
      functionName: 'approve',
      args: [deployment.vault, amount],
    });
    await wait(hash);
  }

  async function onDeposit() {
    if (!address || !correctChain) return;
    if (
      amount0 === undefined ||
      amount1 === undefined ||
      amount0 <= 0n ||
      amount1 <= 0n ||
      minShares === undefined ||
      depositEstimate === undefined
    ) {
      setTx({ phase: 'error', message: 'Enter valid amounts. First-deposit estimates are not available in the UI.' });
      return;
    }
    if (insufficientBalance) {
      setTx({
        phase: 'error',
        message: `Insufficient ${deployment.token0.symbol}/${deployment.token1.symbol} balance for the estimated contribution. Mint test tokens first.`,
      });
      return;
    }

    try {
      await approveIfNeeded(
        deployment.token0.address,
        tokens.allowance0.data,
        depositEstimate.contributed0,
        deployment.token0.symbol,
      );
      await approveIfNeeded(
        deployment.token1.address,
        tokens.allowance1.data,
        depositEstimate.contributed1,
        deployment.token1.symbol,
      );

      setTx({ phase: 'submitting', message: 'Submitting deposit…' });
      const hash = await writeContractAsync({
        address: deployment.vault,
        abi: vaultWriteAbi,
        functionName: 'deposit',
        args: [amount0, amount1, address, minShares],
      });
      await wait(hash);
      setTx({ phase: 'done', message: 'Deposit confirmed.', hash });
    } catch (error) {
      fail(error);
    }
  }

  async function onWithdraw() {
    if (!address || !correctChain) return;
    if (withdrawShares === undefined || withdrawShares <= 0n) {
      setTx({ phase: 'error', message: 'Enter a valid share amount.' });
      return;
    }

    try {
      setTx({ phase: 'submitting', message: 'Submitting in-kind withdrawal…' });
      const hash = await writeContractAsync({
        address: deployment.vault,
        abi: vaultWriteAbi,
        functionName: 'withdraw',
        args: [withdrawShares, address],
      });
      await wait(hash);
      setTx({ phase: 'done', message: 'Withdrawal confirmed. Tokens were returned in kind.', hash });
    } catch (error) {
      fail(error);
    }
  }

  async function runPublicAction(action: 'rebalance' | 'closeEpoch' | 'evaluate' | 'tryStepUp') {
    try {
      setTx({ phase: 'submitting', message: `Submitting ${action}…` });
      let hash: `0x${string}`;
      if (action === 'rebalance' || action === 'closeEpoch') {
        hash = await writeContractAsync({
          address: deployment.vault,
          abi: vaultWriteAbi,
          functionName: action,
        });
      } else {
        hash = await writeContractAsync({
          address: deployment.hook,
          abi: guardHookWriteAbi,
          functionName: action,
        });
      }
      await wait(hash);
      setTx({ phase: 'done', message: `${action} confirmed.`, hash });
    } catch (error) {
      fail(error);
    }
  }

  return (
    <div className="page">
      <header className="pageHeader">
        <div>
          <p className="eyebrow">Transact</p>
          <h1>Deposit and withdraw</h1>
        </div>
        <ConnectButton />
      </header>

      <section className="accountStrip" aria-label="Your vault position">
        <div className="accountItem">
          <span>KEEL shares</span>
          <strong>
            {shareBalance === undefined ? '—' : formatAmount(shareBalance, 18, 6)}
          </strong>
          <code className="accountExact">{shareBalanceExact ?? '—'}</code>
        </div>
        <div className="accountItem">
          <span>{deployment.token0.symbol} balance</span>
          <strong>{formatAmount(tokens.balance0.data, deployment.token0.decimals, 4)}</strong>
        </div>
        <div className="accountItem">
          <span>{deployment.token1.symbol} balance</span>
          <strong>{formatAmount(tokens.balance1.data, deployment.token1.decimals, 4)}</strong>
        </div>
        <div className="accountStripActions">
          <button type="button" className="buttonSecondary" onClick={tokens.refetchAll}>
            Refresh
          </button>
          {address ? (
            <a
              className="textLink"
              href={`https://sepolia.etherscan.io/token/${deployment.vault}?a=${address}`}
              target="_blank"
              rel="noreferrer noopener"
            >
              Verify ↗
            </a>
          ) : null}
        </div>
      </section>

      {shareStatus === 'connect' ? (
        <div className="txStatus">Connect a wallet to read your share balance.</div>
      ) : null}
      {shareStatus === 'wrong-chain' ? (
        <div className="txStatus error">Switch to Sepolia before transacting.</div>
      ) : null}
      {shareStatus === 'error' ? (
        <div className="txStatus error">
          The vault could not read your share balance from this RPC. Try Refresh, or verify it on
          Etherscan.
        </div>
      ) : null}
      {shareStatus === 'empty' ? (
        <div className="txStatus">
          This wallet has no KEEL shares in the selected deployment. If you deposited elsewhere,
          switch the deployment in the header.
        </div>
      ) : null}

      <div className="txGrid">
        <section className="txForm">
          <h2>Deposit</h2>
          <p className="txHelp">
            Balances: {formatAmount(tokens.balance0.data, deployment.token0.decimals, 4)} {deployment.token0.symbol}
            {' · '}
            {formatAmount(tokens.balance1.data, deployment.token1.decimals, 4)} {deployment.token1.symbol}
          </p>

          <div className="txField">
            <label htmlFor="amount0">{deployment.token0.symbol} amount</label>
            <div className="txInputRow">
              <input
                id="amount0"
                inputMode="decimal"
                value={amount0Input}
                onChange={(event) => setAmount0Input(event.target.value)}
                placeholder="0.0"
              />
              <span className="txToken">{deployment.token0.symbol}</span>
            </div>
          </div>

          <div className="txField">
            <label htmlFor="amount1">{deployment.token1.symbol} amount</label>
            <div className="txInputRow">
              <input
                id="amount1"
                inputMode="decimal"
                value={amount1Input}
                onChange={(event) => setAmount1Input(event.target.value)}
                placeholder="0.0"
              />
              <span className="txToken">{deployment.token1.symbol}</span>
            </div>
          </div>

          <div className="txField">
            <label htmlFor="slippage">Min shares tolerance</label>
            <div className="txInputRow">
              <input
                id="slippage"
                inputMode="numeric"
                value={slippageInput}
                onChange={(event) => setSlippageInput(event.target.value)}
              />
              <span className="txToken">bps</span>
            </div>
            <div className="txHelp">50 bps = accept up to 0.5% below the estimated share count.</div>
          </div>

          <div className="txSummary">
            <div className="txSummaryRow">
              <span>Estimated shares</span>
              <span>{depositEstimate === undefined ? '—' : formatAmount(depositEstimate.shares, 18, 6)}</span>
            </div>
            <div className="txSummaryRow">
              <span>minShares</span>
              <span>{minShares === undefined ? '—' : formatAmount(minShares, 18, 6)}</span>
            </div>
            <div className="txSummaryRow">
              <span>Contributed {deployment.token0.symbol}</span>
              <span>{depositEstimate === undefined ? '—' : formatAmount(depositEstimate.contributed0, deployment.token0.decimals, 6)}</span>
            </div>
            <div className="txSummaryRow">
              <span>Contributed {deployment.token1.symbol}</span>
              <span>{depositEstimate === undefined ? '—' : formatAmount(depositEstimate.contributed1, deployment.token1.decimals, 6)}</span>
            </div>
          </div>

          <div className="txActions">
            <button
              type="button"
              className="buttonPrimary"
              disabled={!address || !correctChain || busy || minShares === undefined || insufficientBalance}
              onClick={() => void onDeposit()}
            >
              Approve and deposit
            </button>
          </div>
          <p className="txHelp">
            Shares are minted from the limiting side of your contribution relative to current holdings.
            Any excess of the other token accrues to existing holders. Actual shares are determined by
            the contract and shown by the `Deposited` event.
          </p>
          {insufficientBalance ? (
            <p className="txStatus error">
              Your connected wallet does not hold enough {deployment.token0.symbol} or {deployment.token1.symbol}
              {' '}for this contribution. Faucet-mint to the connected address, then retry.
            </p>
          ) : null}
        </section>

        <section className="txForm">
          <h2>Withdraw</h2>
          <p className="txHelp" title={shareBalanceExact}>
            Redeemable shares: {formatAmount(shareBalance, 18, 6)}
          </p>

          <div className="txField">
            <div className="txFieldHeader">
              <label htmlFor="withdrawShares">Shares to redeem</label>
              <button
                type="button"
                className="txMax"
                disabled={shareBalance === undefined || shareBalance === 0n}
                onClick={() => setSharesInput(shareBalance ? formatUnits(shareBalance, 18) : '')}
              >
                Use max
              </button>
            </div>
            <div className="txInputRow">
              <input
                id="withdrawShares"
                inputMode="decimal"
                value={sharesInput}
                onChange={(event) => setSharesInput(event.target.value)}
                placeholder="0.0"
              />
              <span className="txToken">KEEL</span>
            </div>
          </div>

          <div className="txSummary">
            <div className="txSummaryRow">
              <span>Estimated {deployment.token0.symbol}</span>
              <span>{withdrawEstimate === undefined ? '—' : formatAmount(withdrawEstimate.amount0, deployment.token0.decimals, 6)}</span>
            </div>
            <div className="txSummaryRow">
              <span>Estimated {deployment.token1.symbol}</span>
              <span>{withdrawEstimate === undefined ? '—' : formatAmount(withdrawEstimate.amount1, deployment.token1.decimals, 6)}</span>
            </div>
          </div>

          <div className="txActions">
            <button
              type="button"
              className="buttonPrimary"
              disabled={!address || !correctChain || busy || withdrawShares === undefined || withdrawShares <= 0n}
              onClick={() => void onWithdraw()}
            >
              Withdraw in kind
            </button>
          </div>
          <p className="txHelp">
            Withdrawal returns both underlying tokens in kind and is allowed in every mode. Use max
            to redeem your full balance, then confirm “Withdraw in kind”. Amounts depend on the vault
            position and idle balances at execution time. No instant-liquidity guarantee is implied.
          </p>
        </section>
      </div>

      <section className="panel">
        <div className="panelHeader">
          <h2>Public actions</h2>
          <span className="panelStatus">permissionless</span>
        </div>
        <p className="txHelp">
          Any wallet can call these. Some are expected to skip or revert when conditions are not
          met; that is part of the design, not a failure. There is no keeper.
        </p>
        <div className="publicActionList">
          <div className="publicAction">
            <div>
              <h3>
                Rebalance
                <span className="actionState">Any mode · may skip</span>
              </h3>
              <p id="action-rebalance-help">
                Recomputes a range from the vault’s current holdings and moves liquidity there. It
                does not swap tokens. It can return false with a reason such as
                <code>ALREADY_CENTERED</code>, <code>MOVE_TOO_LARGE</code> or{' '}
                <code>OUT_OF_BOUNDS</code>. A skip is a valid result, not a failed transaction.
              </p>
            </div>
            <button
              type="button"
              className="buttonSecondary"
              aria-describedby="action-rebalance-help"
              disabled={busy}
              onClick={() => void runPublicAction('rebalance')}
            >
              Rebalance
            </button>
          </div>

          <div className="publicAction">
            <div>
              <h3>
                Close epoch
                <span className={`actionState ${closeEligible ? 'ready' : 'waiting'}`}>
                  {closeEpochState}
                </span>
              </h3>
              <p id="action-close-epoch-help">
                Records NAV, share price, drawdown, mode and whether the oracle price was valid.
                It is permissionless, but it reverts before the configured interval. This is how
                Keel and HODL get their next funded epoch mark.
              </p>
            </div>
            <button
              type="button"
              className="buttonSecondary"
              aria-describedby="action-close-epoch-help"
              disabled={busy}
              onClick={() => void runPublicAction('closeEpoch')}
            >
              Close epoch
            </button>
          </div>

          <div className="publicAction">
            <div>
              <h3>
                Evaluate
                <span className="actionState">Any mode · may step down</span>
              </h3>
              <p id="action-evaluate-help">
                Rechecks oracle freshness, validity, deviation, pool jumps and rebalance timing. It
                can step the strategy down one rung. Healthy checks count toward a later step-up,
                but this call never moves the mode up by itself.
              </p>
            </div>
            <button
              type="button"
              className="buttonSecondary"
              aria-describedby="action-evaluate-help"
              disabled={busy}
              onClick={() => void runPublicAction('evaluate')}
            >
              Evaluate
            </button>
          </div>

          <div className="publicAction">
            <div>
              <h3>
                Try step up
                <span className={`actionState ${stepUpAvailable ? 'ready' : 'blocked'}`}>
                  {stepUpState}
                </span>
              </h3>
              <p id="action-try-step-up-help">
                Moves one rung up from <code>RULE_BASED</code> or <code>STATIC</code>. It requires
                enough healthy blocks, the cooldown, and a healthy oracle. It can still revert when
                those conditions are not met. From <code>ADAPTIVE</code> or <code>EXIT</code> it
                reverts by design. Current mode: <code>{modeLabel(currentMode)}</code>.
              </p>
            </div>
            <button
              type="button"
              className="buttonSecondary"
              aria-describedby="action-try-step-up-help"
              disabled={busy || !stepUpAvailable}
              title={stepUpBlockedReason}
              onClick={() => void runPublicAction('tryStepUp')}
            >
              Try step up
            </button>
          </div>
        </div>
      </section>

      {tx.phase !== 'idle' ? (
        <div
          className={`txStatus ${tx.phase === 'error' ? 'error' : tx.phase === 'done' ? 'success' : ''}`}
          role="status"
          aria-live="polite"
        >
          <strong>{tx.phase}:</strong> {tx.message}
          {tx.hash ? (
            <>
              {' · '}
              <a href={explorerUrl(tx.hash)} target="_blank" rel="noreferrer">
                view transaction
              </a>
            </>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
