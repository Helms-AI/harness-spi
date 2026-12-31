import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CONTRACTS } from '../catalog/src/contracts.mts';
import { TCK_SUITES } from '../catalog/src/tck.mts';
import { lintContract } from '../lib/contracts-lifecycle.mts';
import { execFile } from 'node:child_process';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { executionExamples as requests, executionProvider as contract } from '../catalog/src/execution-provider.mts';
import type { ContractOperationSpec, ProviderDescriptor, TckFixture } from '../lib/types.mts';
import { sandbox } from './sandbox.mts';
import { runTckVerification, validateOutputSchema } from '../lib/tck.mts';

const channel = 'execution-provider@0.1';
const operations = ['capacity', 'reserve', 'release', 'claim', 'effect', 'commit', 'receipt', 'reconcile'];

test('execution authority is an optional fail-closed channel with a complete wire suite', () => {
  const contract = CONTRACTS.find(c => c.id === channel);
  assert.ok(contract, 'execution-provider@0.1 is missing');
  assert.equal(contract.version, '0.1.0');
  assert.equal(contract.cardinality, 'singleton');
  assert.equal(contract.allowWorkspaceStatic, false);
  assert.equal(contract.failMode, 'fail-closed');
  assert.deepEqual(contract.features?.required, operations);
  assert.deepEqual(contract.supportedTransports, ['exec', 'ipc', 'injected']);
  const tck = TCK_SUITES[channel];
  assert.ok(tck);
  const report = lintContract({ contract, tck });
  assert.ok(report.ok, JSON.stringify(report));
  for (const op of operations) {
    const spec: ContractOperationSpec | undefined = contract.operations[op];
    const example: TckFixture | undefined = tck.fixtures?.find(f => f.op === op);
    assert.ok(spec && example, op);
    const options: Parameters<typeof validateOutputSchema>[2] = { models: contract.models };
    assert.deepEqual(validateOutputSchema(example.params, spec.inputSchema, options), []);
    assert.deepEqual(validateOutputSchema(example.result, spec.outputSchema, options), []);
    assert.ok(validateOutputSchema({ ...example.params, scope: {} }, spec.inputSchema, options).length, op);
    assert.ok(validateOutputSchema({ ...example.params, unexpected: true }, spec.inputSchema, options).length, op);
    assert.ok(tck.checks?.some(c => c.op === op && c.expectOk), op);
    assert.ok(tck.checks?.some(c => c.op === op && !c.expectOk), op);
  }
});

const provider = fileURLToPath(new URL('fixtures/execution-provider.mts', import.meta.url));

test('the complete wire TCK runs across fresh processes sharing a disposable ledger', async t => {
  const { cwd, env, write } = sandbox(t);
  const contractUri = pathToFileURL(write(channel + '/contract.json', contract)).href;
  const suite = TCK_SUITES[channel];
  assert.ok(suite);
  write(channel + '/tck.json', suite);
  const descriptor: ProviderDescriptor = {
    id: 'sample-execution', contract: channel, contractVersion: contract.version, contractUri,
    spiVersion: '0.2', transport: 'exec', features: operations,
    exec: { command: process.execPath, args: [provider, join(cwd, 'ledger')], pool: false },
  };
  const descriptorPath = write(channel + '/descriptor.json', descriptor);
  const report = await runTckVerification({
    contractId: channel, descriptorPath, env: { ...env, PATH: process.env.PATH }, workspaceRoot: cwd, strictNegative: true,
  });
  assert.ok(report.ok, JSON.stringify(report.checks?.filter(c => !c.passed).slice(0, 2)));
  assert.equal(report.summary?.skipped, 0);
});

type Operation = keyof typeof requests;
interface ProbeResult { readonly ok: boolean; readonly code?: string; readonly value?: unknown }

async function call<K extends Operation>(db: string, op: K, params: (typeof requests)[K]): Promise<ProbeResult> {
  return new Promise((resolve, reject) => {
    const child = execFile(process.execPath, [provider, db], (error, stdout) => {
      if (error) return reject(error);
      const reply: unknown = JSON.parse(stdout);
      if (!reply || typeof reply !== 'object' || !('ok' in reply)) return reject(new Error('Malformed reply'));
      if (reply.ok === true && 'result' in reply) return resolve({ ok: true, value: reply.result });
      if ('error' in reply && reply.error && typeof reply.error === 'object' &&
          'code' in reply.error && typeof reply.error.code === 'string') return resolve({ok: false, code: reply.error.code});
      reject(new Error('Missing failure code'));
    });
    child.stdin?.end(JSON.stringify({ spi: '0.2', id: 'test', op, params }) + '\n');
  });
}

test('contending assignments share a ceiling and cannot free ambiguous liabilities', async t => {
  const { cwd } = sandbox(t);
  const db = join(cwd, 'ledger');
  const scope = { ...requests.reserve.scope, runId: 'run-2', correlationId: 'job-2', assignmentId: 'step-2' };
  const results = await Promise.all([
    call(db, 'reserve', requests.reserve),
    call(db, 'reserve', { ...requests.reserve, scope, requestId: 'other' }),
  ]);
  assert.deepEqual(results.map(r => r.ok).sort(), [false, true]);
  const read = await call(db, 'capacity', requests.capacity);
  assert.partialDeepStrictEqual(read.value, { reservedMicros: 700, spentMicros: 0 });
});

test('lost replies, contention, revocation and restart never authorize a second mutation', async t => {
  const { cwd, write } = sandbox(t);
  const db = join(cwd, 'ledger');
  assert.ok((await call(db, 'reserve', requests.reserve)).ok);
  assert.ok((await call(db, 'release', requests.release)).ok);
  const winners = await Promise.all(['one', 'two'].map(requestId => call(db, 'claim', { ...requests.claim, requestId })));
  assert.deepEqual(winners.map(r => r.ok).sort(), [false, true]);
  await call(db, 'effect', requests.effect); // Deliberately discard the acknowledgment.
  assert.equal((await call(db, 'effect', requests.effect)).code, 'CONFLICT');
  assert.partialDeepStrictEqual((await call(db, 'reconcile', requests.reconcile)).value,
    { state: 'applied', recordRef: 'effect-1', reservedMicros: 700 });
  assert.ok((await call(db, 'commit', requests.commit)).ok);
  assert.ok((await call(db, 'receipt', requests.receipt)).ok);
  write('ledger.revoked', {});
  for (const op of Object.keys(requests) as Operation[]) {
    assert.equal((await call(db, op, requests[op])).code, 'PERMISSION_DENIED');
  }
});
