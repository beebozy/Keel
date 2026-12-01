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

        <div className="heroVisual">
          <svg
            viewBox="0 0 600 420"
            role="img"
            aria-labelledby="range-title range-description"
          >
            <title id="range-title">A managed liquidity range with hard bounds</title>
            <desc id="range-description">
              The permitted range sits between an upper and a lower bound. Strategy actions happen
              inside it. Outside the bounds, the vault does not expand risk, but withdrawal stays
              available.
            </desc>

            <rect x="150" y="60" width="420" height="80" className="outZone" />
            <rect x="150" y="310" width="420" height="80" className="outZone" />
            <rect x="150" y="140" width="420" height="170" className="rangeBand" />
            <line x1="150" y1="140" x2="570" y2="140" className="boundary" />
            <line x1="150" y1="310" x2="570" y2="310" className="boundary" />

            <text x="138" y="136" textAnchor="end" className="boundLabel">
              UPPER BOUND
            </text>
            <text x="138" y="306" textAnchor="end" className="boundLabel">
              LOWER BOUND
            </text>

            <text x="360" y="172" textAnchor="middle" className="zoneLabelStrong">
              PERMITTED RANGE
            </text>
            <text x="360" y="192" textAnchor="middle" className="zoneLabel">
              managed actions only
            </text>

            <path d="M 170 265 C 240 215, 340 285, 440 235" className="constraintPath" />
            <circle cx="440" cy="235" r="5" className="constraintPoint" />
            <text x="440" y="282" textAnchor="middle" className="pointLabel">
              current price
            </text>

            <text x="360" y="102" textAnchor="middle" className="outLabel">
              OUTSIDE RANGE · no new strategy action
            </text>
            <text x="360" y="352" textAnchor="middle" className="outLabel">
              OUTSIDE RANGE · reduce exposure or withdraw
            </text>
          </svg>
        </div>
      </section>

      <section id="approach" className="section editorialSplit">
        <div>
          <p className="eyebrow">The approach</p>
          <h2>The limits are enforced by the contract.</h2>
          <p>
            Your deposit buys shares in one managed WBTC/WETH position. The curator can move the
            strategy down a rung, but cannot withdraw funds, edit prices, or exceed the range
            limits. Anyone can trigger maintenance. You can withdraw in every mode.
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
        <p className="modeTransitionNote">
          Each failed check moves the strategy down exactly one rung. The curator can step down but
          never up. tryStepUp() is permissionless, yet it only succeeds after a healthy streak,
          the cooldown has passed, and the oracle agrees with the pool. EXIT is terminal, and
          withdrawal is never blocked.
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
        <p className="sectionNote">
          A total return needs two funded epoch marks. Until then Keel and HODL stay pending;
          nothing is inferred or back-filled. External rows carry their own provenance labels.
        </p>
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
