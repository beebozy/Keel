# Keel

**Risk-managed liquidity management for Uniswap v4.**

Keel is a liquidity management protocol built on Uniswap v4 that helps liquidity providers participate in concentrated liquidity strategies through validated inputs, adaptive risk controls, and enforceable curator limits.

Rather than blindly executing curator instructions or relying on a single source of market data, Keel is designed to validate the conditions under which liquidity operations can take place, adjust its execution behavior when inputs become unreliable, and preserve a withdrawal path for depositors.

> **Status:** Work in progress. Keel is an experimental project under active development and has not been audited. Do not deposit funds intended for production use.

---

## Table of Contents

- [The Problem](#the-problem)
- [The Solution](#the-solution)
- [Core Features](#core-features)
- [How It Works](#how-it-works)
- [Architecture](#architecture)
- [Risk Management](#risk-management)
- [Liquidity Management](#liquidity-management)
- [Technology Stack](#technology-stack)
- [Getting Started](#getting-started)
- [Testing](#testing)
- [Roadmap](#roadmap)
- [Security](#security)
- [Contributing](#contributing)
- [License](#license)

## The Problem

Concentrated liquidity allows liquidity providers (LPs) to allocate capital within a selected price range instead of distributing it across the entire price curve.

While this can improve capital efficiency, it introduces additional management challenges:

- **Range management:** When the market price moves outside a position's range, the position stops earning swap fees until the price returns to that range.
- **Rebalancing risk:** Moving liquidity to a new range requires decisions about when and how to reposition capital.
- **Input reliability:** Oracle failures, stale prices, and inconsistent market data can lead to unsafe liquidity decisions.
- **Curator trust:** Active liquidity strategies often depend on operators or curators whose decisions may not be sufficiently constrained by on-chain rules.
- **Exit guarantees:** Depositors need a way to redeem their positions without depending on a curator's availability or the strategy's normal operating conditions.

The challenge is not simply finding a profitable liquidity range. It is ensuring that the system managing that liquidity operates within clearly defined and enforceable boundaries.

## The Solution

Keel introduces an on-chain risk-management layer for concentrated liquidity on Uniswap v4.

It combines a vault, a custom hook, and risk-validation logic to manage liquidity operations under predefined constraints.

The protocol is designed around three principles:

1. **Validate before execution:** Market inputs and strategy conditions should be checked before price-dependent operations are allowed.
2. **Constrain curator authority:** Curators should operate within enforceable protocol rules rather than having unrestricted control over depositor funds.
3. **Preserve exit paths:** Risk controls should restrict unsafe strategy operations without unnecessarily preventing depositors from withdrawing.

Keel also supports swap-free rebalancing: when a position needs to be repositioned, the vault can remove existing liquidity and redeploy it into a new range without performing a token swap.

## Core Features

| Feature | Description |
|---|---|
| Concentrated liquidity vault | Pools depositor capital into a Uniswap v4 liquidity position and issues ERC-20 shares. |
| Custom risk hook | Uses a Uniswap v4 hook to enforce pool-level validation and risk controls. |
| Adaptive risk management | Adjusts permitted operations when relevant market inputs become unreliable. |
| Curator constraints | Restricts curator actions through on-chain rules and risk policies. |
| Oracle validation | Checks oracle reliability, including data freshness, before relevant operations. |
| Swap-free rebalancing | Repositions liquidity without requiring a swap as part of the rebalance. |
| In-kind withdrawals | Redeems vault shares for the underlying token pair without requiring an oracle-priced swap. |
| Performance tracking | Records epoch snapshots and supports comparisons against passive LP, HODL, and lending benchmarks. |

## How It Works

At a high level, Keel follows this lifecycle:

1. **Deposit:** A liquidity provider deposits the pool's two underlying tokens into the vault.
2. **Share issuance:** The vault calculates the depositor's proportional ownership and issues ERC-20 shares.
3. **Liquidity deployment:** The vault supplies liquidity to a configured Uniswap v4 pool within a selected price range.
4. **Validation:** The hook and vault check relevant pool conditions, oracle data, and risk policies before allowing operations.
5. **Risk adjustment:** When conditions become unreliable, the protocol can restrict certain operations or move into a more restrictive risk mode.
6. **Rebalancing:** When permitted, the vault can remove liquidity and redeploy it into a new range without swapping tokens.
7. **Withdrawal:** Depositors redeem their shares for their proportional underlying assets.

## Architecture

Keel separates vault accounting and liquidity operations from pool-level risk enforcement.

### Main Components

| Component | Responsibility |
|---|---|
| `Vault.sol` | Manages deposits, ERC-20 shares, withdrawals, liquidity positions, fees, and rebalancing. |
| `GuardHook.sol` | Enforces configured pool-level checks and manages the protocol's risk mode. |
| `OracleAdapter.sol` | Provides an interface for accessing and validating external price data. |
| `VaultAccounting.sol` | Handles share calculations and proportional accounting. |
| `RiskPolicy.sol` | Applies risk-mode restrictions to protocol operations. |
| `RebalanceMath.sol` | Supports calculations used to determine new liquidity ranges. |

*Note: This table describes the intended responsibilities of the architecture. The implementation and organization of individual components may evolve during development.*

### High-Level Flow

```text
                 Liquidity Providers
                         |
                         v
                    Vault.sol
                         |
             +-----------+-----------+
             |                       |
             v                       v
       Vault Accounting         Risk Validation
             |                       |
             |                  GuardHook.sol
             |                       |
             |                 Oracle Checks
             |                       |
             +-----------+-----------+
                         |
                         v
                  PoolManager
                         |
                         v
                   Uniswap v4
```

### Uniswap v4 Integration

Keel uses Uniswap v4's singleton `PoolManager` architecture and hook system.

The vault interacts with the `PoolManager` through its unlock and callback mechanism to perform liquidity operations and settle token balances.

The custom hook provides an additional enforcement layer around configured pool operations.

Useful resources:

- [Uniswap v4 Core](https://github.com/Uniswap/v4-core)
- [Uniswap v4 Periphery](https://github.com/Uniswap/v4-periphery)

## Risk Management

Risk management is a central part of Keel's design.

Instead of treating every market condition as suitable for normal strategy execution, Keel uses risk modes to determine which operations are permitted.

The current implementation defines the following modes:

| Mode | Purpose |
|---|---|
| `ADAPTIVE` | Uses validated market inputs and adaptive risk checks when permitting operations. |
| `RULE_BASED` | Applies predefined strategy and execution constraints. |
| `STATIC` | Restricts strategy behavior to a more static operating approach. |
| `EXIT` | Moves the system toward an exit-oriented operating state. |

The risk mode determines which actions can be performed under the protocol's policies.

For example, unreliable oracle data should not be treated as a reliable basis for a price-dependent rebalance. In such situations, Keel can skip the operation rather than blindly execute it.

**An important design principle:** Risk controls should not turn ordinary market-data failures into unnecessary withdrawal restrictions. Keel's withdrawal path is designed to use in-kind redemption rather than requiring an oracle-priced swap.

## Liquidity Management

### Concentrated Liquidity

Keel manages liquidity within a configured tick range.

The position earns swap fees while the pool price is within that range and stops earning active swap fees when the price moves outside it.

### Swap-Free Rebalancing

Traditional repositioning strategies may require swapping one token for another before deploying liquidity into a new range.

Keel supports a swap-free approach:

1. Collect accrued fees.
2. Remove the existing liquidity position.
3. Calculate a new range based on the available token balances.
4. Redeploy liquidity into the new range.

This avoids requiring a swap as part of the rebalance itself. It does not eliminate price exposure, impermanent loss, or other liquidity-provider risks.

### Withdrawals

Keel issues ERC-20 vault shares representing proportional ownership of the vault's assets.

When a depositor withdraws, the vault calculates their proportional share of the available assets and returns the underlying tokens in kind.

The withdrawal path does not require an oracle-based price conversion or a token swap.

## Technology Stack

- **Solidity** — Smart contract development.
- **Foundry** — Contract compilation, testing, and deployment tooling.
- **Uniswap v4** — Concentrated liquidity infrastructure and PoolManager.
- **Uniswap v4 Hooks** — Pool-level validation and risk enforcement.
- **OpenZeppelin** — ERC-20 and security-related contract utilities.

## Getting Started

### Prerequisites

Make sure you have installed:

- [Git](https://git-scm.com/)
- [Foundry](https://getfoundry.sh/)

### Clone the Repository

```bash
git clone https://github.com/beebozy/Keel.git
cd Keel
```

### Install Dependencies

```bash
forge install
```

If the repository uses Git submodules, initialize them with:

```bash
git submodule update --init --recursive
```

### Build

```bash
forge build
```

### Run Tests

```bash
forge test
```

For verbose test output:

```bash
forge test -vvv
```

## Roadmap

Keel is actively being developed. The following are areas of ongoing and planned work:

- [ ] Complete core vault and accounting implementation.
- [ ] Complete custom hook risk enforcement.
- [ ] Strengthen oracle validation and failure handling.
- [ ] Complete risk-mode transition and policy testing.
- [ ] Expand liquidity management and rebalance testing.
- [ ] Add invariant and fuzz testing for critical vault properties.
- [ ] Implement deployment and configuration scripts.
- [ ] Build a monitoring and performance dashboard.
- [ ] Evaluate multi-pool support.
- [ ] Conduct an independent security review.

## Security

Keel is experimental software and has not undergone an independent security audit.

Potential risks include, but are not limited to:

- Smart contract vulnerabilities.
- Oracle manipulation or stale data.
- Incorrect liquidity and share accounting.
- Uniswap v4 integration and callback errors.
- Token-specific behavior.
- Unexpected market conditions and liquidity loss.

Please do not use Keel with funds you cannot afford to lose.

If you discover a potential vulnerability, please report it responsibly rather than exploiting it.

## Contributing

Contributions, feedback, and technical discussions are welcome.

1. Fork the repository.
2. Create a feature branch.
3. Make your changes.
4. Add or update tests where necessary.
5. Submit a pull request describing the changes.

## License

This project is currently under development. License details should be added here once the repository's license has been selected.