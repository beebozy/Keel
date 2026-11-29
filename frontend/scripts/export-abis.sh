#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
cd "$ROOT"

forge build >/dev/null

forge inspect src/core/Vault.sol:Vault abi --json > frontend/src/abis/Vault.json
forge inspect src/hooks/GuardHook.sol:GuardHook abi --json > frontend/src/abis/GuardHook.json
forge inspect src/oracle/OracleAdapter.sol:ChainlinkOracleAdapter abi --json > frontend/src/abis/ChainlinkOracleAdapter.json
forge inspect src/interfaces/IOracleAdapter.sol:IOracleAdapter abi --json > frontend/src/abis/IOracleAdapter.json
forge inspect src/interfaces/IGuardHook.sol:IGuardHook abi --json > frontend/src/abis/IGuardHook.json

cd frontend
node scripts/abi-to-ts.mjs
