import { Link } from 'react-router-dom';

import type { Deployment } from '../config/deployments';
import { formatInteger, formatUnixTimestamp, modeLabel } from '../lib/format';

type Props = {
  deployment: Deployment;
  mode?: number;
  lastReasonLabel?: string;
  epochCount?: bigint;
  nextEpochAt?: bigint;
};

/**
 * A short presentation runbook. It stays on the Overview page so the narrator
 * can move through the read path without losing the deployed context.
 */
export function DemoGuide({ deployment, mode, lastReasonLabel, epochCount, nextEpochAt }: Props) {
  const chainlink = deployment.oracleKind === 'chainlink';
  const performanceReady = epochCount !== undefined && epochCount >= 2n;
  const closeEligible =
    epochCount === 0n ||
    (nextEpochAt !== undefined && BigInt(Math.floor(Date.now() / 1_000)) >= nextEpochAt);

  return (
    <section className="panel demoGuide" aria-labelledby="demo-guide-title">
      <div className="panelHeader">
        <h2 id="demo-guide-title">Guided demo</h2>
        <span className="panelStatus">5 steps · read → transact → compare</span>
      </div>

      <ol className="demoSteps">
        <li className="demoStep">
          <div className="demoStepHead">
            <strong>Frame the claim</strong>
            <Link className="textLink" to="/app/risk">Risk page →</Link>
          </div>
          <p>
            Modes are a <em>risk envelope</em> around one position, not four yield strategies.
            This deployment is <code>{modeLabel(mode)}</code>
            {lastReasonLabel && lastReasonLabel !== 'UNAVAILABLE'
              ? ` · last mode change ${lastReasonLabel}`
              : ''}.
            Withdraw remains open in every mode.
          </p>
        </li>

        <li className="demoStep">
          <div className="demoStepHead">
            <strong>Show the oracle as a read-only truth source</strong>
            <Link className="textLink" to="/app">Overview →</Link>
          </div>
          <p>
            {chainlink
              ? 'This Chainlink-backed adapter is read-only. The app cannot write a price, and neither can the curator. That is the point: validation uses data nobody here can edit.'
              : 'This mock oracle is writable for QA. Use Controls to inject a stale, invalid or reverting price, then run evaluate() to watch the mode step down.'}
          </p>
        </li>

        <li className="demoStep">
          <div className="demoStepHead">
            <strong>Deposit and watch shares</strong>
            <Link className="textLink" to="/app/transact">Transact →</Link>
          </div>
          <p>
            Mint small WBTC/WETH amounts, deposit, then read the exact KEEL balance in the account
            strip. Shares are the claim on the pooled vault, not a personal token bucket.
          </p>
        </li>

        <li className="demoStep">
          <div className="demoStepHead">
            <strong>Exercise the permissions</strong>
            <Link className="textLink" to="/app/controls">Controls →</Link>
          </div>
          <p>
            Call evaluate() and rebalance() permissionlessly. A skip reason is a valid result. If you
            are the curator, step down; if you are on Mock, inject a bad oracle first. Then withdraw
            with <em>Use max</em> — exit still works while strategy expansion is restricted.
          </p>
        </li>

        <li className="demoStep">
          <div className="demoStepHead">
            <strong>Close an epoch and compare</strong>
            <Link className="textLink" to="/app/performance">Performance →</Link>
          </div>
          <p>
            Epochs are manual: call closeEpoch() yourself.{' '}
            {performanceReady
              ? 'Keel and HODL now have two or more funded epoch marks; compare normalized NAV first.'
              : closeEligible
                ? 'The next close is eligible now. Keel/HODL unlock at the second funded mark.'
                : `Next close ${formatUnixTimestamp(nextEpochAt)}. Keel/HODL unlock at the second funded mark.`}{' '}
            The scorecard rows are shared-window references with provenance tags, not live Sepolia
            returns.
          </p>
        </li>
      </ol>

      <div className="demoNotes">
        <span>
          <strong>Epochs closed:</strong> {formatInteger(epochCount)}
        </span>
        <span>
          <strong>Deployment:</strong> {deployment.shortLabel}
        </span>
        <span>
          <strong>HODL stale?</strong> Public RPCs may lack historical oracle reads. An optional
          archive endpoint can be set as <code>VITE_SEPOLIA_RPC_URL</code>.
        </span>
      </div>
    </section>
  );
}
