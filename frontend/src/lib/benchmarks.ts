export type BenchmarkQuality =
  | 'LIVE'
  | 'HISTORICAL'
  | 'REFERENCE'
  | 'SIMULATED'
  | 'UNAVAILABLE'
  | 'STALE';

export type SeriesPoint = {
  timestamp: number;
  value: number;
};

export type BenchmarkMetrics = {
  observations: number;
  days: number;
  totalReturnPct: number;
  annualizedReturnPct?: number;
  maxDrawdownPct: number;
  annualizedVolatilityPct?: number;
};

// Annualizing a two-day epoch window produces a misleading headline number.
// Keep the total return, but leave annualized return blank until the series is
// long enough to support it.
export const MIN_ANNUALIZATION_DAYS = 30;

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

export function cleanSeries(points: SeriesPoint[]): SeriesPoint[] {
  return points
    .filter((point) => isFiniteNumber(point.timestamp) && isFiniteNumber(point.value) && point.value > 0)
    .slice()
    .sort((a, b) => a.timestamp - b.timestamp);
}

export function normalizeSeries(points: SeriesPoint[], base = 100): SeriesPoint[] {
  const clean = cleanSeries(points);
  if (!clean.length) return [];
  const first = clean[0].value;
  return clean.map((point) => ({
    timestamp: point.timestamp,
    value: Number(((point.value / first) * base).toFixed(10)),
  }));
}

export function calculateMetrics(points: SeriesPoint[]): BenchmarkMetrics | undefined {
  const clean = cleanSeries(points);
  if (clean.length < 2) return undefined;

  const first = clean[0];
  const last = clean[clean.length - 1];
  const days = (last.timestamp - first.timestamp) / 86_400;
  if (days <= 0) return undefined;

  const totalReturnPct = (last.value / first.value - 1) * 100;

  let peak = clean[0].value;
  let maxDrawdown = 0;
  for (const point of clean) {
    peak = Math.max(peak, point.value);
    maxDrawdown = Math.min(maxDrawdown, point.value / peak - 1);
  }

  const logReturns: number[] = [];
  const intervals: number[] = [];
  for (let i = 1; i < clean.length; i += 1) {
    logReturns.push(Math.log(clean[i].value / clean[i - 1].value));
    intervals.push(clean[i].timestamp - clean[i - 1].timestamp);
  }

  let annualizedVolatilityPct: number | undefined;
  if (logReturns.length >= 2) {
    const mean = logReturns.reduce((sum, value) => sum + value, 0) / logReturns.length;
    const variance =
      logReturns.reduce((sum, value) => sum + (value - mean) ** 2, 0) / (logReturns.length - 1);
    const sortedIntervals = intervals.slice().sort((a, b) => a - b);
    const medianInterval = sortedIntervals[Math.floor(sortedIntervals.length / 2)];
    if (medianInterval > 0) {
      const periodsPerYear = (365 * 86_400) / medianInterval;
      annualizedVolatilityPct = Math.sqrt(variance * periodsPerYear) * 100;
    }
  }

  return {
    observations: clean.length,
    days,
    totalReturnPct,
    annualizedReturnPct:
      days >= MIN_ANNUALIZATION_DAYS
        ? (Math.pow(last.value / first.value, 365 / days) - 1) * 100
        : undefined,
    maxDrawdownPct: maxDrawdown * 100,
    annualizedVolatilityPct,
  };
}

export function formatMetricPercent(value: number | undefined, digits = 2): string {
  if (value === undefined || !Number.isFinite(value)) return '—';
  return `${value.toFixed(digits)}%`;
}

export type BenchmarkDefinition = {
  id: string;
  label: string;
  detail: string;
  quality: BenchmarkQuality;
  source: string;
  sourceUrl?: string;
  envKey?: string;
};

/**
 * Reference benchmarks are never inferred from Sepolia state. Each adapter reads
 * a normalized external share-price series and is unavailable until configured.
 */
export const REFERENCE_BENCHMARKS: BenchmarkDefinition[] = [
  {
    id: 'passive-lp',
    label: 'Passive LP',
    detail: 'Same WBTC/WETH pool and starting range, no rebalancing. Fees and gas must be disclosed by the source.',
    quality: 'SIMULATED',
    source: 'normalized external series',
    envKey: 'VITE_PASSIVE_LP_SERIES_URL',
  },
  {
    id: 'lending',
    label: 'WBTC lending proxy',
    detail: 'Supply exchange rate over the same window. Uses a named market, not a generic lending APY.',
    quality: 'REFERENCE',
    source: 'normalized external series',
    envKey: 'VITE_LENDING_SERIES_URL',
  },
  {
    id: 'yearn-wbtc',
    label: 'WBTC yVault (yvWBTC)',
    detail: 'Yearn mainnet vault 0xA696…C7E, valued by pricePerShare. Historical reference only.',
    quality: 'HISTORICAL',
    source: 'Yearn Kong / vault pricePerShare',
    sourceUrl: 'https://yearn.fi/vaults/1/0xA696a63cc78DfFa1a63E9E50587C197387FF6C7E',
    envKey: 'VITE_YEARN_WBTC_SERIES_URL',
  },
  {
    id: 'gauntlet-wbtc-core',
    label: 'Gauntlet WBTC Core',
    detail: 'Named Morpho vault 0x443d…9b2 curated by Gauntlet. Historical reference only.',
    quality: 'REFERENCE',
    source: 'Morpho vault share price',
    sourceUrl: 'https://app.morpho.org/ethereum/vault/0x443df5eEE3196e9b2Dd77CaBd3eA76C3dee8f9b2/gauntlet-wbtc-core',
    envKey: 'VITE_GAUNTLET_WBTC_SERIES_URL',
  },
];

export type ExternalBenchmarkSeries = {
  definition: BenchmarkDefinition;
  points: SeriesPoint[];
  sourceLabel: string;
};

function readNumber(record: Record<string, unknown>, keys: string[]): number | undefined {
  for (const key of keys) {
    const value = record[key];
    if (isFiniteNumber(value)) return value;
    if (typeof value === 'string' && value.trim() && Number.isFinite(Number(value))) return Number(value);
  }
  return undefined;
}

export function parseNormalizedSeries(payload: unknown): SeriesPoint[] {
  const rawPoints = Array.isArray(payload)
    ? payload
    : (payload as { points?: unknown } | null)?.points;
  if (!Array.isArray(rawPoints)) return [];

  return cleanSeries(
    rawPoints.flatMap((entry) => {
      if (!entry || typeof entry !== 'object') return [];
      const record = entry as Record<string, unknown>;
      const timestamp = readNumber(record, ['ts', 'timestamp', 'time']);
      const value = readNumber(record, ['sharePrice', 'value', 'nav']);
      if (timestamp === undefined || value === undefined) return [];
      // Accept Unix seconds or milliseconds.
      return [{ timestamp: timestamp > 1e11 ? timestamp / 1000 : timestamp, value }];
    }),
  );
}

export async function loadExternalBenchmark(
  definition: BenchmarkDefinition,
  from: number,
  to: number,
): Promise<ExternalBenchmarkSeries | undefined> {
  const env = import.meta.env as Record<string, string | undefined>;
  const url = definition.envKey ? env[definition.envKey] : undefined;
  if (!url) return undefined;

  const response = await fetch(url);
  if (!response.ok) throw new Error(`${definition.label}: source returned ${response.status}.`);

  const allPoints = parseNormalizedSeries(await response.json());
  const points = allPoints.filter((point) => point.timestamp >= from && point.timestamp <= to);
  if (points.length < 2) throw new Error(`${definition.label}: fewer than two points in window.`);

  return {
    definition,
    points,
    sourceLabel: `${definition.source} · ${new URL(url).host}`,
  };
}

export async function loadExternalBenchmarks(from: number, to: number) {
  const entries = await Promise.allSettled(
    REFERENCE_BENCHMARKS.map((definition) => loadExternalBenchmark(definition, from, to)),
  );

  return entries.reduce<Record<string, ExternalBenchmarkSeries | undefined>>((result, entry, index) => {
    const definition = REFERENCE_BENCHMARKS[index];
    result[definition.id] = entry.status === 'fulfilled' ? entry.value : undefined;
    return result;
  }, {});
}
