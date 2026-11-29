import { Metric } from '../components/Metric';
import { RangeDiagram } from '../components/RangeDiagram';
import type { Deployment } from '../config/deployments';
import { useKeelReads } from '../hooks/useKeelReads';
import { formatAmount, formatInteger } from '../lib/format';

type Props = { deployment: Deployment };

export function PositionPage({ deployment }: Props) {
  const reads = useKeelReads(deployment);

  return (
    <div className="page">
      <header className="pageHeader">
        <div>
          <p className="eyebrow">Position</p>
          <h1>Concentrated liquidity</h1>
        </div>
      </header>

      <RangeDiagram
        token0={deployment.token0.symbol}
        token1={deployment.token1.symbol}
        lower={reads.tickLower.data}
        upper={reads.tickUpper.data}
      />

      <section className="metricGrid" aria-label="Holdings">
        <Metric
          label={`${deployment.token0.symbol} in vault`}
          value={`${formatAmount(reads.totalAssets0.data, deployment.token0.decimals, 6)} ${deployment.token0.symbol}`}
          hint="Position plus idle balance"
        />
        <Metric
          label={`${deployment.token1.symbol} in vault`}
          value={`${formatAmount(reads.totalAssets1.data, deployment.token1.decimals, 6)} ${deployment.token1.symbol}`}
          hint="Position plus idle balance"
        />
        <Metric
          label="Liquidity"
          value={formatInteger(reads.liquidity.data)}
          hint="Active v4 position"
        />
        <Metric
          label="Idle inventory"
          value={`${formatAmount(reads.idle0.data, deployment.token0.decimals, 4)} / ${formatAmount(reads.idle1.data, deployment.token1.decimals, 4)}`}
          hint={`${deployment.token0.symbol} / ${deployment.token1.symbol}`}
        />
      </section>

      <section className="panel">
        <div className="panelHeader">
          <h2>Fees not yet included in NAV inputs</h2>
        </div>
        <dl className="definitionGrid">
          <div>
            <dt>Accrued {deployment.token0.symbol}</dt>
            <dd>{formatAmount(reads.feesAccrued0.data, deployment.token0.decimals, 8)}</dd>
          </div>
          <div>
            <dt>Accrued {deployment.token1.symbol}</dt>
            <dd>{formatAmount(reads.feesAccrued1.data, deployment.token1.decimals, 8)}</dd>
          </div>
        </dl>
        <p className="sectionNote">
          `totalAssets0` and `totalAssets1` exclude fees not yet collected. Fee values are shown
          separately and are not silently added to the live mark.
        </p>
      </section>
    </div>
  );
}
