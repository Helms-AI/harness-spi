import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { CONTRACTS } from '../catalog/src/contracts.mts';
import { TCK_SUITES } from '../catalog/src/tck.mts';
import { lintContract } from '../lib/contracts-lifecycle.mts';
import { runTckVerification, validateOutputSchema } from '../lib/tck.mts';
import type { ContractSpecification, ProviderDescriptor, TckCheckSpec, TckFixture } from '../lib/types.mts';
import { sandbox } from './sandbox.mts';

const channel = 'project-knowledge@0.1';

function contract(): ContractSpecification {
  const spec = CONTRACTS.find(item => item.id === channel);
  assert.ok(spec, 'The core catalog must publish an independent project knowledge channel');
  return spec;
}

test('knowledge reads have a separate mandatory scope and leave existing context consumers compatible', () => {
  const context = CONTRACTS.find(item => item.id === 'context-provider@1');
  assert.equal(context?.version, '1.0.0');
  assert.equal(context.cardinality, 'collection');
  assert.equal(context.failMode, 'fail-open');
  assert.deepEqual(validateOutputSchema({ items: [{id: 'old', markdown: 'Compatible'}] },
    context.operations.collect?.outputSchema, { models: context.models }), []);

  const spec = contract();
  assert.equal(spec.version, '0.1.0');
  assert.equal(spec.status, 'experimental');
  assert.equal(spec.cardinality, 'singleton');
  assert.equal(spec.failMode, 'fail-closed');
  assert.equal(spec.allowWorkspaceStatic, false);
  assert.deepEqual(spec.features?.required, ['describe', 'lookup', 'expand']);
  const tck = TCK_SUITES[channel];
  assert.ok(tck);
  assert.equal(tck.version, spec.version);
  for (const id of ['no-source', 'no-dimension', 'stale-generation', 'unknown-mandatory', 'changed-binding', 'expired-grant']) {
    assert.ok(tck.checks?.some(item => item.id === id && item.expectErrorCode === 'PERMISSION_DENIED'), id);
  }
  assert.ok(lintContract({ contract: spec, tck }).ok);
  const { models } = spec;
  for (const [op, operation] of Object.entries(spec.operations)) {
    const fixture: TckFixture | undefined = tck.fixtures?.find(entry => entry.op === op);
    assert.ok(fixture, op);
    assert.deepEqual(validateOutputSchema(fixture.params, operation.inputSchema, { models }), [], op);
    assert.deepEqual(validateOutputSchema(fixture.result, operation.outputSchema, { models }), [], op);
    if (op === 'describe') continue;
    const { scope, ...unbound } = fixture.params;
    assert.ok(validateOutputSchema(unbound, operation.inputSchema, { models }).length, op);
    assert.ok(validateOutputSchema({ ...unbound, scope: {} }, operation.inputSchema, { models }).length, op);
  }
});

test('independently namespaced dimensions and kinds work without accepting unbounded cards or credentials', () => {
  const { models } = contract();
  const card = {
    ref: 'finding-1', kind: 'vendor.example/custom-solution', sourceId: 'manual', owner: 'author',
    revision: 'v1', evidenceState: 'proposed', freshness: 'unknown', observedAt: '2026-01-01T00:00:00Z',
    summary: 'A candidate.',
  };
  const schema = models?.KnowledgeCard;
  assert.ok(schema);
  assert.deepEqual(validateOutputSchema(card, schema, { models }), []);
  for (const invalid of [
    { ...card, summary: 'a'.repeat(4097) }, { ...card, kind: 'undeclared' },
    { ...card, evidenceState: 'invented' }, { ...card, grant: 'secret' }, { ...card, body: 'hidden' },
  ]) {
    assert.ok(validateOutputSchema(invalid, schema, { models }).length);
  }
  const dimension = { id: 'vendor.example/residency', valueRef: 'region-1', mandatory: true };
  assert.ok(models?.KnowledgeDimension);
  assert.deepEqual(validateOutputSchema(dimension, models.KnowledgeDimension, { models }), []);
});

test('preview, explain and replay allow a host to measure the entire response without a self-reported count', () => {
  const spec = contract();
  const suite = TCK_SUITES[channel];
  assert.ok(suite);
  for (const op of ['lookup', 'expand']) {
    const read = spec.operations[op];
    const sample: TckFixture | undefined = suite.fixtures?.find(item => item.op === op);
    assert.ok(read && sample);
    for (const mode of ['preview', 'explain', 'replay']) {
      assert.deepEqual(validateOutputSchema({ ...sample.params, mode }, read.inputSchema, { models: spec.models }), []);
    }
    const result = { outcome: 'omitted', cards: [] };
    assert.deepEqual(validateOutputSchema(result, read.outputSchema, { models: spec.models }), []);
    const budget: unknown = suite.checks?.find(item => item.id === 'budget')?.params?.maxTokens;
    assert.ok(typeof budget === 'number' && Buffer.byteLength(JSON.stringify(result)) <= budget);
    assert.ok(Buffer.byteLength(JSON.stringify(sample.result)) > budget);
  }
});

test('a lookup grant never authorizes changes or exchange', () => {
  const suite = TCK_SUITES[channel];
  const spec = contract();
  assert.ok(suite && spec.features?.optional);
  for (const op of spec.features.optional) {
    const check: TckCheckSpec | undefined = suite.checks.find(item => item.op === op && item.expectErrorCode === 'PERMISSION_DENIED');
    assert.ok(check && check.whenFeature === op, op);
    assert.deepEqual(check.params?.scope, suite.fixtures?.find(item => item.op === 'lookup')?.params.scope);
    assert.notDeepEqual(check.params?.scope, suite.fixtures?.find(item => item.op === op)?.params.scope);
  }
});

test('the portable knowledge suite enforces authorization and negotiates independent features', async t => {
  const spec = contract();
  const { env, cwd, write } = sandbox(t);
  mkdirSync(join(cwd, channel));
  const contractUri = pathToFileURL(write(channel + '/contract.json', spec)).href;
  const suite = TCK_SUITES[channel];
  assert.ok(suite && spec.features?.required && spec.features.optional);
  write(channel + '/tck.json', suite);
  for (const optional of [false, true]) {
    const descriptor: ProviderDescriptor = {
      id: 'sample-knowledge', contract: channel, contractVersion: spec.version, contractUri,
      spiVersion: '0.2', transport: 'exec',
      features: [...spec.features.required, ...(optional ? spec.features.optional : [])],
      exec: { command: process.execPath, pool: false,
        args: [fileURLToPath(new URL('fixtures/project-knowledge-provider.mts', import.meta.url)), optional ? 'full' : 'read-only'] },
    };
    const report = await runTckVerification({
      contractId: channel, descriptorPath: write(channel + '/provider.json', descriptor), env, workspaceRoot: cwd, strictNegative: true,
    });
    assert.equal(report.ok, true, JSON.stringify(report.checks?.filter(check => !check.passed), null, 2));
    assert.equal(report.summary?.skipped === 0, optional);
    assert.ok((report.summary?.executed ?? 0) >= 10);
  }
});
