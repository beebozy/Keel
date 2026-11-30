# Keel frontend

Website and application for the system described in [`frontend.md`](../frontend.md).

## Run

```bash
cd frontend
npm install
npm run dev
```

Optional RPC and benchmark sources:

```bash
cp .env.example .env.local
# edit .env.local, then restart the dev server
```

`VITE_SEPOLIA_RPC_URL` is optional; without it the app uses the public Sepolia RPC from wagmi.
No `.env` file is required for the app to run.

The benchmark scorecard also works without a `.env`. It loads the checked-in pack at
`public/benchmarks/reference-pack.json`, which is generated from public sources:

- Yearn Kong pricePerShare for yvWBTC
- Morpho Vault V1 share price for Gauntlet WBTC Core
- Aave V3 WBTC supply APY history
- Binance BTC/ETH daily opens for the simulated passive-LP CLMM

External rows share one 30-day reference window and are normalized to 100. The passive-LP
row is labelled `SIMULATED` with zero fees and gas because no Sepolia swap volume is indexed.
Keel and HODL use Sepolia epoch marks and show a return once two epochs exist.

Individual `VITE_*_SERIES_URL` values override a row; `VITE_BENCHMARK_PACK_URL` replaces the
whole pack. There are no inferred or unlabelled performance values.

## Commands

```bash
npm run build             # typecheck + production build
npm run test              # vitest
npm run benchmarks:refresh # regenerate the checked-in reference pack
npm run abis              # regenerate contract ABIs with Foundry (run from repo root)
```

## Implemented

- persistent light/dark theme with system preference fallback
- responsive institutional design system and marketing site
- application shell with deployment selector, wallet connect, and skip link
- live read panels for Vault and GuardHook state
- risk mode rail, validation panel, position panel, and contracts page
- transaction forms for approvals, deposits, proportional withdrawal estimates,
  and public `rebalance` / `closeEpoch` / `evaluate` / `tryStepUp` calls
- curator-gated `curatorStepDown` and `unwind` controls
- mock-oracle-only negative-path controls, hidden on the Chainlink deployment
- epoch records, normalized NAV chart, oracle-valued HODL counterfactual,
  and a benchmark scorecard with quality labels
- checked-in normalized benchmark pack for passive LP, Aave WBTC lending,
  Yearn yvWBTC, and Gauntlet WBTC Core
- optional per-row `VITE_*` series overrides for live or custom data sources

No fake or unlabelled performance data is rendered. First-deposit share estimates are
intentionally unavailable because liquidity-unit share math cannot be derived from token
balances alone.
