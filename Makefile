# bof3-previews front door: npm wrapped in the verbs every bof3 project shares. Needs GNU make and Node.js (.node-version).

SHELL := bash
.SHELLFLAGS := -eu -o pipefail -c
.DELETE_ON_ERROR:
.DEFAULT_GOAL := help

.PHONY: help setup build dev test format format-check lint check-fast check clean need-node

help: ## List the targets (default).
	@echo "bof3-previews: visual before/after previews (npm)"
	@awk -F':.*## ' '/^[a-z-]+:.*## /{printf "  %-14s %s\n", $$1, $$2}' $(MAKEFILE_LIST)
	@echo "Variables: CHECK=1 (format: verify only)."

need-node:
	@command -v npm >/dev/null 2>&1 || { echo "make: Node.js and npm are missing. Install Node 26: https://nodejs.org/" >&2; exit 1; }

# Dependencies install once, and again when package-lock.json changes.
node_modules/.package-lock.json: package-lock.json | need-node
	npm ci --prefer-offline --no-audit --no-fund

setup: need-node ## Install the locked npm dependencies.
	npm ci --prefer-offline --no-audit --no-fund

build: node_modules/.package-lock.json ## Build the static gallery into dist/.
	npm run build

dev: node_modules/.package-lock.json ## Start the Vite development server.
	npm run dev

test: node_modules/.package-lock.json ## Run the manifest, schema, and media test suite.
	npm test

format: node_modules/.package-lock.json ## Format with dprint if configured; CHECK=1 only verifies.
	@if [ -f dprint.json ]; then npx --no-install dprint $(if $(filter 1,$(CHECK)),check,fmt); else echo "format: no dprint.json configured"; fi

format-check: ## Check formatting.
	$(MAKE) format CHECK=1

lint: node_modules/.package-lock.json ## Type-check with tsc.
	npm run lint

check-fast: node_modules/.package-lock.json ## Fast gate: type-check and tests.
	npm run lint && npm test

check: node_modules/.package-lock.json ## Full gate: type-check, tests, and production build.
	npm run lint && npm test && npm run build

clean: ## Remove the built gallery and local build caches.
	rm -rf dist node_modules/.vite node_modules/.cache
