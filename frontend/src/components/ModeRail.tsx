import { MODES } from '../lib/format';

type Props = {
  mode?: number;
};

const MODE_DETAILS = [
  {
    label: 'ADAPTIVE',
    summary: 'Full strategy control while every input passes validation.',
    allows: 'Deposits, rebalancing, increasing or decreasing liquidity, and unwind.',
    restricts:
      'A stale, invalid or missing oracle, a large pool jump, or excessive price deviation blocks this mode.',
    entered: 'Only from RULE_BASED through tryStepUp() after a healthy streak and cooldown.',
    exit: 'Withdraw is available in this mode.',
  },
  {
    label: 'RULE_BASED',
    summary: 'Maintenance continues, but a rebalance may only move the range centre by a capped distance.',
    allows:
      'Rebalancing inside the max-move limit, liquidity changes, unwind, and deposits when the vault enables them.',
    restricts:
      'Centre moves larger than the configured tick cap, and deposits if the vault has disabled them.',
    entered: 'ADAPTIVE steps down here after any failed validation check.',
    exit: 'Withdraw is available in this mode.',
  },
  {
    label: 'STATIC',
    summary: 'The range is frozen. Exposure can only be reduced.',
    allows: 'Removing liquidity and withdrawing.',
    restricts: 'New deposits, increasing liquidity, and rebalancing.',
    entered: 'RULE_BASED steps down here after a pool jump or an overdue rebalance.',
    exit: 'Withdraw is available. tryStepUp() can return to RULE_BASED if health recovers.',
  },
  {
    label: 'EXIT',
    summary: 'Wind-down only. There is no route back up.',
    allows: 'Unwind, removing liquidity, and withdrawing.',
    restricts: 'Deposits, rebalancing, and any increase in exposure.',
    entered: 'STATIC steps here on a drawdown breach, or when the curator steps down.',
    exit: 'Withdraw still works because exit is never gated.',
  },
];

export function ModeRail({ mode }: Props) {
  return (
    <div
      className="modeRail"
      role="list"
      aria-label={`Risk modes${mode === undefined ? '' : `, current mode ${MODES[mode]}`}`}
    >
      {MODE_DETAILS.map((detail, index) => (
        <article
          key={detail.label}
          role="listitem"
          className={`modeCard ${mode === index ? 'active' : ''} ${
            mode !== undefined && index > mode ? 'restricted' : ''
          }`}
        >
          <div className="modeCardHead">
            <span className="modeCardIndex">{String(index).padStart(2, '0')}</span>
            <h3>{detail.label}</h3>
            {mode === index ? <span className="modeCardCurrent">Current</span> : null}
          </div>
          <p className="modeCardSummary">{detail.summary}</p>
          <dl>
            <div>
              <dt>Allows</dt>
              <dd>{detail.allows}</dd>
            </div>
            <div>
              <dt>Restricts</dt>
              <dd>{detail.restricts}</dd>
            </div>
            <div>
              <dt>Entered when</dt>
              <dd>{detail.entered}</dd>
            </div>
          </dl>
          <p className="modeCardExit">{detail.exit}</p>
        </article>
      ))}
    </div>
  );
}
