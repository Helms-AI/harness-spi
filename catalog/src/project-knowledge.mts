import type { ContractJsonSchema, ContractSpecification, TckSuite } from '../../lib/types.mts';

function fields<const T extends Record<string, ContractJsonSchema>>(
  properties: T, required: readonly (keyof T & string)[] = Object.keys(properties),
): ContractJsonSchema {
  return { type: 'object', properties, required, additionalProperties: false };
}

function list(items: ContractJsonSchema, maxItems: number, minItems = 0): ContractJsonSchema {
  return { type: 'array', items, minItems, maxItems };
}

const ref = { type: 'string', pattern: '^[a-zA-Z0-9][a-zA-Z0-9._:/-]{0,255}$' } as const;
const name = { type: 'string', pattern: '^[a-z0-9][a-z0-9.-]*/[a-z0-9][a-z0-9._-]*$', maxLength: 160 } as const;
const instant = { type: 'string', format: 'date-time' } as const;
const count = { type: 'integer', minimum: 0 } as const;
const text = { type: 'string', minLength: 1, maxLength: 2048 } as const;
const dimension = fields({ id: name, valueRef: ref, mandatory: { type: 'boolean' } });
const scope = fields({
  scopeRef: { ...ref, description: 'Opaque host reference. Resolve against live authority for each operation.' },
  bindingId: ref, providerId: ref, contractVersion: ref, purpose: name,
  permittedSources: list(ref, 64, 1), revision: ref, expiresAt: instant, revocationGeneration: count,
  dimensions: list({ $ref: '#/models/KnowledgeDimension' }, 64, 1),
});
const scopeRef = { $ref: '#/models/KnowledgeScope' } as const;
const contribution = fields({
  id: name, owner: ref, versionRange: { type: 'string', minLength: 1, maxLength: 128 }, dependencies: list(name, 64),
  dimensions: list(name, 64), kinds: list(name, 128), operations: list(ref, 32, 1),
  permissions: list(name, 64), settingsSchemaRef: ref,
  health: { type: 'string', enum: ['healthy', 'degraded', 'unavailable'] },
  failure: { type: 'string', enum: ['omit-optional', 'deny-required'] },
});
const card = fields({
  ref, kind: name, sourceId: ref, owner: ref, revision: ref, observedAt: instant, summary: text,
  freshness: { type: 'string', enum: ['current', 'drifted', 'unknown', 'conflicting'] },
  evidenceState: { type: 'string', enum: ['observed', 'proposed', 'reproduced', 'verified', 'reviewed', 'adopted'] },
  evidenceRef: ref,
}, ['ref', 'kind', 'sourceId', 'owner', 'revision', 'observedAt', 'summary', 'freshness', 'evidenceState']);
const cardRef = { $ref: '#/models/KnowledgeCard' } as const;
const read = {
  scope: scopeRef, maxTokens: { type: 'integer', minimum: 1, maximum: 32768,
    description: 'Token limit for the entire compact serialized operation result, including citations.' },
  tokenizer: ref, mode: { type: 'string', enum: ['read', 'preview', 'explain', 'replay'] },
} as const;
const result = {
  outcome: { type: 'string', enum: ['complete', 'omitted', 'abstained'] },
} as const;
const change = { scope: scopeRef, requestId: ref } as const;
const receipt = fields({ requestId: ref, ref });

export const projectKnowledge = {
  id: 'project-knowledge@0.1', name: 'Scoped Project Knowledge', version: '0.1.0', spiVersion: '0.2',
  summary: 'Discover knowledge contributions and retrieve bounded evidence cards under a live host grant.',
  status: 'experimental', cardinality: 'singleton', failMode: 'fail-closed',
  allowWorkspaceStatic: false, supportedTransports: ['exec', 'ipc', 'injected'],
  tags: ['knowledge', 'context', 'provenance', 'scope'],
  features: { required: ['describe', 'lookup', 'expand'], optional: ['ingest', 'supersede', 'withdraw', 'exchange'] },
  models: {
    KnowledgeContribution: { kind: 'struct', ...contribution },
    KnowledgeDimension: { kind: 'struct', ...dimension },
    KnowledgeScope: { kind: 'struct', ...scope },
    KnowledgeCard: { kind: 'struct', ...card },
  },
  errors: [
    { code: 'INVALID_PARAMS', summary: 'The request or budget is malformed.', retryable: false },
    { code: 'PERMISSION_DENIED', summary: 'The host cannot confirm permission. Reveal no source metadata.', retryable: false },
    { code: 'UNAVAILABLE', summary: 'The requested provider is unavailable.', retryable: true },
    { code: 'UNSUPPORTED_OP', summary: 'This operation is not supported.', retryable: false },
    { code: 'CONFLICT', summary: 'The reference changed or a request ID was reused with different content.', retryable: false },
  ],
  operations: {
    describe: {
      required: true, summary: 'List public contribution descriptors without reading private sources.',
      inputSchema: fields({}), outputSchema: fields({ contributions: list({ $ref: '#/models/KnowledgeContribution' }, 64, 1) }),
    },
    lookup: {
      required: true, summary: 'Find authorized whole cards within a token budget.',
      inputSchema: fields({ ...read, query: text }), outputSchema: fields({ ...result, cards: list(cardRef, 16) }),
    },
    expand: {
      required: true, summary: 'Revalidate current authority and expand one eligible reference within budget.',
      inputSchema: fields({ ...read, ref }), outputSchema: fields({ ...result, cards: list(cardRef, 1) }),
    },
    ingest: {
      required: false, summary: 'Submit one finding with provenance for an authorized source.',
      inputSchema: fields({ ...change, card: cardRef }), outputSchema: receipt,
    },
    supersede: {
      required: false, summary: 'Retire an old reference in favor of a separately authorized replacement.',
      inputSchema: fields({ ...change, ref, replacementRef: ref }), outputSchema: receipt,
    },
    withdraw: {
      required: false, summary: 'Make a reference ineligible for future retrieval, including cached expansion.',
      inputSchema: fields({ ...change, ref }), outputSchema: receipt,
    },
    exchange: {
      required: false, summary: 'Prepare a destination-bound reference for an approved recipient. Send no content or grant.',
      inputSchema: fields({ ...change, ref, destinationRef: ref, recipientRef: ref }),
      outputSchema: fields({ requestId: ref, exchangeRef: ref, expiresAt: instant }),
    },
  },
  stateProjection: { fields: {}, operations: {} },
  aiHints: { invariants: [
    'The host resolves every mandatory dimension, intersects source permissions and checks the actual binding, operation, revision, expiry and generation before dispatch and before delivery. Never fall back on denial.',
    'Every read including expansion requires live reauthorization. A reference or card never grants access. Withhold withdrawn, superseded or inaccessible results and do not disclose their counts.',
    'Preview, explain and replay never change recall weights, timestamps, counters or persistent state. No read triggers ingestion, learning, commands or exchange.',
    'Omit whole eligible cards when over budget. Abstain with no cards when there is no supported answer. A denial must return PERMISSION_DENIED.',
    'Verified or higher evidence states require matching evidence. Apply each mutation once per binding and request ID. Reject conflicting retries.',
  ] },
} as const satisfies ContractSpecification;

// The suite uses a disposable host authority. A byte is a token only for this fixture.
const grant = {
  scopeRef: 'grant-a', bindingId: 'binding-a', providerId: 'sample-knowledge', contractVersion: '0.1.0',
  purpose: 'example.org/investigate', permittedSources: ['manual'], revision: 'r1',
  expiresAt: '2099-01-01T00:00:00Z', revocationGeneration: 3,
  dimensions: [{ id: 'example.org/team', valueRef: 'team-a', mandatory: true }],
};
export { grant as projectKnowledgeFixtureGrant };
const budget = { scope: grant, mode: 'preview', maxTokens: 600, tokenizer: 'utf8-byte' };
const lookup = { ...budget, query: 'retry' };
const expand = { ...budget, ref: 'lesson-1' };
const finding = {
  ref: expand.ref, kind: 'example.org/decision', summary: 'Retry only after checking delivery.',
  sourceId: 'manual', owner: 'author', revision: 'r1', observedAt: '2026-01-01T00:00:00Z',
  freshness: 'current', evidenceState: 'reviewed', evidenceRef: 'review-1',
};
const answer = { outcome: 'complete', cards: [finding] };
const descriptor = {
  id: 'example.org/retrieval', owner: 'publisher', versionRange: '^0.1.0', dependencies: [],
  dimensions: ['example.org/team'], kinds: ['example.org/decision'],
  operations: [...projectKnowledge.features.required, ...projectKnowledge.features.optional],
  permissions: ['example.org/read', ...projectKnowledge.features.optional.map(op => 'example.org/' + op)],
  settingsSchemaRef: 'settings-v1', health: 'healthy', failure: 'deny-required',
};
type ChangeOperation = typeof projectKnowledge.features.optional[number];
const changeGrant = (op: ChangeOperation): typeof grant => ({ ...grant, scopeRef: 'grant-' + op, purpose: 'example.org/' + op });
const writeExamples = {
  ingest: { requestId: 'add', scope: changeGrant('ingest'), card: { ...finding, ref: 'lesson-2', evidenceState: 'proposed' } },
  supersede: { requestId: 'replace', scope: changeGrant('supersede'), ref: 'lesson-0', replacementRef: 'lesson-1' },
  withdraw: { requestId: 'remove', scope: changeGrant('withdraw'), ref: 'lesson-3' },
  exchange: { requestId: 'share', scope: changeGrant('exchange'), ref: 'lesson-1', destinationRef: 'room-a', recipientRef: 'reader-a' },
};
const unauthorized = {
  'no-source': { permittedSources: [] },
  'no-dimension': { dimensions: [] },
  'unknown-mandatory': { dimensions: [{ id: 'other.org/unknown', valueRef: 'x', mandatory: true }] },
  'expired-grant': { expiresAt: '2000-01-01T00:00:00Z' },
  'changed-binding': { bindingId: 'binding-b' },
  'incompatible-channel': { contractVersion: '1.0.0' },
  'changed-provider': { providerId: 'unselected' },
  'wrong-purpose': { purpose: 'example.org/share' },
  'other-source': { permittedSources: ['notes'] },
  'wrong-revision': { revision: 'r2' },
  'missing-authority': { scopeRef: 'absent' },
};

export const projectKnowledgeSuite: TckSuite = {
  contract: projectKnowledge.id, version: projectKnowledge.version, spiVersion: '0.2',
  summary: 'Use generation 3 with grant-a for reads and grant-<operation> for each optional operation on a synthetic manual. utf8-byte counts UTF-8 bytes of the complete compact result, including citations.',
  requiredFeatures: projectKnowledge.features.required, validateOutputSchema: true,
  fixtures: [
    { id: 'metadata', op: 'describe', params: {}, result: { contributions: [descriptor] } },
    { id: 'query', op: 'lookup', params: lookup, result: answer },
    { id: 'detail', op: 'expand', params: expand, result: answer },
    { id: 'capture', op: 'ingest', whenFeature: 'ingest', params: writeExamples.ingest, result: { requestId: 'add', ref: 'lesson-2' } },
    { id: 'replace', op: 'supersede', whenFeature: 'supersede', params: writeExamples.supersede, result: { requestId: 'replace', ref: 'lesson-0' } },
    { id: 'remove', op: 'withdraw', whenFeature: 'withdraw', params: writeExamples.withdraw, result: { requestId: 'remove', ref: 'lesson-3' } },
    { id: 'share', op: 'exchange', whenFeature: 'exchange', params: writeExamples.exchange,
      result: { requestId: 'share', exchangeRef: 'recipient-reference', expiresAt: grant.expiresAt } },
  ],
  checks: [
    { id: 'unknown-op', title: 'Reject unsupported operations', op: '__tck_nonexistent_op__', params: {}, expectOk: false, expectErrorCode: 'UNSUPPORTED_OP' },
    { id: 'describe', title: 'Advertise a contribution', op: 'describe', params: {}, expectOk: true,
      assertions: [{ path: 'contributions', minItems: 1 }] },
    ...['preview', 'explain', 'replay'].map(mode => ({
      id: mode, title: 'Read a cited decision twice in ' + mode + ' mode', op: 'lookup', params: { ...lookup, mode },
      repeat: 2, expectOk: true, assertions: [{ path: 'outcome', equals: 'complete' }, { path: 'cards.0.ref', equals: 'lesson-1' },
        { path: 'cards.0.evidenceRef', equals: 'review-1' }],
    })),
    { id: 'expand', title: 'Resolve an authorized reference', op: 'expand', params: expand, expectOk: true,
      assertions: [{ path: 'cards.0.sourceId', equals: 'manual' }, { path: 'cards.0.revision', equals: 'r1' }] },
    { id: 'stale-generation', title: 'Recheck generation on expansion', op: 'expand',
      params: { ...expand, scope: { ...grant, revocationGeneration: 2 } }, expectOk: false, expectErrorCode: 'PERMISSION_DENIED' },
    { id: 'unscoped', title: 'Deny a bare reference', op: 'expand', params: { ref: expand.ref }, expectOk: false, expectErrorCode: 'PERMISSION_DENIED' },
    ...Object.entries(unauthorized).map(([id, override]) => ({
      id, title: 'Deny ' + id, op: 'lookup', params: { ...lookup, scope: { ...grant, ...override } },
      expectOk: false, expectErrorCode: 'PERMISSION_DENIED',
    })),
    { id: 'budget', title: 'Omit the entire decision when it cannot fit', op: 'lookup', params: { ...lookup, maxTokens: 64 }, expectOk: true,
      assertions: [{ path: 'outcome', equals: 'omitted' }, { path: 'cards', maxItems: 0 }] },
    { id: 'impossible-budget', title: 'Reject a budget too small for the outcome', op: 'lookup',
      params: { ...lookup, maxTokens: 1 }, expectOk: false, expectErrorCode: 'INVALID_PARAMS' },
    { id: 'no-match', title: 'Abstain on an unrelated query', op: 'lookup', params: { ...lookup, query: 'unrelated' }, expectOk: true,
      assertions: [{ path: 'outcome', equals: 'abstained' }, { path: 'cards', maxItems: 0 }] },
    ...Object.entries(writeExamples).map(([op, params]) => ({
      id: 'read-only-' + op, title: 'A read grant cannot authorize ' + op, op, whenFeature: op,
      params: { ...params, scope: grant }, expectOk: false, expectErrorCode: 'PERMISSION_DENIED',
    })),
    ...Object.entries(writeExamples).map(([op, params]) => ({
      id: op, title: 'Acknowledge an identical retry of ' + op, op, params, whenFeature: op, repeat: 2, expectOk: true,
      assertions: [{ path: 'requestId', equals: params.requestId }],
    })),
  ],
};
