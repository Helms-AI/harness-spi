---
type: Reference
title: "Scoped project knowledge"
description: "Compare project knowledge requirements with the 0.18.0 catalog and reproduce the limits of provider preferences and policy verdicts."
status: draft
tags: [context, authorization, resolution, provenance, compatibility]
generated:
  by: "process:harness-spi-guides"
  at: "2026-12-31T03:15:00Z"
stale_after: "2027-06-30T00:00:00Z"
---

A consumer can already collect optional Markdown from independently installed providers. For private project knowledge, the host must establish **who may read which source at which revision** before calling a contributor. The catalog has no portable request that binds all three answers to a result.

## Reproduce the boundary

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

## Compatibility proposal for review

The following changes are proposed. They add no published contract, resolver tier or default behavior in this release.

- **Describe contributions.** Reuse existing descriptors and bindings. Add a versioned description for scope dimensions, knowledge kinds, stages, settings schemas and required capabilities. Use namespaced identifiers so a provider can add a dimension without changing a client enum.
- **Separate protected reads from optional rendering.** Introduce a narrow, versioned lookup and expansion interface. Requests carry an opaque host-issued scope reference bound to the selected provider, purpose, sources, revision, expiry and revocation generation. Return whole cards with source, owner, revision, evidence status, observation time, freshness and an expansion reference. Check authorization on each call. A card alone grants no access.
- **Negotiate optional operations independently.** Keep ingestion, supersession, withdrawal and inspection distinct from reads. A read-only provider can participate without implementing mutation. Require inspection to leave counters, ranking weights and outbound queues unchanged. Keep ranking and storage internals private unless they need to be independently replaceable.
- **Preserve compatibility.** Keep all current operation IDs, wire shapes, failure modes and old consumers intact. An adapter can render already authorized cards as Markdown. A legacy contributor that only publishes Markdown cannot satisfy a required protected read. Skip optional context when no compatible provider exists.

Before publication, exercise two independent providers against identical requests, including removal, expiration during lookup, a stale reply after replacement and a denied expansion. Follow the [contract publication workflow](../workflows/authoring-and-publishing.md) for schemas, generated clients and portable conformance tests.
