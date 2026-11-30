import { Link } from 'react-router-dom';

export function DocsPage() {
  return (
    <div className="page docsPage">
      <header className="pageHeader">
        <div>
          <p className="eyebrow">Documentation</p>
          <h1>Read the system before you trust it.</h1>
        </div>
      </header>

      <section className="prose">
        <h2>What Keel is</h2>
        <p>
          Keel is a Uniswap v4 hook and vault system for concentrated liquidity. It validates the
          inputs it uses, constrains the curator, publishes its mode, and permits depositors to
          withdraw in kind.
        </p>

        <h2>What Keel is not</h2>
        <p>
          It is not an unrestricted yield optimiser, an audit statement, a guaranteed-return
          product, or a promise of instant liquidity under every market condition.
        </p>

        <h2>Where the details live</h2>
        <ul>
          <li><code>README.md</code> — deployment and benchmark architecture</li>
          <li><code>frontend.md</code> — website, UX and wiring specification</li>
          <li><code>architecture.md</code> — draft architecture, including unimplemented concepts</li>
          <li><code>src/</code> — authoritative contract implementation</li>
        </ul>

        <h2>Using the application</h2>
        <p>
          Switch between light and dark mode from the header; the choice is stored locally. The
          deployment selector separates the Chainlink-backed WBTC/WETH stack from the mock QA stack.
          Restricted contract calls live on the <Link className="textLink" to="/app/controls">controls page</Link>
          {' '}and stay permissioned by the contracts.
        </p>

        <h2>Reading performance</h2>
        <p>
          Keel and HODL use Sepolia epoch snapshots. External rows use one common 30-day reference
          window and normalize every series to 100 at the window open. Yearn and Gauntlet use reported
          mainnet share prices; Aave uses its reported WBTC supply APY; Passive LP is a labelled
          simulation built from real BTC/ETH daily opens. No headline APY or generic curator return
          is substituted for measured data, and no benchmark value is inferred from Sepolia state.
        </p>

        <h2>Continue</h2>
        <p>
          <Link className="textLink" to="/app">Open the application →</Link>
        </p>
      </section>
    </div>
  );
}
