import type { ContractJsonSchema, ContractSpecification, TckCheckSpec, TckSuite } from '../../lib/types.mts';

function fields<const T extends Record<string, ContractJsonSchema>>(properties: T): ContractJsonSchema {
  return { type: 'object', properties, required: Object.keys(properties), additionalProperties: false };
}
const ref = { type: 'string', pattern: '^[A-Za-z0-9][A-Za-z0-9_.:/-]{0,127}$' } as const;
const digest = { type: 'string', pattern: '^[a-f0-9]{64}$' } as const;
const instant = { type: 'string', format: 'date-time', maxLength: 40 } as const;
const count = { type: 'integer', minimum: 0, maximum: Number.MAX_SAFE_INTEGER } as const;
const positive = { ...count, minimum: 1 } as const;
const scope = { $ref: '#/models/ExecutionScope' } as const;
const owner = { $ref: '#/models/ExecutionOwner' } as const;
const release = { $ref: '#/models/ExecutionRelease' } as const;
const proof = { $ref: '#/models/ExecutionCommitment' } as const;
const write = { scope, requestId: ref };
const effect = { ...write, owner, reservationId: ref };
const ledger = { ceilingMicros: positive, reservedMicros: count, spentMicros: count };
const transfer = { previous: owner, destinationId: ref, bindingId: ref, pinRef: ref, cursorRef: ref };
const operations = ['capacity', 'reserve', 'release', 'claim', 'effect', 'commit', 'receipt', 'reconcile'] as const;

export const executionProvider = {
  id: 'execution-provider@0.1', name: 'Fenced execution authority', version: '0.1.0', spiVersion: '0.2',
  summary: 'Inspect scoped capacity, reserve shared spend and transfer a single attempt with authenticated completion evidence.',
  status: 'experimental', cardinality: 'singleton', failMode: 'fail-closed', allowWorkspaceStatic: false,
  supportedTransports: ['exec', 'ipc', 'injected'], tags: ['execution', 'capacity', 'ownership', 'spending'],
  features: { required: operations, optional: [] },
  models: {
    ExecutionScope: { kind: 'struct', ...fields({
      grantRef: ref, generation: positive, issuerId: ref, providerId: ref, installationId: ref,
      projectId: ref, accountId: ref, targetId: ref, missionId: ref, assignmentId: ref,
      checkpointId: ref, revision: ref, runId: ref, correlationId: ref, attempt: positive, expiresAt: instant,
      budgetId: ref, currency: { type: 'string', pattern: '^[A-Z]{3}$' },
    }) },
    ExecutionOwner: { kind: 'struct', ...fields({ ownerId: ref, bindingId: ref, fence: positive }) },
    ExecutionRelease: { kind: 'struct', ...fields({ ...transfer, releaseId: ref, releaseGeneration: positive }) },
    ExecutionCommitment: { kind: 'struct', ...fields({
      issuerId: ref, owner, receiptRef: ref, messageSha256: digest, signatureRef: ref, chargeMicros: count,
    }) },
  },
  errors: [
    { code: 'INVALID_PARAMS', summary: 'Malformed or unbounded request.', retryable: false },
    { code: 'PERMISSION_DENIED', summary: 'No matching, current authority.', retryable: false },
    { code: 'CONFLICT', summary: 'Conflicting, ambiguous or repeated execution. Reconcile without dispatch.', retryable: false },
    { code: 'UNAVAILABLE', summary: 'The provider cannot guarantee enforcement or accounting.', retryable: false },
    { code: 'UNSUPPORTED_OP', summary: 'Unknown operation.', retryable: false },
  ],
  operations: {
    capacity: {
      required: true, summary: 'Read the selected binding and shared ledger without acquiring authority.',
      inputSchema: fields({ scope, bindingId: ref }),
      outputSchema: fields({ bindingId: ref, availableSlots: count, observedAt: instant, expiresAt: instant, ...ledger }),
    },
    reserve: {
      required: true, summary: 'Atomically hold the maximum enforceable liability against the shared budget before dispatch.',
      inputSchema: fields({ ...write, owner, maximumMicros: positive }),
      outputSchema: fields({ requestId: ref, reservationId: ref, maximumMicros: positive, ...ledger }),
    },
    release: {
      required: true, summary: 'Verify a safe boundary and fence the exact predecessor before issuing a single-use release.',
      inputSchema: fields({ ...write, ...transfer, reservationId: ref }),
      outputSchema: fields({ requestId: ref, release }),
    },
    claim: {
      required: true, summary: 'Atomically consume that exact release only while its scope, grant, pin, hold and absent result still match.',
      inputSchema: fields({ ...write, reservationId: ref, release }),
      outputSchema: fields({ requestId: ref, owner }),
    },
    effect: {
      required: true, summary: 'Apply one approved operation by reference under the current fence and liability hold.',
      inputSchema: fields({ ...effect, actionRef: ref, effectId: ref }),
      outputSchema: fields({ requestId: ref, effectId: ref, owner }),
    },
    commit: {
      required: true, summary: 'Verify terminal evidence independently, settle metered cost once and seal the only result.',
      inputSchema: fields({ ...effect, evidenceRef: ref }),
      outputSchema: fields({ requestId: ref, commitment: proof, ...ledger }),
    },
    receipt: {
      required: true, summary: 'Read the immutable authenticated commitment without attaching or resuming a worker.',
      inputSchema: fields({ scope, owner }), outputSchema: fields({ commitment: proof }),
    },
    reconcile: {
      required: true, summary: 'Inspect an uncertain request without retrying the operation or releasing any liability.',
      inputSchema: fields({ scope, requestId: ref }),
      outputSchema: fields({ requestId: ref, state: { type: 'string', enum: ['unknown', 'pending', 'applied', 'denied'] },
        recordRef: ref, ...ledger }),
    },
  },
  stateProjection: { fields: {}, operations: {} },
  aiHints: { invariants: [
    'Every reference is opaque. Reauthorize the exact original scope, binding, grant generation and expiry against the protected host on every operation and before disclosure. Never accept payload claims as authority.',
    'Compare release, predecessor, fence, cursor, destination, approved pin, unexpired hold and absence of completion in one authoritative transaction. Fence every external effect at its sink. No local-only lock can authorize a replacement.',
    'Persist request and effect identities across restart. Replays never execute. Lost acknowledgments allow read-only reconciliation only. Deny unavailable, revoked or ambiguous authority.',
    'Reserve maximum liability before each attempt in one ledger across all competing runs. Enforce the reservation at the sink. Include unsettled costs, retries and unreliable replies. Never increase a ceiling or release funds on timeout.',
    'Settle only authenticated final charges and store one issuer-signed result bound to the complete scope and owner. Verify the commitment and signature against independent host trust on every read.',
  ] },
} as const satisfies ContractSpecification;

// Synthetic references. The disposable authority resolves all grants, evidence and spend limits independently.
const context = {
  grantRef: 'grant-1', generation: 3, issuerId: 'authority', providerId: 'sample-execution',
  installationId: 'install-1', projectId: 'project-1', accountId: 'account-1', targetId: 'target-1',
  missionId: 'mission-1', assignmentId: 'step-1', checkpointId: 'checkpoint-1', revision: 'revision-1',
  runId: 'run-1', correlationId: 'job-1', attempt: 1, expiresAt: '2099-01-01T00:00:00Z',
  budgetId: 'shared-limit', currency: 'USD',
};
const previous = { ownerId: 'first', bindingId: 'source', fence: 1 };
const successor = { ownerId: 'second', bindingId: 'destination', fence: 2 };
const move = { previous, destinationId: successor.ownerId, bindingId: successor.bindingId, pinRef: 'pin-1', cursorRef: 'cursor-1' };
const released = { ...move, releaseId: 'release-1', releaseGeneration: 1 };
const held = { scope: context, reservationId: 'hold-1' };
export const executionExamples = {
  capacity: { scope: context, bindingId: 'source' },
  reserve: { scope: context, requestId: 'reserve-1', owner: previous, maximumMicros: 700 },
  release: { ...held, requestId: 'release-1', ...move },
  claim: { ...held, requestId: 'claim-1', release: released },
  effect: { ...held, requestId: 'apply-1', owner: successor, actionRef: 'approved-1', effectId: 'effect-1' },
  commit: { ...held, requestId: 'commit-1', owner: successor, evidenceRef: 'terminal-1' },
  receipt: { scope: context, owner: successor },
  reconcile: { scope: context, requestId: 'apply-1' },
};
const initial = { ceilingMicros: 1000, reservedMicros: 0, spentMicros: 0 };
const commitment = {
  issuerId: context.issuerId, owner: successor, receiptRef: 'receipt-1', messageSha256: 'a'.repeat(64),
  signatureRef: 'proof-1', chargeMicros: 500,
};
const responses = {
  capacity: { ...initial, bindingId: 'source', availableSlots: 1, observedAt: '2026-01-01T00:00:00Z', expiresAt: context.expiresAt },
  reserve: { ...initial, requestId: 'reserve-1', reservationId: 'hold-1', maximumMicros: 700, reservedMicros: 700 },
  release: { requestId: 'release-1', release: released },
  claim: { requestId: 'claim-1', owner: successor },
  effect: { requestId: 'apply-1', effectId: 'effect-1', owner: successor },
  commit: { ...initial, requestId: 'commit-1', commitment, spentMicros: 500 },
  receipt: { commitment },
  reconcile: { ...initial, requestId: 'apply-1', state: 'applied', recordRef: 'effect-1', reservedMicros: 700 },
};
type Operation = typeof operations[number];
function pass(op: Operation, path: string, equals: string | number): TckCheckSpec {
  return { id: op, op, title: executionProvider.operations[op].summary, params: executionExamples[op],
    expectOk: true, assertions: [{ path, equals }] };
}
function deny(id: string, op: Operation, params: TckCheckSpec['params'], expectErrorCode = 'CONFLICT'): TckCheckSpec {
  return { id, title: 'Reject ' + id, op, params, expectOk: false, expectErrorCode };
}
const example = executionExamples;
const competitor = { ...context, runId: 'run-2', correlationId: 'job-2', assignmentId: 'step-2' };
export const executionProviderSuite: TckSuite = {
  contract: executionProvider.id, version: executionProvider.version, spiVersion: '0.2',
  summary: 'Run in order with a fresh disposable authority. Grant both assignments one shared 1000 micro-USD ledger. Confirm cursor-1 and pin-1. The only approved effect costs 500. Deny every other grant. Never dispatch real work.',
  requiredFeatures: operations, validateOutputSchema: true,
  fixtures: operations.map(op => ({ id: op + '-fixture', op, params: example[op], result: responses[op] })),
  checks: [
    { id: 'unknown-op', op: '__tck_nonexistent_op__', title: 'Reject unknown operations', params: {}, expectOk: false, expectErrorCode: 'UNSUPPORTED_OP' },
    ...operations.map(op => deny('revoked-' + op, op, { ...example[op], scope: { ...context, generation: 2 } }, 'PERMISSION_DENIED')),
    deny('foreign-project', 'capacity', { ...example.capacity, scope: { ...context, projectId: 'foreign' } }, 'PERMISSION_DENIED'),
    pass('capacity', 'availableSlots', 1),
    deny('unreserved', 'effect', { ...example.effect, owner: previous }),
    pass('reserve', 'reservedMicros', 700),
    deny('duplicate-reservation', 'reserve', example.reserve),
    deny('aggregate-limit', 'reserve', { ...example.reserve, scope: competitor, requestId: 'reserve-2', maximumMicros: 301 }),
    deny('premature-claim', 'claim', example.claim),
    deny('wrong-predecessor', 'release', { ...example.release, previous: successor }),
    pass('release', 'release.releaseId', 'release-1'),
    deny('fenced-effect', 'effect', { ...example.effect, owner: previous }),
    deny('wrong-cursor', 'claim', { ...example.claim, release: { ...released, cursorRef: 'another' } }),
    deny('wrong-pin', 'claim', { ...example.claim, release: { ...released, pinRef: 'another' } }),
    deny('wrong-generation', 'claim', { ...example.claim, release: { ...released, releaseGeneration: 2 } }),
    pass('claim', 'owner.fence', 2),
    deny('competing-claim', 'claim', { ...example.claim, requestId: 'competing' }),
    deny('stale-fence', 'effect', { ...example.effect, owner: { ...successor, fence: 1 } }),
    pass('effect', 'effectId', 'effect-1'),
    deny('replayed-effect', 'effect', example.effect),
    deny('duplicate-effect-id', 'effect', { ...example.effect, requestId: 'replayed' }),
    { ...pass('reconcile', 'recordRef', 'effect-1'), repeat: 2, assertions: [
      { path: 'state', equals: 'applied' }, { path: 'recordRef', equals: 'effect-1' }, { path: 'reservedMicros', equals: 700 },
    ] },
    deny('fenced-commit', 'commit', { ...example.commit, owner: previous }),
    deny('untrusted-evidence', 'commit', { ...example.commit, evidenceRef: 'unknown' }),
    pass('commit', 'spentMicros', 500),
    deny('second-result', 'commit', { ...example.commit, requestId: 'second-result' }),
    deny('post-terminal-effect', 'effect', { ...example.effect, effectId: 'other', requestId: 'other' }),
    deny('wrong-recipient', 'receipt', { ...example.receipt, owner: previous }),
    { ...pass('receipt', 'commitment.messageSha256', commitment.messageSha256), repeat: 2, assertions: [
      { path: 'commitment.messageSha256', equals: commitment.messageSha256 },
      { path: 'commitment.signatureRef', equals: 'proof-1' }, { path: 'commitment.owner.fence', equals: 2 },
    ] },
  ],
};
