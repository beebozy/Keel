// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import {console2} from "forge-std/console2.sol";

import {HookMiner} from "v4-hooks-public/src/utils/HookMiner.sol";
import {IHooks} from "@uniswap/v4-core/src/interfaces/IHooks.sol";
import {Hooks} from "@uniswap/v4-core/src/libraries/Hooks.sol";
import {StateLibrary} from "@uniswap/v4-core/src/libraries/StateLibrary.sol";
import {Currency} from "@uniswap/v4-core/src/types/Currency.sol";
import {PoolKey} from "@uniswap/v4-core/src/types/PoolKey.sol";
import {PoolId, PoolIdLibrary} from "@uniswap/v4-core/src/types/PoolId.sol";

import {GuardHook} from "../src/hooks/GuardHook.sol";
import {Vault} from "../src/core/Vault.sol";

import {KeelConfig} from "./KeelConfig.s.sol";

/// @title Deploy
/// @notice Deploys the Keel GuardHook, initializes the v4 pool, deploys the Vault and links them.
/// @dev Run with `forge script script/Deploy.s.sol:Deploy --rpc-url ... --private-key ... --broadcast -vvvv`.
///      The script is safe to re-run: an existing hook/vault is reused when env addresses are supplied and
///      matches the configuration, pool initialization and vault linkage are skipped when already done.
contract Deploy is KeelConfig {
    using PoolIdLibrary for PoolKey;

    function run() public returns (address hookAddr, address vaultAddr) {
        Config memory c = load();

        hookAddr = _deployHook(c);
        PoolKey memory key = PoolKey({
            currency0: Currency.wrap(c.token0),
            currency1: Currency.wrap(c.token1),
            fee: c.fee,
            tickSpacing: c.tickSpacing,
            hooks: IHooks(hookAddr)
        });
        bytes32 poolId = PoolId.unwrap(key.toId());

        _initializePool(c, key, poolId);

        c.vault.poolKey = key;
        vaultAddr = _deployVault(c, poolId, hookAddr);
        _linkVault(c, hookAddr, vaultAddr, poolId);

        console2.log("--- Deployment complete ---");
        console2.log("GuardHook:", hookAddr);
        console2.log("Vault:", vaultAddr);
        console2.log("PoolId:");
        console2.logBytes32(poolId);
        _writeDeploymentFile(c, hookAddr, vaultAddr, poolId);
        console2.log("Next: run script/ConfigurePool.s.sol:ConfigurePool and a small smoke test");
    }

    function _deployHook(Config memory c) internal returns (address hookAddr) {
        bytes memory args = abi.encode(c.poolManager, c.oracle, c.deployer, c.health, c.dec0, c.dec1);

        bytes memory initCode = abi.encodePacked(type(GuardHook).creationCode, args);
        console2.log("GuardHook init code hash:");
        console2.logBytes32(keccak256(initCode));

        bytes32 salt;
        if (c.hookSalt == bytes32(0)) {
            (hookAddr, salt) = HookMiner.find(CREATE2_DEPLOYER, HOOK_FLAGS, type(GuardHook).creationCode, args);
            console2.log("Mined salt (record this in HOOK_SALT):");
            console2.logBytes32(salt);
        } else {
            salt = c.hookSalt;
            hookAddr = HookMiner.computeAddress(CREATE2_DEPLOYER, uint256(salt), initCode);
        }
        c.hookSalt = salt;
        _checkFlags(hookAddr);

        if (hookAddr.code.length == 0) {
            _requireCode(CREATE2_DEPLOYER, "CREATE2_DEPLOYER");
            vm.broadcast(c.deployer);
            GuardHook deployed =
                new GuardHook{salt: salt}(c.poolManager, c.oracle, c.deployer, c.health, c.dec0, c.dec1);
            if (address(deployed) != hookAddr) revert AddressMismatch(address(deployed), hookAddr);
            console2.log("Deployed GuardHook at mined address:", hookAddr);
        } else {
            GuardHook existing = GuardHook(hookAddr);
            if (
                address(existing.poolManager()) != address(c.poolManager)
                    || address(existing.oracle()) != address(c.oracle) || existing.deployer() != c.deployer
                    || existing.dec0() != c.dec0 || existing.dec1() != c.dec1
            ) {
                revert BadConfig("Existing GuardHook config does not match env; use a new salt");
            }
            console2.log("Reusing existing GuardHook:", hookAddr);
        }
    }

    function _initializePool(Config memory c, PoolKey memory key, bytes32 poolId) internal {
        (uint160 existingSqrtPrice,,,) = StateLibrary.getSlot0(c.poolManager, PoolId.wrap(poolId));
        if (existingSqrtPrice == 0) {
            vm.broadcast(c.deployer);
            c.poolManager.initialize(key, c.sqrtPriceX96);
            console2.log("Initialized v4 pool:");
            console2.logBytes32(poolId);
        } else {
            console2.log("Pool already initialized at sqrtPriceX96:", existingSqrtPrice);
            if (existingSqrtPrice != c.sqrtPriceX96) {
                console2.log("WARNING: pool price differs from SQRT_PRICE_X96/INITIAL_PRICE_X18 env");
            }
        }
    }

    function _deployVault(Config memory c, bytes32 poolId, address hookAddr) internal returns (address vaultAddr) {
        vaultAddr = vm.envOr("VAULT", address(0));
        if (vaultAddr != address(0)) {
            _checkVault(c, Vault(vaultAddr), poolId, hookAddr);
            console2.log("Reusing existing Vault:", vaultAddr);
            return vaultAddr;
        }

        vm.broadcast(c.deployer);
        Vault vault = new Vault(
            c.token0, c.token1, address(c.oracle), c.maxOracleAge, c.name, c.symbol, poolId, hookAddr, c.vault
        );
        vaultAddr = address(vault);
        console2.log("Deployed Vault:", vaultAddr);
    }

    function _linkVault(Config memory c, address hookAddr, address vaultAddr, bytes32 poolId) internal {
        GuardHook hook = GuardHook(hookAddr);
        address linked = hook.vault();
        if (linked == address(0)) {
            vm.broadcast(c.deployer);
            hook.setVault(vaultAddr);
            console2.log("Linked hook to vault via setVault()");
        } else if (linked != vaultAddr) {
            revert BadConfig("GuardHook is already linked to a different vault");
        }

        if (hook.vault() != vaultAddr || Vault(vaultAddr).hook() != hookAddr) {
            revert BadConfig("hook/vault link verification failed");
        }
        if (PoolId.unwrap(_readVaultKey(Vault(vaultAddr)).toId()) != PoolId.unwrap(hook.poolId())) {
            revert BadConfig("pool id verification failed");
        }
        console2.log("Mode:", uint256(uint8(hook.mode())));
        console2.log("PoolId:");
        console2.logBytes32(poolId);
    }

    function _checkVault(Config memory c, Vault vault, bytes32 poolId, address hookAddr) internal view {
        _requireCode(address(vault), "VAULT");
        if (
            vault.token0() != c.token0 || vault.token1() != c.token1 || vault.oracle() != address(c.oracle)
                || vault.maxOracleAge() != c.maxOracleAge || vault.guardHook() != hookAddr || vault.poolId() != poolId
                || vault.curator() != c.curator || vault.dec0() != c.dec0 || vault.dec1() != c.dec1
                || PoolId.unwrap(_readVaultKey(vault).toId()) != poolId
        ) {
            revert BadConfig("Existing Vault config does not match env; deploy a new Vault");
        }
    }

    function _checkFlags(address hookAddr) internal pure {
        uint160 actual = uint160(hookAddr) & Hooks.ALL_HOOK_MASK;
        if (actual != HOOK_FLAGS) revert FlagsMismatch(hookAddr, actual, HOOK_FLAGS);
    }

    /// @dev Writes the deployed addresses to a text file. The directory is created if it is missing.
    ///      Default: deployments/deployment-<chain>.txt; override with DEPLOYMENT_FILE.
    function _writeDeploymentFile(Config memory c, address hookAddr, address vaultAddr, bytes32 poolId) internal {
        string memory chainLabel = vm.envOr("CHAIN_NAME", _chainLabel(c.chainId));
        string memory path = vm.envOr("DEPLOYMENT_FILE", string(""));
        if (bytes(path).length == 0) {
            path = string.concat("deployments/deployment-", chainLabel, ".txt");
        }
        _ensureParentDir(path);

        vm.writeFile(path, "Keel deployment\n================\n");
        vm.writeLine(path, string.concat("Chain: ", chainLabel, " (", vm.toString(c.chainId), ")"));
        vm.writeLine(path, string.concat("Block: ", vm.toString(block.number)));
        vm.writeLine(path, string.concat("Timestamp: ", vm.toString(block.timestamp)));
        vm.writeLine(path, string.concat("Deployer: ", vm.toString(c.deployer)));
        vm.writeLine(path, string.concat("Curator: ", vm.toString(c.curator)));
        vm.writeLine(path, string.concat("PoolManager: ", vm.toString(address(c.poolManager))));
        vm.writeLine(path, string.concat("Token0: ", vm.toString(c.token0)));
        vm.writeLine(path, string.concat("Token1: ", vm.toString(c.token1)));
        vm.writeLine(path, string.concat("Oracle: ", vm.toString(address(c.oracle))));
        vm.writeLine(path, string.concat("OracleIsMock: ", vm.toString(c.oracleIsMock)));
        vm.writeLine(path, string.concat("OracleIsChainlink: ", vm.toString(c.oracleIsChainlink)));
        vm.writeLine(path, string.concat("ChainlinkFeed0: ", vm.toString(c.chainlinkFeed0)));
        vm.writeLine(path, string.concat("ChainlinkFeed1: ", vm.toString(c.chainlinkFeed1)));
        vm.writeLine(path, string.concat("ChainlinkInverted: ", vm.toString(c.chainlinkInverted)));
        vm.writeLine(path, string.concat("InitialPriceX18: ", vm.toString(c.initialPriceX18)));
        vm.writeLine(path, string.concat("GuardHook: ", vm.toString(hookAddr)));
        vm.writeLine(path, string.concat("HookSalt: ", vm.toString(c.hookSalt)));
        vm.writeLine(path, "HookFlags: 0x1840");
        vm.writeLine(path, string.concat("PoolId: ", vm.toString(poolId)));
        vm.writeLine(path, string.concat("Vault: ", vm.toString(vaultAddr)));
        vm.writeLine(path, string.concat("PoolFee: ", vm.toString(uint256(c.fee))));
        vm.writeLine(path, string.concat("TickSpacing: ", vm.toString(int256(c.tickSpacing))));
        vm.writeLine(path, string.concat("SqrtPriceX96: ", vm.toString(uint256(c.sqrtPriceX96))));
        console2.log("Wrote deployment file:", path);
    }

    function _chainLabel(uint256 chainId) internal pure returns (string memory) {
        if (chainId == 1) return "ethereum";
        if (chainId == 130) return "unichain";
        if (chainId == 8453) return "base";
        if (chainId == 1301) return "unichain-sepolia";
        if (chainId == 31337) return "local";
        if (chainId == 11155111) return "sepolia";
        return string.concat("chain-", vm.toString(chainId));
    }

    function _ensureParentDir(string memory path) internal {
        string memory dir = _parentDir(path);
        if (bytes(dir).length > 0) vm.createDir(dir, true);
    }

    function _parentDir(string memory path) internal pure returns (string memory) {
        bytes memory b = bytes(path);
        for (uint256 i = b.length; i > 0; --i) {
            if (b[i - 1] == "/") return _slice(path, 0, i - 1);
        }
        return "";
    }

    function _slice(string memory s, uint256 start, uint256 end) internal pure returns (string memory out) {
        bytes memory src = bytes(s);
        bytes memory dst = new bytes(end - start);
        for (uint256 i = start; i < end; ++i) {
            dst[i - start] = src[i];
        }
        out = string(dst);
    }
}
