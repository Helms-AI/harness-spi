// Reference behavior for agent-trial@0.1, kept in one JSON file per run.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import { MINIMUM_CASES, MINIMUM_OBSERVATIONS, SIGNIFICANCE } from '../../catalog/src/agent-trial.mts';
import { isDirectEntrypoint } from '../../lib/provider-base.mts';
import type { SpiErrorCode, WireRequestEnvelope, WireResponseEnvelope } from '../../lib/types.mts';

interface Measure { readonly name: string; readonly unit: string; readonly better: 'lower' | 'higher' }
interface Plan {
  readonly trialId: string; readonly title: string; readonly subject: string; readonly cases: readonly string[];
  readonly measure: Measure; readonly guard: { readonly measure: Measure; readonly maximumWorse: number };
}
interface CaseResult { readonly caseId: string; readonly without: number; readonly with: number; readonly guardWithout: number; readonly guardWith: number }
interface Conclusion {
  readonly trialId: string; readonly verdict: 'proven' | 'not-proven' | 'harmful'; readonly cases: number;
  readonly better: number; readonly worse: number; readonly same: number; readonly guardWorse: number;
  readonly meanWithout: number; readonly meanWith: number; readonly gain: number; readonly probability: number; readonly concludedAt: string;
}
interface Observation { readonly caseId: string; readonly applied: boolean; readonly value: number; readonly at: string }
interface Stored {
  readonly plan: Plan; readonly proposedAt: string; readonly results: CaseResult[]; readonly observations: Observation[]; conclusion: Conclusion | null;
}
type Store = Record<string, Stored>;

class Refusal extends Error {
  readonly code: string;
  constructor(code: string, message: string) { super(message); this.code = code; }
}

const improvement = (measure: Measure, before: number, after: number): number =>
  measure.better === 'lower' ? before - after : after - before;
const mean = (values: readonly number[]): number => values.reduce((sum, value) => sum + value, 0) / values.length;

/** Two-sided exact sign test. Cases without a difference do not count. */
export function signTest(better: number, worse: number): number {
  const total = better + worse;
  let term = 2 ** -total;
  let tail = 0;
  for (let k = 0; k <= Math.min(better, worse); k += 1) {
    tail += term;
    term = (term * (total - k)) / (k + 1);
  }
  return Math.min(1, 2 * tail);
}

function judge({ plan, results }: Stored, concludedAt: string): Conclusion {
  const gains = results.map(row => improvement(plan.measure, row.without, row.with));
  const better = gains.filter(gain => gain > 0).length;
  const worse = gains.filter(gain => gain < 0).length;
  const guardWorse = results.filter(row => improvement(plan.guard.measure, row.guardWithout, row.guardWith) < 0).length;
  const gain = mean(gains);
  const probability = signTest(better, worse);
  const clear = probability < SIGNIFICANCE;
  const harmful = guardWorse > plan.guard.maximumWorse || (clear && worse > better);
  return {
    trialId: plan.trialId, verdict: harmful ? 'harmful' : clear && better > worse && gain > 0 ? 'proven' : 'not-proven',
    cases: results.length, better, worse, same: results.length - better - worse, guardWorse,
    meanWithout: mean(results.map(row => row.without)), meanWith: mean(results.map(row => row.with)), gain, probability, concludedAt,
  };
}

const stateOf = (entry: Stored): string => entry.conclusion?.verdict ?? 'collecting';
const view = (entry: Stored): object => ({ ...entry.plan, state: stateOf(entry), proposedAt: entry.proposedAt, recorded: entry.results.length });

function side(rows: readonly Observation[]): { readonly count: number; readonly mean: number | null } {
  return { count: rows.length, mean: rows.length ? mean(rows.map(row => row.value)) : null };
}

/** Add a row, or accept it silently when the same row is already stored. */
function add<T extends { readonly caseId: string }>(rows: T[], row: T): void {
  const known = rows.find(item => item.caseId === row.caseId);
  if (!known) rows.push(row);
  else if (!isDeepStrictEqual(known, row)) throw new Refusal('CONFLICT', `Case ${row.caseId} already has different figures`);
}

export function invoke(store: Store, op: string, params: Record<string, unknown>, now: string): object {
  if (op === 'propose') {
    const plan = params as unknown as Plan;
    if (!Array.isArray(plan.cases) || plan.cases.length < MINIMUM_CASES || new Set(plan.cases).size !== plan.cases.length) {
      throw new Refusal('INVALID_PARAMS', `Name at least ${MINIMUM_CASES} distinct cases`);
    }
    const known = store[plan.trialId];
    if (known && !isDeepStrictEqual(known.plan, plan)) throw new Refusal('CONFLICT', 'The plan is already fixed');
    return view(store[plan.trialId] ??= { plan, proposedAt: now, results: [], observations: [], conclusion: null });
  }
  if (op === 'list') {
    const rows = Object.values(store).filter(entry => !params.state || stateOf(entry) === params.state).reverse();
    const start = Number(params.cursor ?? 0);
    const end = start + Number(params.limit ?? 50);
    return {
      trials: rows.slice(start, end).map(entry => ({
        trialId: entry.plan.trialId, title: entry.plan.title, subject: entry.plan.subject,
        state: stateOf(entry), recorded: entry.results.length, planned: entry.plan.cases.length,
      })),
      nextCursor: end < rows.length ? String(end) : null,
    };
  }
  if (!['read', 'record', 'conclude', 'observe', 'report'].includes(op)) throw new Refusal('UNSUPPORTED_OP', `Unknown operation ${op}`);
  const entry = store[String(params.trialId)];
  if (!entry) throw new Refusal('UNKNOWN_TRIAL', 'No such trial');
  const { plan } = entry;
  if (op === 'read') return { trial: view(entry), results: entry.results, conclusion: entry.conclusion };
  if (op === 'record') {
    const rows = params.results as readonly CaseResult[];
    if (rows.some(row => !plan.cases.includes(row.caseId))) throw new Refusal('INVALID_PARAMS', 'A case is outside the plan');
    for (const row of rows) add(entry.results, row);
    return { trialId: plan.trialId, recorded: entry.results.length, remaining: plan.cases.length - entry.results.length };
  }
  if (op === 'conclude') {
    if (entry.results.length < plan.cases.length) throw new Refusal('INCOMPLETE', 'Some cases have no result');
    return entry.conclusion ??= judge(entry, now);
  }
  if (entry.conclusion?.verdict !== 'proven') throw new Refusal('NOT_PROVEN', 'The trial has not proved this change');
  if (op === 'observe') {
    add(entry.observations, params.observation as Observation);
    return { trialId: plan.trialId, observations: entry.observations.length };
  }
  const { from, to } = params as { readonly from: string; readonly to: string };
  const rows = entry.observations.filter(({ at }) => Date.parse(at) >= Date.parse(from) && Date.parse(at) < Date.parse(to));
  const used = side(rows.filter(row => row.applied));
  const unused = side(rows.filter(row => !row.applied));
  const gain = used.mean === null || unused.mean === null ? null : improvement(plan.measure, unused.mean, used.mean);
  const trialGain = entry.conclusion.gain;
  const health = gain === null || Math.min(used.count, unused.count) < MINIMUM_OBSERVATIONS ? 'too-few'
    : gain <= 0 ? 'gone' : gain >= trialGain / 2 ? 'holding' : 'weaker';
  return { trialId: plan.trialId, from, to, with: used, without: unused, gain, trialGain, health };
}

const file = process.argv[2];
if (file && isDirectEntrypoint(import.meta.url)) {
  const request = JSON.parse(readFileSync(0, 'utf8')) as WireRequestEnvelope;
  const store: Store = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) as Store : {};
  const envelope = { spi: '0.2', id: request.id, provider: 'trial-fixture' } as const;
  let response: WireResponseEnvelope;
  try {
    const result = invoke(store, request.op, request.params, new Date().toISOString());
    writeFileSync(file, JSON.stringify(store));
    response = { ...envelope, ok: true, result };
  } catch (error) {
    if (!(error instanceof Refusal)) throw error;
    // Contracts may declare their own codes. The wire type lists only the shared ones.
    response = { ...envelope, ok: false, error: { code: error.code as SpiErrorCode, message: error.message, retryable: false } };
  }
  process.stdout.write(JSON.stringify(response) + '\n');
}
