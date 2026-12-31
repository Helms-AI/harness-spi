// Isolated fixture authority for the portable catalog checks. No external storage, policy or credentials.
import { readFileSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import type { KnowledgeCard, KnowledgeScope, ProjectKnowledgeV01DescribeResult } from '../../lib/generated-contracts.mts';
import type { SpiErrorCode, WireResponseEnvelope } from '../../lib/types.mts';

const grant: KnowledgeScope = {
  scopeRef: 'grant-a', bindingId: 'binding-a', providerId: 'sample-knowledge', contractVersion: '0.1.0',
  purpose: 'example.org/investigate', permittedSources: ['manual'], revision: 'r1',
  expiresAt: '2099-01-01T00:00:00Z', revocationGeneration: 3,
  dimensions: [{ id: 'example.org/team', valueRef: 'team-a', mandatory: true }],
};
const card: KnowledgeCard = {
  ref: 'lesson-1', kind: 'example.org/decision', sourceId: 'manual', revision: grant.revision, owner: 'author',
  evidenceState: 'reviewed', evidenceRef: 'review-1', observedAt: '2026-01-01T00:00:00Z',
  freshness: 'current', summary: 'Retry only after checking delivery.',
};
const operations = ['describe', 'lookup', 'expand'];
if (process.argv[2] === 'full') operations.push('ingest', 'supersede', 'withdraw', 'exchange');
const metadata: ProjectKnowledgeV01DescribeResult = { contributions: [{
  id: 'example.org/retrieval', owner: 'publisher', versionRange: '^0.1.0', dependencies: [],
  dimensions: ['example.org/team'], kinds: [card.kind], operations, permissions: ['example.org/read', ...operations.slice(3).map(op => 'example.org/' + op)],
  settingsSchemaRef: 'settings-v1', health: 'healthy', failure: 'deny-required',
}] };

function respond(request: unknown): WireResponseEnvelope {
  if (!request || typeof request !== 'object' || !('id' in request) || typeof request.id !== 'string' ||
    !('op' in request) || typeof request.op !== 'string' || !('params' in request)) throw new Error('Expected an SPI request');
  const { op, params } = request;
  const envelope = { spi: '0.2', id: request.id, provider: grant.providerId } as const;
  const error = (code: SpiErrorCode): WireResponseEnvelope => ({ ...envelope, ok: false, error: { code, message: code } });
  if (!operations.includes(op)) return error('UNSUPPORTED_OP');
  if (op === 'describe') return { ...envelope, ok: true, result: metadata };
  const expectedGrant = op === 'lookup' || op === 'expand' ? grant :
    { ...grant, scopeRef: 'grant-' + op, purpose: 'example.org/' + op };
  if (!params || typeof params !== 'object' || !('scope' in params) ||
    !isDeepStrictEqual(params.scope, expectedGrant) || Date.now() >= Date.parse(grant.expiresAt)) return error('PERMISSION_DENIED');

  if (op === 'lookup' || op === 'expand') {
    if (!('maxTokens' in params) || typeof params.maxTokens !== 'number' || !Number.isInteger(params.maxTokens) ||
      params.maxTokens < 1 || params.maxTokens > 32768 || !('mode' in params) ||
      typeof params.mode !== 'string' || !['read', 'preview', 'explain', 'replay'].includes(params.mode) ||
      !('tokenizer' in params) || params.tokenizer !== 'utf8-byte') return error('INVALID_PARAMS');
    if (op === 'expand' && (!('ref' in params) || params.ref !== card.ref)) return error('PERMISSION_DENIED');
    const matched = op === 'expand' || ('query' in params && params.query === 'retry');
    const complete = { outcome: 'complete', cards: [card] };
    const fits = Buffer.byteLength(JSON.stringify(complete)) <= params.maxTokens;
    const result = matched && fits ? complete : { outcome: matched ? 'omitted' : 'abstained', cards: [] };
    if (Buffer.byteLength(JSON.stringify(result)) > params.maxTokens) return error('INVALID_PARAMS');
    return { ...envelope, ok: true, result };
  }

  // The fixture accepts only a fixed set of disposable, repeatable changes.
  if (!('requestId' in params) || typeof params.requestId !== 'string') return error('INVALID_PARAMS');
  const requestId = params.requestId;
  if (op === 'exchange' && 'recipientRef' in params && params.recipientRef === 'reader-a' &&
    'destinationRef' in params && params.destinationRef === 'room-a' && 'ref' in params && params.ref === card.ref) {
    return { ...envelope, ok: true, result: { requestId, exchangeRef: 'recipient-reference', expiresAt: grant.expiresAt } };
  }
  if (op === 'ingest' && 'card' in params && params.card && typeof params.card === 'object' &&
    'ref' in params.card && params.card.ref === 'lesson-2' && 'sourceId' in params.card && params.card.sourceId === card.sourceId) {
    return { ...envelope, ok: true, result: { requestId, ref: params.card.ref } };
  }
  if ('ref' in params && ((op === 'withdraw' && params.ref === 'lesson-3') ||
    (op === 'supersede' && params.ref === 'lesson-0' && 'replacementRef' in params && params.replacementRef === card.ref))) {
    return { ...envelope, ok: true, result: { requestId, ref: params.ref } };
  }
  return error('PERMISSION_DENIED');
}

process.stdout.write(JSON.stringify(respond(JSON.parse(readFileSync(0, 'utf8')))) + '\n');
