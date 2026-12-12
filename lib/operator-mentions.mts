// For a trusted host only. Use a private operator session and a personal watch
// stream. No operator data goes through the agent client or shared subscribers.
import { SingletonBinding } from './container.mts';
import type {
  AgentMessage, AgentMessagingV1InboxParams, AgentMessagingV1InboxResult, AgentMessagingV1ReplyResult,
} from './generated-contracts.mts';
import { supportsMentions } from './invocation-policy.mts';
import { messageHint, validIdentifier } from './message-hints.mts';
import { InboxReader, type MessagingPort } from './messaging.mts';
import type { SingletonInvocationResult } from './types.mts';

export interface OperatorMentionMessage extends AgentMessage {
  readonly id: string;
  readonly from: string;
  readonly room: string;
  readonly to: string;
  readonly body: string;
  readonly mentions: string[];
}

export type OperatorMentionNotice =
  | { readonly detail: 'full'; readonly message: OperatorMentionMessage; readonly replyExpected: boolean }
  | { readonly detail: 'metadata'; readonly id: string; readonly from: string; readonly room: string }
  | { readonly detail: 'counts'; readonly count: 1 };

export type FullOperatorMention = Extract<OperatorMentionNotice, { detail: 'full' }>;

/** The host supplies text and an idempotency key only after the operator chooses to reply. */
export interface OperatorMentionReply {
  readonly body: string;
  readonly submissionId: string;
}

export type OperatorMentionReplyResult = SingletonInvocationResult<AgentMessagingV1ReplyResult>;

interface ReplyOrigin {
  readonly provider: string;
  readonly parent: string;
}

export interface OperatorMentionListenerOptions {
  readonly operator: MessagingPort;
  /** Trusted mailbox and watch source supplied by the host, never by an event. */
  readonly endpoint: string;
  readonly source: string;
  readonly cursor?: string;
  readonly signal?: AbortSignal;
  readonly detail?: OperatorMentionNotice['detail'] | 'off';
  readonly onMention: (notice: OperatorMentionNotice) => void | Promise<void>;
}

function validAddresses(value: unknown): value is string[] {
  return Array.isArray(value) && value.length <= 12
    && value.every((id: unknown) => typeof id === 'string' && /^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/.test(id));
}

export class OperatorMentionListener {
  readonly #operator: MessagingPort;
  readonly #source: string;
  readonly #endpoint: string;
  readonly #detail: OperatorMentionListenerOptions['detail'];
  readonly #deliver: OperatorMentionListenerOptions['onMention'];
  readonly #recent = new Set<string>();
  readonly #reader: InboxReader;
  readonly #signal?: AbortSignal;
  readonly #binding = new SingletonBinding();
  readonly #origins = new WeakMap<FullOperatorMention, ReplyOrigin>();
  #pageProvider?: string;
  #unreported = 0;

  constructor(options: OperatorMentionListenerOptions) {
    if (!validIdentifier(options.source) || !validIdentifier(options.endpoint)) {
      throw new TypeError('Expected a trusted operator watch source and mailbox endpoint');
    }
    if (options.detail !== undefined && !['off', 'counts', 'metadata', 'full'].includes(options.detail)) {
      throw new TypeError('Unknown operator notification detail');
    }
    this.#operator = options.operator;
    this.#source = options.source;
    this.#endpoint = options.endpoint;
    this.#detail = options.detail ?? 'full';
    this.#deliver = options.onMention;
    this.#signal = options.signal;
    this.#reader = new InboxReader({ readChanges: input => this.#readOperatorPage(input) }, {
      cursor: options.cursor,
      signal: options.signal,
      mentionedOnly: true,
      accept: async page => {
        for (const message of page.messages) {
          if (await this.#dispatch(message)) this.#unreported++;
        }
      },
    });
  }

  get cursor(): string | undefined {
    return this.#reader.cursor;
  }

  async onMessageReceived(event: unknown): Promise<number> {
    if (this.#detail === 'off' || !event || typeof event !== 'object'
      || !('source' in event) || event.source !== this.#source) return 0;
    // Only an admitted inbox read can supply the body or direct attention.
    if (!messageHint(event).room) return 0;
    return this.resume();
  }

  // Only the first caller reports deliveries when concurrent hints share a read.
  async resume(): Promise<number> {
    if (this.#detail === 'off') return 0;
    try {
      await this.#reader.resume();
      return this.#unreported;
    } finally {
      this.#unreported = 0;
    }
  }

  /** Only the original full notice can authorize the route. The provider resolves
   * the thread and audience from its own exact parent. No event fields are used. */
  async reply(notice: FullOperatorMention, { body, submissionId }: OperatorMentionReply): Promise<OperatorMentionReplyResult> {
    const origin = this.#origins.get(notice);
    if (!origin) throw new TypeError('Expected an original full notice from this operator session');
    if (typeof body !== 'string' || !body.trim() || !validIdentifier(submissionId)) {
      throw new TypeError('Expected reply text and a stable submission ID');
    }
    await this.#verifiedProvider(origin.provider);
    this.#signal?.throwIfAborted();
    return this.#operator.reply(
      { replyTo: origin.parent, body, submissionId },
      { binding: this.#binding },
    );
  }

  async #verifiedProvider(expectedProvider?: string): Promise<string> {
    this.#signal?.throwIfAborted();
    const status = await this.#operator.invoke('status', {}, { binding: this.#binding });
    if (!status.ok || !status.result?.connected || status.result.actorKind !== 'operator'
      || status.result.endpoint !== this.#endpoint || !status.provider || !supportsMentions(status)
      || (expectedProvider !== undefined && status.provider !== expectedProvider)
      || !status.features?.includes('watch-events') || !status.features.includes('cursor')) {
      throw new Error('Expected a verified operator mailbox supporting mentions, watch-events and cursor');
    }
    return status.provider;
  }

  async #readOperatorPage(
    input: AgentMessagingV1InboxParams = {},
  ): Promise<SingletonInvocationResult<AgentMessagingV1InboxResult>> {
    const provider = await this.#verifiedProvider(this.#pageProvider);
    this.#signal?.throwIfAborted();
    const outcome = await this.#operator.readChanges(input, { binding: this.#binding });
    if (!outcome.ok || outcome.provider !== provider || !supportsMentions(outcome)
      || !outcome.result?.nextCursor) {
      throw new Error('Could not reconcile the operator mention checkpoint');
    }
    this.#pageProvider = provider;
    return outcome;
  }

  async #dispatch(message: AgentMessage): Promise<boolean> {
    const { id, from, room, to, mentions, responders } = message;
    if (!validIdentifier(id) || !validIdentifier(from) || !validIdentifier(room) || to !== room
      || !validAddresses(mentions) || !mentions.includes(this.#endpoint) || this.#recent.has(id)) return false;
    if (responders !== undefined && (!validAddresses(responders)
      || !responders.every(recipient => mentions.includes(recipient)))) return false;
    if (this.#detail === 'counts') {
      await this.#deliver({ detail: 'counts', count: 1 });
    } else if (this.#detail === 'metadata') {
      await this.#deliver({ detail: 'metadata', id, from, room });
    } else {
      if (typeof message.body !== 'string' || !this.#pageProvider) throw new Error('Missing operator message body or provider');
      const replyExpected = message.needs === 'answer' && responders?.includes(this.#endpoint) === true;
      const admitted: OperatorMentionMessage = { ...message, id, from, room, to, body: message.body, mentions };
      const notice: FullOperatorMention = { detail: 'full', message: admitted, replyExpected };
      this.#origins.set(notice, { provider: this.#pageProvider, parent: id });
      try {
        await this.#deliver(notice);
      } catch (error) {
        this.#origins.delete(notice);
        throw error;
      }
    }
    // The cursor handles restarts. Bound duplicate suppression for a partial page.
    this.#recent.add(id);
    if (this.#recent.size > 1024) {
      const oldest = this.#recent.values().next();
      if (!oldest.done) this.#recent.delete(oldest.value);
    }
    return true;
  }
}
