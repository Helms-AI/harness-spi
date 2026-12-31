---
type: Reference
title: "Standard contracts and registry"
description: "All 20 standard contracts and 90 operations in this release, with links to schemas, examples, failure behavior and conformance tests."
status: stable
tags: [contracts, reference, tck, compatibility, registry]
generated:
  by: "process:harness-spi-guides"
  at: "2026-12-31T18:31:00Z"
stale_after: "2027-06-30T18:31:00Z"
---

## Choose a contract

The [registry](https://harness-spi.helms.ai/registry) contains the definitions shipped with Harness SPI. Follow an operation link to inspect its request, required fields, result shape, test coverage and validation command. The registry describes interfaces. To use an operation you need a local implementation, an injected implementation or an applicable fallback.

| Contract | Revision | Model | Failure mode | Operations |
| --- | --- | --- | --- | --- |
| [`harness-discovery@1`](https://harness-spi.helms.ai/registry/harness-discovery@1) | 1.0.0 | singleton | fail-open | [`detect`](https://harness-spi.helms.ai/registry/harness-discovery@1/detect), [`resolve-homes`](https://harness-spi.helms.ai/registry/harness-discovery@1/resolve-homes), [`get-harness`](https://harness-spi.helms.ai/registry/harness-discovery@1/get-harness), [`scan`](https://harness-spi.helms.ai/registry/harness-discovery@1/scan) |
| [`policy-guard@1`](https://harness-spi.helms.ai/registry/policy-guard@1) | 1.0.0 | pipeline | fail-closed | [`evaluate-command`](https://harness-spi.helms.ai/registry/policy-guard@1/evaluate-command), [`evaluate-network`](https://harness-spi.helms.ai/registry/policy-guard@1/evaluate-network), [`evaluate-file-write`](https://harness-spi.helms.ai/registry/policy-guard@1/evaluate-file-write) |
| [`harness-catalog@1`](https://harness-spi.helms.ai/registry/harness-catalog@1) | 1.0.0 | collection | fail-open | [`list-definitions`](https://harness-spi.helms.ai/registry/harness-catalog@1/list-definitions) |
| [`context-provider@1`](https://harness-spi.helms.ai/registry/context-provider@1) | 1.0.0 | collection | fail-open | [`collect`](https://harness-spi.helms.ai/registry/context-provider@1/collect) |
| [`agent-messaging@1`](https://harness-spi.helms.ai/registry/agent-messaging@1) | 1.3.0 | singleton | fail-open | [`status`](https://harness-spi.helms.ai/registry/agent-messaging@1/status), [`send`](https://harness-spi.helms.ai/registry/agent-messaging@1/send), [`inbox`](https://harness-spi.helms.ai/registry/agent-messaging@1/inbox), [`rooms`](https://harness-spi.helms.ai/registry/agent-messaging@1/rooms), [`peers`](https://harness-spi.helms.ai/registry/agent-messaging@1/peers), [`ack`](https://harness-spi.helms.ai/registry/agent-messaging@1/ack), [`webhook-verify`](https://harness-spi.helms.ai/registry/agent-messaging@1/webhook-verify), [`ask`](https://harness-spi.helms.ai/registry/agent-messaging@1/ask), [`reply`](https://harness-spi.helms.ai/registry/agent-messaging@1/reply), [`outstanding`](https://harness-spi.helms.ai/registry/agent-messaging@1/outstanding) |
| [`voice-profile@0.1`](https://harness-spi.helms.ai/registry/voice-profile@0.1) | 0.1.0 | singleton | fail-open | [`get-profile`](https://harness-spi.helms.ai/registry/voice-profile@0.1/get-profile), [`render-directives`](https://harness-spi.helms.ai/registry/voice-profile@0.1/render-directives), [`transform-text`](https://harness-spi.helms.ai/registry/voice-profile@0.1/transform-text), [`audit-text`](https://harness-spi.helms.ai/registry/voice-profile@0.1/audit-text) |
| [`rulebook-engine@0.1`](https://harness-spi.helms.ai/registry/rulebook-engine@0.1) | 0.1.1 | singleton | fail-open | [`status`](https://harness-spi.helms.ai/registry/rulebook-engine@0.1/status), [`effective-rules`](https://harness-spi.helms.ai/registry/rulebook-engine@0.1/effective-rules), [`sync`](https://harness-spi.helms.ai/registry/rulebook-engine@0.1/sync), [`subscribe`](https://harness-spi.helms.ai/registry/rulebook-engine@0.1/subscribe), [`explain`](https://harness-spi.helms.ai/registry/rulebook-engine@0.1/explain) |
| [`secret-provider@0.1`](https://harness-spi.helms.ai/registry/secret-provider@0.1) | 0.1.0 | singleton | fail-closed | [`resolve-env`](https://harness-spi.helms.ai/registry/secret-provider@0.1/resolve-env), [`list-names`](https://harness-spi.helms.ai/registry/secret-provider@0.1/list-names), [`provision`](https://harness-spi.helms.ai/registry/secret-provider@0.1/provision), [`health`](https://harness-spi.helms.ai/registry/secret-provider@0.1/health) |
| [`dlp-sanitizer@0.1`](https://harness-spi.helms.ai/registry/dlp-sanitizer@0.1) | 0.1.0 | pipeline | fail-closed | [`scan-payload`](https://harness-spi.helms.ai/registry/dlp-sanitizer@0.1/scan-payload), [`redact-payload`](https://harness-spi.helms.ai/registry/dlp-sanitizer@0.1/redact-payload) |
| [`agent-invocation@0.1`](https://harness-spi.helms.ai/registry/agent-invocation@0.1) | 0.1.0 | singleton | fail-open | [`list-targets`](https://harness-spi.helms.ai/registry/agent-invocation@0.1/list-targets), [`invoke-turn`](https://harness-spi.helms.ai/registry/agent-invocation@0.1/invoke-turn), [`fanout`](https://harness-spi.helms.ai/registry/agent-invocation@0.1/fanout), [`list-sessions`](https://harness-spi.helms.ai/registry/agent-invocation@0.1/list-sessions) |
| [`plugin-lifecycle@0.1`](https://harness-spi.helms.ai/registry/plugin-lifecycle@0.1) | 0.1.0 | singleton | fail-open | [`audit`](https://harness-spi.helms.ai/registry/plugin-lifecycle@0.1/audit), [`scaffold`](https://harness-spi.helms.ai/registry/plugin-lifecycle@0.1/scaffold), [`validate-deploy`](https://harness-spi.helms.ai/registry/plugin-lifecycle@0.1/validate-deploy), [`configure-deploy`](https://harness-spi.helms.ai/registry/plugin-lifecycle@0.1/configure-deploy), [`bump-version`](https://harness-spi.helms.ai/registry/plugin-lifecycle@0.1/bump-version), [`vendor`](https://harness-spi.helms.ai/registry/plugin-lifecycle@0.1/vendor) |
| [`plugin-lifecycle@0.2`](https://harness-spi.helms.ai/registry/plugin-lifecycle@0.2) | 0.2.0 | singleton | fail-closed | [`inspect`](https://harness-spi.helms.ai/registry/plugin-lifecycle@0.2/inspect), [`diff`](https://harness-spi.helms.ai/registry/plugin-lifecycle@0.2/diff), [`plan`](https://harness-spi.helms.ai/registry/plugin-lifecycle@0.2/plan), [`adopt`](https://harness-spi.helms.ai/registry/plugin-lifecycle@0.2/adopt), [`repair`](https://harness-spi.helms.ai/registry/plugin-lifecycle@0.2/repair), [`prepare-release`](https://harness-spi.helms.ai/registry/plugin-lifecycle@0.2/prepare-release), [`apply`](https://harness-spi.helms.ai/registry/plugin-lifecycle@0.2/apply), [`verify-release`](https://harness-spi.helms.ai/registry/plugin-lifecycle@0.2/verify-release) |
| [`session-wakeup@1`](https://harness-spi.helms.ai/registry/session-wakeup@1) | 1.0.0 | singleton | fail-closed | [`capabilities`](https://harness-spi.helms.ai/registry/session-wakeup@1/capabilities), [`wake`](https://harness-spi.helms.ai/registry/session-wakeup@1/wake), [`status`](https://harness-spi.helms.ai/registry/session-wakeup@1/status) |
| [`marketplace-repository@0.1`](https://harness-spi.helms.ai/registry/marketplace-repository@0.1) | 0.1.0 | singleton | fail-closed | [`resolve-ref`](https://harness-spi.helms.ai/registry/marketplace-repository@0.1/resolve-ref), [`read-file`](https://harness-spi.helms.ai/registry/marketplace-repository@0.1/read-file) |
| [`marketplace-release@0.1`](https://harness-spi.helms.ai/registry/marketplace-release@0.1) | 0.1.0 | singleton | fail-closed | [`find-release`](https://harness-spi.helms.ai/registry/marketplace-release@0.1/find-release), [`read-asset`](https://harness-spi.helms.ai/registry/marketplace-release@0.1/read-asset) |
| [`@helms-ai/harness-auth@1`](https://harness-spi.helms.ai/registry/@helms-ai/harness-auth@1) | 1.0.0 | collection | fail-closed | [`capabilities`](https://harness-spi.helms.ai/registry/@helms-ai/harness-auth@1/capabilities), [`status`](https://harness-spi.helms.ai/registry/@helms-ai/harness-auth@1/status), [`sign-in`](https://harness-spi.helms.ai/registry/@helms-ai/harness-auth@1/sign-in), [`refresh`](https://harness-spi.helms.ai/registry/@helms-ai/harness-auth@1/refresh), [`sign-out`](https://harness-spi.helms.ai/registry/@helms-ai/harness-auth@1/sign-out) |
| [`@helms-ai/harness-lifecycle@1`](https://harness-spi.helms.ai/registry/@helms-ai/harness-lifecycle@1) | 1.0.0 | collection | fail-closed | [`inspect`](https://harness-spi.helms.ai/registry/@helms-ai/harness-lifecycle@1/inspect), [`install`](https://harness-spi.helms.ai/registry/@helms-ai/harness-lifecycle@1/install), [`update`](https://harness-spi.helms.ai/registry/@helms-ai/harness-lifecycle@1/update), [`remove`](https://harness-spi.helms.ai/registry/@helms-ai/harness-lifecycle@1/remove) |
| [`agent-trial@0.1`](https://harness-spi.helms.ai/registry/agent-trial@0.1) | 0.1.0 | singleton | fail-closed | [`list`](https://harness-spi.helms.ai/registry/agent-trial@0.1/list), [`read`](https://harness-spi.helms.ai/registry/agent-trial@0.1/read), [`propose`](https://harness-spi.helms.ai/registry/agent-trial@0.1/propose), [`record`](https://harness-spi.helms.ai/registry/agent-trial@0.1/record), [`conclude`](https://harness-spi.helms.ai/registry/agent-trial@0.1/conclude), [`observe`](https://harness-spi.helms.ai/registry/agent-trial@0.1/observe), [`report`](https://harness-spi.helms.ai/registry/agent-trial@0.1/report) |
| [`execution-provider@0.1`](https://harness-spi.helms.ai/registry/execution-provider@0.1) | 0.1.0 | singleton | fail-closed | [`capacity`](https://harness-spi.helms.ai/registry/execution-provider@0.1/capacity), [`reserve`](https://harness-spi.helms.ai/registry/execution-provider@0.1/reserve), [`release`](https://harness-spi.helms.ai/registry/execution-provider@0.1/release), [`claim`](https://harness-spi.helms.ai/registry/execution-provider@0.1/claim), [`effect`](https://harness-spi.helms.ai/registry/execution-provider@0.1/effect), [`commit`](https://harness-spi.helms.ai/registry/execution-provider@0.1/commit), [`receipt`](https://harness-spi.helms.ai/registry/execution-provider@0.1/receipt), [`reconcile`](https://harness-spi.helms.ai/registry/execution-provider@0.1/reconcile) |
| [`project-knowledge@0.1`](https://harness-spi.helms.ai/registry/project-knowledge@0.1) | 0.1.0 | singleton | fail-closed | [`describe`](https://harness-spi.helms.ai/registry/project-knowledge@0.1/describe), [`lookup`](https://harness-spi.helms.ai/registry/project-knowledge@0.1/lookup), [`expand`](https://harness-spi.helms.ai/registry/project-knowledge@0.1/expand), [`ingest`](https://harness-spi.helms.ai/registry/project-knowledge@0.1/ingest), [`supersede`](https://harness-spi.helms.ai/registry/project-knowledge@0.1/supersede), [`withdraw`](https://harness-spi.helms.ai/registry/project-knowledge@0.1/withdraw), [`exchange`](https://harness-spi.helms.ai/registry/project-knowledge@0.1/exchange) |

## Fenced execution

`execution-provider@0.1` (0.1.0, experimental) is an optional singleton. An execution provider implements all eight operations. Hosts may leave it unbound. In that case execution through this contract is unavailable. Existing invocation and messaging channels remain independent. Use an injected, exec or IPC adapter with authenticated peers. Static workspace descriptors cannot authorize work.

### Authority and spending

Resolve each opaque grant in the protected host. Bind the issuer, selected provider, installation, project, account, target, mission, assignment, checkpoint, revision, attempt, run, correlation, expiry and generation to the authenticated caller. Keep further selectors such as organization, repository, checkout, room and permitted operations behind the grant. Recheck these fields, the binding and revocation both before an effect and before returning evidence. Reject missing or substituted values. Never send credentials or private work in a reference.

1. Read `capacity` for one eligible binding. Validate freshness against the host clock. A capacity sample confers no permission.
2. Use `reserve` before a billable action. The authority owns the ceiling and denomination. One micro-unit equals one millionth of the stated currency unit. Keep a single ledger across all participating workers, runs and retries. Atomically require the proposed maximum to fit within the ceiling minus settled charges and outstanding holds. Deny uncertain metering, missing rates, overflow or unknown maximum cost. Each sink must enforce the remaining hold across cumulative effects.
3. Use `release` only at a confirmed unstarted or suspended boundary. The host verifies the cursor, exhaustion, exact previous binding and generation, approved replacement and pin. Invalidate the former fence durably before returning the release. A timeout proves nothing about ownership.
4. `claim` compares the entire single-use release, scope, previous owner, current reservation, deadline, pin and absence of any completed result in one linearizable operation. Advance the fence for exactly one winner. Deny races or changed authority. Every external effect sink must compare the current fence and approval at the point of mutation, including writes already queued when the fence changed. Providers unable to guarantee this must refuse.
5. `effect` consumes one authorized action reference and unique effect ID under that hold. Couple durable deduplication and the effect atomically or enforce idempotence at the destination. Reusing an effect under another request ID cannot repeat it. `commit` verifies terminal evidence and metered charges independently. Settle once, persist one immutable commitment and reject further effects. Abort an unmetered attempt and preserve its liability until an authoritative settlement.

### Lost acknowledgments

Keep request IDs unique within each scope. Never retry a mutation after losing its reply. Use `reconcile` with the original request ID and reauthorize before resolving any returned record. Unknown or pending states preserve the hold and require investigation. `receipt` reads the existing commitment only. Resolve the issuer and verification key from independent protected trust. Verify the detached signature and SHA-256 commitment over the same canonical bytes binding the full scope, run, owner, fence and exact result. Both parties must agree on the versioned evidence profile before execution. A reference or digest alone cannot authenticate the result. Never start a worker during a read.

### Conformance exercise

Run the channel TCK only against a disposable provider. Use the ordered checks with a fresh ledger, the two approved assignments from the fixtures, one shared limit of 1,000 micro-USD and a maximum hold of 700. A competing request for 301 must fail. The approved synthetic action settles at 500. The sample receipt digest and proof reference are synthetic assertions. Real qualification also needs independent issuer verification, concurrent clients, restart and revocation tests at every sink. A wire test alone cannot prove distributed fencing or real billing enforcement.

## Scoped project knowledge

Harness SPI 0.19.0 adds the experimental `project-knowledge@0.1` channel. The host selects one compatible provider and rechecks access for each lookup or expansion. Providers can support changes and exchange independently. See [provider selection and read authorization](scoped-knowledge.md) for the scope fields, behavior on denial and disposable conformance examples.

## Workshop harness authentication and lifecycle

`@helms-ai/harness-auth@1` (1.0.0, experimental, collection, fail-closed) reports non-secret authentication state and token expiry metadata (`status`) alongside supported methods (`capabilities`) without ever crossing raw OAuth tokens, refresh tokens or workspace API keys over the SPI boundary. Providers distinguish mutually exclusive single-mode harnesses (`allowsSimultaneousAuthMethods: false`) from multi-provider harnesses (`allowsSimultaneousAuthMethods: true`), distinguish OAuth lifecycle states (`signed-in`, `expiring-soon`, `expired`) and non-OAuth states (`api-key`, `adc`, `awaiting-external-sign-in`, `external-app-managed`, `no-auth-required`, `daemon-offline`), and support optional verified `sign-in`, silent `refresh` (`refreshed`, `already-fresh`, `reauth-required`, `unsupported`) and `sign-out` workflows.

`@helms-ai/harness-lifecycle@1` (1.0.0, experimental, collection, fail-closed) inspects installation origin (`npm-global`, `homebrew-formula`, `homebrew-cask`, `native-installer`, `gh-extension`, `app-bundle`, `download-url`, `manual`, `absent`), installed and latest versions and lifecycle capabilities (`inspect`). Optional `install`, `update` and `remove` mutations must confirm the post-condition via inspection so an installer that exits zero while leaving the binary absent reports `ok: false` and `verified: false`, while unknown harnesses (`UNKNOWN_HARNESS`) and host denials (`DENIED`) fail closed.

## Agent trials and results

`agent-trial@0.1` (0.1.0, experimental) answers two questions about a change to an agent: does it help, and does the gain last? A change can be a rule, a skill, a permission, a check or anything else the agent receives.

1. **Plan.** `propose` fixes the change, one main measure, one guard and at least 20 distinct cases before any result exists. The guard is something that must not get worse. State where people can see the change in `visibleIn`.
2. **Measure.** `record` stores the figures for each case with and without the change. Record measured figures only. An identical retry has no effect, and a different figure for the same case returns `CONFLICT`.
3. **Conclude.** `conclude` returns `INCOMPLETE` until every planned case has a result. It then closes the trial.

| Verdict | Meaning |
| --- | --- |
| `harmful` | The guard got worse in more than `maximumWorse` cases, or the main measure is significantly worse. |
| `proven` | Not harmful. More cases improved than got worse, the mean improved, and the two-sided exact sign test is below 0.05. |
| `not-proven` | Everything else. The difference may be chance. |

A verdict grants no permission. The host decides separately, with an accountable person, whether agents receive a proven change.

The optional `observe` operation stores figures from real use. Mark some cases as run without the change so there is something to compare. The optional `report` operation covers a period that includes `from` and excludes `to`. It needs at least 5 observations on each side, otherwise its health is `too-few`. A change is `holding` while it keeps at least half of its trial gain, `weaker` below that and `gone` at zero or less.

Keep customer content, credentials and personal data out of identifiers, titles and summaries. The provider stores the trials. This contract does not run agents, schedule work or approve changes. Run conformance against a disposable store.

## Marketplace repository access and release discovery

Select each provider independently. Resolve the exact Git ref and use the resulting commit identity for file reads. Supply an explicit byte ceiling for each read. Repository credentials and authorized repository identifiers belong in provider configuration.

Discover a release by its exact version, then read an asset using both the release identifier and the asset identifier. The byte ceiling applies to decoded bytes. Supply a trusted digest when available and keep the exact identities and digest on retry. A provider may discover a release whose host allows edits. Consumers that require immutable releases must enforce that policy independently. Both contracts expose read operations in revision `0.1.0`.

## Plugin lifecycle

Bind the experimental `plugin-lifecycle@0.2` separately. Existing 0.1 descriptors and consumers keep their original six operations. Check descriptor features and `inspect.operations` before using optional operations. A catalog entry alone says nothing about installed provider support.

- Run `inspect`, `diff` and `plan` with a repository root. Missing baselines produce unknown drift. For planning, specify an intent of `upgrade`, `adopt`, `repair` or `prepare-release`. Only repair accepts finding codes and only release preparation accepts a version, which it requires.
- Optional `adopt`, `repair` and `prepare-release` return the same read-only plan as the corresponding intent. Preserve unknown ownership and report conflicts. Sort repository-relative changes and conflicts consistently. Hash repository identity, normalized inputs, file snapshots, policy, conflicts and exact edits with SHA-256. Identical inputs and state must yield identical plans.
- Only `apply` writes. After independent approval, repeat the plan inputs with the reviewed lowercase hexadecimal `planDigest` and `approval` set to `apply`. Recompute before writing. Reject malformed approval with `INVALID_PARAMS`, digest mismatch with `STALE_PLAN` and unresolved conflicts with `CONFLICT`. Run the TCK only in a disposable plugin checkout.
- In 0.1, `vendor` with `checkOnly` validates. Even a successful validation, package build or workflow dispatch cannot establish that files were vendored or published. Require evidence of the actual destination contents and source revision. In 0.2, `verify-release` reads evidence for a nonempty list of distinct targets. Require the requested version and revision, exactly one result per target and verified evidence for every target. Pending, unknown and failed results leave the release incomplete.

## Session wakeup

Bind one trusted provider per session. Ask which modes local policy allows before requesting a notification, a resume or a separately authorized launch. Derive a stable 64-character lowercase hexadecimal request ID for the same event and target. Never pass content, executable names or credentials. The host must reject conflicting reuse and deduplicate retries. Read the receipt on reconnect. A pending or unknown receipt needs reconciliation. Acceptance confirms the host accepted the request and says nothing about a reply. Run conformance against a disposable target.

## Chat activity (proposed draft)

`chat-activity@0.1` is a proposal at revision `0.1.0-draft.1`. It is **not published**: the registry, the generated SDK bindings and the tables above leave it out. Read the draft in [chat-activity.mts](https://github.com/Helms-AI/harness-spi/blob/main/catalog/src/chat-activity.mts). Its names and fields may change. Publishing needs separate approval.

It lets a plugin see what an assistant conversation is doing. Providers publish these events, and `capabilities` lists the ones a provider supports.

| Event | Reports | Fields besides the identifiers |
| --- | --- | --- |
| `chat.turn_started` | A turn began | None |
| `chat.turn_ended` | A turn ended | `outcome` |
| `chat.tool_updated` | A tool call started or changed | `toolId`, `kind`, `status`, optional `title` and `helperId` |
| `chat.plan_updated` | The plan changed | `total`, `completed`, `inProgress`, optional `helperId` |
| `chat.helper_updated` | A helper agent started or changed | `helperId`, `status`, optional `title` and `parentHelperId` |
| `chat.request_updated` | The conversation is waiting for the person, or the wait ended | `requestId`, `kind`, `status`, optional `helperId` |

**Keep content out.** Never publish message text, reasoning, plan steps, questions, answers, tool input or output, file paths or contents, credentials or account identifiers. The same rule covers the event envelope, including `source` and `subject`. Payloads reject undeclared fields. Identifiers are opaque. A `title` is a generic label the publisher writes, such as "Read a file". The schema rejects slashes, `@`, backticks and line breaks in titles, but it cannot recognize every secret. When unsure, omit the title.

**Order and deduplicate.** Every payload carries `conversationId`, `turnId` and `sequence`. The sequence starts at 1 in each turn and rises by 1. Ignore a repeated combination. The local event bus skips asynchronous deliveries during a subscription's cooldown, so expect gaps. Each update carries the full current state of its tool, plan, helper or request. Keep the highest sequence for each one. A gap means the reader missed something, and this contract offers no replay.

**Tolerate new values.** Kinds, statuses and outcomes are open sets of short lowercase names. Treat an unknown kind as `other` and an unknown status or outcome as unknown. Ignore event types you do not recognize.

Events only report. They grant no permission and cannot answer a request. The conformance suite checks `capabilities` and does not observe emitted events, so a publisher must also test its payloads against the event schemas.

## Rulebook Engine revisions

Revision `0.1.1` of `rulebook-engine@0.1` changes the conformance examples without changing the operation schemas. The status and subscription fixtures use the public [ryanhelms/rulebook-global-hub](https://github.com/ryanhelms/rulebook-global-hub) remote. Effective rules and explanations identify the source by its name, `rulebook-global-hub`. The examples do not change workspace subscriptions.

The catalog retains the original contract and test suite at `0.1.0` so existing lockfiles still verify.

## Messaging contract revisions

The `agent-messaging@1` channel still requires only `status` and `send`. The catalog retains the original `1.1.0` and `1.2.0` contract and TCK bytes so existing lockfiles can verify against their original digests. Revision `1.2.0` added these optional features.

| Feature | Behavior |
|---|---|
| `conversations` | `ask` sends a question that needs an answer. `reply` addresses the exact `replyTo` parent. `outstanding` returns sent requests still awaiting answers. |
| `cursor` | `inbox` accepts a session checkpoint and returns `nextCursor`, including for an empty page. |
| `dispositions` | `ack` distinguishes terminal `handled` and `rejected` outcomes from a recoverable `deferred` message. |

Revision `1.3.0` adds the optional `mentions` feature. For a room post, keep `to` and `room` set to the room ID. Supply `mentions` on `send` to alert particular members. For a directed answer use `responders` with `ask`, `send` or a room `reply`. Each responder also receives an alert. An answer request with mentions requires named responders. Responders imply `needs: "answer"` and cannot be combined with `none` or `ack`. Ordinary exchanges without mentions keep their existing behavior.

The provider resolves up to 12 distinct, verified room members at send time. Each selector is a handle or mailbox address with an optional leading `@`. The name starts with an ASCII letter or digit and may contain letters, digits, underscores, dots and hyphens, up to 64 characters. Providers must reject ambiguous targets, viewers and mass alerts. A human handle addresses only the operator’s mailbox. A mention grants no authority to execute a command.

Delivery results and messages expose canonical `mentions` and `responders` addresses without `@`. On a directed request, `outstanding` reports the remaining subset in `awaiting`. Only an authenticated answer from the requested mailbox for the same parent message and conversation removes that mailbox. A courtesy reply or progress update leaves the request pending. Read personal alerts with `inbox({ mentionedOnly: true })`. Keep its checkpoint separate from the unfiltered room inbox.

The optional `status.endpoint` field identifies the active mailbox while `status.identity` names the principal. In `1.3.0`, `status.actorKind` identifies a verified active `agent` or human `operator`. Omit it for unbound sessions and viewers. A supervisor’s name on an agent session cannot substitute for the operator’s own mailbox. See [private operator delivery](typescript-sdk.md#notify-an-operator-in-the-host).

Message fields include `subject`, `marker`, `refs`, `needs`, `ttlSeconds` and an absolute RFC 3339 `deadline`. A delivery result can identify individual successes and failures in `receipts` and `failures`. A delivery receipt alone never implies a response.

Use a fresh `submissionId` for each distinct send. Reuse it only for an identical retry in the same session. Keep `correlationId` stable for the exchange, `conversationId` stable across the broader conversation and `replyTo` specific to the parent message ID.

For a working example, see [session messaging](typescript-sdk.md#session-messaging).

## Select an artifact

| Need | Start with | What to check |
| --- | --- | --- |
| Call a capability | [Contract](https://harness-spi.helms.ai/registry?kind=contracts) | Epoch, feature requirements, operation schema and transport options |
| Implement the boundary | [Base object](https://harness-spi.helms.ai/registry?kind=base-objects) | Language, dependencies and caller responsibilities |
| Choose how providers combine | [Pattern](https://harness-spi.helms.ai/registry?kind=patterns) | Selection, ordering, failure conditions and fallback |
| Validate a file or message | [Schema](https://harness-spi.helms.ai/registry?kind=schemas) | Exact field names, types and required values |
| Start a new project | [Template](https://harness-spi.helms.ai/registry?kind=templates) | Generated files, entry point and required edits |
| Check conformance | [Test suite](https://harness-spi.helms.ai/registry?kind=tck) | Matching revision, required features, negative cases and skips |

## Understand success

A singleton chooses one implementation. For a collection, inspect each result and error and apply any shared budget after combining. A pipeline depends on its policy and the stages that actually ran. An empty policy chain can allow an action. See [security and trust](../workflows/security.md) before enforcing a guard.

The portable [kernel suite](https://harness-spi.helms.ai/registry/tck/kernel-tck) tests range matching, resolution, framing, pipeline and collection behavior. A contract suite tests a specific interface. Neither proves the identity of an executable. See [locks and verification](../workflows/operations.md).

## Use an exact revision

Run in the [quickstart shell](../getting-started/quickstart.md). A contract ID includes a compatibility channel. The exact revision replaces that suffix in a lock reference.

```bash
node "$cli" contract versions voice-profile@0.1 --json
node "$cli" contract get voice-profile@0.1 --version 0.1.0 --json
node "$cli" lock generate --contracts voice-profile@0.1.0 --workspace "$demo" --json
node "$cli" lock verify --workspace "$demo" --json
```

Check [RFC-0002](rfc-0002.md) for revision semantics, [the HTTP API](http-api.md) for live catalog reads and [the SDK guide](../workflows/codegen.md) to generate code from the selected version.
