// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import {console2} from "forge-std/console2.sol";

import {Currency} from "@uniswap/v4-core/src/types/Currency.sol";
import {PoolKey} from "@uniswap/v4-core/src/types/PoolKey.sol";
import {PoolId, PoolIdLibrary} from "@uniswap/v4-core/src/types/PoolId.sol";

import {GuardHook} from "../src/hooks/GuardHook.sol";
import {Vault} from "../src/core/Vault.sol";
import {MockOracleAdapter} from "../test/mocks/MockOracleAdapter.sol";

import {KeelConfig} from "./KeelConfig.s.sol";

/// @title ConfigurePool
/// @notice Verifies an existing Keel deployment, performs the one-time vault link if needed, and can
///         push a price to a mock oracle for testnet/local demos.
/// @dev Run with `forge script script/ConfigurePool.s.sol:ConfigurePool --rpc-url ... --private-key ... --broadcast -vvvv`.
///      Set HOOK and (if the hook is not linked yet) VAULT. No contracts are deployed here.
contract ConfigurePool is KeelConfig {
    using PoolIdLibrary for PoolKey;

    function run() public {
        _checkChain();

        address hookAddr = vm.envAddress("HOOK");
        _requireCode(hookAddr, "HOOK");
        GuardHook hook = GuardHook(hookAddr);

        uint160 actualFlags = uint160(hookAddr) & HOOK_FLAGS_MASK;
        if (actualFlags != HOOK_FLAGS) revert FlagsMismatch(hookAddr, actualFlags, HOOK_FLAGS);

        address vaultAddr = vm.envOr("VAULT", hook.vault());
        if (vaultAddr == address(0)) revert BadConfig("Set VAULT; hook is not linked yet");
        _requireCode(vaultAddr, "VAULT");
        Vault vault = Vault(vaultAddr);

        PoolKey memory key = _readVaultKey(vault);
        if (address(key.hooks) != hookAddr) revert BadConfig("Vault PoolKey points at a different hook");
        bytes32 poolId = PoolId.unwrap(key.toId());
        if (poolId != vault.poolId()) revert BadConfig("Vault PoolKey does not match its poolId");
        if (PoolId.unwrap(hook.poolId()) == bytes32(0)) revert BadConfig("Pool is not initialized");
        if (PoolId.unwrap(hook.poolId()) != poolId) revert BadConfig("Hook and vault disagree on poolId");
        if (address(vault.poolManager()) != address(hook.poolManager())) revert BadConfig("PoolManager mismatch");
        if (Currency.unwrap(key.currency0) != vault.token0() || Currency.unwrap(key.currency1) != vault.token1()) {
            revert BadConfig("Token ordering does not match the PoolKey");
        }
        if (vault.oracle() != address(hook.oracle())) revert BadConfig("Oracle mismatch");
        if (vault.guardHook() != hookAddr || vault.dec0() != hook.dec0() || vault.dec1() != hook.dec1()) {
            revert BadConfig("Vault/hook immutable configuration mismatch");
        }

        address linked = hook.vault();
        if (linked == address(0)) {
            vm.broadcast(hook.deployer());
            hook.setVault(vaultAddr);
            console2.log("Linked hook to vault:", vaultAddr);
        } else if (linked != vaultAddr) {
            revert BadConfig("GuardHook is already linked to a different vault");
        } else {
            console2.log("Vault already linked:", vaultAddr);
        }

        if (vm.envOr("SET_MOCK_ORACLE_PRICE", false)) {
            uint256 priceX18 = vm.envUint("ORACLE_PRICE_X18");
            MockOracleAdapter mock = MockOracleAdapter(vault.oracle());
            vm.broadcast(mock.owner());
            mock.setPrice(priceX18);
            console2.log("Set mock oracle priceX18:", priceX18);
        }

        if (vm.envOr("RUN_EVALUATE", false)) {
            vm.broadcast();
            hook.evaluate();
            console2.log("Called GuardHook.evaluate()");
        }

        console2.log("--- Configuration verified ---");
        console2.log("GuardHook:", hookAddr);
        console2.log("Vault:", vaultAddr);
        console2.log("PoolId:");
        console2.logBytes32(poolId);
        console2.log("Mode:", uint256(uint8(hook.mode())));
        console2.log("Hook vault:", hook.vault());
        console2.log("Curator:", vault.curator());
        console2.log("Timelock:", uint256(vault.timelock()));
    }

    /// @dev Hooks.ALL_HOOK_MASK is internal to the library, so restate the 14-bit mask here.
    uint160 private constant HOOK_FLAGS_MASK = uint160((1 << 14) - 1);
}
