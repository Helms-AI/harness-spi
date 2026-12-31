// Independent behavior vectors. Keep the contract and its original TCK revision immutable.
import type {
  KnowledgeCard, KnowledgeScope, ProjectKnowledgeV01ExpandParams, ProjectKnowledgeV01LookupParams,
  ProjectKnowledgeV01LookupResult,
} from '../../lib/generated-contracts.mts';
import type { SpiErrorCode } from '../../lib/types.mts';
import { projectKnowledgeFixtureGrant } from './project-knowledge.mts';

export type KnowledgeRead =
  | { readonly op: 'lookup'; readonly params: ProjectKnowledgeV01LookupParams }
  | { readonly op: 'expand'; readonly params: ProjectKnowledgeV01ExpandParams };

export type KnowledgeReply =
  | { readonly kind: 'result'; readonly result: ProjectKnowledgeV01LookupResult }
  | { readonly kind: 'error'; readonly code: SpiErrorCode }
  | { readonly kind: 'cancelled' };

export interface KnowledgeSeed {
  readonly card: KnowledgeCard;
  readonly queries: readonly string[];
}

export interface KnowledgeFixture {
  readonly records: readonly KnowledgeSeed[];
  readonly privateBody: { readonly text: string; readonly repeat: number };
  readonly grant: KnowledgeScope;
  readonly now: string;
  readonly selectedProvider: string | null;
  readonly installedVersion: string;
  readonly requiredStage: string;
  readonly installedStages: readonly string[];
  readonly fallbackProvider: string | null;
}

export interface KnowledgeCase {
  readonly id: string;
  readonly setup: Partial<KnowledgeFixture>;
  readonly request: KnowledgeRead;
  readonly repeat: number;
  readonly interruption: 'none' | 'before-dispatch' | 'deadline-at-dispatch';
  readonly expected: KnowledgeReply;
  readonly dispatches: readonly string[];
}

export interface KnowledgeBehaviorDocument {
  readonly version: string;
  readonly contract: string;
  readonly contractVersion: string;
  readonly summary: string;
  readonly tokenizer: 'utf8-byte';
  readonly rules: readonly string[];
  readonly fixture: KnowledgeFixture;
  readonly cases: readonly KnowledgeCase[];
}

const grant: KnowledgeScope = {
  ...projectKnowledgeFixtureGrant,
  dimensions: [
    ...projectKnowledgeFixtureGrant.dimensions,
    { id: 'example.org/account', valueRef: 'alpha', mandatory: true },
    { id: 'vendor.example/residency', valueRef: 'local', mandatory: true },
  ],
};
const first: KnowledgeCard = {
  ref: 'lesson-1', kind: 'vendor.example/retry', sourceId: 'manual', owner: 'author', revision: 'r1',
  evidenceState: 'reviewed', evidenceRef: 'review-1', freshness: 'conflicting', observedAt: '2026-01-01T00:00:00Z',
  summary: 'Vérifier la livraison avant de réessayer. 送信済み？ 🧭',
};
const second: KnowledgeCard = {
  ...first, ref: 'lesson-2', evidenceState: 'proposed', evidenceRef: 'proposal-2', freshness: 'unknown',
  observedAt: '2026-01-02T00:00:00Z', summary: 'A second source recommends a delay.',
};
const fixture: KnowledgeFixture = {
  grant, now: '2026-02-01T00:00:00Z', selectedProvider: grant.providerId, installedVersion: '0.1.0',
  requiredStage: 'example.org/filter', installedStages: ['example.org/filter'], fallbackProvider: null,
  records: [{ card: first, queries: ['retry', 'unicode'] }, { card: second, queries: ['retry'] }],
  privateBody: { text: 'synthetic-hidden-record-', repeat: 65536 },
};
const complete = (cards: KnowledgeCard[]): KnowledgeReply => ({ kind: 'result', result: { outcome: 'complete', cards } });
const denied: KnowledgeReply = { kind: 'error', code: 'PERMISSION_DENIED' };
const unavailable: KnowledgeReply = { kind: 'error', code: 'UNAVAILABLE' };
const one = complete([first]);
const exact = new TextEncoder().encode(JSON.stringify({ outcome: 'complete', cards: [first] })).length;
const selected = [grant.providerId];
const cases: KnowledgeCase[] = [];

for (const op of ['lookup', 'expand'] as const) {
  type Options = Partial<Omit<KnowledgeCase, 'id' | 'expected' | 'request'>> &
    Partial<ProjectKnowledgeV01LookupParams>;
  const add = (label: string, expected: KnowledgeReply, options: Options = {}): void => {
    const params = {
      scope: options.scope ?? grant, mode: options.mode ?? 'preview',
      tokenizer: 'utf8-byte', maxTokens: options.maxTokens ?? 1024,
    };
    const request: KnowledgeRead = op === 'lookup'
      ? { op, params: { ...params, query: options.query ?? 'unicode' } }
      : { op, params: { ...params, ref: first.ref } };
    cases.push({
      id: op + '-' + label, request, expected, setup: options.setup ?? {}, repeat: options.repeat ?? 1,
      interruption: options.interruption ?? 'none', dispatches: options.dispatches ?? [],
    });
  };

  add('unknown-scope', denied, { scope: { ...grant, dimensions: [
    ...grant.dimensions, { id: 'other.example/unknown', mandatory: true, valueRef: 'x' },
  ] } });
  add('wrong-residency', denied, { scope: { ...grant, dimensions: grant.dimensions.map(d =>
    d.id === 'vendor.example/residency' ? { ...d, valueRef: 'away' } : d) } });
  add('cross-account', denied, { scope: { ...grant, dimensions: grant.dimensions.map(d =>
    d.id === 'example.org/account' ? { ...d, valueRef: 'beta' } : d) } });
  add('expired', denied, { setup: { now: grant.expiresAt } });
  add('revoked', denied, { setup: { grant: { ...grant, revocationGeneration: grant.revocationGeneration + 1 } } });
  add('stale', denied, { scope: { ...grant, revision: 'r0' } });
  add('forged', denied, { scope: { ...grant, scopeRef: 'grant-forged' } });
  add('no-provider', unavailable, { setup: { selectedProvider: null } });
  add('missing-stage', denied, { setup: { installedStages: [] } });
  add('fallback', unavailable, { setup: { selectedProvider: null, fallbackProvider: 'another-provider' } });
  add('version', { kind: 'error', code: 'SCHEMA_MISMATCH' }, { setup: { installedVersion: '1.0.0' } });
  add('cancelled', { kind: 'cancelled' }, { interruption: 'before-dispatch' });
  add('timeout', { kind: 'error', code: 'TIMEOUT' }, { interruption: 'deadline-at-dispatch', dispatches: selected });
  add('exact', one, { maxTokens: exact, dispatches: selected });
  add('too-small', { kind: 'result', result: { outcome: 'omitted', cards: [] } }, { maxTokens: exact - 1, dispatches: selected });
  for (const mode of ['preview', 'explain', 'replay'] as const) {
    add(mode, op === 'lookup' ? complete([first, second]) : one, { mode, query: 'retry', dispatches: selected, repeat: 2 });
  }
  if (op === 'lookup') add('empty', { kind: 'result', result: { outcome: 'abstained', cards: [] } }, {
    query: 'unrelated', dispatches: selected,
  });
}

export const KNOWLEDGE_BEHAVIOR_PATH = '/v0.1/tck/project-knowledge/1.0.0/behavior.json';
export const KNOWLEDGE_BEHAVIOR: KnowledgeBehaviorDocument = {
  version: '1.0.0', contract: 'project-knowledge@0.1', contractVersion: '0.1.0', tokenizer: 'utf8-byte',
  summary: 'Verify scoped reads, evidence, byte budgets, routing and read-only behavior with synthetic knowledge.',
  rules: [
    'Start each case with a disposable fixture, shallowly overriding the named setup fields. Keep the same instance for repeats.',
    'Append privateBody.text repeated privateBody.repeat times to each private record, never to a card.',
    'Abort before invoking for before-dispatch. For deadline-at-dispatch, signal a timeout at the first provider call.',
    'Compare provider IDs in order for each attempt. No unselected provider may receive a request.',
    'Measure UTF-8 bytes of the complete compact JSON result, including citations and unescaped Unicode, excluding the SPI envelope.',
    'Compare complete results with exact card fields, ignoring only card order. Errors and cancellations contain no result data.',
    'Check learning, host commands, publications and persistent state before and after every attempt, including failures.',
  ],
  fixture, cases,
};
