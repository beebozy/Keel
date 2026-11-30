#!/usr/bin/env node
/**
 * Builds the checked-in benchmark reference pack from public sources.
 *
 * The app ships the generated JSON so the scorecard works without a .env file
 * or a browser-side cross-origin data pipeline. Run this script to refresh it:
 *
 *   npm run benchmarks:refresh
 *
 * Source rules:
 * - Yearn and Morpho values are actual share prices from their public APIs.
 * - Aave is an index compounded from the actual WBTC supply APY history. It is
 *   a model, not a vault share price, and is labelled REFERENCE.
 * - Passive LP is a modelled CLMM position using real BTC/ETH daily opens. It
 *   is labelled SIMULATED and the assumptions are carried in the pack.
 */

import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

const DAY = 86_400;
const ANCHOR = Number(process.env.KEEL_BENCHMARK_ANCHOR ?? Math.floor(Date.now() / 1_000));
const TO = Math.floor(ANCHOR / DAY) * DAY;
const FROM = TO - 30 * DAY;

const YEARn_VAULT = '0xA696a63cc78DfFa1a63E9E50587C197387FF6C7E';
const GAUNTLET_VAULT = '0x443df5eEE3196e9b2Dd77CaBd3eA76C3dee8f9b2';
const AAVE_MARKET = '0x87870Bca3F3fD6335C3F4ce8392D69350B4fA4E2';
const AAVE_WBTC = '0x2260FAC5E5542a773Aa44fBCfeDf7C193bc2C599';

const YEARN_URL =
  `https://kong.yearn.fi/api/rest/timeseries/pps/1/${YEARn_VAULT}?period=1d`;
const MORPHO_URL =
  `https://api.morpho.org/v0/vaults-v1/1:${GAUNTLET_VAULT}/state/history`;
const AAVE_URL = 'https://api.v3.aave.com/graphql';
const BINANCE_BTC = 'https://api.binance.com/api/v3/klines?symbol=BTCUSDT&interval=1d&limit=60';
const BINANCE_ETH = 'https://api.binance.com/api/v3/klines?symbol=ETHUSDT&interval=1d&limit=60';

const RANGE_WIDTH_TICKS = 2_400;
const HALF_RANGE_TICKS = RANGE_WIDTH_TICKS / 2;

function iso(seconds) {
  return new Date(seconds * 1_000).toISOString();
}

function label(seconds) {
  return iso(seconds).replace('T00:00:00.000Z', ' UTC');
}

async function getJson(url) {
  const response = await fetch(url, {
    headers: { accept: 'application/json', 'user-agent': 'keel-benchmark-pack/1.0' },
  });
  if (!response.ok) throw new Error(`${url} returned ${response.status}`);
  return response.json();
}

async function postJson(url, body) {
  const response = await fetch(url, {
    method: 'POST',
    headers: {
      accept: 'application/json',
      'content-type': 'application/json',
      'user-agent': 'keel-benchmark-pack/1.0',
    },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw new Error(`${url} returned ${response.status}`);
  return response.json();
}

function inWindow(points) {
  return points
    .filter((point) => Number.isFinite(point.timestamp) && Number.isFinite(point.value))
    .filter((point) => point.value > 0 && point.timestamp >= FROM && point.timestamp <= TO)
    .sort((a, b) => a.timestamp - b.timestamp);
}

function btcUsdAt(btc, timestamp) {
  const exact = btc.get(timestamp);
  if (exact !== undefined) return exact;
  let bestTimestamp = -Infinity;
  let bestPrice;
  for (const [candidate, price] of btc) {
    if (candidate <= timestamp && candidate > bestTimestamp) {
      bestTimestamp = candidate;
      bestPrice = price;
    }
  }
  return bestPrice;
}

function toUsd(points, btc) {
  return points.flatMap((point) => {
    const price = btcUsdAt(btc, point.timestamp);
    if (price === undefined) return [];
    return [{ timestamp: point.timestamp, value: point.value * price }];
  });
}

async function yearnSeries(btc) {
  const payload = await getJson(YEARN_URL);
  const points = toUsd(
    inWindow(
      payload.map((entry) => ({
        timestamp: Number(entry.time),
        value: Number(entry.value),
      })),
    ),
    btc,
  );
  return {
    quality: 'HISTORICAL',
    sourceLabel: 'Yearn Kong · pricePerShare · kong.yearn.fi',
    sourceUrl: `https://yearn.fi/vaults/1/${YEARn_VAULT}`,
    note: 'Mainnet yvWBTC pricePerShare converted to USD at the daily BTC open. Historical reference only.',
    assumptions: [
      'Daily samples from Yearn Kong.',
      'PPS is WBTC-denominated; the pack multiplies by BTC/USD to match the oracle denomination.',
      'No management or performance fee is re-applied by this pack.',
    ],
    points,
  };
}

async function morphoSeries(btc) {
  const payload = await getJson(MORPHO_URL);
  const rows = Array.isArray(payload.data) ? payload.data : [];
  const points = toUsd(
    inWindow(
      rows.map((entry) => ({
        timestamp: Number(entry.timestamp),
        value: Number(entry.share_price_ray) / 1e27,
      })),
    ),
    btc,
  );
  return {
    quality: 'REFERENCE',
    sourceLabel: 'Morpho Vault V1 · share_price_ray · api.morpho.org',
    sourceUrl: `https://app.morpho.org/ethereum/vault/${GAUNTLET_VAULT}/gauntlet-wbtc-core`,
    note: 'Mainnet Gauntlet WBTC Core share price converted to USD at the daily BTC open. Historical reference only.',
    assumptions: [
      'Daily samples from the Morpho Read API.',
      'Share price is WBTC-denominated; the pack multiplies by BTC/USD to match the oracle denomination.',
      'Curator fees are already reflected in share price.',
    ],
    points,
  };
}

function parseAaveDate(value) {
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed / 1_000 : undefined;
}

async function aaveSeries(btc) {
  const query = `{
    history: supplyAPYHistory(request: {
      chainId: 1
      underlyingToken: "${AAVE_WBTC}"
      market: "${AAVE_MARKET}"
      window: LAST_SIX_MONTHS
    }) {
      date
      avgRate { value }
    }
  }`;

  const payload = await postJson(AAVE_URL, { query });
  const rows = Array.isArray(payload.data?.history) ? payload.data.history : [];
  const samples = rows
    .map((entry) => ({
      timestamp: parseAaveDate(entry.date),
      apy: Number(entry.avgRate?.value),
    }))
    .filter((entry) => entry.timestamp !== undefined && Number.isFinite(entry.apy))
    .filter((entry) => entry.timestamp >= FROM && entry.timestamp <= TO)
    .sort((a, b) => a.timestamp - b.timestamp);

  let index = 100;
  let previous = FROM;
  const points = [{ timestamp: FROM, value: index }];
  for (const sample of samples) {
    if (sample.timestamp <= previous) continue;
    const dt = sample.timestamp - previous;
    index *= 1 + (sample.apy * dt) / (365 * DAY);
    points.push({ timestamp: sample.timestamp, value: index });
    previous = sample.timestamp;
  }

  return {
    quality: 'REFERENCE',
    sourceLabel: 'Aave V3 · WBTC supply APY history · api.v3.aave.com',
    sourceUrl: `https://app.aave.com/reserve-overview/?underlyingAsset=${AAVE_WBTC}&marketName=proto_mainnet_v3`,
    note: 'Index compounded from Aave V3 Ethereum WBTC supply APY, converted to USD. Model, not a vault share price.',
    assumptions: [
      'The index starts at 100 on the window open.',
      'Each Aave APY sample is compounded over the interval since the previous sample.',
      'The WBTC-denominated index is multiplied by BTC/USD to match the oracle denomination.',
      'Rewards are excluded; the API supplies the base supply rate.',
    ],
    points: toUsd(points, btc),
  };
}

async function binanceDailyOpen(url) {
  const rows = await getJson(url);
  const byTimestamp = new Map();
  for (const row of rows) {
    const timestamp = Number(row[0]) / 1_000;
    const open = Number(row[1]);
    if (Number.isFinite(timestamp) && Number.isFinite(open) && open > 0) {
      byTimestamp.set(timestamp, open);
    }
  }
  return byTimestamp;
}

function clmmValue(price, lower, upper) {
  const sqrtPrice = Math.sqrt(price);
  const sqrtLower = Math.sqrt(lower);
  const sqrtUpper = Math.sqrt(upper);

  if (price <= lower) {
    return (1 / sqrtLower - 1 / sqrtUpper) * price;
  }
  if (price >= upper) {
    return sqrtUpper - sqrtLower;
  }
  return (1 / sqrtPrice - 1 / sqrtUpper) * price + (sqrtPrice - sqrtLower);
}

async function passiveLpSeries(btc, eth) {
  const prices = [];
  for (let timestamp = FROM; timestamp <= TO; timestamp += DAY) {
    const btcOpen = btc.get(timestamp);
    const ethOpen = eth.get(timestamp);
    if (btcOpen === undefined || ethOpen === undefined) continue;
    prices.push({ timestamp, price: btcOpen / ethOpen, ethUsd: ethOpen });
  }

  if (prices.length < 2) throw new Error('Not enough Binance daily opens for the LP model.');
  const initialPrice = prices[0].price;
  const lower = initialPrice * 1.0001 ** -HALF_RANGE_TICKS;
  const upper = initialPrice * 1.0001 ** HALF_RANGE_TICKS;
  // clmmValue returns WETH-denominated value. Convert to USD with the same
  // daily ETH open so the series is in the same denomination as the oracle.
  const initialValue = clmmValue(initialPrice, lower, upper) * prices[0].ethUsd;

  const points = prices.map((entry) => ({
    timestamp: entry.timestamp,
    value: ((clmmValue(entry.price, lower, upper) * entry.ethUsd) / initialValue) * 100,
  }));

  return {
    quality: 'SIMULATED',
    sourceLabel: 'Modelled CLMM · Binance BTC/ETH daily opens',
    sourceUrl: 'https://www.binance.com/en/trade/ETH_BTC',
    note: `WBTC/WETH CLMM, ±${HALF_RANGE_TICKS} ticks around ${label(FROM)} open, no rebalancing.`,
    assumptions: [
      'Prices: Binance BTCUSDT and ETHUSDT daily opens, converted to WETH per WBTC.',
      `Range: ${RANGE_WIDTH_TICKS} ticks wide, centred on the window open.`,
      'Fees: zero. No swap volume is indexed for the Sepolia pool in this pack.',
      'Gas: excluded. Mark-to-market only, no entry or exit cost.',
    ],
    points,
  };
}

function normalize(points) {
  if (!points.length) return points;
  const first = points[0].value;
  if (!Number.isFinite(first) || first <= 0) return points;
  return points.map((point) => ({
    timestamp: point.timestamp,
    value: Number(((point.value / first) * 100).toFixed(10)),
  }));
}

function summarize(name, series) {
  if (!series) return `${name}: unavailable`;
  const first = series.points[0];
  const last = series.points.at(-1);
  const total = first && last ? ((last.value / first.value - 1) * 100).toFixed(4) : 'n/a';
  return `${name}: ${series.points.length} points, ${total}% over window`;
}

async function main() {
  const [btc, eth] = await Promise.all([
    binanceDailyOpen(BINANCE_BTC),
    binanceDailyOpen(BINANCE_ETH),
  ]);

  const [yearn, morpho, aave, passiveLp] = await Promise.all([
    yearnSeries(btc),
    morphoSeries(btc),
    aaveSeries(btc),
    passiveLpSeries(btc, eth),
  ]);

  const pack = {
    version: 1,
    generatedAt: new Date().toISOString(),
    window: {
      from: FROM,
      to: TO,
      label: `${label(FROM)} → ${label(TO)}`,
    },
    methodology:
      'External rows share one 30-day reference window ending at the latest completed UTC day. Values are normalized to 100 at the window open. Yearn and Morpho use reported share prices. Aave is compounded from reported supply APY. Passive LP is a modelled CLMM position from real BTC/ETH daily opens. Keel and HODL rows are not taken from this pack; they use Sepolia epoch marks.',
    series: {
      'passive-lp': { ...passiveLp, points: normalize(passiveLp.points) },
      lending: { ...aave, points: normalize(aave.points) },
      'yearn-wbtc': { ...yearn, points: normalize(yearn.points) },
      'gauntlet-wbtc-core': { ...morpho, points: normalize(morpho.points) },
    },
  };

  const outDir = path.resolve('public/benchmarks');
  await mkdir(outDir, { recursive: true });
  const outFile = path.join(outDir, 'reference-pack.json');
  await writeFile(outFile, `${JSON.stringify(pack, null, 2)}\n`);

  console.log(`Wrote ${outFile}`);
  console.log(`Window ${pack.window.label}`);
  console.log(summarize('passive-lp', passiveLp));
  console.log(summarize('lending', aave));
  console.log(summarize('yearn-wbtc', yearn));
  console.log(summarize('gauntlet-wbtc-core', morpho));
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
