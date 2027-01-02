# bof3-previews front door: npm wrapped in the verbs every bof3 project shares. Needs GNU make and Node.js (.node-version).

SHELL := bash
.SHELLFLAGS := -eu -o pipefail -c
.DELETE_ON_ERROR:
.DEFAULT_GOAL := help

.PHONY: help setup build dev preview preview-pr test format format-check lint check-fast check clean need-node

PORT ?= 4173
SERVE = npx --no-install vite preview --host 127.0.0.1 --port $(PORT) --strictPort
DPRINT ?= $(if $(shell command -v dprint 2>/dev/null),dprint,npx --yes dprint@0.67.1)

help: ## List the targets (default).
	@echo "bof3-previews: visual before/after previews (npm)"
	@awk -F':.*## ' '/^[a-z-]+:.*## /{printf "  %-14s %s\n", $$1, $$2}' $(MAKEFILE_LIST)
	@echo "Variables: CHECK=1 (format: verify only), PORT=4173 (preview/preview-pr), PR=<num> (preview-pr)."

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

preview: node_modules/.package-lock.json ## Build dist/ with required OG covers and serve locally on PORT.
	BOF3_REQUIRE_OG_COVERS=1 npm run build
	@echo "Serving local preview at http://127.0.0.1:$(PORT)/"
	$(SERVE)

preview-pr: node_modules/.package-lock.json ## Download a PR preview artifact (PR=<num>) and serve it locally on PORT.
	@test -n "$(PR)" || { echo "Usage: make preview-pr PR=<num> [PORT=4173]" >&2; exit 2; }
	@command -v gh >/dev/null 2>&1 || { echo "make preview-pr: GitHub CLI (gh) is required." >&2; exit 1; }
	@set -e; dir="node_modules/.cache/pr-preview/pr-$(PR)"; \
	rm -rf "$$dir" && mkdir -p "$$dir"; \
	run_id=$$(gh pr view "$(PR)" --json statusCheckRollup --jq '[.statusCheckRollup[] | select(.workflowName=="CI") | .detailsUrl][0]' | sed -n 's|.*/actions/runs/\([0-9]*\).*|\1|p'); \
	test -n "$$run_id" || { echo "No CI run found for PR #$(PR)." >&2; exit 1; }; \
	gh run download "$$run_id" -n "pr-preview-pr$(PR)" -D "$$dir"; \
	echo "Serving PR #$(PR) preview at http://127.0.0.1:$(PORT)/ (Ctrl+C to stop)"; \
	$(SERVE) --outDir "$$dir"

test: node_modules/.package-lock.json ## Run the manifest, schema, and media test suite.
	npm test

format: ## Format Markdown with dprint. CHECK=1 only verifies.
	$(DPRINT) $(if $(filter 1,$(CHECK)),check,fmt)

format-check: ## Check formatting.
	$(MAKE) format CHECK=1

lint: node_modules/.package-lock.json ## Type-check with svelte-check.
	npm run lint

check-fast: node_modules/.package-lock.json ## Fast gate: type-check and tests.
	npm run lint && npm test

check: node_modules/.package-lock.json ## Full gate: type-check, tests, and production build.
	npm run lint && npm test && npm run build

clean: ## Remove the built gallery and local build caches.
	rm -rf dist node_modules/.vite node_modules/.cache
