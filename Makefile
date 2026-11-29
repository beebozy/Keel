SHELL := /bin/bash

# Foundry also loads .env; including it here lets the make recipes see the RPC URLs.
# EXTRA_ENV_FILE layers non-secret per-deployment config over .env, e.g.
#   make EXTRA_ENV_FILE=deployments/sepolia-real.env deploy-sepolia-real
-include .env
EXTRA_ENV_FILE ?=
-include $(EXTRA_ENV_FILE)
export

BASE_CHAIN_ID := 8453
SEPOLIA_CHAIN_ID := 11155111
UNICHAIN_CHAIN_ID := 130

.PHONY: help build test fmt-check \
	dry-run-base dry-run-sepolia dry-run-sepolia-real dry-run-unichain \
	deploy-base deploy-sepolia deploy-sepolia-real deploy-unichain \
	configure-base configure-sepolia configure-unichain

help: ## Show available targets
	@grep -E '^[a-zA-Z_-]+:.*?## .*$$' $(MAKEFILE_LIST) | sort | awk 'BEGIN {FS = ":.*?## "}; {printf "  %-24s %s\n", $$1, $$2}'

build: ## Build contracts
	@forge build

test: ## Run tests
	@forge test

fmt-check: ## Check formatting of the deployment scripts
	@forge fmt --check script/KeelConfig.s.sol script/Deploy.s.sol script/ConfigurePool.s.sol

define require_env
@set -e; for v in $(1); do \
	if [[ -z "$${!v}" ]]; then \
		echo "ERROR: required env var $$v is not set" >&2; exit 1; \
	fi; \
done
endef

define check_deploy_config
$(call require_env,CURATOR)
@set -e; \
if [[ "$${DEPLOY_POOL_MANAGER:-false}" != "true" && -z "$${POOL_MANAGER}" ]]; then \
	echo "ERROR: set POOL_MANAGER or DEPLOY_POOL_MANAGER=true" >&2; exit 1; \
fi; \
if [[ "$${DEPLOY_MOCK_TOKENS:-false}" != "true" ]]; then \
	for v in TOKEN0 TOKEN1 DEC0 DEC1; do \
		if [[ -z "$${!v}" ]]; then echo "ERROR: required env var $$v is not set" >&2; exit 1; fi; \
	done; \
fi; \
if [[ "$${DEPLOY_MOCK_ORACLE:-false}" != "true" && "$${DEPLOY_CHAINLINK_ORACLE:-false}" != "true" && -z "$${ORACLE}" ]]; then \
	echo "ERROR: set ORACLE, DEPLOY_MOCK_ORACLE=true, or DEPLOY_CHAINLINK_ORACLE=true" >&2; exit 1; \
fi; \
if [[ "$${DEPLOY_CHAINLINK_ORACLE:-false}" == "true" ]]; then \
	for v in CHAINLINK_FEED0 CHAINLINK_FEED1; do \
		if [[ -z "$${!v}" ]]; then echo "ERROR: required env var $$v is not set" >&2; exit 1; fi; \
	done; \
fi
endef

define dry_run
$(call require_env,$(1))
$(call check_deploy_config)
@EXPECTED_CHAIN_ID=$(2) CHAIN_NAME=$(3) forge script script/Deploy.s.sol:Deploy --rpc-url "$$$(1)" -vv
endef

# Foundry's local gas estimate undercounts CREATE code-deposit cost on Sepolia;
# the large multiplier plus --slow keeps each broadcast tx sufficiently funded.
define deploy
$(call require_env,$(1) PRIVATE_KEY)
$(call check_deploy_config)
@EXPECTED_CHAIN_ID=$(2) CHAIN_NAME=$(3) forge script script/Deploy.s.sol:Deploy --rpc-url "$$$(1)" --private-key "$$PRIVATE_KEY" --broadcast --gas-estimate-multiplier 1000 --slow -vvvv
endef

define configure
$(call require_env,$(1) PRIVATE_KEY HOOK)
@EXPECTED_CHAIN_ID=$(2) CHAIN_NAME=$(3) forge script script/ConfigurePool.s.sol:ConfigurePool --rpc-url "$$$(1)" --private-key "$$PRIVATE_KEY" --broadcast -vv
endef

dry-run-base: ## Simulate Deploy on Base (8453)
	$(call dry_run,BASE_RPC_URL,$(BASE_CHAIN_ID),base)

dry-run-sepolia: ## Simulate Deploy on Sepolia (11155111)
	$(call dry_run,SEPOLIA_RPC_URL,$(SEPOLIA_CHAIN_ID),sepolia)

dry-run-sepolia-real: ## Simulate real-token/Chainlink Deploy on Sepolia (11155111)
	$(call dry_run,SEPOLIA_RPC_URL,$(SEPOLIA_CHAIN_ID),sepolia)

dry-run-unichain: ## Simulate Deploy on Unichain (130)
	$(call dry_run,UNICHAIN_RPC_URL,$(UNICHAIN_CHAIN_ID),unichain)

deploy-base: ## Broadcast Deploy to Base (8453)
	$(call deploy,BASE_RPC_URL,$(BASE_CHAIN_ID),base)

deploy-sepolia: ## Broadcast Deploy to Sepolia (11155111)
	$(call deploy,SEPOLIA_RPC_URL,$(SEPOLIA_CHAIN_ID),sepolia)

deploy-sepolia-real: ## Broadcast real-token/Chainlink Deploy to Sepolia (11155111)
	$(call deploy,SEPOLIA_RPC_URL,$(SEPOLIA_CHAIN_ID),sepolia)

deploy-unichain: ## Broadcast Deploy to Unichain (130)
	$(call deploy,UNICHAIN_RPC_URL,$(UNICHAIN_CHAIN_ID),unichain)

configure-base: ## Verify/link an existing deployment on Base
	$(call configure,BASE_RPC_URL,$(BASE_CHAIN_ID),base)

configure-sepolia: ## Verify/link an existing deployment on Sepolia
	$(call configure,SEPOLIA_RPC_URL,$(SEPOLIA_CHAIN_ID),sepolia)

configure-unichain: ## Verify/link an existing deployment on Unichain
	$(call configure,UNICHAIN_RPC_URL,$(UNICHAIN_CHAIN_ID),unichain)
