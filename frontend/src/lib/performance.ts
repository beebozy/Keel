export type EpochRecord = {
  epoch: bigint;
  timestamp: bigint;
  blockNumber: bigint;
  value1e18: bigint;
  sharePrice1e18: bigint;
  drawdownBps: number;
  mode: number;
  oracleValued: boolean;
};

export type OraclePrice = {
  priceX18: bigint;
  updatedAt: bigint;
  valid: boolean;
};

export type NavSeriesPoint = {
  timestamp: number;
  keel: number;
  hodl?: number;
  mode: number;
  oracleValued: boolean;
};

export type NavSeries = {
  baseIndex: number;
  points: NavSeriesPoint[];
};

function asBigInt(value: unknown): bigint | undefined {
  if (typeof value === 'bigint') return value;
  if (typeof value === 'number' && Number.isSafeInteger(value) && value >= 0) {
    return BigInt(value);
  }
  if (typeof value === 'string' && /^\d+$/.test(value.trim())) {
    return BigInt(value.trim());
  }
  return undefined;
}

function asNumber(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'bigint') return Number(value);
  if (typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value))) {
    return Number(value);
  }
  return undefined;
}

function asBoolean(value: unknown): boolean | undefined {
  if (typeof value === 'boolean') return value;
  if (value === 0 || value === 0n || value === '0') return false;
  if (value === 1 || value === 1n || value === '1') return true;
  return undefined;
}

type RawEpochRecord = {
  epoch: unknown;
  timestamp: unknown;
  blockNumber: unknown;
  value1e18: unknown;
  sharePrice1e18: unknown;
  drawdownBps: unknown;
  mode: unknown;
  oracleValued: unknown;
};

function toEpochRecord(raw: RawEpochRecord): EpochRecord | undefined {
  const epoch = asBigInt(raw.epoch);
  const timestamp = asBigInt(raw.timestamp);
  const blockNumber = asBigInt(raw.blockNumber);
  const value1e18 = asBigInt(raw.value1e18);
  const sharePrice1e18 = asBigInt(raw.sharePrice1e18);
  const drawdownBps = asNumber(raw.drawdownBps);
  const mode = asNumber(raw.mode);
  const oracleValued = asBoolean(raw.oracleValued);

  if (
    epoch === undefined ||
    timestamp === undefined ||
    blockNumber === undefined ||
    value1e18 === undefined ||
    sharePrice1e18 === undefined ||
    drawdownBps === undefined ||
    mode === undefined ||
    oracleValued === undefined
  ) {
    return undefined;
  }

  return {
    epoch,
    timestamp,
    blockNumber,
    value1e18,
    sharePrice1e18,
    drawdownBps,
    mode,
    oracleValued,
  };
}

/**
 * The public `epochRecords` getter has eight separate ABI outputs, so viem
 * returns an array. `getEpoch` returns one tuple, so viem returns an object.
 * Accept both shapes instead of crashing the page on a decoder mismatch.
 */
export function decodeEpochRecord(raw: unknown): EpochRecord | undefined {
  if (Array.isArray(raw)) {
    const [
      epoch,
      timestamp,
      blockNumber,
      value1e18,
      sharePrice1e18,
      drawdownBps,
      mode,
      oracleValued,
    ] = raw;
    return toEpochRecord({
      epoch,
      timestamp,
      blockNumber,
      value1e18,
      sharePrice1e18,
      drawdownBps,
      mode,
      oracleValued,
    });
  }

  if (raw && typeof raw === 'object') {
    const record = raw as Record<string, unknown>;
    return toEpochRecord({
      epoch: record.epoch,
      timestamp: record.timestamp,
      blockNumber: record.blockNumber,
      value1e18: record.value1e18,
      sharePrice1e18: record.sharePrice1e18,
      drawdownBps: record.drawdownBps,
      mode: record.mode,
      oracleValued: record.oracleValued,
    });
  }

  return undefined;
}

/**
 * `getPrice()` returns a single tuple, which viem decodes as an object. The
 * array form is kept for direct ABI calls and older clients.
 */
export function decodeOraclePrice(raw: unknown): OraclePrice | undefined {
  let priceX18: bigint | undefined;
  let updatedAt: bigint | undefined;
  let valid: boolean | undefined;

  if (Array.isArray(raw)) {
    priceX18 = asBigInt(raw[0]);
    updatedAt = asBigInt(raw[1]);
    valid = asBoolean(raw[2]);
  } else if (raw && typeof raw === 'object') {
    const record = raw as Record<string, unknown>;
    priceX18 = asBigInt(record.priceX18);
    updatedAt = asBigInt(record.updatedAt);
    valid = asBoolean(record.valid);
  }

  if (priceX18 === undefined || updatedAt === undefined || valid === undefined) {
    return undefined;
  }

  return { priceX18, updatedAt, valid };
}

/**
 * Epoch 0 can be closed before the first deposit. Its share price is zero and
 * cannot be used as the normalization base. Start at the first funded epoch.
 */
export function findFirstPositiveShare(records: EpochRecord[]): number {
  return records.findIndex((record) => record.sharePrice1e18 > 0n);
}

export function buildNavSeries(
  records: EpochRecord[],
  hodlValues: Array<number | undefined> = [],
): NavSeries | undefined {
  const baseIndex = findFirstPositiveShare(records);
  if (baseIndex < 0) return undefined;

  const baseSharePrice = records[baseIndex].sharePrice1e18;
  if (baseSharePrice === 0n) return undefined;

  const points = records.slice(baseIndex).map((record, offset) => ({
    timestamp: Number(record.timestamp),
    keel: Number((record.sharePrice1e18 * 100n) / baseSharePrice),
    hodl: hodlValues[baseIndex + offset],
    mode: record.mode,
    oracleValued: record.oracleValued,
  }));

  return { baseIndex, points };
}
