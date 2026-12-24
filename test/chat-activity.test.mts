import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chatActivity, chatActivitySuite } from '../catalog/src/chat-activity.mts';
import { CONTRACTS } from '../catalog/src/contracts.mts';
import { TCK_SUITES } from '../catalog/src/tck.mts';
import { lintContract } from '../lib/contracts-lifecycle.mts';
import { emitBuiltInContractsRegistryFile } from '../lib/spi-codegen/registry-emitter.mts';
import { runTckVerification, validateOutputSchema } from '../lib/tck.mts';
import type { ContractSpecification, ProviderDescriptor } from '../lib/types.mts';
import { sandbox } from './sandbox.mts';

type EventType = (typeof chatActivity.events)[number]['type'];
type Payload = Readonly<Record<string, string | number>>;

const at = { conversationId: 'conv_1', turnId: 'turn_1', sequence: 2 } as const;
const samples: Readonly<Record<EventType, Payload>> = {
  'chat.turn_started': { ...at, sequence: 1 },
  'chat.turn_ended': { ...at, outcome: 'completed' },
  'chat.tool_updated': { ...at, toolId: 'tool_1', kind: 'read', status: 'in_progress', title: 'Read a file', helperId: 'helper_1' },
  'chat.plan_updated': { ...at, total: 3, completed: 1, inProgress: 1 },
  'chat.helper_updated': { ...at, helperId: 'helper_1', status: 'in_progress', title: 'Review the change' },
  'chat.request_updated': { ...at, requestId: 'request_1', kind: 'question', status: 'waiting' },
};

const spec: ContractSpecification = chatActivity;

function check(type: EventType, payload: Payload): readonly string[] {
  const event = chatActivity.events.find(item => item.type === type);
  assert.ok(event, `Missing event ${type}`);
  return validateOutputSchema(payload, event.payload, spec);
}

const types = Object.keys(samples) as readonly EventType[];

test('chat activity is a lint-clean draft that stays out of the published catalog', () => {
  assert.equal(chatActivity.id, 'chat-activity@0.1');
  assert.match(chatActivity.version, /^0\.1\.0-draft\.\d+$/);
  const lint = lintContract({ contract: chatActivity, tck: chatActivitySuite });
  assert.equal(lint.ok, true, JSON.stringify(lint.errors));
  assert.deepEqual(lint.warnings, []);
  assert.equal(CONTRACTS.some(item => item.id === chatActivity.id), false);
  assert.equal(chatActivity.id in TCK_SUITES, false);
});

test('each event accepts its sample and requires the ordering identifiers', () => {
  assert.deepEqual(chatActivity.events.map(item => item.type).sort(), [...types].sort());
  for (const type of types) {
    assert.deepEqual(check(type, samples[type]), [], type);
    for (const key of ['conversationId', 'turnId', 'sequence'] as const) {
      const { [key]: _dropped, ...rest } = samples[type];
      assert.ok(check(type, rest).length, `${type} accepted a payload without ${key}`);
    }
    for (const sequence of [0, 1.5, Number.MAX_SAFE_INTEGER + 1]) {
      assert.ok(check(type, { ...samples[type], sequence }).length, `${type} accepted sequence ${sequence}`);
    }
  }
});

test('events reject content fields, paths and account-shaped identifiers', () => {
  for (const type of types) {
    for (const field of ['text', 'message', 'input', 'output', 'path', 'command', 'account', 'email', 'question']) {
      assert.ok(check(type, { ...samples[type], [field]: 'x' }).length, `${type} accepted ${field}`);
    }
    for (const conversationId of ['person@example.com', '/work/project', 'two words', '', 'a'.repeat(129)]) {
      assert.ok(check(type, { ...samples[type], conversationId }).length, `${type} accepted ${conversationId}`);
    }
  }
  for (const type of ['chat.tool_updated', 'chat.helper_updated'] as const) {
    for (const title of ['', 'Read src/main.ts', 'C:\\work', 'one\ntwo', 'person@example.com', 'a'.repeat(81)]) {
      assert.ok(check(type, { ...samples[type], title }).length, `${type} accepted title ${JSON.stringify(title)}`);
    }
  }
});

test('unknown kinds, statuses and outcomes stay valid as short names, never as prose', () => {
  const open = [
    ['chat.turn_ended', 'outcome'], ['chat.tool_updated', 'kind'], ['chat.tool_updated', 'status'],
    ['chat.helper_updated', 'status'], ['chat.request_updated', 'kind'], ['chat.request_updated', 'status'],
  ] as const satisfies readonly (readonly [EventType, string])[];
  for (const [type, field] of open) {
    assert.deepEqual(check(type, { ...samples[type], [field]: 'future_value' }), []);
    assert.ok(check(type, { ...samples[type], [field]: 'Free text from a person' }).length);
  }
});

test('generated TypeScript bindings keep the event names and open values', () => {
  const source = emitBuiltInContractsRegistryFile([chatActivity], { typesImportPath: './types.mts' });
  for (const type of types) assert.ok(source.includes(type), `Missing generated event ${type}`);
  assert.match(source, /ChatActivityStatus/);
});

test('the TCK runs against a local provider without publishing the draft', async t => {
  const { env, cwd, write } = sandbox(t);
  mkdirSync(join(cwd, chatActivity.id));
  const contractUri = pathToFileURL(write(chatActivity.id + '/contract.json', chatActivity)).href;
  write(chatActivity.id + '/tck.json', chatActivitySuite);
  const descriptor: ProviderDescriptor = {
    id: 'chat-activity-fixture', contract: chatActivity.id, contractVersion: chatActivity.version, contractUri,
    spiVersion: '0.2', transport: 'exec', features: chatActivity.features.required,
    exec: {
      command: process.execPath,
      args: [fileURLToPath(new URL('fixtures/chat-activity-provider.mts', import.meta.url))], pool: false,
    },
  };
  const report = await runTckVerification({
    contractId: chatActivity.id, descriptorPath: write(chatActivity.id + '/provider.json', descriptor),
    env: { ...env, PATH: process.env.PATH }, workspaceRoot: cwd, strictNegative: true,
  });
  assert.equal(report.ok, true, JSON.stringify(report, null, 2));
});
