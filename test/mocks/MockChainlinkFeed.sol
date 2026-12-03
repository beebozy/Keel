// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import {AggregatorV3Interface} from "../../src/oracle/OracleAdapter.sol";

/// @notice Minimal controllable Chainlink feed for adapter tests.
contract MockChainlinkFeed is AggregatorV3Interface {
    uint8 public feedDecimals;
    int256 public feedAnswer;
    uint256 public feedUpdatedAt;
    uint80 public feedRoundId = 1;
    uint80 public feedAnsweredInRound = 1;
    bool public feedRevert;

    constructor(uint8 decimals_, int256 answer_, uint256 updatedAt_) {
        feedDecimals = decimals_;
        feedAnswer = answer_;
        feedUpdatedAt = updatedAt_;
    }

    function decimals() external view override returns (uint8) {
        return feedDecimals;
    }

    function latestRoundData()
        external
        view
        override
        returns (uint80 roundId, int256 answer, uint256 startedAt, uint256 updatedAt, uint80 answeredInRound)
    {
        if (feedRevert) revert("feed down");
        return (feedRoundId, feedAnswer, feedUpdatedAt, feedUpdatedAt, feedAnsweredInRound);
    }

    function setDecimals(uint8 value) external {
        feedDecimals = value;
    }

    function setAnswer(int256 value) external {
        feedAnswer = value;
    }

    function setUpdatedAt(uint256 value) external {
        feedUpdatedAt = value;
    }

    function setRound(uint80 roundId_, uint80 answeredInRound_) external {
        feedRoundId = roundId_;
        feedAnsweredInRound = answeredInRound_;
    }

    function setRevert(bool value) external {
        feedRevert = value;
    }
}
