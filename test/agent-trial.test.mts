import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { agentTrial, agentTrialSuite } from '../catalog/src/agent-trial.mts';
import { lintContract } from '../lib/contracts-lifecycle.mts';
import { runTckVerification } from '../lib/tck.mts';
import type { ProviderDescriptor } from '../lib/types.mts';
import { invoke, signTest } from './fixtures/agent-trial-provider.mts';
import { sandbox } from './sandbox.mts';

test('agent trial TCK passes twice against the same stored trials', async t => {
  const { env, cwd, write } = sandbox(t);
  mkdirSync(join(cwd, agentTrial.id));
  const contractUri = pathToFileURL(write(agentTrial.id + '/contract.json', agentTrial)).href;
  write(agentTrial.id + '/tck.json', agentTrialSuite);
  const descriptor: ProviderDescriptor = {
    id: 'trial-fixture', contract: agentTrial.id, contractVersion: agentTrial.version, contractUri,
    spiVersion: '0.2', transport: 'exec', features: [...agentTrial.features.required, ...agentTrial.features.optional],
    exec: {
      command: process.execPath, pool: false,
      args: [fileURLToPath(new URL('fixtures/agent-trial-provider.mts', import.meta.url)), join(cwd, 'store.json')],
    },
  };
  const descriptorPath = write(agentTrial.id + '/provider.json', descriptor);
  for (let run = 0; run < 2; run += 1) {
    const report = await runTckVerification({
      contractId: agentTrial.id, descriptorPath, env: { ...env, PATH: process.env.PATH }, workspaceRoot: cwd, strictNegative: true,
    });
    assert.equal(report.ok, true, JSON.stringify(report, null, 2));
    assert.equal(report.summary?.skipped, 0);
  }
});

test('agent trial contract passes the contract linter', () => {
  const report = lintContract({ contract: agentTrial, tck: agentTrialSuite });
  assert.equal(report.ok, true, JSON.stringify(report, null, 2));
});

test('sign test matches known two-sided values', () => {
  assert.equal(signTest(0, 0), 1);
  assert.equal(signTest(10, 10), 1);
  assert.equal(signTest(5, 0), 0.0625);
  assert.ok(Math.abs(signTest(15, 5) - 0.04138946533203125) < 1e-12);
  assert.ok(Math.abs(signTest(14, 6) - 0.11531829833984375) < 1e-12);
});

test('a change in use holds, weakens or disappears against its trial gain', () => {
  const fixture = (id: string): Record<string, unknown> => {
    const found = agentTrialSuite.fixtures?.find(item => item.id === id);
    assert.ok(found);
    return found.params;
  };
  const now = '2026-01-01T00:00:00Z';
  for (const [used, health] of [[25, 'holding'], [27, 'weaker'], [30, 'gone']] as const) {
    const store = {};
    invoke(store, 'propose', fixture('propose-fixture'), now);
    invoke(store, 'record', fixture('record-fixture'), now);
    invoke(store, 'conclude', { trialId: 'tck-proven' }, now);
    for (let index = 0; index < 10; index += 1) {
      const applied = index % 2 === 0;
      invoke(store, 'observe', { trialId: 'tck-proven', observation: { caseId: `use-${index}`, applied, value: applied ? used : 30, at: '2026-02-02T00:00:00Z' } }, now);
    }
    // The end of the period is excluded.
    invoke(store, 'observe', { trialId: 'tck-proven', observation: { caseId: 'later', applied: true, value: 0, at: '2026-02-08T00:00:00Z' } }, now);
    const report = invoke(store, 'report', fixture('report-fixture'), now);
    assert.partialDeepStrictEqual(report, { health, with: { count: 5, mean: used }, trialGain: 10 });
  }
});
