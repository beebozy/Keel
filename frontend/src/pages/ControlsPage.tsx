import { useState } from 'react';
import { useAccount, useChainId, usePublicClient, useReadContract, useWriteContract } from 'wagmi';

import { ConnectButton } from '../components/ConnectButton';
import type { Deployment } from '../config/deployments';
import { guardHookWriteAbi, mockOracleAbi, vaultWriteAbi } from '../data/writeAbis';
import { useKeelReads } from '../hooks/useKeelReads';
import { describeTransactionError, formatAmount, modeLabel, parseAmount, shortAddress } from '../lib/format';
import { transactionHashFromError, waitForSuccess } from '../lib/transaction';

type Props = { deployment: Deployment };

type TxPhase = 'idle' | 'submitting' | 'waiting' | 'done' | 'error';
type TxState = { phase: TxPhase; message: string; hash?: `0x${string}` };

const TARGET_MODES = [
  { value: 1, label: '1 · Rule-based' },
  { value: 2, label: '2 · Static' },
  { value: 3, label: '3 · Exit' },
];

function explorerUrl(hash: `0x${string}`): string {
  return `https://sepolia.etherscan.io/tx/${hash}`;
}

function sameAddress(a?: string, b?: string): boolean {
  return Boolean(a && b && a.toLowerCase() === b.toLowerCase());
}

export function ControlsPage({ deployment }: Props) {
  const { address } = useAccount();
  const chainId = useChainId();
  const publicClient = usePublicClient();
  const { writeContractAsync } = useWriteContract();
  const reads = useKeelReads(deployment);

  const [targetMode, setTargetMode] = useState(1);
  const [unwindAcknowledged, setUnwindAcknowledged] = useState(false);
  const [priceInput, setPriceInput] = useState('');
  const [timestampInput, setTimestampInput] = useState('');
  const [oracleValid, setOracleValid] = useState(true);
  const [oracleRevert, setOracleRevert] = useState(false);
  const [malformedKind, setMalformedKind] = useState(0);
  const [tx, setTx] = useState<TxState>({ phase: 'idle', message: '' });

  const correctChain = chainId === 11155111;
  const currentMode = reads.describe.data?.mode;
  const curator = reads.describe.data?.curator ?? deployment.curator;
  const isCurator = sameAddress(address, curator);
  const busy = tx.phase === 'submitting' || tx.phase === 'waiting';

  const ownerRead = useReadContract({
    address: deployment.oracle,
    abi: mockOracleAbi,
    functionName: 'owner',
    query: { enabled: deployment.oracleKind === 'mock' },
  });
  const isOracleOwner = deployment.oracleKind === 'mock' && sameAddress(address, ownerRead.data);

  const price = parseAmount(priceInput, 18);
  const timestamp = Number.parseInt(timestampInput, 10);
  const validTimestamp = Number.isSafeInteger(timestamp) && timestamp > 0;

  async function confirm(hash: `0x${string}`, message: string) {
    if (!publicClient) throw new Error('RPC client unavailable.');
    setTx({ phase: 'waiting', message: 'Transaction submitted. Waiting for confirmation…', hash });
    await waitForSuccess(publicClient, hash);
    reads.refetchAll();
    if (deployment.oracleKind === 'mock') void ownerRead.refetch();
    setTx({ phase: 'done', message, hash });
  }

  async function run(label: string, send: () => Promise<`0x${string}`>, message: string) {
    try {
      setTx({ phase: 'submitting', message: `Submitting ${label}…` });
      const hash = await send();
      await confirm(hash, message);
    } catch (error) {
      setTx({
        phase: 'error',
        message: describeTransactionError(error),
        hash: transactionHashFromError(error),
      });
    }
  }

  function requireWallet(): boolean {
    if (!address || !correctChain) {
      setTx({ phase: 'error', message: 'Connect a wallet on Sepolia before using controls.' });
      return false;
    }
    return true;
  }

  async function stepDown() {
    if (!requireWallet()) return;
    await run(
      'curatorStepDown',
      () =>
        writeContractAsync({
          address: deployment.vault,
          abi: vaultWriteAbi,
          functionName: 'curatorStepDown',
          args: [targetMode],
        }),
      `Step-down to ${modeLabel(targetMode)} confirmed.`,
    );
  }

  async function unwind() {
    if (!requireWallet()) return;
    await run(
      'unwind',
      () =>
        writeContractAsync({
          address: deployment.vault,
          abi: vaultWriteAbi,
          functionName: 'unwind',
        }),
      'Unwind confirmed. Liquidity is idle in the vault; withdraw shares to receive tokens.',
    );
  }

  async function oracleCall(
    label: string,
    functionName: 'setPrice' | 'setPriceAt' | 'setValid' | 'setRevert' | 'setMalformed',
    args: readonly unknown[],
  ) {
    if (!requireWallet()) return;
    await run(
      label,
      () =>
        writeContractAsync({
          address: deployment.oracle,
          abi: mockOracleAbi,
          functionName,
          args: args as never,
        }),
      `${label} confirmed. Read state refreshed.`,
    );
  }

  return (
    <div className="page">
      <header className="pageHeader">
        <div>
          <p className="eyebrow">Controls</p>
          <h1>Restricted actions</h1>
        </div>
        <ConnectButton />
      </header>

      <p className="sectionNote">
        These controls call the deployed contracts directly. The app does not bypass permissions: the
        contracts remain the final authority and may revert.
      </p>

      <section className="panel">
        <div className="panelHeader">
          <h2>Curator</h2>
          <span className="panelStatus">{isCurator ? 'connected as curator' : `curator ${shortAddress(curator, 6)}`}</span>
        </div>
        <dl className="definitionGrid">
          <div>
            <dt>Connected wallet</dt>
            <dd>{shortAddress(address, 8)}</dd>
          </div>
          <div>
            <dt>Current mode</dt>
            <dd>{modeLabel(currentMode)}</dd>
          </div>
          <div>
            <dt>Permission</dt>
            <dd>{isCurator ? 'Granted by contract' : 'Not granted'}</dd>
          </div>
        </dl>

        <div className="controlRow">
          <div>
            <label className="txLabel" htmlFor="targetMode">Step down to</label>
            <select
              id="targetMode"
              className="txSelect"
              value={targetMode}
              onChange={(event) => setTargetMode(Number(event.target.value))}
            >
              {TARGET_MODES.filter((option) => currentMode === undefined || option.value > currentMode).map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
            <p className="txHelp">Only strictly more restrictive modes are valid.</p>
          </div>
          <button
            type="button"
            className="buttonSecondary"
            disabled={!address || !correctChain || !isCurator || busy || currentMode === 3 || targetMode <= (currentMode ?? 0)}
            onClick={() => void stepDown()}
          >
            Step down
          </button>
        </div>

        <div className="controlRow controlDanger">
          <div>
            <strong>Unwind liquidity</strong>
            <p className="txHelp">
              Moves all active liquidity into idle balances. Funds remain claimable only by burning
              vault shares. Curator-only unless the mode is EXIT.
            </p>
            <label className="checkLabel">
              <input
                type="checkbox"
                checked={unwindAcknowledged}
                onChange={(event) => setUnwindAcknowledged(event.target.checked)}
              />
              I understand this removes the active range.
            </label>
          </div>
          <button
            type="button"
            className="buttonSecondary"
            disabled={!address || !correctChain || (!isCurator && currentMode !== 3) || !unwindAcknowledged || busy}
            onClick={() => void unwind()}
          >
            Unwind
          </button>
        </div>
      </section>

      {deployment.oracleKind === 'mock' ? (
        <section className="panel">
          <div className="panelHeader">
            <h2>Mock oracle · negative-path QA</h2>
            <span className="panelStatus">{isOracleOwner ? 'connected as oracle owner' : `owner ${shortAddress(ownerRead.data, 6)}`}</span>
          </div>
          <div className="warningBanner inlineWarning">
            Mock deployment only. These controls do not exist on the Chainlink-backed deployment and
            are intended for step-down and rejection testing.
          </div>

          <div className="controlGrid">
            <div className="txField">
              <label htmlFor="mockPrice">Price X18</label>
              <div className="txInputRow">
                <input
                  id="mockPrice"
                  inputMode="decimal"
                  value={priceInput}
                  onChange={(event) => setPriceInput(event.target.value)}
                  placeholder="1.0"
                />
                <span className="txToken">X18</span>
              </div>
              <div className="txHelp">
                {price === undefined ? 'Enter a positive decimal value.' : `Parsed: ${formatAmount(price, 18, 6)}`}
              </div>
            </div>
            <div className="txField">
              <label htmlFor="mockTimestamp">Updated-at override (seconds)</label>
              <div className="txInputRow">
                <input
                  id="mockTimestamp"
                  inputMode="numeric"
                  value={timestampInput}
                  onChange={(event) => setTimestampInput(event.target.value)}
                  placeholder="optional"
                />
              </div>
              <div className="txHelp">Leave blank to stamp the current block time.</div>
            </div>
          </div>

          <div className="publicActions">
            <button
              type="button"
              className="buttonSecondary"
              disabled={!isOracleOwner || busy || price === undefined || price <= 0n}
              onClick={() => void oracleCall('setPrice', 'setPrice', [price!])}
            >
              Set fresh price
            </button>
            <button
              type="button"
              className="buttonSecondary"
              disabled={!isOracleOwner || busy || price === undefined || price <= 0n || !validTimestamp}
              onClick={() => void oracleCall('setPriceAt', 'setPriceAt', [price!, BigInt(timestamp)])}
            >
              Set stale price
            </button>
            <button
              type="button"
              className="buttonSecondary"
              disabled={!isOracleOwner || busy}
              onClick={() => {
                setOracleValid(true);
                void oracleCall('setValid(true)', 'setValid', [true]);
              }}
            >
              Mark valid
            </button>
            <button
              type="button"
              className="buttonSecondary"
              disabled={!isOracleOwner || busy}
              onClick={() => {
                setOracleValid(false);
                void oracleCall('setValid(false)', 'setValid', [false]);
              }}
            >
              Mark invalid
            </button>
            <button
              type="button"
              className="buttonSecondary"
              disabled={!isOracleOwner || busy}
              onClick={() => {
                setOracleRevert(true);
                void oracleCall('setRevert(true)', 'setRevert', [true]);
              }}
            >
              Force revert
            </button>
            <button
              type="button"
              className="buttonSecondary"
              disabled={!isOracleOwner || busy}
              onClick={() => {
                setOracleRevert(false);
                void oracleCall('setRevert(false)', 'setRevert', [false]);
              }}
            >
              Restore reads
            </button>
          </div>

          <div className="controlRow">
            <div>
              <label className="txLabel" htmlFor="malformedKind">Malformed return kind</label>
              <select
                id="malformedKind"
                className="txSelect"
                value={malformedKind}
                onChange={(event) => setMalformedKind(Number(event.target.value))}
              >
                <option value={0}>0 · normal</option>
                <option value={1}>1 · empty return</option>
                <option value={2}>2 · one-word return</option>
                <option value={3}>3 · invalid bool word</option>
              </select>
              <p className="txHelp">Current UI intent: {oracleValid ? 'valid' : 'invalid'}, {oracleRevert ? 'reverting' : 'readable'}.</p>
            </div>
            <button
              type="button"
              className="buttonSecondary"
              disabled={!isOracleOwner || busy}
              onClick={() => void oracleCall('setMalformed', 'setMalformed', [malformedKind])}
            >
              Apply malformed kind
            </button>
          </div>
        </section>
      ) : (
        <section className="panel">
          <div className="panelHeader">
            <h2>Oracle controls</h2>
            <span className="panelStatus">not applicable</span>
          </div>
          <p className="sectionNote">
            This deployment uses a Chainlink-backed adapter. The frontend exposes no oracle write
            controls because the adapter has none.
          </p>
        </section>
      )}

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
