import { EmptyState } from '../components/EmptyState';
import { Metric } from '../components/Metric';
import { ModeBadge } from '../components/ModeBadge';
import { ModeRail } from '../components/ModeRail';
import type { Deployment } from '../config/deployments';
import { useKeelReads } from '../hooks/useKeelReads';
import { bytes32Label, formatInteger, reasonCopy, shortAddress } from '../lib/format';

type Props = { deployment: Deployment };

export function RiskPage({ deployment }: Props) {
  const reads = useKeelReads(deployment);
  const label = reads.describe.data;
  const validation = reads.validatedOraclePrice.data;
  const reason = validation?.[1];

  if (!label) {
    return (
      <EmptyState
        title="Risk state unavailable"
        body="The GuardHook label could not be read. No risk state is inferred or substituted."
      />
    );
  }

  return (
    <div className="page">
      <header className="pageHeader">
        <div>
          <p className="eyebrow">Risk</p>
          <h1>Validation and degradation</h1>
        </div>
        <ModeBadge mode={label.mode} reason={label.lastReason} />
      </header>

      <ModeRail mode={label.mode} />
      <p className="modeTransitionNote">
        Step-downs move one rung at a time. The curator can only reduce authority. tryStepUp() is
        permissionless but conditional on a healthy streak, the cooldown, and a matching oracle.
        Withdrawal and liquidity reduction stay available in every mode.
      </p>

      <section className="metricGrid" aria-label="Risk parameters">
        <Metric label="Max oracle age" value={`${formatInteger(BigInt(label.maxOracleAge))}s`} />
        <Metric label="Max deviation" value={`${formatInteger(BigInt(label.maxDeviationBps))} bps`} />
        <Metric label="Max tick jump" value={formatInteger(BigInt(label.maxJumpTicks))} />
        <Metric label="Step-downs total" value={formatInteger(BigInt(label.stepDownsTotal))} />
      </section>

      <section className="panel">
        <div className="panelHeader">
          <h2>Current validation</h2>
          <span className="panelStatus">{bytes32Label(reason)}</span>
        </div>
        <p>{reasonCopy(reason)}</p>
        <dl className="definitionGrid">
          <div>
            <dt>Curator</dt>
            <dd>{shortAddress(label.curator, 8)}</dd>
          </div>
          <div>
            <dt>Timelock</dt>
            <dd>{formatInteger(BigInt(label.timelock))}s</dd>
          </div>
          <div>
            <dt>Curator can move funds</dt>
            <dd>{label.curatorCanMoveFunds ? 'Yes' : 'No'}</dd>
          </div>
          <div>
            <dt>Exit always in kind</dt>
            <dd>{label.exitAlwaysInKind ? 'Yes' : 'No'}</dd>
          </div>
          <div>
            <dt>Upgradeable</dt>
            <dd>{label.upgradeable ? 'Yes' : 'No'}</dd>
          </div>
          <div>
            <dt>Needs rebalance</dt>
            <dd>{label.needsRebalance ? 'Yes' : 'No'}</dd>
          </div>
        </dl>
      </section>
    </div>
  );
}
