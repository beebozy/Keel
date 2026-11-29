import type { Deployment } from '../config/deployments';
import { shortAddress } from '../lib/format';

type Props = { deployment: Deployment };

export function ContractsPage({ deployment }: Props) {
  const rows: Array<[string, string]> = [
    ['Network', `${deployment.network} · ${deployment.chainId}`],
    ['PoolManager', deployment.poolManager],
    ['PoolId', deployment.poolId],
    ['Vault', deployment.vault],
    ['GuardHook', deployment.hook],
    ['Oracle', deployment.oracle],
    ['Curator', deployment.curator],
    ['Deployed at block', String(deployment.deployedAtBlock)],
  ];

  if (deployment.feeds) {
    rows.push(['BTC/USD feed', deployment.feeds.feed0]);
    rows.push(['ETH/USD feed', deployment.feeds.feed1]);
    rows.push(['Feed inversion', String(deployment.feeds.inverted)]);
  }

  return (
    <div className="page">
      <header className="pageHeader">
        <div>
          <p className="eyebrow">Contracts</p>
          <h1>{deployment.label}</h1>
        </div>
      </header>

      <section className="panel">
        <div className="panelHeader">
          <h2>Deployment record</h2>
          <span className="panelStatus">source: deployments/*.txt</span>
        </div>
        <dl className="definitionGrid wide">
          {rows.map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd title={value}>{value.length > 42 ? shortAddress(value, 12) : value}</dd>
            </div>
          ))}
        </dl>
      </section>
    </div>
  );
}
