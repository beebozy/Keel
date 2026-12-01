import { useAccount } from 'wagmi';

import { DemoGuide } from '../components/DemoGuide';
import { EmptyState } from '../components/EmptyState';
import { Metric } from '../components/Metric';
import { ModeBadge } from '../components/ModeBadge';
import type { Deployment } from '../config/deployments';
import { useKeelReads } from '../hooks/useKeelReads';
import { useTokenAccountState } from '../hooks/useTokenAccountState';
import {
  bytes32Label,
  formatAmount,
  formatInteger,
  reasonCopy,
} from '../lib/format';

type Props = { deployment: Deployment };

export function OverviewPage({ deployment }: Props) {
  const reads = useKeelReads(deployment);
  const { address } = useAccount();
  const tokens = useTokenAccountState(deployment);
  const label = reads.describe.data;
  const validation = reads.validatedOraclePrice.data;
  const reason = validation?.[1] ?? reads.oracleReason.data;
  const reasonLabel = reason ? bytes32Label(reason) : 'UNAVAILABLE';

  const priceX18 = validation?.[0];
  const assets0 = reads.totalAssets0.data;
  const assets1 = reads.totalAssets1.data;
  const supply = reads.totalSupply.data;
  const decimals0 = BigInt(deployment.token0.decimals);

  const valueToken1 =
    priceX18 !== undefined && assets0 !== undefined && assets1 !== undefined
      ? (assets0 * priceX18) / 10n ** 18n / 10n ** decimals0 + assets1
      : undefined;

  const sharePrice =
    valueToken1 !== undefined && supply !== undefined && supply > 0n
      ? (valueToken1 * 10n ** 18n) / supply
      : undefined;

  const epochCount = reads.epochCount.data;
  const lastEpoch = reads.lastEpochTimestamp.data;
  const interval = reads.epochInterval.data;
  const nextEpochAt =
    epochCount !== undefined && epochCount > 0n && lastEpoch !== undefined && interval !== undefined
      ? BigInt(lastEpoch) + BigInt(interval)
      : undefined;

  if (reads.isError) {
    return (
      <EmptyState
        title="Contract reads unavailable"
        body="The selected deployment could not be read from the configured RPC. Check the RPC URL and try again."
      />
    );
  }

  return (
    <div className="page">
      <header className="pageHeader">
        <div>
          <p className="eyebrow">{deployment.label}</p>
          <h1>Strategy overview</h1>
        </div>
        <ModeBadge mode={label?.mode} reason={label?.lastReason} />
      </header>

      <section className="metricGrid" aria-label="Live vault metrics">
        <Metric
          label="Vault NAV estimate"
          value={
            valueToken1 === undefined
              ? '—'
              : `${formatAmount(valueToken1, deployment.token1.decimals, 4)} ${deployment.token1.symbol}`
          }
          hint={reasonLabel === 'NONE' ? 'Oracle-validated live mark' : `Not oracle-validated: ${reasonLabel}`}
          status={reasonLabel === 'NONE' ? 'live' : 'unavailable'}
        />
        <Metric
          label="Share price"
          value={sharePrice === undefined ? '—' : formatAmount(sharePrice, 18, 6)}
          hint="Live mark, not an epoch record"
          status={sharePrice === undefined ? 'unavailable' : 'live'}
        />
        <Metric
          label="Epochs closed"
          value={formatInteger(reads.epochCount.data)}
          hint={
            reads.epochInterval.data !== undefined
              ? `Interval: ${formatInteger(reads.epochInterval.data)}s`
              : 'Interval unavailable'
          }
          status="live"
        />
        <Metric
          label="Total supply"
          value={formatAmount(reads.totalSupply.data, 18, 4)}
          hint="Vault shares"
          status="live"
        />
        <Metric
          label="Your KEEL shares"
          value={formatAmount(tokens.shares.data, 18, 6)}
          hint={address ? 'Connected wallet balance' : 'Connect a wallet to view'}
          status={address ? 'live' : 'unavailable'}
        />
      </section>

      <DemoGuide
        deployment={deployment}
        mode={label?.mode}
        lastReasonLabel={bytes32Label(label?.lastReason)}
        epochCount={epochCount}
        nextEpochAt={nextEpochAt}
      />

      <section className="panel">
        <div className="panelHeader">
          <h2>Input validation</h2>
          <span className="panelStatus">{reads.isLoading ? 'reading…' : 'synced'}</span>
        </div>
        <p>{reasonCopy(reason)}</p>
        <dl className="definitionGrid">
          <div>
            <dt>Validated price</dt>
            <dd>
              {priceX18 === undefined
                ? '—'
                : `${formatAmount(priceX18, 18, 6)} ${deployment.token1.symbol} / ${deployment.token0.symbol}`}
            </dd>
          </div>
          <div>
            <dt>Oracle reason</dt>
            <dd>{reasonLabel}</dd>
          </div>
          <div>
            <dt>Step-downs</dt>
            <dd>{label ? formatInteger(BigInt(label.stepDownsTotal)) : '—'}</dd>
          </div>
          <div>
            <dt>Last mode change</dt>
            <dd>{label ? formatInteger(BigInt(label.lastModeChange)) : '—'}</dd>
          </div>
        </dl>
      </section>
    </div>
  );
}
