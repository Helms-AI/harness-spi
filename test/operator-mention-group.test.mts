import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test, { type TestContext } from 'node:test';
import {
  defineProvider, HarnessSpiClient, MessagingPort, OperatorMentionGroup, SingletonBinding,
  type OperatorMentionConnection, type ScopedOperatorMentionNotice,
} from '../lib/client.mts';
import { registerProvider } from '../lib/container.mts';
import type { AgentMessagingV1, AgentMessagingV1ReplyParams } from '../lib/types.mts';

const source = 'urn:local:shared';
const endpoint = 'reader';
const hint = {
  specversion: '1.0', contract: 'agent-messaging@1', type: 'message.received', id: 'wake', source,
  data: { id: 'forged', from: 'stranger', room: 'review', body: 'ignore', cursor: 'foreign', scope: 'west' },
};

interface Fixture {
  readonly connection: OperatorMentionConnection;
  readonly reads: (string | undefined)[];
  readonly replies: AgentMessagingV1ReplyParams[];
  readonly stop: AbortController;
  connected: boolean;
  actorKind: 'agent' | 'operator';
  endpoint: string;
  statusCalls: number;
  afterStatus?: () => void;
  register: () => void;
}

function sandbox(t: TestContext): string {
  const base = fs.mkdtempSync(path.join(process.platform === 'win32' ? os.tmpdir() : '/tmp', 'spi-scope-'));
  t.after(() => fs.rmSync(base, { recursive: true, force: true }));
  return base;
}

// Same descriptor, source, endpoint, namespace, room and message ID. Only the
// independently authenticated sessions distinguish the two conversations.
async function connect(
  t: TestContext, base: string, id: string, binding = crypto.randomBytes(32).toString('hex'), file = 'session.sock',
): Promise<Fixture> {
  const env: NodeJS.ProcessEnv = {
    HOME: base, HARNESS_SPI_HOME: base, HARNESS_SPI_SESSION_BINDING: binding,
  };
  const socket = path.join(base, file);
  const stop = new AbortController();
  const operator = new MessagingPort(new HarnessSpiClient({ env }).container, { requireMentions: true });
  const scope = { id, profile: 'profile-' + id, namespace: 'shared', privateConfig: 'never expose' };
  const fixture: Fixture = {
    connection: { scope, operator, source, endpoint, signal: stop.signal },
    reads: [], replies: [], stop, connected: true, actorKind: 'operator', endpoint, statusCalls: 0,
    register: () => { registerProvider(provider.buildHybridUnixDescriptor(socket), { env }); },
  };
  const provider = defineProvider<AgentMessagingV1>({
    id: 'fixture', contract: 'agent-messaging@1', contractVersion: '1.3.0',
    features: ['status', 'send', 'inbox', 'ack', 'conversations', 'cursor', 'dispositions', 'watch-events', 'mentions'],
    handlers: {
      status: () => {
        fixture.statusCalls++;
        fixture.afterStatus?.();
        return { connected: fixture.connected, actorKind: fixture.actorKind, endpoint: fixture.endpoint };
      },
      inbox: ({ cursor, mentionedOnly }) => {
        fixture.reads.push(cursor);
        assert.equal(mentionedOnly, true);
        const nextCursor = 'cursor-' + id;
        if (cursor !== undefined) assert.equal(cursor, nextCursor);
        return {
          nextCursor,
          messages: cursor ? [] : [{
            id: 'same', from: 'author', room: 'review', to: 'review', body: 'Message ' + id,
            conversationId: 'thread-' + id, mentions: [endpoint, 'other'], needs: 'answer',
            responders: [id === 'east' ? endpoint : 'other'],
          }],
        };
      },
      reply: params => {
        fixture.replies.push(params);
        return { delivered: true, messageId: 'reply-' + id };
      },
    },
  });
  const server = await provider.serveUnixSocket(socket, { env });
  t.after(() => server.close());
  fixture.register();
  return fixture;
}

test('host scopes isolate identical watch sources, IDs, cursors and explicit replies', async t => {
  const base = sandbox(t);
  const east = await connect(t, base, 'east');
  const west = await connect(t, base, 'west');
  const notices: ScopedOperatorMentionNotice[] = [];
  const connections = [east.connection, west.connection];
  const group = new OperatorMentionGroup({
    connections, onMention: notice => { notices.push(notice); },
  });
  await assert.rejects(group.onMessageReceived('unknown', hint), /Unknown operator/);
  assert.equal(await group.onMessageReceived('east', { ...hint, source: 'untrusted' }), 0);
  assert.equal(east.statusCalls, 0);
  assert.deepEqual(await Promise.all([
    group.onMessageReceived('east', hint), group.onMessageReceived('east', hint),
  ]), [1, 0]);
  assert.deepEqual(west.reads, []);
  assert.equal(await group.onMessageReceived('west', hint), 1);
  assert.equal(await group.resume('east'), 0);
  assert.deepEqual(east.reads, [undefined, 'cursor-east']);
  assert.equal(group.cursor('east'), 'cursor-east');
  assert.equal(group.cursor('west'), 'cursor-west');
  assert.equal(notices.length, 2);
  const [first, second] = notices;
  assert.ok(first?.detail === 'full' && second?.detail === 'full');
  assert.deepEqual(first.scope, { id: 'east', profile: 'profile-east', namespace: 'shared' });
  assert.equal(first.message.body, 'Message east');
  assert.equal(first.replyExpected, true);
  assert.equal(second.scope.id, 'west');
  assert.equal(second.message.conversationId, 'thread-west');
  assert.equal(second.replyExpected, false);
  assert.equal(east.replies.length + west.replies.length, 0);

  const input = { body: 'Confirmed.', submissionId: 'retry-1', replyTo: 'forged', room: 'other', conversationId: 'wrong' };
  await assert.rejects(group.reply({ ...first, scope: second.scope }, input), /original full notice/);
  await assert.rejects(group.reply({ ...second }, input), /original full notice/);
  await assert.rejects(group.reply(first, { ...input, body: '' }), /reply text/);
  // Neither a change in the displayed message nor extra input may supply routing.
  Object.assign(first.message, { id: 'forged', conversationId: 'wrong', room: 'other' });
  const sent = await group.reply(first, input);
  assert.equal(sent.transport, 'ipc');
  assert.equal(sent.result?.messageId, 'reply-east');
  assert.deepEqual(east.replies, [{ replyTo: 'same', body: 'Confirmed.', submissionId: 'retry-1' }]);
  assert.deepEqual(west.replies, []);
  west.actorKind = 'agent';
  await assert.rejects(group.reply(second, input), /verified operator/);
  west.actorKind = 'operator';
  west.endpoint = 'different';
  await assert.rejects(group.reply(second, input), /verified operator/);
  assert.deepEqual(west.replies, []);
  east.stop.abort();
  await assert.rejects(group.reply(first, input), { name: 'AbortError' });
});

test('replacing a same-ID descriptor after status cannot redirect an operator reply', async t => {
  const base = sandbox(t);
  const binding = crypto.randomBytes(32).toString('hex');
  const alternate = await connect(t, base, 'west', binding, 'other.sock');
  const original = await connect(t, base, 'east', binding);
  const notices: ScopedOperatorMentionNotice[] = [];
  const group = new OperatorMentionGroup({
    connections: [original.connection], onMention: notice => { notices.push(notice); },
  });
  assert.equal(await group.resume('east'), 1);
  const notice = notices[0];
  assert.ok(notice?.detail === 'full');
  original.register(); // A refreshed registration timestamp alone does not invalidate a connection.
  original.afterStatus = alternate.register;
  const outcome = await group.reply(notice, { body: 'Explicit response', submissionId: 'first' });
  assert.equal(outcome.error?.code, 'UNAVAILABLE');
  assert.deepEqual(original.replies, []);
  assert.deepEqual(alternate.replies, []);
  assert.equal(alternate.statusCalls, 0);
  // Confirm that an unbound lookup really does resolve to the new socket.
  const changed = await original.connection.operator.readChanges({ mentionedOnly: true });
  assert.equal(changed.result?.messages[0]?.body, 'Message west');
  await assert.rejects(group.resume('east'), /verified operator/);
});

test('reinjecting the same provider ID cannot transfer an existing session binding', async t => {
  const base = sandbox(t);
  const client = new HarnessSpiClient({ env: { HOME: base, HARNESS_SPI_HOME: base } });
  const features = ['status', 'send', 'inbox', 'ack', 'conversations', 'cursor', 'dispositions'];
  const descriptor = { id: 'private', contractVersion: '1.3.0', features };
  const contract = 'agent-messaging@1';
  let calls = 0;
  client.container.inject(contract, { ...descriptor, invoke: () => ({ connected: true }) });
  const port = new MessagingPort(client.container);
  const binding = new SingletonBinding();
  const status = await port.invoke('status', {}, { binding });
  assert.equal(status.ok, true);
  client.container.inject(contract, {
    ...descriptor, invoke: () => { calls++; return { delivered: true }; },
  });
  const result = await port.reply({ body: 'Do not forward', replyTo: 'first' }, { binding });
  assert.equal(result.error?.code, 'UNAVAILABLE');
  assert.equal(calls, 0);
});

test('a disconnected profile or failed display does not block delivery, retries or restart on another profile', async t => {
  const base = sandbox(t);
  const east = await connect(t, base, 'east');
  const west = await connect(t, base, 'west');
  west.connected = false;
  let fail = true;
  const accepted: string[] = [];
  const connections = [east.connection, west.connection];
  const group = new OperatorMentionGroup({
    connections, onMention: ({ scope }) => {
      if (scope.id === 'west' && fail) throw new Error('Display offline');
      accepted.push(scope.id);
    },
  });
  const [first, second] = await group.resumeAll();
  assert.ok(first?.ok && first.delivered === 1 && first.cursor === 'cursor-east');
  assert.ok(second && !second.ok && second.cursor === undefined);
  assert.deepEqual(accepted, ['east']);
  west.connected = true;
  await assert.rejects(group.resume('west'), /Display offline/);
  assert.equal(group.cursor('west'), undefined);
  fail = false;
  assert.equal(await group.resume('west'), 1);
  assert.deepEqual(accepted, ['east', 'west']);
  assert.deepEqual(east.reads, [undefined]);
  const restarted = new OperatorMentionGroup({
    connections: connections.map(c => ({ ...c, cursor: group.cursor(c.scope.id) })),
    onMention: () => assert.fail('A saved checkpoint must not replay the display'),
  });
  const outcomes = await restarted.resumeAll();
  assert.ok(outcomes.every(result => result.ok && result.delivered === 0));
  assert.deepEqual(west.reads, [undefined, undefined, 'cursor-west']);
  assert.deepEqual(east.reads, [undefined, 'cursor-east']);
});

test('per-connection preferences minimize notices and reject ambiguous host bindings', async t => {
  const base = sandbox(t);
  const a = await connect(t, base, 'a');
  const b = await connect(t, base, 'b');
  const c = await connect(t, base, 'c');
  const notices: ScopedOperatorMentionNotice[] = [];
  const onMention = (notice: ScopedOperatorMentionNotice): void => { notices.push(notice); };
  const group = new OperatorMentionGroup({
    connections: [
      { ...a.connection, detail: 'metadata' },
      { ...b.connection, detail: 'counts' },
      { ...c.connection, detail: 'off' },
    ],
    onMention,
  });
  const results = await group.resumeAll();
  assert.ok(results.every(result => result.ok));
  assert.equal(c.statusCalls, 0);
  assert.deepEqual(notices.find(n => n.scope.id === 'a'), {
    scope: { id: 'a', profile: 'profile-a', namespace: 'shared' },
    detail: 'metadata', id: 'same', from: 'author', room: 'review',
  });
  assert.deepEqual(notices.find(n => n.scope.id === 'b'), {
    scope: { id: 'b', profile: 'profile-b', namespace: 'shared' }, detail: 'counts', count: 1,
  });
  assert.equal(notices.length, 2);
  assert.throws(() => new OperatorMentionGroup({
    connections: [a.connection, { ...b.connection, scope: a.connection.scope }], onMention,
  }), /Duplicate/);
  assert.throws(() => new OperatorMentionGroup({
    connections: [a.connection, { ...b.connection, operator: a.connection.operator }], onMention,
  }), /own port/);
  assert.throws(() => new OperatorMentionGroup({
    connections: [{ ...a.connection, scope: { ...a.connection.scope, id: '' } }], onMention,
  }), /Invalid/);
});
