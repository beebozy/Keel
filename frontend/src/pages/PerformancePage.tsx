import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { usePublicClient, useReadContracts } from 'wagmi';

import { iOracleAdapterAbi } from '../abis/IOracleAdapter.abi';
import { vaultAbi } from '../abis/Vault.abi';
import { EmptyState } from '../components/EmptyState';
import { Metric } from '../components/Metric';
import { NavChart } from '../components/NavChart';
import type { Deployment } from '../config/deployments';
import { useKeelReads } from '../hooks/useKeelReads';
import {
  calculateMetrics,
  formatMetricPercent,
  loadExternalBenchmarks,
  REFERENCE_BENCHMARKS,
  type ExternalBenchmarkSeries,
} from '../lib/benchmarks';
import { formatInteger, formatUnixTimestamp } from '../lib/format';
import { buildNavSeries, decodeEpochRecord, decodeOraclePrice } from '../lib/performance';

type Props = { deployment: Deployment };

const EPOCH_SLOTS = 64;

export function PerformancePage({ deployment }: Props) {
  const reads = useKeelReads(deployment);
  const publicClient = usePublicClient();
  const epochCount = reads.epochCount.data ?? 0n;
  const slotCount = Number(epochCount > BigInt(EPOCH_SLOTS) ? BigInt(EPOCH_SLOTS) : epochCount);

  const contracts = useMemo(
    () =>
      Array.from({ length: slotCount }, (_, slot) => ({
        address: deployment.vault,
        abi: vaultAbi,
        functionName: 'epochRecords' as const,
        args: [BigInt(slot)] as const,
      })),
    [deployment.vault, slotCount],
  );

  const epochReads = useReadContracts({
    contracts,
    query: { enabled: slotCount > 0, refetchInterval: 30_000 },
  });

  const records = useMemo(() => {
    const results = epochReads.data ?? [];
    return results
      .flatMap((entry) => {
        const record = decodeEpochRecord(entry.result);
        // An empty ring-buffer slot decodes as all zeroes. `timestamp` is the
        // reliable written-slot marker because every real epoch has one.
        if (!record || record.timestamp === 0n || record.epoch >= epochCount) return [];
        return [record];
      })
      .sort((a, b) => (a.epoch < b.epoch ? -1 : a.epoch > b.epoch ? 1 : 0));
  }, [epochReads.data, epochCount]);

  const recordsKey = records.map((record) => record.epoch.toString()).join(',');
  const [hodlValues, setHodlValues] = useState<Array<number | undefined>>([]);
  const [hodlStatus, setHodlStatus] = useState<'idle' | 'loading' | 'live' | 'unavailable'>('idle');
  const [externalSeries, setExternalSeries] = useState<
    Record<string, ExternalBenchmarkSeries | undefined>
  >({});

  useEffect(() => {
    let cancelled = false;

    async function loadHodl() {
      if (!publicClient || records.length === 0) {
        setHodlValues([]);
        setHodlStatus('idle');
        return;
      }
      setHodlStatus('loading');

      try {
        const deposits = await publicClient.getContractEvents({
          address: deployment.vault,
          abi: vaultAbi,
          eventName: 'Deposited',
          fromBlock: BigInt(deployment.deployedAtBlock),
        });
        if (!deposits.length) throw new Error('No deposits found.');

        const firstDeposit = deposits[0].args as { amount0: bigint; amount1: bigint };
        const initial0 = firstDeposit.amount0;
        const initial1 = firstDeposit.amount1;

        const priceResults = await Promise.allSettled(
          records.map((record) =>
            publicClient.readContract({
              address: deployment.oracle,
              abi: iOracleAdapterAbi,
              functionName: 'getPrice',
              blockNumber: record.blockNumber,
            }),
          ),
        );

        const prices = priceResults.map((result) =>
          result.status === 'fulfilled' ? decodeOraclePrice(result.value) : undefined,
        );
        const firstPrice = prices.find(
          (price) => price && price.valid && price.priceX18 > 0n,
        );
        if (!firstPrice) throw new Error('No historical oracle price available.');

        const decimals0 = BigInt(deployment.token0.decimals);
        const decimals1 = BigInt(deployment.token1.decimals);
        const valueAt = (priceX18: bigint) =>
          (initial0 * priceX18) / 10n ** 18n / 10n ** decimals0 +
          (initial1 * 10n ** 18n) / 10n ** decimals1;
        const initialValue = valueAt(firstPrice.priceX18);
        if (initialValue <= 0n) throw new Error('Initial basket value is zero.');

        const values = prices.map((price) => {
          if (!price || !price.valid || price.priceX18 <= 0n) return undefined;
          return Number((valueAt(price.priceX18) * 100n) / initialValue);
        });

        if (cancelled) return;
        setHodlValues(values);
        setHodlStatus(values.some((value) => value !== undefined) ? 'live' : 'unavailable');
      } catch {
        if (!cancelled) {
          setHodlValues([]);
          setHodlStatus('unavailable');
        }
      }
    }

    void loadHodl();
    return () => {
      cancelled = true;
    };
  }, [publicClient, deployment, recordsKey]);

  const navSeries = useMemo(() => buildNavSeries(records, hodlValues), [records, hodlValues]);
  const points = navSeries?.points ?? [];

  const windowKey =
    points.length >= 2 ? `${points[0].timestamp}:${points[points.length - 1].timestamp}` : '';

  useEffect(() => {
    if (!windowKey) {
      setExternalSeries({});
      return;
    }

    let cancelled = false;
    const [from, to] = windowKey.split(':').map(Number);
    void loadExternalBenchmarks(from, to)
      .then((series) => {
        if (!cancelled) setExternalSeries(series);
      })
      .catch(() => {
        if (!cancelled) setExternalSeries({});
      });

    return () => {
      cancelled = true;
    };
  }, [windowKey]);

  const last = points.length >= 2 ? points.at(-1) : undefined;
  const lastHodl =
    points.length >= 2
      ? [...points].reverse().find((point) => point.hodl !== undefined)?.hodl
      : undefined;
  const maxDrawdown = points.reduce(
    (result, point) => {
      result.peak = Math.max(result.peak, point.keel);
      result.value = Math.min(result.value, point.keel / result.peak - 1);
      return result;
    },
    { peak: 0, value: 0 },
  ).value;

  const hodlPoints = points.flatMap((point) =>
    point.hodl === undefined ? [] : [{ timestamp: point.timestamp, value: point.hodl }],
  );
  const keelMetrics = calculateMetrics(
    points.map((point) => ({ timestamp: point.timestamp, value: point.keel })),
  );
  const hodlMetrics = calculateMetrics(hodlPoints);

  const benchmarkRows = [
    {
      id: 'keel',
      label: 'Keel vault',
      detail: `Epoch sharePrice1e18 · ${records.filter((record) => record.oracleValued).length}/${records.length} oracle-valued`,
      quality: keelMetrics ? 'LIVE' : 'UNAVAILABLE',
      metrics: keelMetrics,
      source: 'Vault epoch records',
      sourceUrl: undefined as string | undefined,
    },
    {
      id: 'hodl',
      label: 'HODL basket',
      detail: 'First deposit valued by the same oracle at epoch blocks',
      quality: hodlMetrics ? 'LIVE' : 'UNAVAILABLE',
      metrics: hodlMetrics,
      source:
        hodlStatus === 'live'
          ? 'Oracle adapter at epoch blocks'
          : 'Historical oracle reads unavailable',
      sourceUrl: undefined as string | undefined,
    },
    ...REFERENCE_BENCHMARKS.map((definition) => {
      const series = externalSeries[definition.id];
      return {
        id: definition.id,
        label: definition.label,
        detail: definition.detail,
        quality: series ? definition.quality : 'UNAVAILABLE',
        metrics: series ? calculateMetrics(series.points) : undefined,
        source: series?.sourceLabel ?? `Configure ${definition.envKey}`,
        sourceUrl: definition.sourceUrl,
      };
    }),
  ];

  const nextEpochAt =
    reads.lastEpochTimestamp.data !== undefined && reads.epochInterval.data !== undefined
      ? reads.lastEpochTimestamp.data + BigInt(reads.epochInterval.data)
      : undefined;

  const emptyState =
    epochCount === 0n ? (
      <EmptyState
        title="No epochs closed yet"
        body="Epochs are manual in Keel: no keeper is configured. closeEpoch() is permissionless, and the first close is eligible immediately. After that, each close must wait for the configured interval."
      >
        <Link className="textLink" to="/app/transact">
          Close the first epoch →
        </Link>
      </EmptyState>
    ) : epochCount === 1n ? (
      <EmptyState
        title="First epoch recorded"
        body={`The next close is eligible after ${
          nextEpochAt ? formatUnixTimestamp(nextEpochAt) : 'the configured interval'
        }. The chart starts once two epochs exist.`}
      >
        <Link className="textLink" to="/app/transact">
          Open transactions →
        </Link>
      </EmptyState>
    ) : (
      <EmptyState
        title="No comparable epoch series yet"
        body="Epochs exist, but the first funded share-price mark is still missing. This happens when epochs close before the first deposit. The chart will start at the first epoch with a positive share price."
      />
    );

  return (
    <div className="page">
      <header className="pageHeader">
        <div>
          <p className="eyebrow">Performance</p>
          <h1>Benchmark comparison</h1>
        </div>
      </header>

      <section className="metricGrid" aria-label="Performance summary">
        <Metric label="Epochs closed" value={formatInteger(epochCount)} status="live" />
        <Metric
          label="Epoch interval"
          value={
            reads.epochInterval.data === undefined
              ? '—'
              : `${formatInteger(reads.epochInterval.data)}s`
          }
          status="live"
        />
        <Metric
          label="Next close"
          value={
            epochCount === 0n
              ? 'Eligible now'
              : nextEpochAt === undefined
                ? '—'
                : formatUnixTimestamp(nextEpochAt)
          }
          hint="Manual, permissionless close"
          status={nextEpochAt === undefined && epochCount > 0n ? 'unavailable' : 'live'}
        />
        <Metric
          label="Keel total return"
          value={last ? `${(last.keel - 100).toFixed(2)}%` : '—'}
          hint="From first funded epoch"
          status={last ? 'live' : 'unavailable'}
        />
        <Metric
          label="HODL total return"
          value={lastHodl === undefined ? '—' : `${(lastHodl - 100).toFixed(2)}%`}
          hint={hodlStatus === 'live' ? 'Same starting basket' : 'Historical oracle reads unavailable'}
          status={lastHodl === undefined ? 'unavailable' : 'live'}
        />
      </section>

      {points.length < 2 ? (
        emptyState
      ) : (
        <section className="panel">
          <div className="panelHeader">
            <h2>Normalized NAV</h2>
            <span className="panelStatus">100 at first funded epoch</span>
          </div>
          <NavChart points={points} />
          <dl className="definitionGrid">
            <div>
              <dt>Max drawdown</dt>
              <dd>{(maxDrawdown * 100).toFixed(2)}%</dd>
            </div>
            <div>
              <dt>Oracle-valued epochs</dt>
              <dd>
                {records.filter((record) => record.oracleValued).length} / {records.length}
              </dd>
            </div>
            <div>
              <dt>HODL source</dt>
              <dd>
                {hodlStatus === 'live'
                  ? 'first deposit + oracle at epoch blocks'
                  : hodlStatus}
              </dd>
            </div>
          </dl>
        </section>
      )}

      <section className="panel">
        <div className="panelHeader">
          <h2>Benchmark scorecard</h2>
          <span className="panelStatus">
            {windowKey
              ? `${formatUnixTimestamp(points[0].timestamp)} → ${formatUnixTimestamp(points[points.length - 1].timestamp)}`
              : 'window unavailable'}
          </span>
        </div>
        <div className="tableScroll">
          <table className="benchmarkTable">
            <caption>
              All rows use the same calendar window and normalized starting value. Missing inputs
              stay unavailable; no benchmark value is inferred from Sepolia state.
            </caption>
            <thead>
              <tr>
                <th scope="col">Benchmark</th>
                <th scope="col">Quality</th>
                <th scope="col">Total return</th>
                <th scope="col">Annualized</th>
                <th scope="col">Max drawdown</th>
                <th scope="col">Volatility</th>
                <th scope="col">Source</th>
              </tr>
            </thead>
            <tbody>
              {benchmarkRows.map((row) => (
                <tr key={row.id}>
                  <th scope="row">
                    <span>{row.label}</span>
                    <small>{row.detail}</small>
                  </th>
                  <td>
                    <span className={`qualityTag quality${row.quality}`}>{row.quality}</span>
                  </td>
                  <td>{formatMetricPercent(row.metrics?.totalReturnPct)}</td>
                  <td>{formatMetricPercent(row.metrics?.annualizedReturnPct)}</td>
                  <td>{formatMetricPercent(row.metrics?.maxDrawdownPct)}</td>
                  <td>{formatMetricPercent(row.metrics?.annualizedVolatilityPct)}</td>
                  <td>
                    {row.sourceUrl ? (
                      <a href={row.sourceUrl} target="_blank" rel="noreferrer">
                        {row.source}
                      </a>
                    ) : (
                      row.source
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="sectionNote">
          Returns are share-price total returns, not user IRR. Annualized return is blank until the
          window reaches 30 days; total return is shown from the first funded epoch. Gas and strategy
          fees are not deducted unless the named source supplies them. Yearn and Gauntlet rows are
          mainnet historical references and are never presented as live Sepolia performance. External
          rows remain UNAVAILABLE until their VITE_* series URLs are configured; no synthetic series
          is bundled. Epochs are closed manually; there is no keeper.
        </p>
      </section>
    </div>
  );
}
