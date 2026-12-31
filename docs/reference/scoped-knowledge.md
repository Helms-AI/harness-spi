---
type: Reference
title: "Scoped project knowledge"
description: "Select a project knowledge provider, scope reads, verify evidence and run the experimental conformance cases."
status: draft
tags: [context, authorization, resolution, provenance, compatibility]
generated:
  by: "process:harness-spi-guides"
  at: "2026-12-31T03:55:00Z"
stale_after: "2027-06-30T00:00:00Z"
---

Harness SPI 0.19.0 introduced [`project-knowledge@0.1`](https://harness-spi.helms.ai/registry/project-knowledge@0.1), an experimental channel at revision 0.1.0 on SPI 0.2. It lets a host ask one selected provider for a bounded set of cited findings. The host remains responsible for deciding **who may read which source at which revision**. Installing a provider grants no access.

## Select and configure a provider

Register the provider through the existing [resolution mechanism](../getting-started/resolution.md). Use an explicit compatible binding over `exec`, `ipc` or `injected`. Workspace static data cannot implement this channel. A host can select multiple providers by making separate, independently authorized calls. Never broadcast a private query to discover candidates.

Call `describe` without a grant to inspect public metadata only. Each `KnowledgeContribution` declares its owner, namespaced capability ID, supported version range, dependencies, settings schema reference, scope dimensions, knowledge kinds, operations, required permissions, health and failure behavior. Bind the descriptor to the registered provider. Verify ownership and compatible versions, resolve dependencies without cycles and validate settings against the approved schema. Reject ambiguous claims, unsupported required operations or an unavailable required dependency.

For example, a provider can declare the dimension `vendor.example/residency` and the kind `vendor.example/custom-solution`. A host can resolve these through installed, authorized contributions without extending an enum. The host decides which dimensions are mandatory. Provider preferences and `omit-optional` can only remove optional enrichment. A required read fails closed even when a provider reports healthy.

## Check every read

1. The host resolves the actual principal, operation, purpose and required scope dimensions against live policy. These can include an installation, organization, account, project, repository, worktree, assignment or room. Intersect authorized sources with the request. Reject an empty intersection, unresolved mandatory dimension or conflicting values. Ignore an optional dimension only if doing so cannot broaden access.
2. Issue an opaque `scopeRef` to that principal. The `KnowledgeScope` also carries the exact binding, provider, contract revision, purpose, source IDs, source revision, expiration, revocation generation and dimension references. These are constraints to compare against live authority. Never accept caller-supplied fields as proof or put credentials in a scope.
3. Revalidate at dispatch and before delivering any result. Compare the complete binding, permitted sources and revision, check expiry against the host clock and match the current generation. Revoke old handles on replacement or disable. Drop delayed replies. Apply the same checks when expanding a reference, even from a cache. Deny missing, expired, revoked or incompatible authority with `PERMISSION_DENIED`, without source names, counts or automatic retries through another provider.
4. Check each returned `KnowledgeCard` against the authorized source, owner, revision and resolvable reference. Withhold inaccessible, withdrawn or superseded records and reject a reply that exceeds the agreed budget. A card never authorizes a read, an action or a transfer.

### Interpret the result

`lookup` returns up to 16 whole cards and `expand` at most one for the requested reference. A card includes its kind, a summary of at most 2,048 characters, observation time, freshness and evidence state. Verified, reviewed and adopted claims require resolvable matching evidence. An unresolved or drifted observation cannot establish current verification.

Agree on a tokenizer and a limit from 1 to 32,768 tokens. The provider and host each measure the entire compact JSON operation result, including the outcome, cards and citations. Transport headers and the SPI envelope fall outside this count. Reject unknown tokenizers or impossible budgets with `INVALID_PARAMS`. Never truncate an individual card to fit.

| Result | Meaning |
| --- | --- |
| `complete` | The eligible results fit. |
| `omitted` | At least one eligible card exceeded a bound. Return only the whole cards that fit. |
| `abstained` | The authorized query has no supported answer. The cards array is empty. |
| `PERMISSION_DENIED` | Access failed. Return an error without result data. |
| `UNAVAILABLE` | The selected provider could not respond. Stop a required read. The host may omit optional context. |

No read permits ingestion or exchange. Use `read` for normal access, `preview` to inspect candidate cards, `explain` to check their evidence and `replay` to repeat a prior query under current authority. Preview, explanation and replay must leave counters, access times, recall weights, queues and persistent state unchanged. None can invoke host commands or publish a result.

## Negotiate changes independently

A read-only provider needs only `describe`, `lookup` and `expand`. Require explicit feature support and fresh authorization for each additional operation. An unsupported operation returns `UNSUPPORTED_OP`. Bind each `requestId` to the operation and payload within the selected binding. Replay the receipt for an identical authorized retry. Return `CONFLICT` if the payload changes.

- `ingest` accepts a finding for a permitted source. Validate provenance and evidence before accepting a claim.
- `supersede` retires an old reference. Check access to both records independently. Never follow a replacement automatically.
- `withdraw` removes a record from lookup and expansion, including cached results.
- `exchange` prepares an expiring reference bound to an approved recipient and destination. Check the source and sharing permission separately. Cap its lifetime at the issuing grant's expiry. Send only the reference through the existing messaging operation. Redemption requires a new recipient grant and a live check of the exchange, source and destination.

## Compatibility and conformance

Keep `context-provider@1` at revision 1.0.0 for optional Markdown. A trusted adapter can render already authorized cards. Omit optional context if no compatible provider exists. A failed protected read must never fall back to a Markdown contributor. Existing bindings, operations and defaults remain unchanged.

The [registry examples](https://harness-spi.helms.ai/registry/project-knowledge@0.1/lookup) and TCK use a synthetic manual at revision `r1`, the sample provider, a disposable `grant-a` for reads at generation 3, a separate purpose and grant for each change (such as `grant-ingest`) and a test tokenizer that counts UTF-8 bytes. No live grant is embedded. The suite checks both successful and denied requests, including a stale generation on expansion. Run `node --test test/project-knowledge.test.mts` from the repository root to exercise the generated types, schemas and read-only and full-featured fixture profiles. Passing this suite checks the wire behavior. Hosts must also test their live policy and revocation integration.

## Compare provider behavior

Harness SPI 0.20.0 adds [behavior fixtures 1.0.0](https://harness-spi.helms.ai/v0.1/tck/project-knowledge/1.0.0/behavior.json) for the experimental 0.1.0 contract. The discovery document lists them under `endpoints.knowledgeBehaviorTck`. This separate artifact leaves the original contract and wire suite intact. A provider author can use the JSON directly in another language.

Start with `node --test test/knowledge-conformance.test.mts` from the source checkout. It runs the same 37 cases and 43 read attempts against two disposable implementations. An index orders decisions by evidence and a journal prefers recent observations. The suite accepts either order when the cards match exactly. It also runs deliberately faulty adapters to verify that unauthorized reads, fallback calls, omitted evidence, truncated cards, hidden records and state changes are detected.

### Connect an isolated adapter

Use the [TypeScript SDK](typescript-sdk.md) module `lib/knowledge-tck.mts` or the installed package entry point `@helms-ai/harness-spi/knowledge-tck`. Pass a `KnowledgeFactory` to `runKnowledgeConformance`. Run it once per implementation. The runner does no provider discovery and never needs real credentials.

1. Build an isolated subject for each fixture. Use the supplied clock, exact grant, installed stages and provider selection. Seed records from `fixture.records`, keeping the repeated `privateBody` text in private storage. The sample grant includes account and custom residency dimensions.
2. Implement `invoke(request, probe)` on the host and provider together. Authorize the request before dispatch. Record every actual provider call through `probe.dispatch(providerId)`, including attempted fallbacks. Honor `probe.signal` before dispatch and after the callback. The runner simulates cancellation before a call and a deadline exactly at dispatch, without relying on network timing.
3. Return a `KnowledgeReply` with the complete operation result, the error code or a host cancellation. Cancellation is a local outcome. Keep it distinct from the wire error `TIMEOUT`. Validate raw envelopes before adapting them. Never silently discard unexpected payload fields during a test.
4. Implement `snapshot()` using independent observations of learning, host command and publication counts, plus a deterministic representation of persistent state. Include ranking weights and access times if the provider stores them. A repeated preview, explanation or replay uses the same instance. A new case starts with a fresh seed.
5. Check `report.ok` and inspect the case ID, attempt and reason on failure. The runner reports no private payloads. Its independent five-second watchdog can be changed through `attemptTimeoutMs`. A hung adapter fails the test even for an expected provider timeout.

| Scenario | Required observation |
| --- | --- |
| Missing binding or unexpected fallback | Return `UNAVAILABLE` without sending a query to a substitute. |
| Incompatible installed revision | Return `SCHEMA_MISMATCH` before delivery. |
| Missing mandatory stage, unknown dimension, expired grant, changed account or residency, revocation, stale revision or forged reference | Return `PERMISSION_DENIED` without dispatch on both lookup and expansion. |
| Exact and one-byte-short budgets | Count every UTF-8 byte in the compact result, including unescaped Unicode and citations. Return the entire matching card or omit it. |
| No match, unknown freshness and conflicting evidence | Abstain with an empty result for an unrelated query. Preserve the evidence and freshness of each matching observation. |

The runner trusts the adapter's observations. Keep these tests isolated from private stores and use independent integration tests for production authorization, transport deadlines and cleanup.

## Reproduce the 0.18.0 boundary

Run the executable examples from the root of a Harness SPI 0.18.0 checkout with Node.js 22.18 or newer.

```sh
node --test test/scoped-knowledge.test.mts
```

The tests use disposable registry homes, static contributors and an injected command guard. They neither load user bindings nor send project data. The small read gate is a consumer example for one required guard. The host supplies the scope resolver.

| Experiment | Runtime observation | Decision for a protected read |
| --- | --- | --- |
| Prefer `notes` over the higher-priority `manual` | Both run, in that order | Ordering alone cannot restrict recipients. |
| Disable `manual` in the registry binding | Only `notes` runs | Still check that this provider may see the request. |
| Disable the preferred `notes` instead | `manual` remains eligible | Stop if only `notes` was authorized. |
| Required resolver missing or returning false | A command guard can still return `allow` | Make zero calls to the source. |
| Empty `policy-guard@1` pipeline | Zero stages and an `allow` verdict, even in fail-closed mode | Make zero calls to the source. |
| Wrong guard, or required guard answers `ask` or `deny` | The stage records identify who answered | Withhold the read. Route a possible approval through the host. |

A fail-closed stage handles a failure **when it runs**. Require positive coverage of every mandatory stage and check its actual identity and result. Registry exclusions apply to registry candidates. Programmatic injection is a separate, higher selection tier. See [provider selection](../getting-started/resolution.md).

## Catalog map

This inventory uses the [core catalog](contracts-and-registry.md) shipped with Harness SPI 0.18.0. The version after each channel is the contract revision. Open and closed describe the catalog failure mode. The rightmost column describes host behavior for a protected request. A gap has no published operation, revision or default failure mode.

| Capability | Responsible party | Current operation and failure mode | Gap or required behavior |
| --- | --- | --- | --- |
| Scope | Host and scope resolver | `policy-guard@1` 1.0.0 · `evaluate-command`, `evaluate-network`, `evaluate-file-write` · closed | No knowledge read grant. Deny an absent, expired or unresolvable mandatory scope. |
| Source | Source owner | `rulebook-engine@0.1` 0.1.1 · `effective-rules`, `explain` · open | Rule text and provenance only. Omit an unavailable optional source. Stop if required policy cannot be resolved. |
| Extraction | Source adapter | Gap | Emit bounded findings with source references. Reject untraceable input. |
| Filtering | Host and sanitizer | `dlp-sanitizer@0.1` 0.1.0 · `scan-payload`, `redact-payload` · closed | Apply source authorization before scanning with an approved provider. Withhold output if mandatory checks fail. |
| Classification | Knowledge provider | Gap | Preserve versioned kinds. Treat unknown review states as unverified. |
| Storage | Knowledge provider | Gap | Keep persistence private to the provider. A failed write cannot report success. |
| Retrieval | Knowledge provider | `context-provider@1` 1.0.0 · `collect` · open | Optional snippets only. Require authorized structured lookup and expansion for protected records. |
| Ranking | Contributor and consumer | `context-provider@1` 1.0.0 · `collect` · open | Optional priority is a hint. Rank only eligible records and omit unavailable enrichment. |
| Embedding | Embedding provider | Gap | No standard operation. Omit optional vectors if unavailable. Never send text to an unapproved substitute. |
| Freshness | Source owner | Gap | Bind evidence to a revision. Report an unresolved anchor as unknown and withhold claims that require current evidence. |
| Verification | Evidence owner and reviewer | `plugin-lifecycle@0.2` 0.2.0 · `verify-release` · closed | Covers publication evidence only. Absent check or reviewer evidence cannot verify a lesson. |
| Transport | Messaging provider | `agent-messaging@1` 1.3.0 · `send`, `inbox`, `ack` · open | Exchange references. Pending delivery stays pending. Reauthorize each recipient before resolution. |
| Retention | Source owner and storage provider | Gap | Enforce expiration and withdrawal on every read. Withhold private cached data if eligibility cannot be confirmed. |
| Composition | Host | `context-provider@1` 1.0.0 · `collect` · open | Omit failed optional contributions. Check the final serialized budget, retain citations and drop whole items. |
| Inspection | Host and provider maintainer | `plugin-lifecycle@0.2` 0.2.0 · `inspect`, `diff`, `plan` · closed | Repository changes only. Show authorized binding and provenance details without reading protected bodies or changing recall statistics. |
| Settings | Host and contributor | Gap | Local binding order and exclusions exist. Reject incompatible profiles and retain the last valid settings. No profile may increase permission. |

## Trace one request

Consider a developer asking why an interface changed. A rule provider can explain the current constraint, while an independent source owns the original decision.

1. The host resolves the approved project, purpose, sources and provider identities. Check the effective bindings at dispatch. The [resolution report](../getting-started/resolution.md) is a snapshot. A collection invokes every selected contributor before the consumer sees results, so filtering the response is too late to protect request parameters.
2. Read permitted constraints through `effective-rules` and `explain`. Validate required command or network policy separately. Only an authorized adapter should retrieve the decision, match the revision and establish evidence. Skip the historical claim if those operations are unavailable.
3. Apply mandatory data loss prevention checks before sending content outside its approved boundary. Redaction cannot turn a denied read into an allowed one. The host can render eligible material through a trusted `context-provider@1` contributor.
4. On a handoff, send an opaque reference with `agent-messaging@1`. Check support for cursors and dispositions before relying on them. A receipt establishes delivery progress. The recipient still needs an independent read grant. Recheck access on expansion, including after a reconnect.
5. When replacing a provider, use lifecycle inspection and planning for repository changes. Revalidate the selected binding, invalidate old handles and reject late replies before displaying a result.

### What the Markdown boundary loses

`collect` accepts optional `repoRoot`, `harness` and `maxTokens`. Its response contains items with `id`, `markdown` and optional `priority` and `tokens`. A path gives context about the request. It proves neither the caller's authority nor the current checkout revision.

For example, two revisions of a decision could both render as `{"id":"interface","markdown":"Keep the old entry point."}`. That item carries no typed source owner, revision, review evidence, expiry or revocation identity. A consumer cannot distinguish an approved statement from a withdrawn one using those fields. Retain structured evidence outside the rendered item and check it again before reuse.
