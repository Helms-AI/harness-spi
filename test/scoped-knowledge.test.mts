import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import { createSpiContainer, registerProvider, writeUserBindings } from '../lib/container.mts';
import type { PolicyVerdict } from '../lib/generated-contracts.mts';
import type { PipelineInvocationResult } from '../lib/types.mts';

function isolatedHome(t: TestContext): NodeJS.ProcessEnv {
  const home = mkdtempSync(join(tmpdir(), 'spi-context-'));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  return { HOME: home, HARNESS_SPI_HOME: join(home, 'spi') };
}

test('ordering two installed contributors preserves both until one is explicitly excluded', async (t) => {
  const env = isolatedHome(t);
  const contract = 'context-provider@1';
  for (const [id, priority] of [['manual', 90], ['notes', 10]] as const) {
    registerProvider({
      id, priority, contract, contractVersion: '1.0.0', features: ['collect'],
      transport: 'static', static: { collect: { items: [{ id, markdown: 'Public example' }] } },
    }, { env });
  }
  const spi = createSpiContainer({ env });
  const collect = async (disabled: string[]): Promise<string[]> => {
    writeUserBindings({ contracts: { [contract]: { order: ['notes'], disabled } } }, { env });
    const result = await spi.invokeCollection(contract, 'collect', { maxTokens: 150 });
    assert.deepEqual(result.errors, []);
    return result.results.map(entry => entry.provider);
  };
  assert.deepEqual(await collect([]), ['notes', 'manual']);
  assert.deepEqual(await collect(['manual']), ['notes']);
  assert.deepEqual(await collect(['notes']), ['manual']);
});

// Consumer fixture only. The host owns the grant and the required stage identity.
interface ReadRequest {
  readonly resolveScope?: () => boolean;
  readonly policy: PipelineInvocationResult<PolicyVerdict>;
  readonly read: () => string;
}

function readIfAuthorized(request: ReadRequest): string | undefined {
  const { policy, resolveScope, read } = request;
  if (!policy.ok || policy.disabled || policy.verdict?.decision !== 'allow') return undefined;
  const [guard] = policy.stages;
  if (policy.stages.length !== 1 || guard?.provider !== 'required-guard') return undefined;
  if (!guard.ok || guard.result?.decision !== 'allow' || resolveScope?.() !== true) return undefined;
  return read();
}

test('an empty fail-closed command pipeline can allow, but cannot authorize a scoped read', async (t) => {
  const spi = createSpiContainer({ env: isolatedHome(t) });
  const policy = await spi.invokePipeline('policy-guard@1', 'evaluate-command', { command: 'example' });
  assert.deepEqual(policy.stages, []);
  assert.equal(policy.verdict?.decision, 'allow');
  assert.equal(readIfAuthorized({ policy, resolveScope: () => true, read: () => assert.fail('empty chain reached source') }), undefined);
});

test('a mandatory resolver and the intended guard must both authorize before reading', async (t) => {
  const env = isolatedHome(t);
  const evaluate = (id: string, decision: PolicyVerdict['decision']): Promise<PipelineInvocationResult<PolicyVerdict>> =>
    createSpiContainer({ env, injected: { 'policy-guard@1': [{ id, invoke: () => ({ decision }) }] } })
      .invokePipeline('policy-guard@1', 'evaluate-command', { command: 'example' });
  const policy = await evaluate('required-guard', 'allow');
  const denied = (): never => assert.fail('unauthorized call reached source');
  assert.equal(readIfAuthorized({ policy, read: denied }), undefined);
  assert.equal(readIfAuthorized({ policy, resolveScope: () => false, read: denied }), undefined);
  const resolveScope = (): boolean => true;
  assert.equal(readIfAuthorized({ policy: await evaluate('other', 'allow'), resolveScope, read: denied }), undefined);
  for (const decision of ['ask', 'deny'] as const) {
    assert.equal(readIfAuthorized({ policy: await evaluate('required-guard', decision), resolveScope, read: denied }), undefined);
  }
  assert.equal(readIfAuthorized({ policy, resolveScope, read: () => 'approved' }), 'approved');
});
