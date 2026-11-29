type Props = {
  token0: string;
  token1: string;
  lower?: number;
  upper?: number;
};

export function RangeDiagram({ token0, token1, lower, upper }: Props) {
  const ready = lower !== undefined && upper !== undefined;

  return (
    <div className="rangeDiagram">
      <svg viewBox="0 0 640 180" role="img" aria-label="Configured liquidity range">
        <line x1="40" y1="90" x2="600" y2="90" className="axis" />
        <line x1="40" y1="60" x2="600" y2="60" className="boundary" />
        <line x1="40" y1="120" x2="600" y2="120" className="boundary" />
        {ready ? (
          <>
            <rect x="110" y="60" width="420" height="60" className="rangeBand" />
            <text x="110" y="150" className="tickLabel">
              lower {lower}
            </text>
            <text x="530" y="150" className="tickLabel" textAnchor="end">
              upper {upper}
            </text>
          </>
        ) : (
          <text x="320" y="84" className="tickLabel" textAnchor="middle">
            position range unavailable
          </text>
        )}
        <text x="40" y="36" className="axisLabel">
          price · {token0} / {token1}
        </text>
        <text x="600" y="36" className="axisLabel" textAnchor="end">
          validated limits
        </text>
      </svg>
      {!ready ? <p className="diagramNote">Tick bounds will appear once the vault read resolves.</p> : null}
    </div>
  );
}
