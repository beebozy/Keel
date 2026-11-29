// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import {Script} from "forge-std/Script.sol";
import {console2} from "forge-std/console2.sol";

import {Math} from "@openzeppelin/contracts/utils/math/Math.sol";
import {PoolManager} from "@uniswap/v4-core/src/PoolManager.sol";
import {IPoolManager} from "@uniswap/v4-core/src/interfaces/IPoolManager.sol";
import {IHooks} from "@uniswap/v4-core/src/interfaces/IHooks.sol";
import {FullMath} from "@uniswap/v4-core/src/libraries/FullMath.sol";
import {Hooks} from "@uniswap/v4-core/src/libraries/Hooks.sol";
import {LPFeeLibrary} from "@uniswap/v4-core/src/libraries/LPFeeLibrary.sol";
import {Currency} from "@uniswap/v4-core/src/types/Currency.sol";
import {PoolKey} from "@uniswap/v4-core/src/types/PoolKey.sol";
import {MockERC20} from "../test/mocks/MockERC20.sol";
import {MockOracleAdapter} from "../test/mocks/MockOracleAdapter.sol";

import {IOracleAdapter} from "../src/interfaces/IOracleAdapter.sol";
import {AggregatorV3Interface, ChainlinkOracleAdapter} from "../src/oracle/OracleAdapter.sol";
import {Vault} from "../src/core/Vault.sol";
import {StrategyTypes} from "../src/types/StrategyTypes.sol";

/// @title KeelConfig
/// @notice Shared environment loading and preflight checks for the Keel deployment scripts.
/// @dev All network-specific values come from the environment. See README.md "Deployment".
abstract contract KeelConfig is Script {
    /// @dev Deterministic CREATE2 proxy used by Foundry scripts for salted deployments.
    address internal constant CREATE2_DEPLOYER = 0x4e59b44847b379578588920cA78FbF26c0B4956C;

    /// @dev Must match GuardHook.getHookPermissions(): afterInitialize | beforeAddLiquidity | afterSwap.
    uint160 internal constant HOOK_FLAGS =
        uint160(Hooks.AFTER_INITIALIZE_FLAG | Hooks.BEFORE_ADD_LIQUIDITY_FLAG | Hooks.AFTER_SWAP_FLAG);

    error BadConfig(string reason);
    error MissingCode(address addr, string label);
    error AddressMismatch(address deployed, address expected);
    error FlagsMismatch(address hook, uint160 actual, uint160 expected);

    struct Config {
        uint256 chainId;
        IPoolManager poolManager;
        address token0;
        address token1;
        uint8 dec0;
        uint8 dec1;
        uint24 fee;
        int24 tickSpacing;
        uint160 sqrtPriceX96;
        uint256 initialPriceX18;
        IOracleAdapter oracle;
        bool oracleIsMock;
        bool oracleIsChainlink;
        address chainlinkFeed0;
        address chainlinkFeed1;
        bool chainlinkInverted;
        address deployer;
        address curator;
        bytes32 hookSalt;
        StrategyTypes.HealthParams health;
        uint48 maxOracleAge;
        string name;
        string symbol;
        Vault.VaultConfig vault;
    }

    /// @dev Loads all configuration, deploying explicitly-requested local/test dependencies.
    function load() internal returns (Config memory c) {
        c.chainId = block.chainid;
        uint256 expectedChainId = _envUint("EXPECTED_CHAIN_ID", 0);
        if (expectedChainId != 0 && expectedChainId != c.chainId) {
            revert BadConfig("EXPECTED_CHAIN_ID does not match block.chainid");
        }
        if (expectedChainId == 0) {
            console2.log("WARNING: EXPECTED_CHAIN_ID is not set; check the RPC URL before broadcasting");
        }

        c.deployer = vm.envOr("DEPLOYER", msg.sender);
        if (c.deployer == address(0)) revert BadConfig("DEPLOYER is zero");
        c.curator = vm.envAddress("CURATOR");
        if (c.curator == address(0)) revert BadConfig("CURATOR is zero");
        c.hookSalt = vm.envOr("HOOK_SALT", bytes32(0));

        _loadPoolManager(c);
        _loadTokens(c);
        _loadOracle(c);
        _loadPoolParams(c);
        _loadHealthParams(c);
        _loadVaultParams(c);

        _requireCode(address(c.poolManager), "POOL_MANAGER");
        _requireCode(c.token0, "TOKEN0");
        _requireCode(c.token1, "TOKEN1");
        _requireCode(address(c.oracle), "ORACLE");

        if (uint160(c.token0) >= uint160(c.token1)) revert BadConfig("TOKEN0 must be numerically below TOKEN1");
        if (c.health.edgeMarginBps > 5_000) revert BadConfig("health edge margin must be <= 5000 bps");

        console2.log("Chain id:", c.chainId);
        console2.log("Deployer / hook deployer:", c.deployer);
        console2.log("Curator:", c.curator);
        console2.log("PoolManager:", address(c.poolManager));
        console2.log("Tokens:", c.token0, c.token1);
        console2.log("Decimals:", uint256(c.dec0), uint256(c.dec1));
        console2.log("Pool fee:", uint256(c.fee));
        console2.log("Tick spacing:", int256(c.tickSpacing));
        console2.log("Initial priceX18:", c.initialPriceX18);
        console2.log("Initial sqrtPriceX96:", c.sqrtPriceX96);
        console2.log("Oracle:", address(c.oracle));
        if (c.oracleIsMock) console2.log("WARNING: oracle is a MOCK - testnet/local only");
        if (c.oracleIsChainlink) console2.log("Oracle source: Chainlink feeds");
        if (c.hookSalt == bytes32(0)) console2.log("HOOK_SALT not set; a salt will be mined");
    }

    function _checkChain() internal view {
        uint256 expectedChainId = _envUint("EXPECTED_CHAIN_ID", 0);
        if (expectedChainId != 0 && expectedChainId != block.chainid) {
            revert BadConfig("EXPECTED_CHAIN_ID does not match block.chainid");
        }
    }

    function _loadPoolManager(Config memory c) internal {
        address manager = vm.envOr("POOL_MANAGER", address(0));
        if (manager == address(0)) {
            if (!vm.envOr("DEPLOY_POOL_MANAGER", false)) {
                revert BadConfig("Set POOL_MANAGER, or DEPLOY_POOL_MANAGER=true for local/test use");
            }
            address owner = vm.envOr("POOL_MANAGER_OWNER", c.deployer);
            vm.broadcast(c.deployer);
            c.poolManager = IPoolManager(address(new PoolManager(owner)));
            console2.log("WARNING: deployed a new PoolManager:", address(c.poolManager));
        } else {
            c.poolManager = IPoolManager(manager);
        }
    }

    function _loadTokens(Config memory c) internal {
        bool mockTokens = vm.envOr("DEPLOY_MOCK_TOKENS", false);
        address token0 = vm.envOr("TOKEN0", address(0));
        address token1 = vm.envOr("TOKEN1", address(0));

        if (mockTokens) {
            if (token0 != address(0) || token1 != address(0)) {
                revert BadConfig("Set either TOKEN0/TOKEN1 or DEPLOY_MOCK_TOKENS, not both");
            }
            c.dec0 = uint8(_envUint("DEC0", 18));
            c.dec1 = uint8(_envUint("DEC1", 18));
            _checkDecimals(c.dec0, c.dec1);

            string memory name0 = vm.envOr("TOKEN0_NAME", string("Mock Token 0"));
            string memory symbol0 = vm.envOr("TOKEN0_SYMBOL", string("MT0"));
            string memory name1 = vm.envOr("TOKEN1_NAME", string("Mock Token 1"));
            string memory symbol1 = vm.envOr("TOKEN1_SYMBOL", string("MT1"));

            // CREATE addresses depend on the broadcaster nonce. Redeploy (with a throwaway in between)
            // until the token with dec0 sorts below the token with dec1, as v4 requires.
            for (uint256 attempt; attempt < 64; ++attempt) {
                vm.broadcast(c.deployer);
                MockERC20 t0 = new MockERC20(name0, symbol0, c.dec0);
                vm.broadcast(c.deployer);
                MockERC20 t1 = new MockERC20(name1, symbol1, c.dec1);
                if (uint160(address(t0)) < uint160(address(t1))) {
                    c.token0 = address(t0);
                    c.token1 = address(t1);
                    break;
                }
                vm.broadcast(c.deployer);
                new MockERC20("Discarded", "DISC", 18);
            }
            if (c.token0 == address(0) || c.token1 == address(0)) {
                revert BadConfig("Could not deploy sorted mock tokens");
            }
            console2.log("WARNING: deployed mock tokens:", c.token0, c.token1);
        } else {
            if (token0 == address(0) || token1 == address(0)) revert BadConfig("TOKEN0 and TOKEN1 are required");
            c.token0 = token0;
            c.token1 = token1;
            c.dec0 = uint8(_envUintRequired("DEC0"));
            c.dec1 = uint8(_envUintRequired("DEC1"));
            _checkDecimals(c.dec0, c.dec1);
        }
    }

    function _loadOracle(Config memory c) internal {
        address oracleAddr = vm.envOr("ORACLE", address(0));
        bool deployMock = vm.envOr("DEPLOY_MOCK_ORACLE", false);
        bool deployChainlink = vm.envOr("DEPLOY_CHAINLINK_ORACLE", false);
        if (deployMock && deployChainlink) {
            revert BadConfig("Set either DEPLOY_MOCK_ORACLE or DEPLOY_CHAINLINK_ORACLE, not both");
        }

        if (oracleAddr != address(0)) {
            if (deployMock || deployChainlink) {
                revert BadConfig("Set ORACLE, or an explicit DEPLOY_* oracle flag, not both");
            }
            c.oracle = IOracleAdapter(oracleAddr);
            return;
        }

        if (deployMock) {
            uint256 priceX18 = _envUint("INITIAL_PRICE_X18", 1e18);
            if (priceX18 == 0) revert BadConfig("INITIAL_PRICE_X18 must be > 0");
            vm.broadcast(c.deployer);
            c.oracle = IOracleAdapter(address(new MockOracleAdapter(priceX18)));
            c.oracleIsMock = true;
            console2.log("WARNING: deployed MockOracleAdapter:", address(c.oracle));
            return;
        }

        if (!deployChainlink) {
            revert BadConfig("Set ORACLE, DEPLOY_MOCK_ORACLE=true, or DEPLOY_CHAINLINK_ORACLE=true");
        }

        address feed0 = vm.envOr("CHAINLINK_FEED0", address(0));
        address feed1 = vm.envOr("CHAINLINK_FEED1", address(0));
        if (feed0 == address(0) || feed1 == address(0)) {
            revert BadConfig("CHAINLINK_FEED0 and CHAINLINK_FEED1 are required");
        }
        _requireCode(feed0, "CHAINLINK_FEED0");
        _requireCode(feed1, "CHAINLINK_FEED1");

        c.chainlinkFeed0 = feed0;
        c.chainlinkFeed1 = feed1;
        c.chainlinkInverted = vm.envOr("CHAINLINK_INVERTED", false);
        vm.broadcast(c.deployer);
        c.oracle = IOracleAdapter(
            address(
                new ChainlinkOracleAdapter(
                    AggregatorV3Interface(feed0), AggregatorV3Interface(feed1), c.chainlinkInverted
                )
            )
        );
        c.oracleIsChainlink = true;
        console2.log("Deployed ChainlinkOracleAdapter:", address(c.oracle));
        console2.log("Chainlink feeds:", feed0, feed1);
        console2.log("Chainlink feeds inverted:", c.chainlinkInverted);
    }

    function _loadPoolParams(Config memory c) internal view {
        uint256 feeRaw = _envUint("POOL_FEE", 3_000);
        if (feeRaw > type(uint24).max || uint24(feeRaw) == LPFeeLibrary.DYNAMIC_FEE_FLAG) {
            revert BadConfig("POOL_FEE must be a static uint24 fee");
        }
        c.fee = uint24(feeRaw);

        int256 spacingRaw = vm.envOr("TICK_SPACING", int256(60));
        if (spacingRaw <= 0 || spacingRaw > type(int24).max) revert BadConfig("TICK_SPACING out of range");
        c.tickSpacing = int24(spacingRaw);

        c.initialPriceX18 = _envUint("INITIAL_PRICE_X18", 0);
        if (c.initialPriceX18 == 0) c.initialPriceX18 = _oraclePriceX18(c);

        uint160 sqrtOverride = uint160(_bounded(_envUint("SQRT_PRICE_X96", 0), type(uint160).max, "SQRT_PRICE_X96"));
        c.sqrtPriceX96 = sqrtOverride == 0 ? _sqrtPriceFromPrice1e18(c.initialPriceX18, c.dec0, c.dec1) : sqrtOverride;
        if (c.sqrtPriceX96 == 0) revert BadConfig("sqrt price is zero");
    }

    function _loadHealthParams(Config memory c) internal view {
        c.health = StrategyTypes.HealthParams({
            maxOracleAge: uint32(
                _bounded(_envUint("HEALTH_MAX_ORACLE_AGE", 3_600), type(uint32).max, "HEALTH_MAX_ORACLE_AGE")
            ),
            maxDeviationBps: uint16(
                _bounded(_envUint("HEALTH_MAX_DEVIATION_BPS", 50), type(uint16).max, "HEALTH_MAX_DEVIATION_BPS")
            ),
            maxJumpTicks: uint24(
                _bounded(_envUint("HEALTH_MAX_JUMP_TICKS", 60), type(uint24).max, "HEALTH_MAX_JUMP_TICKS")
            ),
            noRebalanceBlocks: uint32(
                _bounded(_envUint("HEALTH_NO_REBALANCE_BLOCKS", 100), type(uint32).max, "HEALTH_NO_REBALANCE_BLOCKS")
            ),
            healthyBlocksToStepUp: uint16(
                _bounded(
                    _envUint("HEALTH_HEALTHY_BLOCKS_TO_STEP_UP", 3),
                    type(uint16).max,
                    "HEALTH_HEALTHY_BLOCKS_TO_STEP_UP"
                )
            ),
            stepUpCooldown: uint32(
                _bounded(_envUint("HEALTH_STEP_UP_COOLDOWN", 600), type(uint32).max, "HEALTH_STEP_UP_COOLDOWN")
            ),
            edgeMarginBps: uint16(
                _bounded(_envUint("HEALTH_EDGE_MARGIN_BPS", 1_000), type(uint16).max, "HEALTH_EDGE_MARGIN_BPS")
            ),
            maxDrawdownBps: uint16(
                _bounded(_envUint("HEALTH_MAX_DRAWDOWN_BPS", 500), type(uint16).max, "HEALTH_MAX_DRAWDOWN_BPS")
            )
        });
    }

    function _loadVaultParams(Config memory c) internal view {
        c.maxOracleAge = uint48(
            _bounded(_envUint("VAULT_MAX_ORACLE_AGE", c.health.maxOracleAge), type(uint48).max, "VAULT_MAX_ORACLE_AGE")
        );
        c.name = vm.envOr("VAULT_NAME", string("Keel Vault"));
        c.symbol = vm.envOr("VAULT_SYMBOL", string("KEEL"));

        uint24 rangeWidth =
            uint24(_bounded(_envUint("RANGE_WIDTH_TICKS", 2_400), type(uint24).max, "RANGE_WIDTH_TICKS"));
        uint24 step = uint24(c.tickSpacing) * 2;
        if (rangeWidth == 0 || rangeWidth % step != 0) {
            revert BadConfig("RANGE_WIDTH_TICKS must be a nonzero multiple of 2 * TICK_SPACING");
        }

        c.vault = Vault.VaultConfig({
            poolManager: c.poolManager,
            poolKey: PoolKey({
                currency0: Currency.wrap(address(0)),
                currency1: Currency.wrap(address(0)),
                fee: 0,
                tickSpacing: 0,
                hooks: IHooks(address(0))
            }),
            curator: c.curator,
            timelock: uint32(_bounded(_envUint("VAULT_TIMELOCK", 2 days), type(uint32).max, "VAULT_TIMELOCK")),
            rangeWidthTicks: rangeWidth,
            ruleBasedDepositsEnabled: vm.envOr("RULE_BASED_DEPOSITS_ENABLED", true),
            rebalance: StrategyTypes.RebalanceConfig({
                minIntervalBlocks: uint32(
                    _bounded(
                        _envUint("REBALANCE_MIN_INTERVAL_BLOCKS", 10), type(uint32).max, "REBALANCE_MIN_INTERVAL_BLOCKS"
                    )
                ),
                maxMoveTicks: uint24(
                    _bounded(_envUint("REBALANCE_MAX_MOVE_TICKS", 1_500), type(uint24).max, "REBALANCE_MAX_MOVE_TICKS")
                ),
                creditBps: uint16(
                    _bounded(_envUint("REBALANCE_CREDIT_BPS", 500), type(uint16).max, "REBALANCE_CREDIT_BPS")
                ),
                creditCap0: uint128(
                    _bounded(
                        _envUint("REBALANCE_CREDIT_CAP0", type(uint128).max), type(uint128).max, "REBALANCE_CREDIT_CAP0"
                    )
                ),
                creditCap1: uint128(
                    _bounded(
                        _envUint("REBALANCE_CREDIT_CAP1", type(uint128).max), type(uint128).max, "REBALANCE_CREDIT_CAP1"
                    )
                )
            }),
            epochInterval: uint32(_bounded(_envUint("EPOCH_INTERVAL", 1 days), type(uint32).max, "EPOCH_INTERVAL")),
            dec0: c.dec0,
            dec1: c.dec1
        });
    }

    /// @dev Reads the configured adapter so the pool can be seeded from the same price source that
    ///      GuardHook will enforce. An explicit INITIAL_PRICE_X18 still takes precedence.
    function _oraclePriceX18(Config memory c) internal view returns (uint256) {
        (bool ok, bytes memory ret) = address(c.oracle).staticcall(abi.encodeCall(IOracleAdapter.getPrice, ()));
        if (!ok || ret.length != 96) revert BadConfig("Oracle getPrice() call failed");
        StrategyTypes.OraclePrice memory p = abi.decode(ret, (StrategyTypes.OraclePrice));
        if (!p.valid || p.priceX18 == 0) {
            revert BadConfig("Oracle price is invalid; check feeds or set INITIAL_PRICE_X18");
        }
        return p.priceX18;
    }

    function _sqrtPriceFromPrice1e18(uint256 priceX18, uint8 dec0, uint8 dec1)
        internal
        pure
        returns (uint160 sqrtPriceX96)
    {
        if (priceX18 == 0) revert BadConfig("price must be > 0");
        uint256 ratioX192 = FullMath.mulDiv(priceX18, uint256(1) << 192, 1e18);
        if (dec1 >= dec0) {
            ratioX192 *= 10 ** uint256(dec1 - dec0);
        } else {
            ratioX192 /= 10 ** uint256(dec0 - dec1);
        }
        uint256 sqrt = Math.sqrt(ratioX192);
        if (sqrt == 0 || sqrt > type(uint160).max) revert BadConfig("INITIAL_PRICE_X18 out of range");
        sqrtPriceX96 = uint160(sqrt);
    }

    /// @dev The public getter for a struct returns its members individually; rebuild the PoolKey.
    function _readVaultKey(Vault vault) internal view returns (PoolKey memory key) {
        (Currency currency0, Currency currency1, uint24 fee, int24 tickSpacing, IHooks hooks) = vault.key();
        key = PoolKey({currency0: currency0, currency1: currency1, fee: fee, tickSpacing: tickSpacing, hooks: hooks});
    }

    function _requireCode(address addr, string memory label) internal view {
        if (addr.code.length == 0) revert MissingCode(addr, label);
    }

    function _checkDecimals(uint8 dec0, uint8 dec1) internal pure {
        if (dec0 > 36 || dec1 > 36) revert BadConfig("decimals must be <= 36");
    }

    function _envUint(string memory key, uint256 defaultValue) internal view returns (uint256) {
        return vm.envOr(key, defaultValue);
    }

    function _envUintRequired(string memory key) internal view returns (uint256 value) {
        value = vm.envOr(key, type(uint256).max);
        if (value == type(uint256).max) revert BadConfig(string.concat(key, " is required"));
    }

    function _bounded(uint256 value, uint256 max, string memory label) internal pure returns (uint256) {
        if (value > max) revert BadConfig(string.concat(label, " out of range"));
        return value;
    }
}
