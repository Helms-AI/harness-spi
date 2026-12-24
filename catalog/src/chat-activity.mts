// Proposed draft. Deliberately absent from CONTRACTS and TCK_SUITES, because merging a listed contract publishes it.
import type { ContractJsonSchema, ContractSpecification, TckSuite } from '../../lib/types.mts';

const id = { type: 'string', pattern: '^[A-Za-z0-9_-]{1,128}$', maxLength: 128 } as const;
const label = { type: 'string', pattern: '^[a-z][a-z0-9_]{0,31}$', maxLength: 32 } as const;
const count = { type: 'integer', minimum: 0, maximum: Number.MAX_SAFE_INTEGER } as const;
const title = {
  type: 'string', pattern: '^[^/\\\\@`\\x00-\\x1f\\x7f]{1,80}$', minLength: 1, maxLength: 80,
  description: 'Generic label written by the publisher, such as "Read a file". Never copied from a prompt, command, path, query or provider title.',
} as const;
const helperId = { ...id, description: 'Helper agent that did this. Omitted for the main assistant.' } as const;

const correlation = {
  conversationId: { ...id, description: 'Opaque conversation identifier. Never an account, address or path.' },
  turnId: { ...id, description: 'Opaque turn identifier, unique within the conversation.' },
  sequence: { ...count, minimum: 1, description: 'Position in the turn. Starts at 1 and rises by 1 per event.' },
} as const;

type PropertyMap = Readonly<Record<string, ContractJsonSchema>>;

interface ActivityPayload<TFields extends PropertyMap> extends ContractJsonSchema {
  readonly type: 'object';
  readonly additionalProperties: false;
  readonly required: readonly string[];
  readonly properties: typeof correlation & TFields;
}

function payload<const TFields extends PropertyMap>(
  fields: TFields, required: readonly (keyof TFields & string)[],
): ActivityPayload<TFields> {
  return {
    type: 'object', additionalProperties: false,
    required: ['conversationId', 'turnId', 'sequence', ...required],
    properties: { ...correlation, ...fields },
  };
}

const status = { $ref: '#/models/ChatActivityStatus' } as const;
const capabilities = {
  type: 'object', additionalProperties: false, required: ['events', 'titles'],
  properties: {
    events: { type: 'array', items: { type: 'string' }, description: 'Event types this provider can publish.' },
    titles: { type: 'boolean', description: 'Whether tool and helper events may carry a title.' },
  },
} as const satisfies ContractJsonSchema;

export const chatActivity = {
  id: 'chat-activity@0.1', name: 'Chat Activity', version: '0.1.0-draft.1', spiVersion: '0.2',
  status: 'experimental', cardinality: 'collection', failMode: 'fail-open', allowWorkspaceStatic: false,
  summary: 'Observe what an assistant conversation is doing, without its messages, tool data or account details.',
  tags: ['chat', 'activity', 'events', 'observability'],
  supportedTransports: ['exec', 'ipc', 'hybrid', 'injected'],
  features: { required: ['capabilities'], optional: [] },
  related: ['agent-invocation@0.1', 'agent-messaging@1', 'session-wakeup@1'],
  models: {
    ChatTurnOutcome: { kind: 'open-enum', ...label, enum: ['completed', 'cancelled', 'failed'] },
    ChatToolKind: {
      kind: 'open-enum', ...label,
      enum: ['read', 'edit', 'delete', 'move', 'search', 'execute', 'think', 'fetch', 'other'],
    },
    ChatActivityStatus: { kind: 'open-enum', ...label, enum: ['pending', 'in_progress', 'completed', 'failed', 'cancelled'] },
    ChatRequestKind: { kind: 'open-enum', ...label, enum: ['question', 'approval'] },
    ChatRequestStatus: { kind: 'open-enum', ...label, enum: ['waiting', 'resolved', 'expired'] },
    ChatActivityCapabilities: { kind: 'struct', ...capabilities },
  },
  errors: [
    { code: 'INVALID_PARAMS', summary: 'The request carries unexpected parameters.', retryable: false },
    { code: 'UNSUPPORTED_OP', summary: 'Operation unavailable.', retryable: false },
    { code: 'UNAVAILABLE', summary: 'The chat provider is unavailable.', retryable: true },
  ],
  operations: {
    capabilities: {
      required: true, feature: 'capabilities', summary: 'List the event types this provider publishes. Returns no conversation data.',
      inputSchema: { type: 'object', additionalProperties: false, properties: {} }, outputSchema: capabilities,
    },
  },
  events: [
    { type: 'chat.turn_started', summary: 'A turn began.', payload: payload({}, []) },
    {
      type: 'chat.turn_ended', summary: 'A turn ended. Treat its open tools and requests as closed. A helper may keep reporting under the same turn.',
      payload: payload({ outcome: { $ref: '#/models/ChatTurnOutcome' } }, ['outcome']),
    },
    {
      type: 'chat.tool_updated', summary: 'A tool call started or changed status.',
      payload: payload({ toolId: id, kind: { $ref: '#/models/ChatToolKind' }, status, title, helperId }, ['toolId', 'kind', 'status']),
    },
    {
      type: 'chat.plan_updated', summary: 'The plan changed. Counts describe the whole plan, and a total of 0 clears it.',
      payload: payload({ total: count, completed: count, inProgress: count, helperId }, ['total', 'completed', 'inProgress']),
    },
    {
      type: 'chat.helper_updated', summary: 'A helper agent started or changed status.',
      payload: payload({
        helperId: id, status, title,
        parentHelperId: { ...id, description: 'Helper that started this one. Omitted when the main assistant did.' },
      }, ['helperId', 'status']),
    },
    {
      type: 'chat.request_updated', summary: 'The conversation is waiting for the person, or that wait ended.',
      payload: payload({
        requestId: id, kind: { $ref: '#/models/ChatRequestKind' }, status: { $ref: '#/models/ChatRequestStatus' }, helperId,
      }, ['requestId', 'kind', 'status']),
    },
  ],
  stateProjection: { fields: {}, operations: {} },
  aiHints: { invariants: [
    'Never publish message text, reasoning, plan steps, questions, answers, tool input or output, file paths or contents, credentials or account identifiers. This covers envelope fields too.',
    'Identify an event by conversationId, turnId and sequence. Ignore repeats. A republished event keeps its identifiers and content.',
    'Delivery may drop or reorder events. Each update carries the full current state of its subject, so keep the highest sequence per subject.',
    'Treat an unknown kind as other and an unknown status or outcome as unknown. Ignore unknown event types.',
    'Events only report. They never grant permission, answer a request or start work.',
  ] },
} as const satisfies ContractSpecification;

const fixture = { events: chatActivity.events.map(event => event.type), titles: true };

export const chatActivitySuite: TckSuite = {
  spiVersion: '0.2', contract: chatActivity.id, version: chatActivity.version,
  summary: 'Check capability discovery. It does not observe the events a provider emits.',
  requiredFeatures: [...chatActivity.features.required], validateOutputSchema: true,
  fixtures: [{ id: 'capabilities', op: 'capabilities', params: {}, expectOk: true, result: fixture }],
  checks: [
    { id: 'unknown-op', title: 'Reject unknown operations', op: '__tck_nonexistent_op__', params: {}, expectOk: false, expectErrorCode: 'UNSUPPORTED_OP' },
    { id: 'capabilities', title: 'List published events', op: 'capabilities', params: {}, expectOk: true,
      assertions: [{ path: 'events', type: 'array', minItems: 1 }, { path: 'titles', type: 'boolean' }] },
  ],
  negative: [
    { id: 'unexpected-params', title: 'Reject unexpected parameters', op: 'capabilities',
      params: { conversationId: 'conv_1' }, expectErrorCode: 'INVALID_PARAMS' },
  ],
};
