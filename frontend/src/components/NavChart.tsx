import { scaleLinear, scaleTime } from 'd3-scale';
import { curveMonotoneX, line } from 'd3-shape';

export type NavPoint = {
  timestamp: number;
  keel: number;
  hodl?: number;
  mode: number;
  oracleValued: boolean;
};

type Props = {
  points: NavPoint[];
};

const CHART_WIDTH = 900;
const CHART_HEIGHT = 360;
const MARGIN = { top: 24, right: 24, bottom: 40, left: 52 };

export function NavChart({ points }: Props) {
  if (points.length < 2) {
    return (
      <div className="chartEmpty">
        At least two epochs are required to draw a NAV series.
      </div>
    );
  }

  const x = scaleTime()
    .domain([new Date(points[0].timestamp * 1000), new Date(points[points.length - 1].timestamp * 1000)])
    .range([MARGIN.left, CHART_WIDTH - MARGIN.right]);

  const allValues = points.flatMap((point) =>
    point.hodl === undefined ? [point.keel] : [point.keel, point.hodl],
  );
  const y = scaleLinear()
    .domain([Math.min(...allValues) * 0.98, Math.max(...allValues) * 1.02])
    .nice()
    .range([CHART_HEIGHT - MARGIN.bottom, MARGIN.top]);

  const keelPath =
    line<NavPoint>()
      .x((point) => x(new Date(point.timestamp * 1000)))
      .y((point) => y(point.keel))
      .curve(curveMonotoneX)(points) ?? '';

  const hodlPath =
    line<NavPoint>()
      .defined((point) => point.hodl !== undefined)
      .x((point) => x(new Date(point.timestamp * 1000)))
      .y((point) => y(point.hodl!))
      .curve(curveMonotoneX)(points) ?? '';

  return (
    <div className="navChart">
      <svg viewBox={`0 0 ${CHART_WIDTH} ${CHART_HEIGHT}`} role="img" aria-label="Normalized vault NAV chart">
        {points.slice(1).map((point, index) => {
          const previous = points[index];
          const start = x(new Date(previous.timestamp * 1000));
          const end = x(new Date(point.timestamp * 1000));
          return (
            <rect
              key={`band-${point.timestamp}`}
              x={start}
              y={MARGIN.top}
              width={Math.max(end - start, 1)}
              height={CHART_HEIGHT - MARGIN.top - MARGIN.bottom}
              className={`modeBand modeBand${previous.mode}`}
            />
          );
        })}

        {y.ticks(5).map((tick) => (
          <g key={`y-${tick}`}>
            <line
              x1={MARGIN.left}
              x2={CHART_WIDTH - MARGIN.right}
              y1={y(tick)}
              y2={y(tick)}
              className="chartGrid"
            />
            <text x={MARGIN.left - 10} y={y(tick) + 4} textAnchor="end" className="chartAxis">
              {tick.toFixed(0)}
            </text>
          </g>
        ))}

        {x.ticks(5).map((tick) => (
          <text key={`x-${tick.getTime()}`} x={x(tick)} y={CHART_HEIGHT - 14} textAnchor="middle" className="chartAxis">
            {tick.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
          </text>
        ))}

        <path d={keelPath} className="chartLine keelLine" />
        {hodlPath ? <path d={hodlPath} className="chartLine hodlLine" /> : null}

        {points.map((point) => (
          <circle
            key={`point-${point.timestamp}`}
            cx={x(new Date(point.timestamp * 1000))}
            cy={y(point.keel)}
            r={3.5}
            className={point.oracleValued ? 'chartPoint' : 'chartPoint unvalidated'}
          >
            <title>
              {new Date(point.timestamp * 1000).toISOString()} · NAV {point.keel.toFixed(2)} · mode {point.mode}
              {point.oracleValued ? '' : ' · pool-valued'}
            </title>
          </circle>
        ))}
      </svg>

      <div className="chartLegend" aria-label="Chart legend">
        <span className="legendItem">
          <span className="legendLine keelLegend" aria-hidden="true" /> Keel NAV
        </span>
        <span className="legendItem">
          <span className="legendLine hodlLegend" aria-hidden="true" /> HODL basket
        </span>
        <span className="legendItem">
          <span className="legendSquare modeLegend1" aria-hidden="true" /> Rule-based
        </span>
        <span className="legendItem">
          <span className="legendSquare modeLegend2" aria-hidden="true" /> Static
        </span>
        <span className="legendItem">
          <span className="legendSquare modeLegend3" aria-hidden="true" /> Exit
        </span>
      </div>
    </div>
  );
}
