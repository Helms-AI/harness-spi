import { readFileSync } from 'node:fs';
import { chatActivity } from '../../catalog/src/chat-activity.mts';
import type { SpiError, WireRequestEnvelope, WireResponseEnvelope } from '../../lib/types.mts';

const request = JSON.parse(readFileSync(0, 'utf8')) as WireRequestEnvelope;
const envelope = { spi: '0.2', id: request.id, provider: 'chat-activity-fixture' } as const;

function error(code: SpiError['code'], message: string): WireResponseEnvelope {
  return { ...envelope, ok: false, error: { code, message, retryable: false } };
}

function invoke({ op, params }: WireRequestEnvelope): WireResponseEnvelope {
  if (op !== 'capabilities') return error('UNSUPPORTED_OP', 'Unknown fixture operation');
  if (Object.keys(params).length) return error('INVALID_PARAMS', 'Expected no parameters');
  return { ...envelope, ok: true, result: { events: chatActivity.events.map(event => event.type), titles: true } };
}

process.stdout.write(JSON.stringify(invoke(request)));
