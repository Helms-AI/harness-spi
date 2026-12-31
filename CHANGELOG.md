# Changelog

## 0.21.0 (2026-12-31)

- Add the optional experimental `execution-provider@0.1` contract, typed bindings and a conformance suite for scoped capacity, fenced execution, shared cost holds and authenticated receipts. Existing providers keep their current contracts.

## 0.20.0 (2026-12-31)

- Add portable behavior fixtures and the `knowledge-tck` runner for `project-knowledge@0.1`. Compare authorization, evidence, response budgets and read-only behavior with isolated data. The existing 0.1.0 contract and wire suite remain unchanged.

## 0.19.0 (2026-12-31)

- Add the experimental `project-knowledge@0.1` contract for scoped lookup and expansion of evidence cards. Providers can opt into ingestion, supersession, withdrawal and exchange independently. Existing context providers keep their Markdown interface.

## 0.18.0 (2026-12-24)

- Add the experimental `agent-trial@0.1` contract. It tests a change to an agent on the same cases with and without it, computes a verdict and can report whether the gain lasts in real use.

## 0.17.0 (2026-12-24)

- Add the experimental `@helms-ai/harness-auth@1` contract for sign-in state, token expiry, refresh and sign-out. It never returns raw credentials.
- Add the experimental `@helms-ai/harness-lifecycle@1` contract to inspect, install, update and remove coding harnesses, with a check of the result after each change.
- Support organization-scoped contract IDs in the catalog and registry, including their owner and namespace.

## 0.16.1 (2026-12-17)

- Export `isDirectEntrypoint` from the TypeScript SDK so providers and registration scripts run through symlinks.
- Return `INVALID_PARAMS` when a voice example receives a request without `text`.
- Generate Swift 6 MCP servers targeting MCPKit and check the compiled server with the runtime conformance suite.

## 0.16.0 (2026-12-14)

- Adds a first-class Tier-B Swift 6 codegen target (`--lang swift`) emitting SwiftPM 6.0 packages with `Codable` + `Sendable` models, runtime validators, typed client/provider bases, mocks, XCTest suites, and a zero-dependency Foundation-only `SpiKernel.swift` verified against `kernel-tck.json` and cross-language `SpiTckRunner`.

## 0.15.1 (2026-12-14)

- Install commands use the `helms-ai` marketplace name. The marketplace catalog was renamed from `ryanhelms`.

## 0.15.0 (2026-12-14)

- Adds experimental `marketplace-repository@0.1` and `marketplace-release@0.1` read contracts. Local Git and filesystem fixtures exercise their conformance suites independently.

## 0.14.4 (2026-12-14)

- The full test suite now checks line, statement, function and branch coverage across the core, CLI, catalog, server, Studio and reference providers. CI rejects any measure at or below 95%.

## 0.14.3 (2026-12-14)

- The Swift 6 bridge preserves request IDs, drains large CLI responses and reports process and decoding failures.
