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

The benchmark series URLs are also optional. When they are blank, the corresponding
passive-LP, lending, Yearn, and Gauntlet rows stay `UNAVAILABLE`. There are no bundled
synthetic series and no fallback performance values.

## Commands

```bash
npm run build   # typecheck + production build
npm run test    # vitest
npm run abis    # regenerate contract ABIs with Foundry (run from repo root)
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
- normalized external series adapters for passive LP, lending, WBTC yVault,
  and Gauntlet WBTC Core; unconfigured rows remain `UNAVAILABLE`

No fake or unlabelled performance data is rendered. First-deposit share estimates are
intentionally unavailable because liquidity-unit share math cannot be derived from token
balances alone.
