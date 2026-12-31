import { executionExamples } from '../../../catalog/src/execution-provider.mts';
import type { GeneratedSpiContractRegistry, KnowledgeScope } from '../../../lib/generated-contracts.mts';
import type { OperationNameOf, OperationParamsOf } from '../../../lib/types.mts';

type Core = GeneratedSpiContractRegistry;
type Guides = {
  [K in keyof Core]: {
    readonly summary: string;
    readonly guide: string;
    readonly inputs: { [Op in OperationNameOf<Core, K>]: OperationParamsOf<Core, K, Op> };
    readonly prompts: { [Op in OperationNameOf<Core, K>]: string };
  };
};
export type SampleParams = { [K in keyof Core]: Guides[K]['inputs'][keyof Guides[K]['inputs']] }[keyof Core];

const scope: KnowledgeScope = {
  scopeRef: 'grant-a', bindingId: 'binding-a', providerId: 'sample-knowledge', contractVersion: '0.1.0',
  purpose: 'example.org/investigate', permittedSources: ['manual'], revision: 'r1',
  expiresAt: '2099-01-01T00:00:00Z', revocationGeneration: 3,
  dimensions: [{ id: 'example.org/team', valueRef: 'team-a', mandatory: true }],
};
type ChangeOperation = Exclude<OperationNameOf<Core, 'project-knowledge@0.1'>, 'lookup' | 'expand' | 'describe'>;
const changeScope = (op: ChangeOperation): KnowledgeScope => ({ ...scope, scopeRef: 'grant-' + op, purpose: 'example.org/' + op });
const inspection = { scope, mode: 'preview', tokenizer: 'utf8-byte', maxTokens: 600 } as const;

// Every operation must have an example matching its generated input type.
// Keep sample requests independent of local registration and provider identities.
export const guides: Guides = {
  'marketplace-repository@0.1': {
    summary: 'Resolve a Git tag or branch and read a file from the resulting commit.',
    guide: 'Resolve an exact ref from an authorized repository. Pass the returned revision and an explicit byte limit when reading a file.',
    inputs: {
      'resolve-ref': { repository: 'fixture', kind: 'tag', ref: 'v1.0.0' },
      'read-file': { repository: 'fixture', revision: 'git:sha1:9a0b6481c6de895c9902be05fb7379aabbb4077e', path: 'hello.txt', maxBytes: 1024 },
    },
    prompts: {
      'resolve-ref': 'Resolve tag v1.0.0 in the fixture repository to an exact commit.',
      'read-file': 'Read hello.txt from the resolved fixture commit, up to 1024 bytes.',
    },
  },
  'marketplace-release@0.1': {
    summary: 'Find an exact release and read an asset with size and integrity checks.',
    guide: 'Discover the exact version from the configured source. Pass its release and asset identities to the read operation. Supply an expected digest from a trusted manifest when available.',
    inputs: {
      'find-release': { source: 'fixture', version: 'v1.0.0' },
      'read-asset': {
        source: 'fixture', version: 'v1.0.0', releaseId: 'release-1', assetId: 'asset-1', maxBytes: 1024,
        expectedSha256: '2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824',
      },
    },
    prompts: {
      'find-release': 'Find release v1.0.0 in the fixture source and list its assets.',
      'read-asset': 'Read the fixture asset with the supplied SHA-256 and a 1024-byte limit.',
    },
  },
  'harness-discovery@1': {
    summary: 'Find installed coding harnesses and their configuration directories.',
    guide:
      'Start with detect to list available harnesses. Resolve homes only for the harnesses you need. For a workspace scan, supply a project scope and a repository root. A missing directory can be a valid result.',
    inputs: {
      detect: { scope: 'global' },
      'resolve-homes': {},
      'get-harness': { id: 'sample-editor' },
      scan: { scope: 'project', repoRoot: '.' },
    },
    prompts: {
      detect: 'Find the coding harnesses installed on this machine.',
      'resolve-homes': 'Show me the configuration directories for my harnesses.',
      'get-harness': 'Look up the harness named sample-editor and show me its details.',
      scan: 'Scan the current project for harness settings and configuration files.',
    },
  },
  'policy-guard@1': {
    summary: 'Evaluate commands, network requests and file writes before allowing an action.',
    guide:
      'Check the expected guards are present and enabled first. An empty chain can return allow. Inspect the verdict separately from transport success, prompt on ask and stop on deny. A verdict never provides operating system isolation.',
    inputs: {
      'evaluate-command': { command: 'git status', cwd: '.' },
      'evaluate-network': { url: 'https://example.com', method: 'GET' },
      'evaluate-file-write': { path: 'docs/index.md' },
    },
    prompts: {
      'evaluate-command': 'Check whether policy lets me inspect the status of this Git repository. Don’t run the check itself.',
      'evaluate-network': 'Check whether policy permits a GET request to https://example.com without sending it.',
      'evaluate-file-write': 'Check whether policy permits editing docs/index.md without modifying the file.',
    },
  },
  'harness-catalog@1': {
    summary: 'Collect declarative definitions of supported harnesses from multiple sources.',
    guide:
      'Use list-definitions to learn what a harness looks like. For actual installation status, call Harness Discovery. Decide how to handle overlapping definitions and report contributor failures separately.',
    inputs: { 'list-definitions': {} },
    prompts: { 'list-definitions': 'List the available harness definitions from all catalog contributors.' },
  },
  'context-provider@1': {
    summary: 'Gather ranked context snippets from independent contributors.',
    guide:
      'Supply maxTokens to each contributor, then apply a shared budget after merging. Each call can return its own full allowance. Preserve source information so a consumer can explain why a snippet was retained.',
    inputs: { collect: { repoRoot: '.', maxTokens: 500 } },
    prompts: { collect: 'Collect context for this repository with a limit of 500 tokens per contributor.' },
  },
  'session-wakeup@1': {
    summary: 'Ask a bound session for attention and inspect its receipt.',
    guide: 'Check enabled modes first. Keep the same opaque identifier on retry. Only the local host can authorize a launch. An accepted request does not prove that work occurred.',
    inputs: {
      capabilities: {},
      wake: { requestId: 'a'.repeat(64), mode: 'notify' },
      status: { requestId: 'a'.repeat(64) },
    },
    prompts: {
      capabilities: 'List the wake modes enabled for this session.',
      wake: 'Send one notification to the bound test session.',
      status: 'Read the receipt for that notification.',
    },
  },
  'agent-messaging@1': {
    summary: 'Inspect transport status and send structured messages to an agent or room.',
    guide:
      'Check connected before sending and delivered afterward. With mentions support, keep the room as the audience, alert selected members and name responders for answers. Use mentionedOnly for personal inbox reads with a separate cursor. Reply to the exact parent ID. Check outstanding for pending responders. Reuse a submission ID only for an identical retry.',
    inputs: {
      status: {},
      send: { to: 'example-recipient', body: 'Review complete', correlationId: 'review-42' },
      inbox: { limit: 10, mentionedOnly: true },
      rooms: { includeArchived: false, limit: 20 },
      peers: { status: 'online', limit: 10 },
      ack: { messageId: 'message-42', status: 'handled' },
      ask: {
        to: 'review',
        room: 'review',
        body: 'Which version should I target?',
        mentions: ['@reader'],
        responders: ['@reviewer'],
        correlationId: 'review-42',
        submissionId: 'question-42',
      },
      reply: { replyTo: 'message-42', body: 'Use version 1.2.', correlationId: 'review-42' },
      outstanding: {},
      'webhook-verify': { payload: '{"event":"ping"}', signature: 'example-signature' },
    },
    prompts: {
      status: 'Check whether the messaging transport is connected.',
      send: 'Send “Review complete” to example-recipient using review-42 as the correlation ID.',
      inbox: 'Show up to ten inbox messages that mention me.',
      rooms: 'Show up to 20 rooms, excluding archived ones.',
      peers: 'List up to ten peers who are online.',
      ack: 'Mark message-42 as handled.',
      ask: 'Ask the review room “Which version should I target?” Mention @reader and request an answer from @reviewer. Use correlation ID review-42 and submission ID question-42.',
      reply: 'Reply to message-42 with “Use version 1.2.” and correlation ID review-42.',
      outstanding: 'Which requests are still waiting for a reply?',
      'webhook-verify': 'Check the signature example-signature against the webhook payload {"event":"ping"}.',
    },
  },
  'voice-profile@0.1': {
    summary: 'Read style guidelines, generate writing instructions and transform or audit text.',
    guide:
      'Read the profile to inspect tone and readability targets. Use render-directives for prompt instructions. For deterministic rewriting, require the transform-text feature and inspect transformedText and metrics on the result.',
    inputs: {
      'get-profile': {},
      'render-directives': { audience: 'developer', channel: 'docs', task: 'Explain how to verify a build.' },
      'transform-text': { text: 'Prior to deployment, utilize the verification script.' },
      'audit-text': { text: 'Utilize the verification script prior to deployment.' },
    },
    prompts: {
      'get-profile': 'Show the active writing style and readability targets.',
      'render-directives': 'Create style instructions for developer documentation explaining how to verify a build.',
      'transform-text': 'Rewrite “Prior to deployment, utilize the verification script.” in the active style.',
      'audit-text': 'Check “Utilize the verification script prior to deployment.” against the active writing profile.',
    },
  },
  'rulebook-engine@0.1': {
    summary: 'Read effective workspace rules and inspect synchronization status.',
    guide:
      'Check status before reading merged rules. Use explain to trace a rule back to its source. For a preview of pending changes, use sync with checkOnly. Review a source before subscribing.',
    inputs: {
      status: { repoRoot: '.' },
      'effective-rules': { repoRoot: '.', scope: 'merged' },
      sync: { repoRoot: '.', checkOnly: true },
      subscribe: { source: 'example-rules', repoRoot: '.' },
      explain: { ruleId: 'strict-typing', repoRoot: '.' },
    },
    prompts: {
      status: 'Check the rule configuration and synchronization status of this repository.',
      'effective-rules': 'Show the merged rules that apply in this repository.',
      sync: 'Check the repository for rule changes without writing any files.',
      subscribe: 'Subscribe this test repository to the example-rules source.',
      explain: 'Explain where the strict-typing rule in this repository comes from.',
    },
  },
  'secret-provider@0.1': {
    summary: 'Discover secret names and resolve a selected set of environment values.',
    guide:
      'Start with health, then list names in a narrow namespace. Resolve only the names required at the point of use. Keep returned values out of transcripts, traces and stored examples. Preview provisioning in a test target first.',
    inputs: {
      'resolve-env': { names: ['DEMO_TOKEN'], namespace: 'example' },
      'list-names': { namespace: 'example', prefix: 'DEMO_' },
      provision: { names: ['DEMO_TOKEN'], target: 'example', dryRun: true },
      health: { namespace: 'example' },
    },
    prompts: {
      'resolve-env': 'Resolve DEMO_TOKEN in the example namespace. Keep the value out of logs and chat.',
      'list-names': 'List secret names starting with DEMO_ in the example namespace. Keep all values private.',
      provision: 'Preview provisioning DEMO_TOKEN to the example target without making changes or revealing its value.',
      health: 'Check the health of the example namespace without exposing secrets.',
    },
  },
  'dlp-sanitizer@0.1': {
    summary: 'Scan payloads for sensitive data and apply redactions in sequence.',
    guide:
      'Check all mandatory stages are present before processing. An empty chain may return the original input unchanged. Inspect the decision and stage errors, then use only the sanitized result. Never log original sensitive text.',
    inputs: {
      'scan-payload': { text: 'Sample input', direction: 'egress' },
      'redact-payload': { text: 'Sample input', replacement: '[REDACTED]', direction: 'egress' },
    },
    prompts: {
      'scan-payload': 'Check the outgoing text “Sample input” for sensitive data.',
      'redact-payload': 'Replace sensitive data in the outgoing text “Sample input” with [REDACTED].',
    },
  },
  'agent-invocation@0.1': {
    summary: 'Discover available targets and request a turn on one or several agents.',
    guide:
      'Check readiness with list-targets. Use invoke-turn for one target or fanout for several. Limit concurrency and inspect individual outcomes. Set a timeout and enforce access controls in the target runtime.',
    inputs: {
      'list-targets': { includeUnavailable: false },
      'invoke-turn': { target: 'example-a', prompt: 'Summarize changes', readOnly: true },
      fanout: {
        targets: ['example-a', 'example-b'],
        prompt: 'Summarize changes',
        readOnly: true,
        maxConcurrency: 2,
      },
      'list-sessions': { limit: 10 },
    },
    prompts: {
      'list-targets': 'List only the agent targets available now.',
      'invoke-turn': 'Ask example-a to summarize changes in read-only mode.',
      fanout: 'Ask example-a and example-b to summarize changes in read-only mode. Run up to two requests at once.',
      'list-sessions': 'Show up to ten agent sessions.',
    },
  },
  'plugin-lifecycle@0.2': {
    summary: 'Review local changes and verify release evidence.',
    guide: 'Check supported operations with inspect. Review conflicts and changes before approving a plan. The apply example uses a deliberately stale digest. Verify each publication target independently.',
    inputs: {
      inspect: { repoRoot: '.' },
      diff: { repoRoot: '.' },
      plan: { repoRoot: '.', intent: 'upgrade' },
      adopt: { repoRoot: '.' },
      repair: { repoRoot: '.', findingCodes: ['VERSION_DRIFT'] },
      'prepare-release': { repoRoot: '.', version: '1.0.0' },
      apply: { repoRoot: '.', intent: 'upgrade', planDigest: 'f'.repeat(64), approval: 'apply' },
      'verify-release': { repoRoot: '.', version: '1.0.0', revision: 'a'.repeat(40), targets: ['marketplace'] },
    },
    prompts: {
      inspect: 'List supported operations and adoption state.',
      diff: 'Compare files with the local baseline.',
      plan: 'Preview an upgrade.',
      adopt: 'Preview adoption without editing files.',
      repair: 'Preview a version drift repair.',
      'prepare-release': 'Preview local changes for version 1.0.0.',
      apply: 'Confirm that a stale approval is rejected in a disposable checkout.',
      'verify-release': 'Check marketplace provenance for this version and revision.',
    },
  },
  'plugin-lifecycle@0.1': {
    summary: 'Audit a repository and check deployment configuration, versions and vendored files.',
    guide:
      'Audit a clean checkout and validate its configuration. Request a dry run for changes that support it. Inspect proposed edits and confirm the repository root before invoking operations that write files.',
    inputs: {
      audit: { repoRoot: '.', strict: true },
      scaffold: { name: 'sample-project', dir: './sample-project' },
      'validate-deploy': { repoRoot: '.', siteDir: 'site' },
      'configure-deploy': { repoRoot: '.', dryRun: true },
      'bump-version': { repoRoot: '.', version: '0.2.0', dryRun: true },
      vendor: { repoRoot: '.', checkOnly: true },
    },
    prompts: {
      audit: 'Run a strict plugin audit of this checkout.',
      scaffold: 'Create a starter plugin called sample-project in ./sample-project.',
      'validate-deploy': 'Validate the deployment settings for the site directory in this repository.',
      'configure-deploy': 'Preview the deployment configuration for this repository without writing changes.',
      'bump-version': 'Preview changing this plugin to version 0.2.0 without modifying files.',
      vendor: 'Check whether the vendored files match this checkout without rewriting them.',
    },
  },
  '@helms-ai/harness-auth@1': {
    summary: 'Inspect authentication state, OAuth expiry metadata, silent token refresh, sign-in, and sign-out across AI coding harnesses without exposing raw secrets.',
    guide: 'Query capabilities first to check supported authentication methods and whether simultaneous active methods are permitted. Read status for non-secret token expiry metadata and attempt silent refresh before prompting for interactive re-authentication.',
    inputs: {
      capabilities: { harnessId: 'sample-harness' },
      status: { harnessId: 'sample-harness', profileId: 'default' },
      'sign-in': { harnessId: 'sample-harness', method: 'oauth' },
      refresh: { harnessId: 'sample-harness', profileId: 'default' },
      'sign-out': { harnessId: 'sample-harness', profileId: 'default' },
    },
    prompts: {
      capabilities: 'Inspect supported authentication methods and refresh flags for sample-harness.',
      status: 'Check non-secret authentication state and token expiry metadata for sample-harness.',
      'sign-in': 'Initiate OAuth sign-in for sample-harness and verify the resulting session state.',
      refresh: 'Attempt silent token renewal for sample-harness and inspect the refresh outcome.',
      'sign-out': 'Sign out the default profile for sample-harness and verify the signed-out state.',
    },
  },
  '@helms-ai/harness-lifecycle@1': {
    summary: 'Inspect installation origin and version, install, update, and remove AI coding harnesses with mandatory post-condition verification.',
    guide: 'Call inspect to detect the package manager or manual installation origin and check capabilities before requesting install, update, or remove. Every mutating operation verifies post-condition installation state rather than trusting exit code zero alone.',
    inputs: {
      inspect: { harnessId: 'sample-harness' },
      install: { harnessId: 'sample-harness' },
      update: { harnessId: 'sample-harness' },
      remove: { harnessId: 'sample-harness' },
    },
    prompts: {
      inspect: 'Inspect installation origin, version, and lifecycle capabilities for sample-harness.',
      install: 'Install sample-harness via its verified origin and confirm installed=true.',
      update: 'Update sample-harness using its detected installation origin and verify the new version.',
      remove: 'Remove sample-harness via its detected origin and verify absence afterward.',
    },
  },
  'execution-provider@0.1': {
    summary: 'Reserve a spending limit and authorize one execution owner at a time.',
    guide: 'Use only a disposable authority for these examples. A missing acknowledgment requires a read-only lookup. Every worker effect requires a current fence and enough reserved liability.',
    inputs: executionExamples,
    prompts: {
      capacity: 'Check availability and the remaining shared budget.',
      reserve: 'Reserve the maximum cost before dispatch.',
      release: 'Fence the original owner at the verified cursor.',
      claim: 'Compare the approved release and activate one successor.',
      effect: 'Apply the approved action once under the new fence.',
      commit: 'Verify final evidence and account for measured charges.',
      receipt: 'Read the authenticated commitment without replaying the action.',
      reconcile: 'Resolve an uncertain response without resubmitting the request.',
    },
  },
  'project-knowledge@0.1': {
    summary: 'Look up cited decisions within a project and request details with a fresh permission check.',
    guide: 'Use the selected provider and a live scope issued by the host for each operation. The examples use a disposable grant. Inspecting a decision leaves its ranking unchanged. Only request changes or sharing with separate approval.',
    inputs: {
      describe: {},
      lookup: { ...inspection, query: 'retry' },
      expand: { ...inspection, ref: 'lesson-1' },
      ingest: {
        scope: changeScope('ingest'), requestId: 'add', card: {
          ref: 'lesson-2', kind: 'example.org/decision', sourceId: 'manual', revision: 'r1', owner: 'author',
          evidenceState: 'proposed', observedAt: '2026-01-01T00:00:00Z', freshness: 'current',
          summary: 'Retry only after checking delivery.', evidenceRef: 'review-1',
        },
      },
      supersede: { scope: changeScope('supersede'), requestId: 'replace', ref: 'lesson-0', replacementRef: 'lesson-1' },
      withdraw: { scope: changeScope('withdraw'), requestId: 'remove', ref: 'lesson-3' },
      exchange: { scope: changeScope('exchange'), requestId: 'share', ref: 'lesson-1', destinationRef: 'room-a', recipientRef: 'reader-a' },
    },
    prompts: {
      describe: 'List the knowledge kinds, permissions and operations this provider supports.',
      lookup: 'Inspect the manual for retry guidance within the approved budget.',
      expand: 'Recheck my access and show the details for lesson-1.',
      ingest: 'Record the retry proposal from the approved manual as lesson-2.',
      supersede: 'Replace lesson-0 with the approved decision in lesson-1.',
      withdraw: 'Remove lesson-3 from future searches and detail requests.',
      exchange: 'Prepare a reference to lesson-1 for reader-a in room-a without sending its contents.',
    },
  },
  'agent-trial@0.1': {
    summary: 'Test a change to an agent on the same cases with and without it, then check that the gain lasts.',
    guide: 'Call propose before any result exists. Record a measured pair for every planned case, then call conclude. A person decides separately whether agents receive a proven change. If the provider supports it, use observe and report to check real use.',
    inputs: {
      list: { state: 'collecting' },
      read: { trialId: 'read-log-first' },
      propose: {
        trialId: 'read-log-first', title: 'Read the error log first', subject: 'sample-agent',
        change: { kind: 'rule', summary: 'Read the error log before editing a file.', contract: 'rulebook-engine@0.1' },
        measure: { name: 'Time to a fix', unit: 'minutes', better: 'lower' },
        guard: { measure: { name: 'Failed checks', unit: 'checks', better: 'lower' }, maximumWorse: 0 },
        visibleIn: 'The delivery note names the log line that explains the fault.',
        cases: Array.from({ length: 20 }, (_, index) => `case-${index + 1}`),
      },
      record: { trialId: 'read-log-first', results: [{ caseId: 'case-1', without: 30, with: 20, guardWithout: 0, guardWith: 0 }] },
      conclude: { trialId: 'read-log-first' },
      observe: { trialId: 'read-log-first', observation: { caseId: 'use-1', applied: true, value: 21, at: '2026-02-02T00:00:00Z' } },
      report: { trialId: 'read-log-first', from: '2026-02-01T00:00:00Z', to: '2026-02-08T00:00:00Z' },
    },
    prompts: {
      list: 'List the agent trials that still need results.',
      read: 'Show the plan, results and conclusion of the read-log-first trial.',
      propose: 'Plan a trial on 20 fixed cases to see if reading the error log first shortens the time to a fix.',
      record: 'Record the measured figures for case-1 in the read-log-first trial.',
      conclude: 'Close the read-log-first trial and tell me if the gain is proven.',
      observe: 'Record 21 minutes for use-1, which ran with the change.',
      report: 'Compare the first week of February with and without the change.',
    },
  },
};
