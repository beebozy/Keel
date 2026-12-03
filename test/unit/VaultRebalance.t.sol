// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import {TickMath} from "@uniswap/v4-core/src/libraries/TickMath.sol";

import {Vault} from "../../src/core/Vault.sol";
import {StrategyTypes} from "../../src/types/StrategyTypes.sol";
import {Reasons} from "../../src/libraries/Reasons.sol";
import {RiskPolicy} from "../../src/libraries/RiskPolicy.sol";
import {VaultFixture} from "../utils/VaultFixture.sol";

/// @dev Integration tests for Vault.rebalance() against a real PoolManager.
///      maxJumpTicks is raised so a deliberate price move does not trigger an unrelated step-down.
abstract contract VaultRebalanceTestBase is VaultFixture {
    function _params() internal pure override returns (StrategyTypes.HealthParams memory p) {
        p = super._params();
        p.maxJumpTicks = type(uint24).max;
    }

    // ---------------------------------------------------------------- execution
    function test_rebalance_movesRangeAndSyncsHook() public {
        _deposit(10);
        int24 oldUpper = vault.tickUpper();

        _moveTo(_tick() - 3000);
        _syncOracle();
        vm.roll(block.number + 11);
        assertTrue(hook.needsRebalance());

        assertTrue(vault.rebalance());

        assertEq(vault.rebalanceCount(), 1);
        assertEq(vault.lastRebalanceBlock(), block.number);
        assertLt(int256(vault.tickUpper()), int256(oldUpper));
        assertEq(hook.rangeLower(), vault.tickLower());
        assertEq(hook.rangeUpper(), vault.tickUpper());
        assertFalse(hook.needsRebalance());
        assertEq(_poolLiquidity(), vault.liquidity());
        assertEq(t0.balanceOf(address(vault)), vault.idle0());
        assertEq(t1.balanceOf(address(vault)), vault.idle1());
    }

    function test_rebalance_paysFeeCreditToCaller() public {
        _deposit(10);
        _moveTo(_tick() - 3000);
        _syncOracle();
        vm.roll(block.number + 11);

        uint256 before0 = t0.balanceOf(BOB);
        uint256 before1 = t1.balanceOf(BOB);

        vm.prank(BOB);
        assertTrue(vault.rebalance());

        uint256 credit0 = t0.balanceOf(BOB) - before0;
        uint256 credit1 = t1.balanceOf(BOB) - before1;
        (,,, uint128 cap0, uint128 cap1) = vault.rebalanceConfig();
        assertGt(credit0 + credit1, 0);
        assertLe(credit0, uint256(cap0));
        assertLe(credit1, uint256(cap1));
    }

    function test_rebalance_paysFeeCreditInBothTokens() public {
        _deposit(10);
        int24 start = _tick();
        _moveTo(start - 50);
        _moveTo(start); // round trip: both tokens pay swap fees
        _moveTo(_tick() - 3000);
        _syncOracle();
        vm.roll(block.number + 11);

        uint256 before0 = t0.balanceOf(BOB);
        uint256 before1 = t1.balanceOf(BOB);

        vm.prank(BOB);
        assertTrue(vault.rebalance());

        assertGt(t0.balanceOf(BOB) - before0, 0);
        assertGt(t1.balanceOf(BOB) - before1, 0);
    }

    // ---------------------------------------------------------------- zero-delta boundary adds
    function test_deposit_atUpperBoundary_needsNoToken0() public {
        _deposit(10);
        int24 upper = vault.tickUpper();
        // Sit exactly on the upper edge: the position is all token1, so adding liquidity returns a
        // zero token0 delta (the `else if (a0 > 0)` branch must not run).
        _moveTo(upper);
        _syncOracle();
        assertGe(_tick(), upper);

        uint128 beforeLiquidity = _poolLiquidity();
        uint256 shares = vault.deposit(10 * unit0, 10 * unit1, address(this));
        assertGt(shares, 0);
        assertGt(_poolLiquidity(), beforeLiquidity);
    }

    function test_deposit_atLowerBoundary_needsNoToken1() public {
        _deposit(10);
        int24 lower = vault.tickLower();
        // Mirror image: at the lower edge the position is all token0, so the token1 delta is zero.
        _moveTo(lower);
        _syncOracle();
        assertLe(_tick(), lower);

        uint128 beforeLiquidity = _poolLiquidity();
        uint256 shares = vault.deposit(10 * unit0, 10 * unit1, address(this));
        assertGt(shares, 0);
        assertGt(_poolLiquidity(), beforeLiquidity);
    }

    function test_rebalance_skipsWhenAlreadyCentered() public {
        _deposit(10);
        // Just outside the range the position is entirely token0, so the best-fit range is the
        // existing one. The vault must report ALREADY_CENTERED instead of rebuilding it.
        _moveTo(vault.tickLower() - 1);
        _syncOracle();
        vm.roll(block.number + 11);

        vm.expectEmit(false, false, false, true, address(vault));
        emit Vault.RebalanceSkipped(Reasons.ALREADY_CENTERED);
        assertFalse(vault.rebalance());
        assertEq(vault.rebalanceCount(), 0);
    }

    function test_rebalance_skipsWhenCandidateRangeOutOfBounds() public {
        _deposit(10);
        _stepDown(RULE_BASED); // RULE_BASED rebalances do not require a healthy oracle
        // margin = rangeWidthTicks + 2 * tickSpacing = 2520, so nearly any tick at the top edge is rejected.
        _moveTo(TickMath.MAX_TICK - 100);
        vm.roll(block.number + 11);

        vm.expectEmit(false, false, false, true, address(vault));
        emit Vault.RebalanceSkipped(Reasons.OUT_OF_BOUNDS);
        assertFalse(vault.rebalance());
        assertEq(vault.rebalanceCount(), 0);
    }

    // ---------------------------------------------------------------- hook afterSwap in RULE_BASED
    function test_afterSwap_ruleBasedOverdueStepsToStatic() public {
        _deposit(10);
        vm.prank(address(vault));
        hook.notifyRebalanced(60, 180); // current tick 0 is below the recorded range
        _stepDown(RULE_BASED);
        vm.roll(block.number + 101); // past noRebalanceBlocks

        _moveTo(_tick() + 20); // small move, so the overdue window is the reason
        assertEq(uint8(hook.mode()), uint8(STATIC));
        assertEq(hook.lastReason(), Reasons.NO_REBALANCE);
        assertEq(hook.stepDownsTotal(), 2);
    }

    // ---------------------------------------------------------------- skips and timing
    function test_rebalance_skipsWhenNoPosition() public {
        vm.expectEmit(false, false, false, true, address(vault));
        emit Vault.RebalanceSkipped(Reasons.NO_POSITION);
        assertFalse(vault.rebalance());
        assertEq(vault.rebalanceCount(), 0);
    }

    function test_rebalance_skipsWhenStillInRange() public {
        _deposit(10);
        vm.roll(block.number + 11);

        vm.expectEmit(false, false, false, true, address(vault));
        emit Vault.RebalanceSkipped(Reasons.NOT_NEEDED);
        assertFalse(vault.rebalance());
        assertEq(vault.rebalanceCount(), 0);
    }

    function test_rebalance_rejectsCallTooSoonAfterPreviousRebalance() public {
        _deposit(10);
        _moveTo(_tick() - 3000);
        _syncOracle();
        vm.roll(block.number + 11);
        assertTrue(vault.rebalance());

        _moveTo(_tick() - 3000);
        _syncOracle();
        vm.expectRevert(Vault.TooSoon.selector);
        vault.rebalance();
    }

    // ---------------------------------------------------------------- health and modes
    function test_rebalance_skipsWhenOracleFailsAndStepDownPersists() public {
        _deposit(10);
        _moveTo(_tick() - 3000);
        oracle.setValid(false);
        vm.roll(block.number + 11);

        vm.expectEmit(false, false, false, true, address(vault));
        emit Vault.RebalanceSkipped(Reasons.ORACLE_INVALID);
        assertFalse(vault.rebalance());

        assertEq(uint8(hook.mode()), uint8(RULE_BASED));
        assertEq(hook.lastReason(), Reasons.ORACLE_INVALID);
        assertEq(vault.rebalanceCount(), 0);
    }

    function test_rebalance_revertsInStaticAndExit() public {
        _deposit(10);
        _stepDown(STATIC);
        vm.roll(block.number + 11);

        vm.expectRevert(
            abi.encodeWithSelector(RiskPolicy.OperationNotAllowed.selector, STATIC, StrategyTypes.Operation.REBALANCE)
        );
        vault.rebalance();

        _stepDown(EXIT);
        vm.expectRevert(
            abi.encodeWithSelector(RiskPolicy.OperationNotAllowed.selector, EXIT, StrategyTypes.Operation.REBALANCE)
        );
        vault.rebalance();
    }
}

/// @dev Small centre-move cap: a large RULE_BASED rebalance must be skipped, not executed.
contract VaultRebalanceMoveCapTest is VaultRebalanceTestBase {
    function _decimals() internal pure override returns (uint8, uint8) {
        return (6, 18);
    }

    function _rebalanceConfig() internal pure override returns (StrategyTypes.RebalanceConfig memory c) {
        c = super._rebalanceConfig();
        c.maxMoveTicks = 60;
    }

    function test_rebalance_skipsWhenMoveTooLargeInRuleBased() public {
        _deposit(10);
        _stepDown(RULE_BASED);
        _moveTo(_tick() - 3000);
        vm.roll(block.number + 11);

        vm.expectEmit(false, false, false, true, address(vault));
        emit Vault.RebalanceSkipped(Reasons.MOVE_TOO_LARGE);
        assertFalse(vault.rebalance());

        assertEq(uint8(hook.mode()), uint8(RULE_BASED));
        assertEq(vault.rebalanceCount(), 0);
    }
}

contract VaultRebalanceTest is VaultRebalanceTestBase {
    function _decimals() internal pure override returns (uint8, uint8) {
        return (6, 18);
    }
}

/// @dev Tiny credit caps: the computed caller credit must be clamped to the configured maximum.
contract VaultRebalanceCreditCapTest is VaultRebalanceTestBase {
    function _decimals() internal pure override returns (uint8, uint8) {
        return (6, 18);
    }

    function _rebalanceConfig() internal pure override returns (StrategyTypes.RebalanceConfig memory c) {
        c = super._rebalanceConfig();
        c.creditCap0 = 1;
        c.creditCap1 = 1;
    }

    function test_rebalance_clampsCreditToCapInBothTokens() public {
        _deposit(10);
        int24 start = _tick();
        _moveTo(start - 50);
        _moveTo(start); // round trip: both tokens pay swap fees
        _moveTo(_tick() - 3000);
        _syncOracle();
        vm.roll(block.number + 11);

        uint256 before0 = t0.balanceOf(BOB);
        uint256 before1 = t1.balanceOf(BOB);

        vm.prank(BOB);
        assertTrue(vault.rebalance());

        assertEq(t0.balanceOf(BOB) - before0, 1);
        assertEq(t1.balanceOf(BOB) - before1, 1);
    }
}

contract VaultRebalanceTest_18_6 is VaultRebalanceTestBase {
    function _decimals() internal pure override returns (uint8, uint8) {
        return (18, 6);
    }
}
