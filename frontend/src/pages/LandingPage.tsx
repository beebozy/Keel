import { Link } from 'react-router-dom';

import { ModeRail } from '../components/ModeRail';

const principles = [
  ['01', 'Validated inputs', 'Prices and pool state are checked before the strategy trusts them.'],
  ['02', 'Enforceable limits', 'The curator operates inside a mandate they cannot exceed.'],
  ['03', 'Conservative degradation', 'Unreliable inputs reduce the complexity of permitted execution.'],
  ['04', 'Published state', 'Mode, reasons, epochs and positions are readable by anyone.'],
  ['05', 'Depositor exit', 'Shares can be redeemed for the underlying token basket.'],
];

export function LandingPage() {
  return (
    <>
      <section className="hero">
        <div className="heroCopy">
          <p className="eyebrow">Uniswap v4 · managed WBTC/WETH liquidity</p>
          <h1>
            Managed liquidity.
            <br />
            Hard limits.
            <br />
            Easy exit.
          </h1>
          <p className="heroLead">
            Deposit WBTC/WETH and receive KEEL shares. Keel keeps the Uniswap v4 range aligned with
            the market, steps back when price data becomes unreliable, and never blocks your
            withdrawal. The curator cannot move your funds.
          </p>
          <div className="heroActions">
            <Link className="buttonPrimary" to="/app">
              Explore Keel
            </Link>
            <Link className="buttonSecondary" to="/docs">
              Read the documentation
            </Link>
          </div>
        </div>

        <div className="heroVisual" aria-label="Constrained liquidity range diagram">
          <svg viewBox="0 0 560 420">
            <line x1="40" y1="210" x2="520" y2="210" className="axis" />
            <line x1="40" y1="130" x2="520" y2="130" className="boundary" />
            <line x1="40" y1="290" x2="520" y2="290" className="boundary" />
            <rect x="96" y="130" width="368" height="160" className="rangeBand" />
            <path d="M 150 210 C 210 150, 330 270, 410 210" className="constraintPath" />
            <circle cx="410" cy="210" r="6" className="constraintPoint" />
            <text x="40" y="112" className="axisLabel">upper bound</text>
            <text x="40" y="316" className="axisLabel">lower bound</text>
            <text x="410" y="190" className="axisLabel" textAnchor="middle">permitted action</text>
            <text x="520" y="190" className="axisLabel" textAnchor="end">unvalidated zone</text>
          </svg>
        </div>
      </section>

      <section id="approach" className="section editorialSplit">
        <div>
          <p className="eyebrow">The approach</p>
          <h2>Discipline is the product.</h2>
          <p>
            Active concentrated liquidity depends on assumptions about price, tooling and
            execution. Keel makes those assumptions explicit, validates them, and reduces
            execution complexity when they no longer hold.
          </p>
        </div>
        <ol className="principleList">
          {principles.map(([index, title, body]) => (
            <li key={index}>
              <span>{index}</span>
              <div>
                <h3>{title}</h3>
                <p>{body}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>

      <section className="section">
        <p className="eyebrow">Operating modes</p>
        <h2>Unreliable inputs reduce permitted complexity.</h2>
        <ModeRail />
        <p className="sectionNote">
          Mode values and the mode rail are read from the contract implementation. Step-downs are
          bounded; recovery is conditional on health conditions.
        </p>
      </section>

      <section className="section performanceTeaser">
        <p className="eyebrow">Performance</p>
        <h2>Measured against counterfactuals.</h2>
        <p>
          Keel compares the same capital over the same window against HODL, passive liquidity
          provision, lending, and explicitly named Yearn or curated-vault references. Simulated and
          reference data are always labelled.
        </p>
        <div className="emptyRule" aria-hidden="true" />
        <p className="sectionNote">Awaiting the first daily epoch before live performance can be shown.</p>
        <Link className="textLink" to="/app/performance">
          Open performance panel →
        </Link>
      </section>

      <section className="section teamSection">
        <div>
          <p className="eyebrow">Team</p>
          <h2>Built in the open.</h2>
          <p>
            The contracts, deployment records and benchmark generator are public. Read the code,
            check the deployment, or reproduce the reference data.
          </p>
        </div>
        <div className="teamCard">
          <div className="teamIdentity">
            <span className="teamName">Beebozy</span>
            <span className="teamRole">Engineer</span>
          </div>
          <div className="teamLinks">
            <a
              className="textLink"
              href="https://github.com/beebozy"
              target="_blank"
              rel="noreferrer noopener"
            >
              github.com/beebozy ↗
            </a>
            <a className="textLink" href="mailto:musahabeblai@gmail.com">
              musahabeblai@gmail.com
            </a>
          </div>
        </div>
      </section>
    </>
  );
}
