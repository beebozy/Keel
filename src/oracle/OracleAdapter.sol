// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import {Math} from "@openzeppelin/contracts/utils/math/Math.sol";

import {IOracleAdapter} from "../interfaces/IOracleAdapter.sol";
import {StrategyTypes} from "../types/StrategyTypes.sol";

/// @notice Minimal Chainlink AggregatorV3 surface used by the adapter.
interface AggregatorV3Interface {
    function decimals() external view returns (uint8);

    function latestRoundData()
        external
        view
        returns (uint80 roundId, int256 answer, uint256 startedAt, uint256 updatedAt, uint80 answeredInRound);
}

/// @title ChainlinkOracleAdapter
/// @notice Converts two Chainlink USD feeds into Keel's `priceX18`: token0 priced in token1, 1e18 scale.
/// @dev `feed0` prices token0 in USD and `feed1` prices token1 in USD. With `inverted = false`:
///      priceX18 = (feed0 / feed1) * 1e18, decimals-adjusted. Set `inverted = true` when the feeds are
///      supplied in the opposite order. Token decimals are intentionally not used here: Chainlink USD
///      answers are already in whole-token units, so Keel converts priceX18 to sqrtPriceX96 separately.
contract ChainlinkOracleAdapter is IOracleAdapter {
    error InvalidFeed(address feed);
    error UnsupportedDecimals(uint8 decimals);

    AggregatorV3Interface public immutable feed0;
    AggregatorV3Interface public immutable feed1;
    bool public immutable inverted;

    uint8 private immutable _feed0Decimals;
    uint8 private immutable _feed1Decimals;

    constructor(AggregatorV3Interface _feed0, AggregatorV3Interface _feed1, bool _inverted) {
        if (address(_feed0) == address(0) || address(_feed1) == address(0)) revert InvalidFeed(address(0));

        uint8 d0 = _feed0.decimals();
        uint8 d1 = _feed1.decimals();
        if (d0 > 36 || d1 > 36) revert UnsupportedDecimals(d0 > 36 ? d0 : d1);

        feed0 = _feed0;
        feed1 = _feed1;
        inverted = _inverted;
        _feed0Decimals = d0;
        _feed1Decimals = d1;
    }

    /// @inheritdoc IOracleAdapter
    function getPrice() external view returns (StrategyTypes.OraclePrice memory) {
        (int256 answer0, uint256 updated0) = _read(feed0);
        (int256 answer1, uint256 updated1) = _read(feed1);

        uint256 updatedAt = updated0 < updated1 ? updated0 : updated1;
        bool valid = answer0 > 0 && answer1 > 0 && updatedAt != 0 && updatedAt <= block.timestamp;
        if (!valid) return StrategyTypes.OraclePrice(0, updatedAt, false);

        // forge-lint: disable-next-line(unsafe-typecast)
        uint256 a0 = uint256(answer0); // positive answers were checked above
        // forge-lint: disable-next-line(unsafe-typecast)
        uint256 a1 = uint256(answer1);

        uint256 priceX18 = inverted
            ? Math.mulDiv(a1, 10 ** uint256(_feed0Decimals) * 1e18, a0 * 10 ** uint256(_feed1Decimals))
            : Math.mulDiv(a0, 10 ** uint256(_feed1Decimals) * 1e18, a1 * 10 ** uint256(_feed0Decimals));

        return StrategyTypes.OraclePrice(priceX18, updatedAt, true);
    }

    /// @dev A failed or incomplete read becomes a zero answer so callers cannot use it.
    function _read(AggregatorV3Interface feed) private view returns (int256 answer, uint256 updatedAt) {
        try feed.latestRoundData() returns (
            uint80 roundId, int256 answer_, uint256, uint256 updatedAt_, uint80 answeredInRound
        ) {
            if (answer_ <= 0 || updatedAt_ == 0 || answeredInRound < roundId) return (0, updatedAt_);
            return (answer_, updatedAt_);
        } catch {
            return (0, 0);
        }
    }
}
