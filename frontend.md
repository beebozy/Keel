# Keel — Frontend & Website Specification

Status: working specification for the first implementable frontend.

Last updated: 2026-11-28

## 0. Purpose

This document combines the product narrative, visual direction, benchmark methodology, and exact contract wiring needed to build the Keel website and application.

The goal is not to make another generic DeFi dashboard. The goal is to make Keel feel like a **financial instrument with enforceable boundaries**: precise, restrained, transparent about uncertainty, and honest about what is live, simulated, unavailable, or impossible.

The frontend must be built around five claims that the contracts actually support:

1. The curator manages liquidity inside limits they cannot exceed.
2. Inputs are validated before they are trusted.
3. When inputs become unreliable, execution degrades to a simpler mode.
4. Strategy state is published and inspectable.
5. Depositors can always withdraw in kind.

Do not claim auditing, production readiness, guaranteed yield, guaranteed instant withdrawal, or benchmark performance that has not been measured.

---

## 1. Source of truth

### 1.1 Repo audit

There is currently **no frontend application** in this repository:

- no root `package.json`
- no Vite/Next config
- no `src/web`, `frontend`, `app`, or component tree
- no CSS/design system
- no ABI export script

There are empty or unused Solidity files (`StrategyController.sol`, `RebalanceExecutor.sol`) and a draft `architecture.md` with illustrative snippets that are **not implemented**. The UI must not show those as live modules.

### 1.2 Implemented contracts to wire

Use these as the real data surface:

| Contract | Path | Role in UI |
|---|---|---|
| `Vault` | `src/core/Vault.sol` | deposits, withdrawals, shares, position, epochs, drawdown |
| `GuardHook` | `src/hooks/GuardHook.sol` | mode, reason, validation, step-down metadata |
| `ChainlinkOracleAdapter` | `src/oracle/OracleAdapter.sol` | validated price source |
| `MockOracleAdapter` | `test/mocks/MockOracleAdapter.sol` | local/mock negative-path QA only |
| Interfaces | `src/interfaces/*.sol` | ABI types and labels |

### 1.3 Live Sepolia deployments

Real/Chainlink deployment:

```text
Chain: 11155111
PoolManager: 0xE03A1074c86CFeDd5C142C4F04F1a1536e203543
Token0 WBTC: 0xC2C1d50Ce80C7418bB39A5eaF073E3870e2AbC7F
Token1 WETH: 0xf6081C62c44e85A025101c99FB9f74Afc36B23CA
Oracle adapter: 0x8AA0FADa23FD0033fB1033E172EA73Bb063CF2fb
BTC/USD feed: 0x1b44F3514812d835EB1BDB0acB33d3fA3351Ee43
ETH/USD feed: 0x694AA1769357215DE4FAC081bf1f309aDC325306
GuardHook: 0x20dA682b04fe736183Ec07E5d399C42493559840
Vault: 0x9126fA7f8033171aDe446b885Edb20269f47a797
PoolId: 0x026b719c834d603dae24ee5178fc4e024fc0cf6ad5ab9b8f90437a3e8c72c901
Curator: 0xF554609524Ae96f40dBC06414d409b4ddeeB1980
```

Mock/negative-path deployment:

```text
GuardHook: 0xF998623D8310A3e2426c6263C1fb5ed7d3dE5840
Vault: 0xa24517426f31eEE46df791F8F6b7649D53B4a0Df
Oracle: 0xAdD1FdDCf8e76DB915c98C3D40F495Bf640B7fc7
PoolId: 0xb6b966c08ad808cbc5f6f240906eab096268acccff59b25200564838810e3f94
```

Full artifacts:

- `deployments/deployment-sepolia-real.txt`
- `deployments/deployment-sepolia-mock.txt`
- `deployments/sepolia-real.env`

Never import `.env` into frontend code. It contains deployment secrets.

### 1.4 Important live-state caveat

The real deployment currently has:

```text
epochCount = 0
epochInterval = 86400 seconds
```

Therefore:

- `getEpoch(0)` reverts until the first epoch closes.
- The performance panel must show a designed empty state: **“Awaiting first daily epoch.”**
- A clearly labelled **live mark-to-market estimate** may be shown before epoch 1.
- Historical benchmark comparisons must be labelled as reference or simulation, not live Keel performance.

---

## 2. Product thesis

Keel is not an unrestricted automated yield optimiser.

It is a constrained concentrated-liquidity system that:

- observes pool and oracle data,
- validates inputs before trusting them,
- constrains the curator to a mandate,
- degrades execution when validation fails,
- publishes its mode and performance,
- lets depositors exit in kind.

The website should sell **enforced constraints**, not hype.

The application should feel like a risk terminal, not a farming dashboard.

---

## 3. UX research inputs and what we borrow

| Pattern | Source | How Keel uses it |
|---|---|---|
| Progressive disclosure | Nielsen Norman Group, [Progressive Disclosure](https://www.nngroup.com/articles/progressive-disclosure/) | Landing is quiet and explanatory; app summary first, technical detail on demand. |
| Dashboards should use position/length before colour | Nielsen Norman Group, [Dashboards: Making Charts Easier to Understand](https://www.nngroup.com/articles/dashboards-preattentive/) | NAV chart, range diagrams, and tables use geometry first; colour is secondary. |
| Data-dense tables for expert users | institutional terminal patterns | Desktop app shows dense, sortable metrics; mobile turns rows into stacked records. |
| Consequence over vanity metrics | DeFi dashboard research / Gauntlet-style risk framing | Show what an invalid oracle or mode change means for execution, not just a status dot. |
| Share-price-based APY | Yearn, [Wallet and Portfolio Tracker Integration](https://docs.yearn.fi/developers/wallet-integration) | Yearn benchmark uses `pricePerShare` changes over the same window, not headline APY. |
| Performance and risk shown together | Gauntlet, [Introducing the Gauntlet App](https://gauntlet.xyz/resources/introducing-the-gauntlet-app) | Show APY/return next to mode changes, validation state, drawdown, and constraints. |
| Explicit benchmark periods | Yearn Kong API docs | Weekly/monthly/yearly APY labels must always include window and source. |

Rules derived from this:

1. **Every number has a source and timestamp.**
2. **Every unavailable number has a reason, not a zero.**
3. **Every simulated number is labelled simulated.**
4. **Every risk state has a plain-language consequence.**
5. **Every action shows what it does before asking for a signature.**

---

## 4. Recommended implementation stack

Because there is no existing frontend architecture to preserve, use a minimal, explicit stack:

| Layer | Choice | Reason |
|---|---|---|
| Build | Vite + React + TypeScript | Fast, simple, no server framework required |
| Chain | `wagmi` + `viem` | Best-supported typed Ethereum client |
| Async state | TanStack Query | Caching, retries, invalidation after txs |
| Charts | Custom SVG with `d3-scale` / `d3-shape` only | Bespoke art direction without a heavy chart framework |
| Styling | CSS Modules + CSS custom properties | No utility-class noise, no component library lock-in |
| Fonts | self-hosted `@fontsource` packages | Avoid CDN dependency |
| Routing | React Router | Simple routes for app and docs |
| Tests | Vitest + React Testing Library | Unit-test math, labels, state machines |

Avoid:

- Tailwind unless we explicitly want it.
- MUI / Chakra / Ant Design.
- Recharts as the primary visual language; it tends to look generic.
- Any SDK that hides contract calls behind opaque abstractions.
- Shipping secrets or RPC keys in the client.

---

## 5. Visual system

### 5.1 Brand idea

A keel gives a vessel stability and bearing. The visual language should express:

- structural linework,
- balance around a centre line,
- bounded movement,
- measured navigation,
- controlled rotation rather than random motion.

Use abstract diagrams: range bands, centre lines, measured ticks, validation gates, and constrained arcs.

Never use:

- cartoon ships,
- anchors,
- pirates,
- coin stacks,
- neon gradients,
- glow effects,
- floating token icons.

### 5.2 Colour tokens

Primary “paper” mode for marketing:

```css
--paper: #F6F4EF;
--paper-raised: #FFFEFA;
--ink: #181A1C;
--ink-soft: #3B3F45;
--muted: #6B6F76;
--line: #D9D6CE;
--line-strong: #B9B5AB;
--accent: #12304A;       /* deep navy */
--accent-soft: #E8EDF2;
```

Risk states:

```css
--state-healthy: #2E6B5E;   /* muted green */
--state-watch: #B26A2B;     /* amber */
--state-degraded: #9A4A3A;  /* terracotta */
--state-exit: #3A3A3A;      /* graphite */
--state-unknown: #7C7C7C;
```

Chart series must be distinguishable without colour:

| Series | Style |
|---|---|
| Keel | solid navy line + circular marker |
| HODL | dashed graphite line + square marker |
| Passive LP | dotted green line + triangle marker |
| Lending | dash-dot amber line + diamond marker |
| Yearn | long-dash slate line + cross marker |
| Gauntlet-curated | short-dash terracotta line + hollow marker |

The application may use a graphite “terminal” surface for focus views:

```css
--term-bg: #111316;
--term-panel: #171A1E;
--term-line: #30353B;
--term-text: #ECE9E2;
```

Keep the same semantic accent and risk colours across light and dark surfaces.

### 5.3 Typography

```text
Display: Newsreader or Instrument Serif
UI: Inter or Geist Sans
Numeric: IBM Plex Mono or JetBrains Mono
```

Rules:

- Editorial serif for marketing headlines only.
- Sans-serif for all interface copy.
- Monospace for prices, tick values, shares, timestamps, addresses, and metrics.
- Hierarchy comes from weight, size, spacing, and rules — not giant rounded cards.

### 5.4 Grid and shape

- 12-column desktop grid.
- 8-column tablet grid.
- 4-column mobile grid.
- Generous margins: 48–72px desktop, 20px mobile.
- Thin 1px borders; no heavy shadows.
- Corner radius: 0–4px only.
- Use dividers and rules instead of boxes around every element.

---

## 6. Marketing website

### 6.1 Navigation

Items:

```text
Keel | Product | Strategy | Risk | Performance | Docs | Enter App
```

Behaviour:

- anchors scroll to sections with active-section tracking,
- `Docs` routes to `/docs`,
- `Enter App` routes to `/app`,
- wallet connection happens inside `/app`, not in global nav unless the user is already there.

### 6.2 Hero

Primary headline:

```text
Managed liquidity.
Hard limits.
Easy exit.
```

Alternative:

```text
Concentrated liquidity.
Constrained by design.
```

Supporting copy:

```text
Deposit WBTC/WETH and receive KEEL shares. Keel keeps the Uniswap v4 range
aligned with the market, steps back when price data becomes unreliable, and
never blocks your withdrawal. The curator cannot move your funds.
```

CTAs:

- Primary: `Explore Keel` → `#approach`
- Secondary: `Read the documentation` → `/docs`

Hero visual:

- A precise SVG showing a liquidity range between a labelled upper and lower bound.
- Inside the range: a permitted zone with the managed action path and current price.
- Outside the range: muted bands labelled “no new strategy action” and “reduce exposure or withdraw”.
- Labels sit outside the plotted path so they never obscure the permitted zone.

### 6.3 Problem

Short, visual, no fear-mongering:

```text
Active concentrated liquidity depends on assumptions.
```

Show five failure surfaces:

1. price assumption,
2. oracle freshness,
3. pool state,
4. rebalance execution,
5. curator discretion.

Each item gets a small schematic, not an icon card.

### 6.4 Approach

Five principles:

1. Validated inputs.
2. Enforceable curator limits.
3. Conservative degradation.
4. Transparent strategy state.
5. Depositor exit.

Layout: editorial left column with numbered principles; right column is a single evolving diagram that changes as the user scrolls or hovers.

### 6.5 How Keel works

Implemented flow only:

```text
Pool + oracle observation
→ validation
→ strategy evaluation
→ constrained execution
→ position managed inside range
→ mode degrades if input unreliable
→ mode and epoch data published
```

Do not show unimplemented `StrategyController` or `RebalanceExecutor` as deployed boxes. Label them as design concepts only if shown in docs.

### 6.6 Risk modes

Use actual modes from `StrategyTypes.sol`:

| Mode | Value | UI meaning |
|---|---:|---|
| ADAPTIVE | 0 | Full permitted strategy logic while inputs validate. |
| RULE_BASED | 1 | Reduced complexity; rules constrain execution. |
| STATIC | 2 | Position is held in a simplified state. |
| EXIT | 3 | Exit path is prioritised; unwind/withdraw behaviour dominates. |

Visual:

- horizontal state rail with four positions,
- current mode marked with a solid vertical needle,
- step-down arrows move only right,
- step-up is shown as a separate, conditional recovery path,
- `ModeChanged` reason appears as an annotation.

Do not imply every transition is automatic. Use contract truth:

- curator step-downs are bounded,
- `tryStepUp()` is conditional on health and cooldown,
- `stepDownsTotal` is published by `describe()`,
- `lastReason` is published by `describe()`.

### 6.7 Risk boundaries

Show only implemented or clearly-labelled example limits:

- tick range from `tickLower()` / `tickUpper()`,
- `maxDeviationBps` from `describe()`,
- `maxOracleAge` from `describe()`,
- `maxJumpTicks` from `describe()`,
- rebalance config from `rebalanceConfig()`,
- timelock from `describe()`,
- curator authority boundary from `describe().curatorCanMoveFunds`,
- in-kind exit from `describe().exitAlwaysInKind`.

Visual: a bounded field diagram with hard edges and a curator cursor constrained inside it.

### 6.8 Performance

Use the benchmark methodology in section 10.

Landing page shows a quiet, art-directed chart, not a huge metric wall. Default state:

- if no epochs: designed empty state that offers the permissionless first close;
- if one funded epoch exists: a pending panel showing “1 of 2 funded marks”, the next eligible close, why total return is blank, and a direct link to `closeEpoch()`;
- if two or more funded marks exist: normalized NAV chart with mode bands;
- always show data source and timestamp.

Do not put a fake APY on the landing page. A total return needs two funded marks; never infer one from a live share price.

### 6.9 Transparency

Compact “inspector” visual showing:

```text
Current mode
Last reason
Pool
Position range
Last validated input
Last rebalance
Epoch count
Curator
Timelock
Withdraw path
Warnings
```

This same component appears in the app with live data.

### 6.10 Depositor exit

Copy must be precise:

```text
Depositors can redeem vault shares for the underlying basket.
Withdrawals are in kind, so the received amounts depend on the vault's
holdings and current position state. The interface shows an estimate before
signing and the executed amounts after confirmation.
```

Do not say “instant” or “guaranteed”.

### 6.11 Architecture

Diagram nodes in the marketing site:

```text
Depositor
  → Vault
    → Uniswap v4 PoolManager
      → Concentrated liquidity position

Chainlink feeds
  → ChainlinkOracleAdapter
    → GuardHook validation

GuardHook
  → mode / reasons / health parameters

Vault closeEpoch
  → EpochRecord + EpochClosed

Keeper / permissionless caller
  → Vault.rebalance()
```

Exclude `StrategyController.sol` and `RebalanceExecutor.sol`; they are empty files and must not be represented as running infrastructure.

### 6.12 Documentation and CTA

Links:

- Documentation → `/docs`
- GitHub → repository URL
- Explore strategy → `/app#position`
- Enter application → `/app`

---

## 7. Application structure

### 7.1 Routes

```text
/app                 Dashboard overview
/app/position        Position and holdings
/app/risk            Risk state, validation, mode timeline
/app/performance     Benchmarks and epochs
/app/transact        Deposit / withdraw
/app/contracts       Deployment and source links
```

Tabs are real navigation, not decorative.

### 7.2 `/app` overview

Above the fold:

```text
[Chain + deployment selector]   [Mode badge]   [Wallet]

Current mode
Validated price / reason
Vault NAV estimate
Your shares
Position range
Next risk-relevant event
```

Below:

- compact NAV chart,
- mode timeline,
- recent events,
- benchmark summary.

### 7.3 `/app/position`

Show:

- `token0` / `token1` symbols,
- `totalAssets0()` / `totalAssets1()`,
- `idle0()` / `idle1()`,
- `liquidity()`,
- `tickLower()` / `tickUpper()`,
- current pool tick from v4 state where available,
- share price and user value.

Do not show `feesAccrued0()` / `feesAccrued1()` as a separate input when the accrued amounts
are not part of the NAV calculation. The position page states what the live mark includes.

Visual: range diagram with current tick marker and idle inventory bars.

### 7.4 `/app/risk`

Show:

- `describe()` all fields,
- `oracleReason()`,
- `validatedOraclePrice()`,
- health params,
- mode transition timeline from `ModeChanged`,
- drawdown from latest epochs,
- rebalance events and skips.

Reason-code mapping:

| Code | UI label | Consequence copy |
|---|---|---|
| `NONE` | Validated | Input passed all checks. |
| `POOL_JUMP` | Pool jump | Pool price moved beyond the allowed threshold. |
| `ORACLE_FAIL` | Oracle call failed | Price could not be read. |
| `ORACLE_INVALID` | Invalid oracle value | Price failed validity checks. |
| `ORACLE_STALE` | Stale oracle | Price is older than the permitted age. |
| `DEVIATION` | Oracle/pool deviation | Oracle and pool prices disagree beyond tolerance. |
| `NO_REBALANCE` | Rebalance overdue | Rebalance condition not satisfied in time. |
| `DRAWDOWN` | Drawdown breach | Share-price drawdown exceeded the limit. |
| `CURATOR` | Curator step-down | Curator intentionally reduced permitted complexity. |
| `STEP_UP` | Step-up | Health conditions allowed restored execution. |
| `NOT_NEEDED` | No action needed | Evaluation found no required change. |
| `NO_POSITION` | No position | Vault has no active range to manage. |
| `MOVE_TOO_LARGE` | Move too large | Proposed rebalance exceeded allowed movement. |
| `ALREADY_CENTERED` | Already centred | Position is inside acceptable bounds. |
| `OUT_OF_BOUNDS` | Out of bounds | Position or input exceeded configured boundary. |

### 7.5 `/app/performance`

Show:

- normalized NAV chart,
- benchmark table,
- mode bands,
- oracle-valued vs pool-valued markers,
- epoch list,
- data source panel.

Empty state until epoch 1:

```text
Awaiting first daily epoch.

Keel stores a minimal on-chain snapshot once per epoch.
Until then, the app can show a live mark-to-market estimate,
but it cannot present a completed performance record.
```

### 7.6 `/app/transact`

Deposit flow:

1. select amounts for token0 and token1,
2. show estimated shares, clearly labelled “estimate”,
3. show required approvals,
4. user sets `minShares` tolerance,
5. call:
   ```solidity
   deposit(uint256 amount0, uint256 amount1, address receiver, uint256 minShares)
   ```
6. show pending/success/failure with decoded error.

Withdraw flow:

1. enter shares,
2. show estimated token0/token1 return,
3. explain in-kind redemption,
4. call:
   ```solidity
   withdraw(uint256 shares, address receiver)
   ```
5. show executed amounts from `Withdrawn`.

No placeholder buttons. If wallet is disconnected, show `Connect wallet`; if wrong chain, show `Switch to Sepolia`; if insufficient allowance, show approval step.

### 7.7 `/app/contracts`

Show deployment selector:

```text
Sepolia / Real WBTC-WETH (Chainlink)
Sepolia / Mock tokens (QA)
```

Show addresses, poolId, hook flags, curator, feeds, block, and explorer links.

---

## 8. Contract data layer

### 8.1 ABI generation

Add a script later:

```bash
forge build

forge inspect src/core/Vault.sol:Vault abi --json \
  > frontend/src/abis/Vault.json

forge inspect src/hooks/GuardHook.sol:GuardHook abi --json \
  > frontend/src/abis/GuardHook.json

forge inspect src/oracle/OracleAdapter.sol:ChainlinkOracleAdapter abi --json \
  > frontend/src/abis/ChainlinkOracleAdapter.json

forge inspect src/interfaces/IOracleAdapter.sol:IOracleAdapter abi --json \
  > frontend/src/abis/IOracleAdapter.json
```

Generated ABIs are committed under `frontend/src/abis/`.

### 8.2 Deployment config

Create:

```text
frontend/src/config/deployments.ts
```

Shape:

```ts
type Deployment = {
  id: 'sepolia-real' | 'sepolia-mock';
  label: string;
  chainId: 11155111;
  poolManager: Address;
  token0: { address: Address; symbol: string; decimals: number };
  token1: { address: Address; symbol: string; decimals: number };
  oracle: Address;
  oracleKind: 'chainlink' | 'mock';
  feeds?: { feed0: Address; feed1: Address; inverted: boolean };
  hook: Address;
  vault: Address;
  poolId: Hex;
  curator: Address;
  deployedAtBlock: number;
};
```

Default: `sepolia-real`.

Mock deployment is available through the selector and is used for QA/demo of negative paths.

### 8.3 Read hooks

| Hook | Calls | Purpose |
|---|---|---|
| `useVaultSnapshot()` | multicall of Vault views | holdings, supply, position, epochs |
| `useGuardLabel()` | `GuardHook.describe()` | mode, reason, constraints |
| `useValidation()` | `oracleReason()`, `validatedOraclePrice()` | input health |
| `useAccountVaultState()` | `balanceOf`, allowances | user position and tx prerequisites |
| `useEpochs()` | recent `getEpoch`, older `EpochClosed` logs | performance series |
| `useEvents()` | Vault + GuardHook logs | mode, rebalance, deposit, withdraw timeline |
| `useBenchmarks()` | indexer/API | counterfactual series |

Use viem `multicall` against canonical Multicall3 where available to reduce RPC load.

### 8.4 Writes

Expose only real functions:

| Action | Contract | Notes |
|---|---|---|
| Approve token0 | ERC20 | required before deposit |
| Approve token1 | ERC20 | required before deposit |
| Deposit | `Vault.deposit(..., minShares)` | use 4-arg overload |
| Withdraw | `Vault.withdraw(shares, receiver)` | in kind |
| Rebalance | `Vault.rebalance()` | permissionless; may return false with `RebalanceSkipped` |
| Close epoch | `Vault.closeEpoch()` | permissionless; reverts before interval |
| Evaluate | `GuardHook.evaluate()` | permissionless |
| Try step up | `GuardHook.tryStepUp()` | conditional |
| Curator step-down | `Vault.curatorStepDown(target)` | curator only |
| Unwind | `Vault.unwind()` | curator except in EXIT |
| Mock oracle controls | `MockOracleAdapter` | mock deployment / QA only |

Curator-only actions must be hidden or visibly disabled unless the connected account matches `describe().curator`.

### 8.5 Error handling

Decode custom errors from the ABI into human copy. Prioritise:

- `DepositRejected(reason)`
- `SlippageExceeded`
- `EpochTooSoon`
- `UnknownEpoch`
- `TooSoon`
- `UnwindNotAllowed`
- `NotCurator`
- `InvalidModeTransition`
- `NotHealthyLongEnough`
- `CooldownActive`
- `Unhealthy`
- ERC20 allowance/balance errors

Never show raw revert data as the only error message.

---

## 9. Performance data model

### 9.1 Keel snapshot

```ts
type KeelSnapshot = {
  ts: number;
  block: number;
  vault: Address;
  sharePrice: number;       // sharePrice1e18 / 1e18
  valueToken1: number;      // value1e18, WETH units for WBTC/WETH
  mode: 0 | 1 | 2 | 3;
  oracleValued: boolean;
  drawdownBps: number;
  holdings: {
    amount0: number;
    amount1: number;
    idle0: number;
    idle1: number;
  };
  source: 'epoch' | 'live-mark';
};
```

`live-mark` is not an epoch. It is visibly labelled and excluded from official performance history.

Live mark formula:

```text
priceX18 = validatedOraclePrice().priceX18, only if reason == NONE

valueToken1 =
  totalAssets0() * priceX18 / 1e18 / 10^dec0
  + totalAssets1()

liveSharePrice = valueToken1 / totalSupply()
```

If validation fails, either hide the live mark or label it `pool-valued / unvalidated`. Do not use it for drawdown credit.

### 9.2 Benchmark snapshot

```ts
type BenchmarkSnapshot = {
  ts: number;
  id: string;
  label: string;
  source: string;
  sourceUrl?: string;
  sharePrice: number;
  quality: 'live' | 'historical' | 'reference' | 'simulated' | 'pending' | 'unavailable';
  feesIncluded: boolean;
  gasIncluded: boolean;
};
```

### 9.3 Status philosophy

Every metric has one of:

```text
LIVE
HISTORICAL
REFERENCE
SIMULATED
PENDING
UNAVAILABLE
STALE
```

Never render `0` for unavailable data.

---

## 10. Benchmark methodology

### 10.1 Core rules

Compare like for like:

1. same start timestamp,
2. same end timestamp,
3. same starting capital or normalized `$100` NAV,
4. same valuation source where possible,
5. same denomination,
6. net of disclosed fees,
7. gas shown separately or included consistently,
8. mode changes shown as context.

### 10.2 Return math

For share-price series:

```text
r_i = S_i / S_(i-1) - 1

TotalReturn = Π(1 + r_i) - 1

APY = (1 + TotalReturn) ^ (365 / days_elapsed) - 1
```

For user cash flows, show XIRR/IRR separately.

Show total return from two funded marks. Leave annualized return blank until the series covers
at least 30 days, and leave volatility blank until there are at least three marks (two log
returns). A one-day annualized number is not a credible presentation metric.

Risk metrics:

```text
Drawdown_i = S_i / max(S_j for j <= i) - 1

Volatility = stdev(ln(S_i / S_(i-1))) * sqrt(periods_per_year)

Sharpe = (APY - riskFreeRate) / Volatility

Sortino = (APY - riskFreeRate) / downsideDeviation

Calmar = APY / abs(maxDrawdown)
```

### 10.3 Benchmark definitions

#### HODL

Same initial token amounts as the Keel starting basket.

```text
HODLValue_t =
  initialAmount0 * price0_t / 10^dec0
  + initialAmount1 * price1_t / 10^dec1
```

Use the same USD feeds or the same validated price convention used for Keel.

Read the starting basket from the first `Deposited` log. Public Sepolia RPCs cap
`eth_getLogs` at 1,000 blocks, so scan forward from the deployment block in
windows no larger than 900 blocks and stop at the first deposit. Prefer the
deployment block so a deposit before the first epoch is not skipped; fall back
to the first epoch block only when the RPC has pruned older logs. Keep 18
decimals on both legs before dividing, otherwise a small WBTC leg truncates to
zero and the basket is silently mispriced.

#### Passive LP

Same pool, fee tier, initial token amounts, and initial tick range, but no rebalancing.

Include:

- mark-to-market LP value,
- accrued fees,
- gas to enter/exit if known.

If historical v4 tick data is unavailable, label the series `simulated` and state the assumptions.

#### Lending

Use Aave/Compound supply rate for the same asset family, converted into a share/exchange-rate series over the same window.

```text
LendingReturn = exchangeRate_t / exchangeRate_0 - 1
```

#### Yearn

Use a specific Yearn vault address.

```text
YearnReturn = pricePerShare_t / pricePerShare_0 - 1
```

Yearn docs confirm that weekly/monthly net APY is based on changes in `pricePerShare`. Do not compare Keel against a generic “Yearn APY” card.

Required label:

```text
Yearn: [vault name] [address], weekly/monthly PPS APY, source timestamp
```

#### Gauntlet-style curated vault

Gauntlet is a curator/research provider, not one universal benchmark. Choose a concrete Gauntlet-curated vault, e.g. a Morpho vault.

```text
GauntletVaultReturn = sharePrice_t / sharePrice_0 - 1
```

Gauntlet’s own app presents APY alongside utilization, allocations, and collateral at risk. Mirror that spirit:

- show return next to risk,
- name the exact vault,
- never say “Gauntlet return” generically.

### 10.4 Two display modes

#### Live Sepolia mode

Like-for-like among things available on the same chain/window:

- Keel,
- HODL,
- passive LP,
- lending proxy/reference.

#### Historical reference mode

For Yearn and Gauntlet:

- mainnet historical share-price data,
- same calendar window,
- clearly labelled `REFERENCE` or `HISTORICAL`,
- never mixed into a live Sepolia performance claim without disclosure.

---

## 11. Chart specification

### 11.1 NAV chart

- x-axis: time.
- y-axis: normalized NAV, starting at `100`.
- Keel line solid navy.
- Benchmarks use distinct dash patterns and markers.
- Mode bands behind the chart:
  - ADAPTIVE: no fill or very light,
  - RULE_BASED: amber hatch,
  - STATIC: terracotta hatch,
  - EXIT: solid graphite tint.
- Unvalidated/oracle-invalid epochs get a small marker below the axis.
- Tooltip shows timestamp, NAV, mode, reason, source, and quality.

### 11.2 Range diagram

- horizontal price axis,
- lower/upper tick boundaries,
- current tick marker,
- active range band,
- idle inventory indicated separately,
- no colour-only encoding.

### 11.3 Mode cards

- four explicit cards in risk order: ADAPTIVE, RULE_BASED, STATIC, EXIT,
- each card states what it allows, what it restricts, and when it is entered,
- every card states that withdrawal remains available,
- the current card is highlighted; cards below it are shown as more restrictive,
- transition conditions live inside each card so the explanation stays next to the mode it describes.

### 11.4 Event timeline

Rows for:

- deposit,
- withdraw,
- rebalance executed,
- rebalance skipped,
- mode changed,
- epoch closed,
- curator action.

Each row has timestamp, tx hash, and consequence copy.

---

## 12. Interaction and state design

### 12.1 Global states

Handle explicitly:

```text
wallet disconnected
wrong chain
contract deployment unavailable
RPC unavailable
data stale
oracle invalid
position absent
epoch unavailable
transaction pending
transaction confirmed
transaction reverted
user is not curator
mock deployment warning
```

### 12.2 Transaction pattern

Every write follows:

```text
prepare → simulate → explain → approve (if needed) → sign → pending → confirmed
```

The explain step must include:

- what the transaction does,
- expected output,
- what can change before execution,
- gas estimate,
- risk note.

### 12.3 Accessibility

- keyboard-navigable charts through summary tables,
- `aria-live` for tx and risk-state changes,
- focus rings using accent colour,
- text contrast WCAG AA,
- charts never rely on colour alone,
- tables have real `<th>` headers,
- forms have labels and error text,
- reduced-motion media query disables nonessential animation.

---

## 13. Responsive behaviour

### Desktop

- dense terminal layout,
- persistent side navigation in app,
- multi-column metric tables,
- chart and inspector side by side.

### Tablet

- collapsible side nav,
- stacked chart + table,
- range diagram keeps full width.

### Mobile

- no horizontal scrolling for core flows,
- charts become taller and simpler,
- tables become stacked records,
- transaction flow becomes full-screen steps,
- mode cards stack into a single readable column.

Do not simply shrink desktop components.

---

## 14. Motion

Use subtle transitions only:

- range marker easing,
- chart line draw-in,
- mode needle movement,
- hover/focus underlines,
- tx status fade.

Avoid:

- particles,
- parallax,
- constant pulsing,
- scroll-hijacking,
- animation that hides numbers.

Respect `prefers-reduced-motion`.

---

## 15. Build order

### Phase 0 — foundations

- scaffold Vite React TS app,
- add wagmi/viem/TanStack Query,
- add CSS tokens and typography,
- generate ABIs,
- create deployment config,
- add chain/deployment selector.

### Phase 1 — read-only app shell

- app routes,
- overview cards,
- guard label panel,
- vault snapshot panel,
- event timeline,
- empty states.

### Phase 2 — risk surface

- mode cards,
- reason-code labels,
- validation panel,
- rebalance timeline,
- mock negative-path tests.

### Phase 3 — transactions

- wallet connect,
- chain guard,
- approvals,
- deposit,
- withdraw,
- rebalance,
- close epoch,
- evaluate / tryStepUp,
- curator-only gating.

### Phase 4 — performance

- epoch reads,
- live mark,
- normalized NAV chart,
- HODL/passive/lending series,
- Yearn/Gauntlet reference adapters,
- benchmark table.

### Phase 5 — marketing site

- hero,
- problem,
- approach,
- flow,
- risk modes,
- boundaries,
- performance section,
- transparency,
- exit,
- architecture,
- docs/CTA.

### Phase 6 — polish

- responsive audit,
- accessibility audit,
- rendered-page review,
- contrast/typography adjustments,
- copy pass,
- remove dead controls,
- final screenshot comparison against this spec.

---

## 16. Acceptance criteria

Do not declare done until all of these are true:

- [ ] No frontend existed before; app is now scaffolded intentionally.
- [ ] Every address comes from deployment config, not hard-coded ad hoc strings.
- [ ] Real and mock deployments are clearly distinguished.
- [ ] No secret env values are present in frontend code.
- [ ] All buttons and links work.
- [ ] No fake APY, fake TVL, or invented performance data.
- [ ] `epochCount = 0` shows a designed empty state.
- [ ] Live mark is explicitly labelled as not an epoch.
- [ ] Unavailable data is never rendered as zero.
- [ ] Risk reasons are human-readable.
- [ ] Mode changes are shown with reason and timestamp.
- [ ] Deposits use the 4-arg `deposit` overload.
- [ ] Withdrawals are described as in kind.
- [ ] Curator-only actions are gated by address.
- [ ] Mock oracle controls are not shown on the real deployment.
- [ ] Charts distinguish series without relying on colour alone.
- [ ] Tables are keyboard and screen-reader accessible.
- [ ] Mobile layout is purpose-built.
- [ ] Rendered site is reviewed and improved after first implementation.

---

## 17. Copy principles

Use:

```text
validated
bounded
constrained
in kind
published
degraded
permitted action
input reliability
```

Avoid:

```text
guaranteed
risk-free
auto-compounding magic
smart yield
instant withdrawal
audited
best APY
```

When explaining risk, always state consequence:

```text
Bad: Oracle stale.
Good: Oracle stale. Keel will not trust that price for ADAPTIVE execution and has degraded to a safer mode.
```

---

## 18. Open choices with recommended defaults

| Decision | Recommended default |
|---|---|
| Default deployment | Sepolia real WBTC/WETH |
| Default app theme | Paper marketing, graphite terminal app |
| Chart implementation | Custom SVG with d3-scale/d3-shape |
| Router | React Router |
| Docs source | Markdown rendered in app |
| Benchmark default window | 7 days, with 30-day and inception options |
| Yearn benchmark | select one endorsed vault; no generic Yearn card |
| Gauntlet benchmark | select one concrete curated Morpho vault |
| Gas display | show separately on Sepolia; label mainnet-equivalent estimates as estimates |
| Mock QA | available only via deployment selector with warning banner |

These defaults are chosen so wiring can begin immediately. Change them only with a clear reason.
