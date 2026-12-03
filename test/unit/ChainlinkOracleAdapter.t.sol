// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import {Test} from "forge-std/Test.sol";

import {ChainlinkOracleAdapter, AggregatorV3Interface} from "../../src/oracle/OracleAdapter.sol";
import {MockChainlinkFeed} from "../mocks/MockChainlinkFeed.sol";

contract ChainlinkOracleAdapterTest is Test {
    MockChainlinkFeed feed0;
    MockChainlinkFeed feed1;

    function setUp() public {
        vm.warp(1_800_000_000);
        feed0 = new MockChainlinkFeed(8, 2000e8, block.timestamp); // ETH / USD
        feed1 = new MockChainlinkFeed(8, 1e8, block.timestamp); // USDC / USD
    }

    function test_twoUsdFeeds() public {
        ChainlinkOracleAdapter adapter = new ChainlinkOracleAdapter(feed0, feed1, false);
        assertEq(adapter.getPrice().priceX18, 2000e18);
        assertTrue(adapter.getPrice().valid);
        assertEq(adapter.getPrice().updatedAt, block.timestamp);
    }

    function test_differentFeedDecimals() public {
        feed1.setDecimals(6);
        feed1.setAnswer(1e6);
        ChainlinkOracleAdapter adapter = new ChainlinkOracleAdapter(feed0, feed1, false);
        assertEq(adapter.getPrice().priceX18, 2000e18);
    }

    function test_invertedFeeds() public {
        ChainlinkOracleAdapter adapter = new ChainlinkOracleAdapter(feed1, feed0, true);
        assertEq(adapter.getPrice().priceX18, 2000e18);
    }

    function test_zeroAnswerIsInvalid() public {
        feed1.setAnswer(0);
        ChainlinkOracleAdapter adapter = new ChainlinkOracleAdapter(feed0, feed1, false);
        assertFalse(adapter.getPrice().valid);
        assertEq(adapter.getPrice().priceX18, 0);
    }

    function test_incompleteRoundIsInvalid() public {
        feed0.setRound(2, 1);
        ChainlinkOracleAdapter adapter = new ChainlinkOracleAdapter(feed0, feed1, false);
        assertFalse(adapter.getPrice().valid);
    }

    function test_revertingFeedIsInvalid() public {
        feed0.setRevert(true);
        ChainlinkOracleAdapter adapter = new ChainlinkOracleAdapter(feed0, feed1, false);
        assertFalse(adapter.getPrice().valid);
        assertEq(adapter.getPrice().priceX18, 0);
        assertEq(adapter.getPrice().updatedAt, 0);
    }

    function test_constructor_rejectsZeroFeed() public {
        vm.expectRevert(abi.encodeWithSelector(ChainlinkOracleAdapter.InvalidFeed.selector, address(0)));
        new ChainlinkOracleAdapter(AggregatorV3Interface(address(0)), feed1, false);
    }

    function test_constructor_rejectsUnsupportedDecimals() public {
        feed0.setDecimals(37);
        vm.expectRevert(abi.encodeWithSelector(ChainlinkOracleAdapter.UnsupportedDecimals.selector, uint8(37)));
        new ChainlinkOracleAdapter(feed0, feed1, false);
    }
}
