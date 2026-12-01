## Foundry

**Foundry is a blazing fast, portable and modular toolkit for Ethereum application development written in Rust.**

Foundry consists of:

- **Forge**: Ethereum testing framework (like Truffle, Hardhat and DappTools).
- **Cast**: Swiss army knife for interacting with EVM smart contracts, sending transactions and getting chain data.
- **Anvil**: Local Ethereum node, akin to Ganache, Hardhat Network.
- **Chisel**: Fast, utilitarian, and verbose solidity REPL.

## Documentation

https://book.getfoundry.sh/

## Usage

### Build

```shell
$ forge build
```

### Test

```shell
$ forge test
```

### Format

```shell
$ forge fmt
```

### Gas Snapshots

```shell
$ forge snapshot
```

### Anvil

```shell
$ anvil
```

### Deploy

See [Deployment](#deployment) below for Keel-specific environment variables and commands.

### Cast

```shell
$ cast <subcommand>
```

### Help

```shell
$ forge --help
$ anvil --help
$ cast --help
```

# Keel

Keel pools WBTC/WETH deposits into a managed Uniswap v4 concentrated-liquidity
position. It uses only validated prices, enforces risk limits the curator
cannot exceed, steps down when oracle or pool data becomes unreliable, and lets
depositors redeem their shares for the underlying tokens at any time.

## Benchmark architecture (hybrid)

The Vault stores a minimal on-chain epoch snapshot: timestamp, block, holdings value,
share price, whether the price was oracle-valued, drawdown, and the current mode.
Oracle-valued epochs maintain the high-water share price and may trigger a
drawdown step-down; pool-valued epochs never do, so a manipulated pool price cannot
degrade the strategy. Epochs are kept in a fixed-size ring buffer (64 records); older
records remain available through `EpochClosed` events.

Passive LP, HODL and lending returns are **computed off-chain** by the dashboard/indexer
from those records, vault events and public pool state. They are intentionally not
stored in the contract: this keeps gas low and lets the benchmark methodology evolve
without redeploying. `GuardHook.describe()` publishes the live mode and the reason for
the last change, so the interface can show both strategy state and performance.

## Layout

- `src/hooks/GuardHook.sol` — mode control, health checks, validated oracle reads.
- `src/core/Vault.sol` — shares, position, swap-free rebalance, epochs and drawdown.
- `src/libraries/` — range, rebalance, share, price and risk math.
- `test/unit/` — hook, vault, rebalance and epoch tests.

## Testing

```shell
forge test
forge coverage --report summary
```

## Deployment

`script/Deploy.s.sol:Deploy` deploys in this order:

1. Load and validate environment configuration (deploying only explicitly requested mocks).
2. Mine/deploy `GuardHook` with fixed permissions
   `AFTER_INITIALIZE | BEFORE_ADD_LIQUIDITY | AFTER_SWAP` (`0x1840`).
3. Initialize the v4 pool via `PoolManager.initialize`.
4. Deploy `Vault`.
5. Call `GuardHook.setVault(vault)` once from the deployer and verify the link.

No mocks or `PoolManager` are deployed unless their `DEPLOY_*` flag is explicitly `true`.

### Deploy environment

| Variable | Required / default | Notes |
| --- | --- | --- |
| `EXPECTED_CHAIN_ID` | Recommended | Script warns if unset; must match the RPC chain. |
| `CURATOR` | Required | Curator address for the `Vault`. |
| `DEPLOYER` | `msg.sender` | Must match the broadcast signer. |
| `HOOK_SALT` | Mined if unset | Record the mined salt from logs and set it for reproducible addresses. |
| `VAULT` | Unset | Set to reuse/verify an existing `Vault` instead of deploying a new one. |
| `POOL_MANAGER` | Required unless `DEPLOY_POOL_MANAGER=true` | Deployed `PoolManager` is local/test only. |
| `POOL_MANAGER_OWNER` | `DEPLOYER` | Used only when deploying a `PoolManager`. |
| `TOKEN0`, `TOKEN1` | Required unless `DEPLOY_MOCK_TOKENS=true` | `TOKEN0` must be numerically lower than `TOKEN1`. |
| `DEC0`, `DEC1` | Required with real tokens; `18` with mocks | Token decimals, <= 36. |
| `TOKEN0_NAME`, `TOKEN0_SYMBOL`, `TOKEN1_NAME`, `TOKEN1_SYMBOL` | `Mock Token 0`/`MT0`, `Mock Token 1`/`MT1` | Mock token metadata only. |
| `ORACLE` | Required unless a `DEPLOY_*_ORACLE` flag is set | Use an already deployed `IOracleAdapter`. |
| `INITIAL_PRICE_X18` | Adapter `getPrice()` | Overrides the oracle price used for the mock oracle and pool sqrt price. |
| `SQRT_PRICE_X96` | Derived from `INITIAL_PRICE_X18` | Overrides the initial pool sqrt price. |
| `DEPLOY_POOL_MANAGER`, `DEPLOY_MOCK_TOKENS` | `false` | Explicit opt-ins for local/test deployments. |
| `DEPLOY_MOCK_ORACLE`, `DEPLOY_CHAINLINK_ORACLE` | `false` | Mutually explicit oracle deployment paths. Mock is local/test only. |
| `CHAINLINK_FEED0`, `CHAINLINK_FEED1` | Required with `DEPLOY_CHAINLINK_ORACLE=true` | USD feeds for token0 and token1; must have code. |
| `CHAINLINK_INVERTED` | `false` | Set `true` if the feeds are passed in the opposite token order. |
| `POOL_FEE` | `3000` | Static `uint24` pool fee. |
| `TICK_SPACING` | `60` | Positive `int24`; `RANGE_WIDTH_TICKS` must be a multiple of `2 * TICK_SPACING`. |
| `VAULT_NAME`, `VAULT_SYMBOL` | `Keel Vault`, `KEEL` | Vault ERC20 metadata. |
| `VAULT_MAX_ORACLE_AGE` | `HEALTH_MAX_ORACLE_AGE` | Max oracle age checked by the Vault. |
| `RANGE_WIDTH_TICKS` | `2400` | Nonzero multiple of `2 * TICK_SPACING`. |
| `VAULT_TIMELOCK` | `172800` | Curator timelock in seconds. |
| `RULE_BASED_DEPOSITS_ENABLED` | `true` | Vault deposit-rule flag. |
| `REBALANCE_MIN_INTERVAL_BLOCKS` | `10` | Min blocks between rebalances. |
| `REBALANCE_MAX_MOVE_TICKS` | `1500` | Max rebalance move. |
| `REBALANCE_CREDIT_BPS` | `500` | Rebalance credit in basis points. |
| `REBALANCE_CREDIT_CAP0`, `REBALANCE_CREDIT_CAP1` | `type(uint128).max` | Per-token rebalance credit caps. |
| `EPOCH_INTERVAL` | `86400` | Epoch duration in seconds. |
| `HEALTH_MAX_ORACLE_AGE` | `3600` | Hook health max oracle age. |
| `HEALTH_MAX_DEVIATION_BPS` | `50` | Hook health max oracle/pool deviation. |
| `HEALTH_MAX_JUMP_TICKS` | `60` | Hook health max tick jump. |
| `HEALTH_NO_REBALANCE_BLOCKS` | `100` | Blocks without rebalance accepted by health checks. |
| `HEALTH_HEALTHY_BLOCKS_TO_STEP_UP` | `3` | Consecutive healthy blocks before step-up. |
| `HEALTH_STEP_UP_COOLDOWN` | `600` | Step-up cooldown. |
| `HEALTH_EDGE_MARGIN_BPS` | `1000` | Must be <= 5000. |
| `HEALTH_MAX_DRAWDOWN_BPS` | `500` | Drawdown step-down threshold. |

Dry-run locally before broadcasting:

```shell
EXPECTED_CHAIN_ID=31337 \
DEPLOY_POOL_MANAGER=true \
DEPLOY_MOCK_TOKENS=true \
DEPLOY_MOCK_ORACLE=true \
CURATOR=0x70997970C51812dc3A010C7d01b50e0d17dc79C8 \
forge script script/Deploy.s.sol:Deploy --rpc-url http://127.0.0.1:8545 -vv
```

Add `--broadcast --private-key <local-private-key>` to execute it against Anvil. For a real network, set the production values instead of the `DEPLOY_*` flags:

```shell
EXPECTED_CHAIN_ID=<chain-id> \
POOL_MANAGER=0x... \
TOKEN0=0x... TOKEN1=0x... DEC0=<dec0> DEC1=<dec1> \
ORACLE=0x... \
CURATOR=0x... \
forge script script/Deploy.s.sol:Deploy \
  --rpc-url "$RPC_URL" --private-key "$PRIVATE_KEY" --broadcast -vvvv
```

For a Chainlink-backed deployment, omit `ORACLE` and set `DEPLOY_CHAINLINK_ORACLE=true` with the two
USD feeds. The adapter converts `feed0 / feed1` into `priceX18` (token1 per token0, 1e18 scale), and
`Deploy.s.sol` seeds the pool from that same price unless `INITIAL_PRICE_X18` or `SQRT_PRICE_X96` is
set explicitly. Feeds must be deployed contracts; both `decimals()` values are handled on-chain.

Example: Sepolia WBTC/WETH with fresh Chainlink BTC/USD and ETH/USD feeds:

```shell
EXPECTED_CHAIN_ID=11155111 \
POOL_MANAGER=0xE03A1074c86CFeDd5C142C4F04F1a1536e203543 \
TOKEN0=0xC2C1d50Ce80C7418bB39A5eaF073E3870e2AbC7F DEC0=8 \
TOKEN1=0xf6081C62c44e85A025101c99FB9f74Afc36B23CA DEC1=18 \
DEPLOY_CHAINLINK_ORACLE=true \
CHAINLINK_FEED0=0x1b44F3514812d835EB1BDB0acB33d3fA3351Ee43 \
CHAINLINK_FEED1=0x694AA1769357215DE4FAC081bf1f309aDC325306 \
HEALTH_MAX_ORACLE_AGE=7200 VAULT_MAX_ORACLE_AGE=7200 \
HEALTH_MAX_DEVIATION_BPS=100 \
CURATOR=0x... \
forge script script/Deploy.s.sol:Deploy \
  --rpc-url "$SEPOLIA_RPC_URL" --private-key "$PRIVATE_KEY" --broadcast -vvvv
```

Record the `GuardHook`, `Vault`, `PoolId`, mined `HOOK_SALT`, adapter, and feed addresses from the logs.

### Configure/verify

`script/ConfigurePool.s.sol:ConfigurePool` verifies an existing deployment, performs the one-time
vault link if it has not happened yet, and can optionally push a price to a mock oracle for demos.

| Variable | Required / default | Notes |
| --- | --- | --- |
| `HOOK` | Required | Deployed `GuardHook` address. |
| `VAULT` | Required only if hook is unlinked | Otherwise read from `hook.vault()`. |
| `EXPECTED_CHAIN_ID` | Recommended | Checked against the RPC chain. |
| `SET_MOCK_ORACLE_PRICE` | `false` | Requires `ORACLE_PRICE_X18`; oracle must be a mock owned by the signer. |
| `RUN_EVALUATE` | `false` | Calls `GuardHook.evaluate()` once. |

```shell
HOOK=0x... VAULT=0x... \
forge script script/ConfigurePool.s.sol:ConfigurePool \
  --rpc-url "$RPC_URL" --private-key "$PRIVATE_KEY" --broadcast -vv
```

### Make targets

The `Makefile` wraps the scripts for Base, Sepolia and Unichain. It reads `.env` if present and
checks required variables before invoking Forge. Add `EXTRA_ENV_FILE=<path>` to layer a non-secret
per-deployment config over `.env`; `deployments/sepolia-real.env` contains the Chainlink-backed
WBTC/WETH settings and live addresses used for the Sepolia demo. To force a fresh deployment,
remove `ORACLE`, `HOOK` and `VAULT`, and set `DEPLOY_CHAINLINK_ORACLE=true`.

| Target | Chain | Action |
| --- | --- | --- |
| `make dry-run-base` / `make deploy-base` / `make configure-base` | Base (`8453`) | Simulate / broadcast `Deploy` / run `ConfigurePool` |
| `make dry-run-sepolia` / `make deploy-sepolia` / `make configure-sepolia` | Ethereum Sepolia (`11155111`) | Same |
| `make dry-run-sepolia-real` / `make deploy-sepolia-real` | Ethereum Sepolia (`11155111`) | Same deploy flow, named for real-token/Chainlink config |
| `make dry-run-unichain` / `make deploy-unichain` / `make configure-unichain` | Unichain (`130`) | Same |

Set per-network RPC URLs and the signer in `.env` (or the shell):

```shell
BASE_RPC_URL=...
SEPOLIA_RPC_URL=...
UNICHAIN_RPC_URL=...
PRIVATE_KEY=...
CURATOR=0x...
# plus POOL_MANAGER, TOKEN0/1, DEC0/1, ORACLE (or explicit DEPLOY_* mock/Chainlink flags)
```

```shell
make dry-run-sepolia
make deploy-sepolia
make configure-sepolia HOOK=0x... VAULT=0x...

# Chainlink-backed Sepolia demo (secrets stay in .env)
make EXTRA_ENV_FILE=deployments/sepolia-real.env dry-run-sepolia-real
make EXTRA_ENV_FILE=deployments/sepolia-real.env deploy-sepolia-real
make configure-sepolia HOOK=0x... VAULT=0x...
```

### Deployment file

`Deploy.s.sol` writes all deployed addresses and key parameters to
`deployments/deployment-<chain>.txt`, creating the `deployments/` folder if needed. The file
includes the chain id, deployer, curator, `PoolManager`, tokens, oracle (including Chainlink feed
details when used), `GuardHook`, mined salt, pool id, `Vault`, fee, tick spacing, initial price and
initial sqrt price. Override the path with
`DEPLOYMENT_FILE=/path/to/file.txt`; `foundry.toml` grants read-write access to `./deployments`,
so an alternative location needs a matching `fs_permissions` entry.

