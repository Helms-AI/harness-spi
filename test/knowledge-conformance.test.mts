import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { buildCatalog } from '../catalog/build-catalog.mts';
import { KNOWLEDGE_BEHAVIOR } from '../catalog/src/knowledge-behavior.mts';
import { projectKnowledge } from '../catalog/src/project-knowledge.mts';
import { runKnowledgeConformance } from '../lib/knowledge-tck.mts';
import { broken, faults, indexed, journal } from './fixtures/knowledge-backends.mts';
import { sandbox } from './sandbox.mts';

test('the catalog publishes independent knowledge behavior vectors without replacing the 0.1.0 artifacts', t => {
  const { cwd } = sandbox(t, buildCatalog);
  const load = (path: string): unknown => JSON.parse(readFileSync(join(cwd, 'catalog', path), 'utf8'));
  assert.partialDeepStrictEqual(load('v0.1/contracts/' + projectKnowledge.id + '/versions.json'), {
    versions: [{
      version: '0.1.0',
      contractSha256: '6aca2f35f26df2c6a005332266a88d27a58d7585a81c6e977ac52ef211caba0a',
      tckSha256: 'e4a22a7d5e52b5b0f5196da249d9ba31dd8b42d854d8c3da7ef46a164ff3156e',
    }],
  });
  const path = '/v0.1/tck/project-knowledge/1.0.0/behavior.json';
  assert.partialDeepStrictEqual(load('.well-known/harness-spi.json'), { endpoints: { knowledgeBehaviorTck: path } });
  assert.deepEqual(load(path), KNOWLEDGE_BEHAVIOR);
  for (const op of ['lookup', 'expand']) {
    for (const category of ['unknown-scope', 'wrong-residency', 'expired', 'revoked', 'stale', 'forged',
      'cross-account', 'exact', 'too-small', 'preview', 'explain', 'replay']) {
      assert.ok(KNOWLEDGE_BEHAVIOR.cases.some(item => item.id === op + '-' + category));
    }
  }
  assert.partialDeepStrictEqual(load('v0.1/search-index.json'), { documents: [{ url: path, kind: 'tck' }] });
  assert.partialDeepStrictEqual(load('openapi.json'), { paths: { [path]: { get: {} } } });
});

test('replay identical hosted requests against differently ordered knowledge providers', async () => {
  const rankings: string[][] = [];
  const requests: string[][] = [];
  for (const backend of [indexed, journal]) {
    const seen: string[] = [];
    requests.push(seen);
    const report = await runKnowledgeConformance(fixture => {
      const target = backend(fixture);
      return {
        snapshot: target.snapshot,
        invoke: async (request, context) => {
          seen.push(JSON.stringify(request));
          const reply = await target.invoke(request, context);
          if (reply.kind === 'result' && reply.result.cards.length === 2) {
            rankings.push(reply.result.cards.map(card => card.ref));
          }
          return reply;
        },
      };
    });
    assert.deepEqual(report.failures, []);
    assert.equal(report.attempts, 43);
    assert.equal(report.ok, true);
  }
  assert.deepEqual(requests[0], requests[1]);
  assert.deepEqual(rankings[0], ['lesson-1', 'lesson-2']);
  assert.deepEqual(rankings.at(-1), ['lesson-2', 'lesson-1']);
});

test('the runner rejects an implementation that ignores authority, evidence, dispatch, budgets or side effects', async () => {
  for (const [fault, id] of faults) {
    const report = await runKnowledgeConformance(fixture => broken(fixture, fault));
    assert.equal(report.ok, false, fault);
    assert.ok(report.failures.some(failure => failure.id === id), fault);
    if (fault === 'bytes' || fault === 'body') assert.ok(report.failures.some(item => item.reason === 'budget'));
    if (fault === 'fallback') assert.ok(report.failures.some(item => item.reason === 'routing'));
    if (fault === 'persisted') assert.ok(report.failures.some(item => item.reason === 'state' && item.attempt === 2));
    assert.doesNotMatch(JSON.stringify(report), /synthetic-hidden|private details|review-1|grant-a/);
  }
});

test('a nonresponsive subject cannot block the suite or report a successful timeout', async () => {
  const report = await runKnowledgeConformance(() => ({
    snapshot: () => ({ learning: 0, commands: 0, publications: 0, persisted: '' }),
    invoke: () => new Promise<never>(() => {}),
  }), { attemptTimeoutMs: 1 });
  assert.equal(report.ok, false);
  assert.ok(report.failures.some(item => item.id === 'expand-timeout' && item.reason === 'adapter'));
});

test('a late initial snapshot never dispatches after the watchdog has fired', async () => {
  const latch = Promise.withResolvers<void>();
  let calls = 0;
  await runKnowledgeConformance(() => ({
    snapshot: async () => {
      await latch.promise;
      return { learning: 0, commands: 0, publications: 0, persisted: '' };
    },
    invoke: async () => { calls++; return { kind: 'cancelled' }; },
  }), { attemptTimeoutMs: 1 });
  latch.resolve();
  await new Promise<void>(resolve => setImmediate(resolve));
  assert.equal(calls, 0);
});
