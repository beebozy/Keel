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
  MIN_ANNUALIZATION_DAYS,
  referenceWindow,
  REFERENCE_BENCHMARKS,
  type BenchmarkQuality,
  type BenchmarkWindow,
  type ExternalBenchmarkSeries,
} from '../lib/benchmarks';
import { formatInteger, formatUnixTimestamp } from '../lib/format';
import {
  buildNavSeries,
  decodeEpochRecord,
  decodeOraclePrice,
  hodlPercentSeries,
} from '../lib/performance';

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

  // A total return needs two marks with a positive share price. Epochs closed
  // before the first deposit have a zero share price and cannot be a base.
  const firstFundedIndex = records.findIndex((record) => record.sharePrice1e18 > 0n);
  const fundedMarks = firstFundedIndex >= 0 ? records.length - firstFundedIndex : 0;

  const recordsKey = records.map((record) => record.epoch.toString()).join(',');
  const [hodlValues, setHodlValues] = useState<Array<number | undefined>>([]);
  const [hodlStatus, setHodlStatus] = useState<'idle' | 'loading' | 'live' | 'unavailable'>('idle');
  const [externalSeries, setExternalSeries] = useState<
    Record<string, ExternalBenchmarkSeries | undefined>
  >({});
  const [benchmarkWindow, setBenchmarkWindow] = useState<BenchmarkWindow | undefined>();
  const [externalStatus, setExternalStatus] = useState<'idle' | 'loading' | 'live' | 'error'>(
    'idle',
  );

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
        // `eth_getLogs` is capped at 1,000 blocks on common public Sepolia
        // RPCs, so scanning from deployment in one call always fails. Walk
        // forward in windows and stop at the first deposit, which is the
        // basket that HODL holds.
        const DEPOSIT_LOG_WINDOW = 900n;
        const readFirstDeposit = async (fromBlock: bigint) => {
          const latest = await publicClient.getBlockNumber();
          for (let from = fromBlock; from <= latest; from += DEPOSIT_LOG_WINDOW) {
            const to =
              from + DEPOSIT_LOG_WINDOW - 1n > latest
                ? latest
                : from + DEPOSIT_LOG_WINDOW - 1n;
            const logs = await publicClient.getContractEvents({
              address: deployment.vault,
              abi: vaultAbi,
              eventName: 'Deposited',
              fromBlock: from,
              toBlock: to,
            });
            if (logs.length > 0) return logs[0];
          }
          return undefined;
        };

        // Prefer the deployment block so a deposit before the first epoch is
        // not skipped. Pruned RPCs fall back to the first epoch block.
        let firstDeposit;
        try {
          firstDeposit = await readFirstDeposit(BigInt(deployment.deployedAtBlock));
        } catch {
          if (!records.length) throw new Error('Deposit history is pruned.');
          firstDeposit = await readFirstDeposit(records[0].blockNumber);
        }
        if (!firstDeposit) throw new Error('No deposits found.');

        const { amount0: initial0, amount1: initial1 } = firstDeposit.args as {
          amount0: bigint;
          amount1: bigint;
        };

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

        const prices = priceResults.map((result) => {
          if (result.status !== 'fulfilled') return undefined;
          const price = decodeOraclePrice(result.value);
          return price && price.valid && price.priceX18 > 0n ? price.priceX18 : undefined;
        });

        const values = hodlPercentSeries(
          initial0,
          initial1,
          deployment.token0.decimals,
          deployment.token1.decimals,
          prices,
        );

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

  const reference = useMemo(
    () =>
      referenceWindow(
        reads.lastEpochTimestamp.data !== undefined
          ? Number(reads.lastEpochTimestamp.data)
          : undefined,
      ),
    [reads.lastEpochTimestamp.data],
  );

  useEffect(() => {
    let cancelled = false;
    setExternalStatus('loading');

    void loadExternalBenchmarks(reference.from, reference.to)
      .then((result) => {
        if (cancelled) return;
        setExternalSeries(result.series);
        setBenchmarkWindow(result.window);
        setExternalStatus('live');
      })
      .catch(() => {
        if (cancelled) return;
        setExternalSeries({});
        setBenchmarkWindow(reference);
        setExternalStatus('error');
      });

    return () => {
      cancelled = true;
    };
  }, [reference.from, reference.to]);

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

  const oracleValuedCount = records.filter((record) => record.oracleValued).length;
  const keelQuality: BenchmarkQuality = keelMetrics ? 'LIVE' : 'PENDING';
  const hodlQuality: BenchmarkQuality =
    hodlMetrics ? 'LIVE' : hodlStatus === 'unavailable' ? 'STALE' : 'PENDING';

  type BenchmarkRow = {
    id: string;
    label: string;
    detail: string;
    quality: BenchmarkQuality;
    metrics: ReturnType<typeof calculateMetrics>;
    source: string;
    sourceUrl?: string;
  };

  const benchmarkRows: BenchmarkRow[] = [
    {
      id: 'keel',
      label: 'Keel vault',
      detail:
        fundedMarks >= 2
          ? `Sepolia epoch marks · ${fundedMarks} funded · ${oracleValuedCount}/${records.length} oracle-valued`
          : fundedMarks === 1
            ? 'One funded epoch mark · total return unlocks at mark 2'
            : records.length > 0
              ? 'No funded epoch mark yet · close an epoch after the first deposit'
              : epochReads.isLoading
                ? 'Reading epoch records'
                : 'Waiting for the first epoch mark',
      quality: keelQuality,
      metrics: keelMetrics,
      source: 'Vault epoch records',
    },
    {
      id: 'hodl',
      label: 'HODL basket',
      detail:
        hodlMetrics !== undefined
          ? 'First deposit valued by the same oracle at epoch blocks'
          : hodlStatus === 'live'
            ? 'One funded epoch mark · total return unlocks at mark 2'
            : hodlStatus === 'loading'
              ? 'Reading deposit and oracle history'
              : 'Deposit history could not be read on this RPC',
      quality: hodlQuality,
      metrics: hodlMetrics,
      source:
        hodlStatus === 'live'
          ? 'Oracle adapter at epoch blocks'
          : hodlStatus === 'loading'
            ? 'Loading historical oracle marks'
            : 'Deposit history not available',
    },
    ...REFERENCE_BENCHMARKS.map((definition) => {
      const series = externalSeries[definition.id];
      return {
        id: definition.id,
        label: definition.label,
        detail: series?.note ?? definition.detail,
        quality: series?.quality ?? 'PENDING',
        metrics: series ? calculateMetrics(series.points) : undefined,
        source:
          series?.sourceLabel ??
          (externalStatus === 'error'
            ? 'Reference pack could not be loaded'
            : 'Loading bundled reference pack'),
        sourceUrl: series?.sourceUrl ?? definition.sourceUrl,
      };
    }),
  ];

  const windowLabel = benchmarkWindow
    ? `${formatUnixTimestamp(benchmarkWindow.from)} → ${formatUnixTimestamp(benchmarkWindow.to)}`
    : externalStatus === 'error'
      ? 'reference pack not loaded'
      : 'loading reference window';

  const nextEpochAt =
    reads.lastEpochTimestamp.data !== undefined && reads.epochInterval.data !== undefined
      ? reads.lastEpochTimestamp.data + BigInt(reads.epochInterval.data)
      : undefined;

  const nowSeconds = BigInt(Math.floor(Date.now() / 1_000));
  const epochReady =
    epochCount === 0n || (nextEpochAt !== undefined && nowSeconds >= nextEpochAt);

  const emptyState = (
    <EmptyState
      title="No epochs closed yet"
      body="Epochs are manual in Keel: no keeper is configured. closeEpoch() is permissionless, and the first close is eligible immediately. After that, each close must wait for the configured interval."
    >
      <Link className="textLink" to="/app/transact">
        Close the first epoch →
      </Link>
    </EmptyState>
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
            epochReady
              ? 'Eligible now'
              : nextEpochAt === undefined
                ? '—'
                : formatUnixTimestamp(nextEpochAt)
          }
          hint={epochCount === 0n ? 'First close is permissionless' : 'Manual, permissionless close'}
          status={nextEpochAt === undefined ? 'pending' : 'live'}
        />
        <Metric
          label="Keel total return"
          value={last ? `${(last.keel - 100).toFixed(2)}%` : '—'}
          hint={
            last
              ? 'From first funded mark'
              : epochReads.isLoading && records.length === 0
                ? 'Reading epoch records'
                : `${fundedMarks} of 2 funded marks`
          }
          status={last ? 'live' : 'pending'}
        />
        <Metric
          label="HODL total return"
          value={lastHodl === undefined ? '—' : `${(lastHodl - 100).toFixed(2)}%`}
          hint={
            lastHodl !== undefined
              ? hodlStatus === 'live'
                ? 'Same starting basket'
                : 'Historical oracle reads pending'
              : epochReads.isLoading && records.length === 0
                ? 'Reading epoch records'
                : fundedMarks < 2
                  ? `${fundedMarks} of 2 funded marks`
                  : hodlStatus === 'loading'
                    ? 'Reading deposit and oracle history'
                    : 'HODL history unavailable on this RPC'
          }
          status={lastHodl === undefined ? 'pending' : 'live'}
        />
      </section>

      {epochCount > 0n && records.length > 0 && fundedMarks < 2 ? (
        <section className="panel pendingPanel" aria-labelledby="pending-performance-title">
          <div className="panelHeader">
            <h2 id="pending-performance-title">Why Keel and HODL show dashes</h2>
            <span className="panelStatus">{fundedMarks} of 2 funded marks</span>
          </div>
          <p>
            A total return is the change between two funded epoch marks. Keel has {records.length}{' '}
            epoch {records.length === 1 ? 'record' : 'records'}, and {fundedMarks}{' '}
            {fundedMarks === 1 ? 'contains' : 'contain'} a positive share price. Epochs closed
            before the first deposit have a zero share price and cannot start the series. Nothing
            is inferred or back-filled.
          </p>
          <div className="pendingMarks" aria-hidden="true">
            {[0, 1].map((index) => (
              <span
                key={index}
                className={`pendingMark ${index < fundedMarks ? 'filled' : ''}`}
              />
            ))}
          </div>
          <dl className="definitionGrid">
            <div>
              <dt>Funded marks</dt>
              <dd>{fundedMarks} / 2</dd>
            </div>
            <div>
              <dt>Next close</dt>
              <dd>
                {epochReady
                  ? 'Eligible now'
                  : nextEpochAt === undefined
                    ? 'Waiting for the interval'
                    : formatUnixTimestamp(nextEpochAt)}
              </dd>
            </div>
            <div>
              <dt>Unlocks</dt>
              <dd>
                Total return and drawdown at mark 2. Annualized at 30 days. Volatility at mark 3.
              </dd>
            </div>
            <div>
              <dt>HODL reads</dt>
              <dd>
                {hodlStatus === 'unavailable'
                  ? 'Deposit or oracle history is pruned on this RPC; an archive endpoint is optional via VITE_SEPOLIA_RPC_URL'
                  : hodlStatus === 'loading'
                    ? 'Reading deposit and oracle history'
                    : 'Waiting for the second funded mark'}
              </dd>
            </div>
          </dl>
          <p className="pendingAction">
            <Link className="textLink" to="/app/transact">
              Open Transact and call closeEpoch() →
            </Link>
          </p>
        </section>
      ) : null}

      {points.length < 2 ? (
        epochCount === 0n ? (
          emptyState
        ) : null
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
          <span className="panelStatus">{windowLabel}</span>
        </div>
        <div className="tableScroll">
          <table className="benchmarkTable">
            <caption>
              External rows share one 30-day reference window ending at the latest completed UTC
              day. Keel and HODL use Sepolia epoch marks from the first funded mark. Annualized
              return waits for 30 days of marks and volatility waits for three funded marks, so no
              value is inferred.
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
                  <td>
                    {formatMetricPercent(row.metrics?.annualizedReturnPct)}
                    {row.metrics && row.metrics.annualizedReturnPct === undefined ? (
                      <small className="benchmarkNote">
                        needs {MIN_ANNUALIZATION_DAYS} days
                      </small>
                    ) : null}
                  </td>
                  <td>{formatMetricPercent(row.metrics?.maxDrawdownPct)}</td>
                  <td>
                    {formatMetricPercent(row.metrics?.annualizedVolatilityPct)}
                    {row.metrics && row.metrics.annualizedVolatilityPct === undefined ? (
                      <small className="benchmarkNote">needs 3 funded marks</small>
                    ) : null}
                  </td>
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
      </section>
    </div>
  );
}
