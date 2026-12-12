---
type: Reference
title: TypeScript SDK & Pluggable Client
description: Strict TypeScript (.mts) HarnessSpiClient<TRegistry>, declaration-mergeable SpiContractRegistry, generic consumer ports, abstract provider base classes, and pluggable transports, pipeline strategies, middleware, URI handlers, and validation rules.
status: stable
tags: [reference, typescript, sdk, client, generics, ioc, extensibility]
generated:
  by: harness-spi/0.9.0
  at: "2026-12-12T16:13:00Z"
stale_after: "2027-06-12T00:00:00Z"
---

# TypeScript SDK & Pluggable Client

Harness SPI is written in **strict, zero-runtime-dependency TypeScript (`.mts`)** targeting Node `>=22.18` native erasable TypeScript execution (`strict: true`, `noUncheckedIndexedAccess: true`, `noImplicitOverride: true`, `verbatimModuleSyntax: true`, `erasableSyntaxOnly: true`).

## Flagship Client & Fluent Builder

```ts
import { HarnessSpiClient } from 'harness-spi/client';

const spi = HarnessSpiClient.builder()
  .withWorkspace(process.cwd())
  .withCaller('my-plugin@1.0.0')
  .build();

// Strongly-typed Singleton Port (compile-time params & return type inference)
const discovery = spi.singleton('harness-discovery@1', { contractRange: '^1.0.0' });
const res = await discovery.invoke('detect', { scope: 'global' });
console.log(res.result?.detectedIds);
```

## Session messaging

`MessagingPort` requires [messaging contract](contracts-and-registry.md#messaging-contract-revisions) `^1.2.0` with `status`, `send`, `inbox`, `ack`, `conversations`, `cursor` and `dispositions`. It fails if those capabilities are missing. For older providers use `spi.singleton('agent-messaging@1', { requiredFeatures: ['status', 'send'] })` and check features before using optional operations.

```ts
import { randomUUID } from 'node:crypto';
import { HarnessSpiClient, MessagingPort } from 'harness-spi/client';

const client = new HarnessSpiClient();
const messages = new MessagingPort(client.container);
const question = await messages.ask({
  to: 'reviewer',
  body: 'Which version should I target?',
  submissionId: randomUUID(),
  correlationId: randomUUID(),
  conversationId: randomUUID(),
});
if (!question.ok || !question.result?.delivered) throw new Error('Check the delivery outcome');
const pending = await messages.outstanding();
```

A receiver can answer with `messages.reply({ replyTo: parentId, body: 'Use version 1.2.' })`. Use `messages.ack({ messageId: parentId, status: 'deferred' })` to postpone handling. Read the pending inbox again without a cursor to revisit deferred messages.

### Notifications and recovery

Feed newline-delimited CloudEvents from a trusted local provider to the receiving harness. Each event must have `specversion: "1.0"`, `contract: "agent-messaging@1"`, `type: "message.received"`, `source`, `id` and `data` containing `id`, `from` and optionally `room`. The event is a hint. The receiver always retrieves authorized message content from the active session.

```ts
import { createInterface } from 'node:readline';
import { HarnessSpiClient, MessagingPort } from 'harness-spi/client';

const client = new HarnessSpiClient();
const messages = new MessagingPort(client.container);
let cursor: string | undefined;
const limit = 20;
for await (const line of createInterface({ input: process.stdin })) {
  const event: unknown = JSON.parse(line);
  // Use only if local event subscribers should be notified.
  messages.notify(event, client.events);
  let page = await messages.onMessageReceived(event, { cursor, limit });
  while (true) {
    if (!page.ok || !page.result?.nextCursor) throw new Error('Could not read inbox');
    for (const message of page.result.messages) console.log(message.id);
    cursor = page.result.nextCursor;
    if (page.result.messages.length < limit) break;
    page = await messages.readChanges({ cursor, limit });
  }
}
```

The host should handle malformed lines, persist a checkpoint per session only after processing the page, and call `readChanges` on startup and reconnect. Local subscribers can coalesce notifications. `notify` forwards only message identifiers, sender and optional room to the local event bus. Where supported, the receiving harness can refresh context with `client.collection('context-provider@1').invoke('collect', { maxTokens: 256 })`. The harness decides when to wake an agent.

### Session-bound Unix transport

A trusted launcher generates 32 random bytes per session and supplies the lowercase hex string as `HARNESS_SPI_SESSION_BINDING` to the client and the matching session server. Never store it in a descriptor. Exec providers and local event subscribers do not inherit the key. Use an owner-only socket directory. Configure `ipc.sessionBound: true` for a direct Unix descriptor or `transports.ipc.sessionBound: true` for hybrid routing. Both use the unsuffixed base `socketPath`.

The runtime appends a dot and the first 16 hex characters of SHA-256 over the UTF-8 key string to that path. The request carries `context.traceId` with Unix milliseconds, an underscore and 16 random bytes in hex. `context.sessionBinding` is HMAC-SHA256 in lowercase hex using that UTF-8 key. Its input joins the contract, operation, trace ID and compact JSON params with newlines and no trailing newline. For the proof only, normalize the JSON encoding of HTML punctuation and Unicode line and paragraph separators to match Go’s HTML escaping. The TypeScript provider validates freshness within 60 seconds and rejects reused nonces before dispatch.

An unbound messaging Unix socket is ineligible. Hybrid clients can select exec before a write or after a verified pre-dispatch session mismatch. A lost response after dispatch stops automatic replay, including in warm workers. Check the outcome before retrying. Pass an identical submission and stable key if a retry is necessary.

### Live exchange verification

`verifyMessagingExchange` from `harness-spi/tck` is an explicit, side-effecting test. Supply two distinct, registered sandbox sessions with empty inboxes. For example, `await verifyMessagingExchange({ sender, recipient, to: 'reviewer' })` takes two `MessagingPort` instances and the recipient principal. It sends a real question, repeats the submission, checks the inbox checkpoint and deferral, replies, and verifies correlation, completed acknowledgments and outstanding requests. Ordinary descriptor verification does not perform this exchange.

## Open Declaration-Mergeable Contract Registry

Third-party contracts can extend `SpiContractRegistry` (either via a custom interface extending `SpiContractRegistry` or via `declare module 'harness-spi/types'`) so `spi.singleton(...)`, `spi.collection(...)`, `spi.pipeline(...)`, and `spi.events.create(...)` infer exact operation params, results, and event payloads at compile time.

## Extension Base Classes (IoC & Inheritance)

| Base Class / Interface | Package Subpath | Extension Purpose |
| --- | --- | --- |
| `HarnessSpiClient<TRegistry>` / `HarnessSpiClientBuilder<TRegistry>` | `harness-spi/client` | Unified extensible client uniting container, URI resolver, catalog, validator, TCK, and typed event bus |
| `SpiContractPort<T>` (`SingletonPort`, `CollectionPort`, `PipelinePort`) | `harness-spi/ports` | Generic constructor-injectable consumer ports with `.withFallback(...)` and `.explain()` |
| `SpiProviderBase<T>` (`ExecProviderBase`, `StaticProviderBase`, `HybridProviderBase`) | `harness-spi/provider` | Type-safe provider base classes with automatic FIFO NDJSON `serveStdio()`, `handleEnvelope()`, and `UNSUPPORTED_OP` |
| `SpiTransport<TConfig>` | `harness-spi/transports` | Register custom transport protocols (e.g., NATS, gRPC, WASM, in-memory) via `.withTransport(...)` |
| `SpiPipelineStrategy<TResult>` | `harness-spi/strategies` | Register custom pipeline reducers (e.g., quorum vote, weighted score) alongside `fail-fast-deny`, `transform-chain`, and `first-match` |
| `SpiInvocationMiddleware` | `harness-spi/strategies` | Chain-of-responsibility interceptors (tracing, metrics, retries, `CircuitBreakerMiddleware`) via `.withMiddleware(...)` |
| `SpiUriSchemeHandler` | `harness-spi/uri` | Register custom Contract URI schemes (e.g., `mem://`, `oci://`, `git://`) via `.withUriHandler(...)` |
| `SpiValidationRule<TSubject>` | `harness-spi/validators` | Plug custom org governance rules into `SpiValidator` via `.withContractValidationRule(...)` |
| `SemverVersion` / `SemverRange` | `harness-spi/semver` | Immutable Option C SemVer 2.0.0 value objects with `.epoch()`, `.satisfies()`, and `.compareTo()` |
