// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import {Vault} from "../../src/core/Vault.sol";
import {StrategyTypes} from "../../src/types/StrategyTypes.sol";
import {Reasons} from "../../src/libraries/Reasons.sol";
import {RiskPolicy} from "../../src/libraries/RiskPolicy.sol";
import {VaultAccounting} from "../../src/libraries/VaultAccounting.sol";
import {VaultFixture} from "../utils/VaultFixture.sol";

/// @dev Full-lifecycle integration: a real Vault, GuardHook and PoolManager wired together, driven only
///      through the public contract entry points. Complements the focused suites in test/unit.
abstract contract VaultHookLifecycleBase is VaultFixture {
    function _decimals() internal pure override returns (uint8, uint8) {
        return (6, 18); // WBTC/WETH-style pair
    }
}

contract VaultHookLifecycleTest is VaultHookLifecycleBase {
    function _params() internal pure override returns (StrategyTypes.HealthParams memory p) {
        p = super._params();
        p.maxJumpTicks = type(uint24).max; // isolate the vault lifecycle from risk step-downs
    }

    function test_lifecycle_depositRebalanceEpochWithdraw() public {
        uint256 shares = _deposit(10);
        int24 oldLower = vault.tickLower();
        int24 oldUpper = vault.tickUpper();

        assertEq(uint8(hook.mode()), uint8(ADAPTIVE));
        assertEq(_poolLiquidity(), vault.liquidity());

        // The market leaves the range. The hook flags the edge; the vault moves the position.
        _moveTo(_tick() - 1300);
        _syncOracle();
        vm.roll(block.number + 11);
        assertTrue(hook.needsRebalance());

        vm.prank(BOB);
        assertTrue(vault.rebalance());

        assertEq(vault.rebalanceCount(), 1);
        assertEq(vault.lastRebalanceBlock(), block.number);
        assertTrue(vault.tickLower() != oldLower || vault.tickUpper() != oldUpper);
        assertEq(hook.rangeLower(), vault.tickLower());
        assertEq(hook.rangeUpper(), vault.tickUpper());
        assertFalse(hook.needsRebalance());
        assertEq(_poolLiquidity(), vault.liquidity());
        assertEq(t0.balanceOf(address(vault)), vault.idle0());
        assertEq(t1.balanceOf(address(vault)), vault.idle1());

        // A permissionless epoch snapshot records the post-rebalance NAV.
        vm.warp(block.timestamp + vault.epochInterval());
        _syncOracle();
        vault.closeEpoch();

        Vault.EpochRecord memory record = vault.getEpoch(0);
        assertEq(record.epoch, 0);
        assertTrue(record.oracleValued);
        assertGt(record.sharePrice1e18, 0);
        assertGt(record.value1e18, 0);
        assertEq(uint8(record.mode), uint8(ADAPTIVE));

        // The remaining holder can always exit, and the pool still matches the vault's books.
        (uint256 out0, uint256 out1) = vault.withdraw(shares, address(this));
        assertGt(out0, 0);
        assertGt(out1, 0);
        assertEq(vault.balanceOf(address(this)), 0);
        assertEq(vault.totalSupply(), VaultAccounting.MINIMUM_SHARES);
        assertEq(_poolLiquidity(), vault.liquidity());
        assertEq(t0.balanceOf(address(vault)), vault.idle0());
        assertEq(t1.balanceOf(address(vault)), vault.idle1());
    }
}

contract VaultHookRiskTransitionTest is VaultHookLifecycleBase {
    function _rebalanceConfig() internal pure override returns (StrategyTypes.RebalanceConfig memory c) {
        c = super._rebalanceConfig();
        c.maxMoveTicks = 5000; // allow a rebalance after a range exit in RULE_BASED
    }

    function test_riskTransition_rebalanceThenTightenAndUnwind() public {
        uint256 shares = _deposit(10);

        // The configured maxJumpTicks is a live risk input: a larger move steps ADAPTIVE down.
        _moveTo(_tick() - 1300);
        assertEq(uint8(hook.mode()), uint8(RULE_BASED));
        assertEq(hook.lastReason(), Reasons.POOL_JUMP);
        assertTrue(hook.needsRebalance());
        assertEq(vault.rebalanceCount(), 0);

        _syncOracle();
        vm.roll(block.number + 11);
        vm.prank(BOB);
        assertTrue(vault.rebalance());
        assertEq(vault.rebalanceCount(), 1);
        assertEq(hook.rangeLower(), vault.tickLower());
        assertEq(hook.rangeUpper(), vault.tickUpper());

        // RULE_BASED keeps deposits open when the vault was configured for it.
        vm.prank(BOB);
        assertGt(vault.deposit(unit0, unit1, BOB), 0);

        // The curator can only tighten. STATIC blocks growth but never withdrawals.
        vm.prank(CURATOR);
        vault.curatorStepDown(STATIC);
        assertEq(uint8(hook.mode()), uint8(STATIC));

        vm.expectRevert(
            abi.encodeWithSelector(RiskPolicy.OperationNotAllowed.selector, STATIC, StrategyTypes.Operation.DEPOSIT)
        );
        vault.deposit(unit0, unit1, address(this));

        vm.expectRevert(
            abi.encodeWithSelector(RiskPolicy.OperationNotAllowed.selector, STATIC, StrategyTypes.Operation.REBALANCE)
        );
        vault.rebalance();

        (uint256 w0, uint256 w1) = vault.withdraw(shares / 2, address(this));
        assertGt(w0 + w1, 0);

        // EXIT lets anyone unwind; the last holder still withdraws the remainder.
        vm.prank(CURATOR);
        vault.curatorStepDown(EXIT);
        vm.prank(BOB);
        vault.unwind();
        assertEq(vault.liquidity(), 0);
        assertEq(_poolLiquidity(), 0);

        (uint256 r0, uint256 r1) = vault.withdraw(vault.balanceOf(address(this)), address(this));
        assertGt(r0 + r1, 0);
        assertEq(_poolLiquidity(), vault.liquidity());
    }
}
