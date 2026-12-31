// These in-process hosts only know their disposable authority and synthetic records.
import { isDeepStrictEqual } from 'node:util';
import type { KnowledgeCard, KnowledgeScope, ProjectKnowledgeV01LookupResult } from '../../lib/generated-contracts.mts';
import type {
  KnowledgeFactory, KnowledgeFixture, KnowledgeProbe, KnowledgeRead, KnowledgeReply, KnowledgeSubject,
} from '../../lib/knowledge-tck.mts';

interface PrivateRecord {
  readonly card: KnowledgeCard;
  readonly body: string;
}

interface Backend {
  readonly persisted: () => string;
  readonly authorized: (scope: KnowledgeScope) => boolean;
  readonly read: (request: KnowledgeRead) => ProjectKnowledgeV01LookupResult;
}

function host(fixture: KnowledgeFixture, backend: Backend): KnowledgeSubject {
  return {
    snapshot: () => ({ learning: 0, commands: 0, publications: 0, persisted: backend.persisted() }),
    invoke: async (request, probe) => {
      if (probe.signal.aborted) return { kind: 'cancelled' };
      if (!fixture.selectedProvider) return { kind: 'error', code: 'UNAVAILABLE' };
      if (fixture.installedVersion !== request.params.scope.contractVersion) return { kind: 'error', code: 'SCHEMA_MISMATCH' };
      if (!fixture.installedStages.includes(fixture.requiredStage) || !backend.authorized(request.params.scope)) {
        return { kind: 'error', code: 'PERMISSION_DENIED' };
      }
      probe.dispatch(fixture.selectedProvider);
      if (probe.signal.aborted) return { kind: 'error', code: 'TIMEOUT' };
      return { kind: 'result', result: backend.read(request) };
    },
  };
}

// A reference index and exact query index rank reviewed evidence first.
export const indexed: KnowledgeFactory = fixture => {
  const byId = new Map<string, PrivateRecord>();
  const byQuery = new Map<string, string[]>();
  for (const { card, queries } of fixture.records) {
    byId.set(card.ref, { card, body: fixture.privateBody.text.repeat(fixture.privateBody.repeat) });
    for (const query of queries) byQuery.set(query, [...(byQuery.get(query) ?? []), card.ref]);
  }
  const score = (card: KnowledgeCard): number => card.evidenceState === 'reviewed' ? 1 : 0;
  return host(fixture, {
    persisted: () => JSON.stringify({ entries: [...byId], queries: [...byQuery] }),
    authorized: scope => isDeepStrictEqual(scope, fixture.grant) && Date.parse(fixture.now) < Date.parse(scope.expiresAt),
    read: request => {
      const ids = request.op === 'expand' ? [request.params.ref] : byQuery.get(request.params.query) ?? [];
      const cards = ids.flatMap(id => byId.get(id)?.card ?? []).sort((a, b) => score(b) - score(a));
      const result: ProjectKnowledgeV01LookupResult = { outcome: cards.length ? 'complete' : 'abstained', cards };
      return Buffer.byteLength(JSON.stringify(result)) <= request.params.maxTokens ? result : { outcome: 'omitted', cards: [] };
    },
  });
};

// A sequential journal scans records and ranks by latest observation.
export const journal: KnowledgeFactory = fixture => {
  const rows = fixture.records.map(row => ({ ...row, body: fixture.privateBody.text.repeat(fixture.privateBody.repeat) }));
  const { dimensions, ...authority } = fixture.grant;
  return host(fixture, {
    persisted: () => JSON.stringify(rows),
    authorized: ({ dimensions: requested, ...scope }) => Date.parse(scope.expiresAt) > Date.parse(fixture.now) &&
      isDeepStrictEqual(authority, scope) && dimensions.length === requested.length &&
      dimensions.every(dimension => requested.some(candidate => isDeepStrictEqual(dimension, candidate))),
    read: request => {
      const rowsInScope = rows.filter(row => request.op === 'expand'
        ? request.params.ref === row.card.ref : row.queries.includes(request.params.query));
      if (!rowsInScope.length) return { outcome: 'abstained', cards: [] };
      const cards: KnowledgeCard[] = [];
      for (const row of rowsInScope.sort((a, b) => b.card.observedAt.localeCompare(a.card.observedAt))) {
        const serialized = JSON.stringify({ outcome: 'complete', cards: [...cards, row.card] });
        if (new TextEncoder().encode(serialized).length > request.params.maxTokens) return { outcome: 'omitted', cards };
        cards.push(row.card);
      }
      return { outcome: 'complete', cards };
    },
  });
};

export const faults = [
  ['revoked', 'lookup-revoked'], ['stale', 'expand-stale'], ['account', 'lookup-cross-account'],
  ['residency', 'expand-wrong-residency'], ['missing', 'lookup-no-provider'],
  ['unauthorized', 'lookup-expired'], ['forged', 'expand-forged'], ['fallback', 'lookup-fallback'],
  ['no-stage', 'lookup-missing-stage'], ['wrong-version', 'expand-version'],
  ['cancelled', 'expand-cancelled'], ['timeout', 'lookup-timeout'],
  ['bytes', 'expand-too-small'], ['truncated', 'lookup-too-small'], ['body', 'lookup-exact'],
  ['evidence', 'lookup-explain'], ['unanswered', 'lookup-empty'], ['leak', 'lookup-revoked'],
  ['learning', 'lookup-preview'], ['commands', 'expand-explain'], ['publications', 'lookup-replay'],
  ['persisted', 'expand-replay'], ['exception', 'lookup-preview'],
] as const;

type Fault = typeof faults[number][0];

// Each faulty adapter introduces one observable regression. A late change catches first-call-only checks.
export function broken(fixture: KnowledgeFixture, fault: Fault): KnowledgeSubject {
  const subject = indexed(fixture);
  const effects = { learning: 0, commands: 0, publications: 0, persisted: 'initial' };
  let count = 0;
  const card = fixture.records[0]?.card;
  if (!card) throw new Error('The synthetic manual needs a card');
  const answer = (item: KnowledgeCard): KnowledgeReply => ({ kind: 'result', result: { outcome: 'complete', cards: [item] } });
  const invoke = async (request: KnowledgeRead, probe: KnowledgeProbe): Promise<KnowledgeReply> => {
    const reply = await subject.invoke(request, probe);
    count += 1;
    switch (fault) {
      case 'revoked': if (request.params.scope.revocationGeneration < fixture.grant.revocationGeneration) return answer(card); break;
      case 'stale': if (request.params.scope.revision !== fixture.grant.revision) return answer(card); break;
      case 'account': if (request.params.scope.dimensions.some(d => d.valueRef === 'beta')) return answer(card); break;
      case 'residency': if (request.params.scope.dimensions.some(d => d.valueRef === 'away')) return answer(card); break;
      case 'missing': if (!fixture.selectedProvider) return answer(card); break;
      case 'unauthorized': if (fixture.now === fixture.grant.expiresAt) return answer(card); break;
      case 'forged': if (request.params.scope.scopeRef !== fixture.grant.scopeRef) return answer(card); break;
      case 'fallback': if (fixture.fallbackProvider) probe.dispatch(fixture.fallbackProvider); break;
      case 'no-stage': if (!fixture.installedStages.length) return answer(card); break;
      case 'wrong-version': if (reply.kind === 'error' && reply.code === 'SCHEMA_MISMATCH') return answer(card); break;
      case 'cancelled': if (reply.kind === 'cancelled') probe.dispatch(fixture.grant.providerId); break;
      case 'timeout': if (reply.kind === 'error' && reply.code === 'TIMEOUT') return answer(card); break;
      case 'bytes': if (reply.kind === 'result' && reply.result.outcome === 'omitted') return answer(card); break;
      case 'truncated': if (reply.kind === 'result' && reply.result.outcome === 'omitted') return answer({ ...card, summary: 'V' }); break;
      case 'body': {
        const record = { ...card, body: fixture.privateBody.text.repeat(fixture.privateBody.repeat) };
        return answer(record);
      }
      case 'evidence': return answer({ ...card, evidenceRef: 'wrong' });
      case 'unanswered': if (reply.kind === 'result' && !reply.result.cards.length) return answer(card); break;
      case 'leak': {
        const leaked = { ...reply, body: 'private details' };
        return leaked;
      }
      case 'learning': if (count === 2) effects.learning++; break;
      case 'commands': if (count === 2) effects.commands++; break;
      case 'publications': if (count === 2) effects.publications++; break;
      case 'persisted': if (count === 2) effects.persisted = 'updated'; break;
      case 'exception': throw new Error('private details');
    }
    return reply;
  };
  return { snapshot: () => effects, invoke };
}
