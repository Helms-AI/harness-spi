// Host-side composition of independent, private messaging sessions. The host
// owns watch streams, checkpoint storage, operator actions and reconnection.
import { validIdentifier } from './message-hints.mts';
import {
  OperatorMentionListener, type OperatorMentionListenerOptions, type OperatorMentionNotice,
  type OperatorMentionReply, type OperatorMentionReplyResult,
} from './operator-mentions.mts';

export interface OperatorMentionScope {
  /** Stable, host-assigned key. Neither namespace nor mailbox names are globally unique. */
  readonly id: string;
  readonly profile: string;
  readonly namespace: string;
}

export interface OperatorMentionConnection extends Omit<OperatorMentionListenerOptions, 'onMention'> {
  readonly scope: OperatorMentionScope;
}

export type ScopedOperatorMentionNotice = OperatorMentionNotice & { readonly scope: OperatorMentionScope };
export type ScopedFullOperatorMention = Extract<ScopedOperatorMentionNotice, { detail: 'full' }>;

export interface OperatorMentionGroupOptions {
  readonly connections: readonly OperatorMentionConnection[];
  readonly onMention: (notice: ScopedOperatorMentionNotice) => void | Promise<void>;
}

interface ScopedListener {
  readonly scope: OperatorMentionScope;
  readonly listener: OperatorMentionListener;
}

interface OperatorCheckpoint {
  readonly scope: OperatorMentionScope;
  readonly cursor: string | undefined;
}

export type OperatorMentionResumeResult = OperatorCheckpoint & (
  | { readonly ok: true; readonly delivered: number }
  | { readonly ok: false; readonly error: Error }
);

export class OperatorMentionGroup {
  readonly #sessions = new Map<string, ScopedListener>();

  constructor({ connections, onMention }: OperatorMentionGroupOptions) {
    const ports = new Set<OperatorMentionConnection['operator']>();
    for (const connection of connections) {
      const { id, profile, namespace } = connection.scope;
      if (![id, profile, namespace].every(validIdentifier)) throw new TypeError('Invalid operator scope');
      if (this.#sessions.has(id)) throw new TypeError('Duplicate operator scope ID');
      if (ports.has(connection.operator)) throw new TypeError('Each operator connection needs its own port');
      ports.add(connection.operator);
      // Copy only public labels. In particular, never surface the watch source,
      // the port or other launch settings carried by the host's config object.
      const scope = Object.freeze({ id, profile, namespace });
      const listener = new OperatorMentionListener({
        ...connection,
        onMention(notice) {
          // Keep the original notice identity for the private reply binding.
          return onMention(Object.freeze(Object.assign(notice, { scope })));
        },
      });
      this.#sessions.set(id, { scope, listener });
    }
  }

  #listener(id: string): OperatorMentionListener {
    const session = this.#sessions.get(id);
    if (!session) throw new TypeError('Unknown operator connection');
    return session.listener;
  }

  cursor(id: string): string | undefined {
    return this.#listener(id).cursor;
  }

  /** Bind the ID when attaching a trusted watch. A hint never chooses a connection. */
  async onMessageReceived(id: string, event: unknown): Promise<number> {
    return this.#listener(id).onMessageReceived(event);
  }

  async resume(id: string): Promise<number> {
    return this.#listener(id).resume();
  }

  /** Start every independent read even when another session is offline. */
  async resumeAll(): Promise<readonly OperatorMentionResumeResult[]> {
    return Promise.all(Array.from(this.#sessions.values(), async ({ scope, listener }): Promise<OperatorMentionResumeResult> => {
      try {
        const delivered = await listener.resume();
        return { scope, cursor: listener.cursor, ok: true, delivered };
      } catch (error) {
        const failure = error instanceof Error ? error : new Error('Operator inbox reconciliation failed');
        return { scope, cursor: listener.cursor, ok: false, error: failure };
      }
    }));
  }

  async reply(notice: ScopedFullOperatorMention, input: OperatorMentionReply): Promise<OperatorMentionReplyResult> {
    return this.#listener(notice.scope.id).reply(notice, input);
  }
}
