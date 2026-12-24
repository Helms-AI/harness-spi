import type { ContractJsonSchema, ContractSpecification, TckSuite } from '../../lib/types.mts';

/** Fewest paired cases a trial may register. */
export const MINIMUM_CASES = 20;
/** A result counts as chance unless its two-sided sign test falls below this probability. */
export const SIGNIFICANCE = 0.05;
/** Fewest observations on each side before a report judges a change in use. */
export const MINIMUM_OBSERVATIONS = 5;

const identifier = { type: 'string', pattern: '^[A-Za-z0-9][A-Za-z0-9_.:#/-]{0,127}$' } as const;
const label = { type: 'string', minLength: 1, maxLength: 200 } as const;
const summary = { type: 'string', minLength: 1, maxLength: 1000 } as const;
const instant = { type: 'string', format: 'date-time' } as const;
const count = { type: 'integer', minimum: 0 } as const;
const figure = { type: 'number' } as const;
const maybeFigure = { type: ['number', 'null'] } as const;

function object<const T extends Record<string, ContractJsonSchema>>(
  properties: T,
  required: readonly (keyof T & string)[],
): ContractJsonSchema {
  return { type: 'object', additionalProperties: false, properties, required };
}

const measure = object({
  name: label, unit: { type: 'string', minLength: 1, maxLength: 40 },
  better: { type: 'string', enum: ['lower', 'higher'], description: 'The direction that counts as an improvement.' },
}, ['name', 'unit', 'better']);
const change = object({
  kind: {
    type: 'string', enum: ['rule', 'knowledge', 'skill', 'permission', 'check', 'team', 'tool', 'other'], 'x-open-enum': true,
    description: 'What the agent receives.',
  },
  summary,
  contract: { ...label, description: 'Contract that delivers the change, such as policy-guard@1.' },
}, ['kind', 'summary']);
const guard = object({
  measure,
  maximumWorse: { ...count, description: 'Most cases in which the guard may get worse before the trial counts as harmful.' },
}, ['measure', 'maximumWorse']);
const planFields = {
  trialId: identifier, title: label, subject: { ...identifier, description: 'Agent or group that receives the change.' },
  change, measure, guard,
  visibleIn: { ...summary, description: 'Where people can see the change in a report or in what the agent delivers.' },
  cases: { type: 'array', minItems: MINIMUM_CASES, maxItems: 1000, items: identifier, description: 'Distinct cases fixed before any result exists.' },
} as const;
const planRequired = ['trialId', 'title', 'subject', 'change', 'measure', 'guard', 'visibleIn', 'cases'] as const;
const state = { type: 'string', enum: ['collecting', 'proven', 'not-proven', 'harmful'] } as const;
const trial = object({ ...planFields, state, proposedAt: instant, recorded: count }, [...planRequired, 'state', 'proposedAt', 'recorded']);
const summaryRow = object({ trialId: identifier, title: label, subject: identifier, state, recorded: count, planned: count },
  ['trialId', 'title', 'subject', 'state', 'recorded', 'planned']);
const result = object({
  caseId: identifier,
  without: { ...figure, description: 'Main measure without the change.' },
  with: { ...figure, description: 'Main measure with the change.' },
  guardWithout: figure, guardWith: figure,
  evidence: { type: 'string', pattern: '^https://', maxLength: 2000, description: 'Link to the run or record behind the figures.' },
}, ['caseId', 'without', 'with', 'guardWithout', 'guardWith']);
const conclusion = object({
  trialId: identifier, verdict: { type: 'string', enum: ['proven', 'not-proven', 'harmful'] },
  cases: count, better: count, worse: count, same: count, guardWorse: count,
  meanWithout: figure, meanWith: figure,
  gain: { ...figure, description: 'Mean improvement. Positive always means better.' },
  probability: { type: 'number', minimum: 0, maximum: 1, description: 'Two-sided exact sign test over the cases that differ.' },
  concludedAt: instant,
}, ['trialId', 'verdict', 'cases', 'better', 'worse', 'same', 'guardWorse', 'meanWithout', 'meanWith', 'gain', 'probability', 'concludedAt']);
const side = object({ count, mean: maybeFigure }, ['count', 'mean']);
const observation = object({
  caseId: identifier, applied: { type: 'boolean', description: 'False when this case ran without the change for comparison.' },
  value: figure, at: instant,
}, ['caseId', 'applied', 'value', 'at']);
const useReport = object({
  trialId: identifier, from: instant, to: instant, with: side, without: side, gain: maybeFigure, trialGain: figure,
  health: { type: 'string', enum: ['too-few', 'holding', 'weaker', 'gone'] },
}, ['trialId', 'from', 'to', 'with', 'without', 'gain', 'trialGain', 'health']);
const byTrial = object({ trialId: identifier }, ['trialId']);

export const agentTrial = {
  id: 'agent-trial@0.1', name: 'Agent Trials and Results',
  summary: 'Test a change to an agent on fixed cases with and without it, and report whether the gain is real and lasts.',
  version: '0.1.0', spiVersion: '0.2', status: 'experimental', cardinality: 'singleton',
  failMode: 'fail-closed', allowWorkspaceStatic: false, supportedTransports: ['injected', 'exec', 'ipc'],
  tags: ['agents', 'evaluation', 'measurement'],
  features: { required: ['list', 'read', 'propose', 'record', 'conclude'], optional: ['observe', 'report'] },
  models: {
    AgentTrial: { kind: 'struct', ...trial }, TrialCaseResult: { kind: 'struct', ...result },
    TrialConclusion: { kind: 'struct', ...conclusion }, ChangeUseReport: { kind: 'struct', ...useReport },
  },
  errors: [
    { code: 'INVALID_PARAMS', summary: 'The request is malformed, repeats a case or names a case outside the plan.', retryable: false },
    { code: 'UNKNOWN_TRIAL', summary: 'No trial has this identifier.', retryable: false },
    { code: 'CONFLICT', summary: 'The request would change an existing plan, result or observation, or add results after the conclusion.', retryable: false },
    { code: 'INCOMPLETE', summary: 'Some planned cases have no result yet.', retryable: false },
    { code: 'NOT_PROVEN', summary: 'Use can only be observed after the trial proved the change.', retryable: false },
    { code: 'PERMISSION_DENIED', summary: 'Provider policy denied access.', retryable: false },
    { code: 'UNSUPPORTED_OP', summary: 'The requested operation is unavailable.', retryable: false },
    { code: 'UNAVAILABLE', summary: 'The provider is temporarily unavailable.', retryable: true },
  ],
  operations: {
    list: {
      required: true, summary: 'List trials, newest first, with an optional state filter.',
      inputSchema: object({ state, limit: { type: 'integer', minimum: 1, maximum: 100 }, cursor: { type: 'string', maxLength: 512 } }, []),
      outputSchema: object({ trials: { type: 'array', items: summaryRow }, nextCursor: { type: ['string', 'null'] } }, ['trials', 'nextCursor']),
    },
    read: {
      required: true, summary: 'Read a plan, its results and its conclusion. The conclusion is null until the trial ends.',
      inputSchema: byTrial,
      outputSchema: object({
        trial, results: { type: 'array', items: result }, conclusion: { ...conclusion, type: ['object', 'null'] },
      }, ['trial', 'results', 'conclusion']),
    },
    propose: {
      required: true, summary: 'Fix the change, measure, guard and cases before any result exists.',
      inputSchema: object(planFields, planRequired), outputSchema: trial,
    },
    record: {
      required: true, summary: 'Store paired results for planned cases. An identical retry has no further effect.',
      inputSchema: object({ trialId: identifier, results: { type: 'array', minItems: 1, maxItems: 100, items: result } }, ['trialId', 'results']),
      outputSchema: object({ trialId: identifier, recorded: count, remaining: count }, ['trialId', 'recorded', 'remaining']),
    },
    conclude: {
      required: true, summary: 'Close a complete trial and compute its verdict from the stored results.',
      inputSchema: byTrial, outputSchema: conclusion,
    },
    observe: {
      required: false, summary: 'Store one figure from real use, with or without a proven change.',
      inputSchema: object({ trialId: identifier, observation }, ['trialId', 'observation']),
      outputSchema: object({ trialId: identifier, observations: count }, ['trialId', 'observations']),
    },
    report: {
      required: false, summary: 'Compare real use with and without the change in a period.',
      inputSchema: object({ trialId: identifier, from: instant, to: instant }, ['trialId', 'from', 'to']), outputSchema: useReport,
    },
  },
  stateProjection: { fields: {}, operations: {} },
  aiHints: { invariants: [
    'Fix the plan first. Never add, remove or replace cases after propose, and never report a verdict before every planned case has a result.',
    'Record measured figures only. Never estimate a missing figure or fill a gap with an example.',
    'Harmful: the guard got worse in more than maximumWorse cases, or the change is significantly worse on the main measure.',
    'Proven: not harmful, more cases improved than got worse, the mean improved, and the two-sided exact sign test is below 0.05. Everything else is not proven.',
    'A verdict grants no permission. Hosts decide separately, with an accountable person, whether an agent receives a proven change.',
    'In use, a report needs at least 5 observations on each side. The change is holding at half of its trial gain or more, weaker below that, and gone at zero or less.',
    'A report period includes from and excludes to.',
    'Identifiers, titles and summaries must not contain customer content, credentials or personal data.',
  ] },
} as const satisfies ContractSpecification;

const cases = Array.from({ length: MINIMUM_CASES }, (_, index) => `case-${index + 1}`);
const plan = {
  trialId: 'tck-proven', title: 'Read the error log first', subject: 'fixture-agent',
  change: { kind: 'rule', summary: 'Read the error log before editing a file.' },
  measure: { name: 'Time to a fix', unit: 'minutes', better: 'lower' },
  guard: { measure: { name: 'Failed checks', unit: 'checks', better: 'lower' }, maximumWorse: 0 },
  visibleIn: 'The delivery note names the log line that explains the fault.', cases,
};
const improved = cases.map(caseId => ({ caseId, without: 30, with: 20, guardWithout: 0, guardWith: 0 }));
/** Half better and half worse, so the difference may be chance. */
const mixed = cases.map((caseId, index) => ({ caseId, without: 30, with: index % 2 ? 40 : 10, guardWithout: 0, guardWith: 0 }));
/** A clear gain that breaks the guard in one case. */
const damaging = improved.map((row, index) => (index === 0 ? { ...row, guardWith: 1 } : row));
const proposedAt = '2026-01-01T00:00:00Z';
const concludedAt = '2026-01-02T00:00:00Z';
const proven = {
  trialId: plan.trialId, verdict: 'proven', cases: 20, better: 20, worse: 0, same: 0, guardWorse: 0,
  meanWithout: 30, meanWith: 20, gain: 10, probability: 2 ** -19, concludedAt,
};
const period = { trialId: plan.trialId, from: '2026-02-01T00:00:00Z', to: '2026-02-08T00:00:00Z' };
const observed = { caseId: 'use-1', applied: true, value: 21, at: '2026-02-02T00:00:00Z' };
const unfinished = { ...plan, trialId: 'tck-unfinished' };

export const agentTrialSuite: TckSuite = {
  contract: agentTrial.id, version: agentTrial.version, spiVersion: '0.2',
  summary: 'Run complete trials against a disposable store. Checks repeat safely and build on one another in order.',
  requiredFeatures: agentTrial.features.required, validateOutputSchema: true,
  fixtures: [
    { id: 'propose-fixture', op: 'propose', params: plan, result: { ...plan, state: 'collecting', proposedAt, recorded: 0 } },
    { id: 'record-fixture', op: 'record', params: { trialId: plan.trialId, results: improved }, result: { trialId: plan.trialId, recorded: 20, remaining: 0 } },
    { id: 'conclude-fixture', op: 'conclude', params: { trialId: plan.trialId }, result: proven },
    { id: 'read-fixture', op: 'read', params: { trialId: plan.trialId },
      result: { trial: { ...plan, state: 'proven', proposedAt, recorded: 20 }, results: improved, conclusion: proven } },
    { id: 'list-fixture', op: 'list', params: {}, result: {
      trials: [{ trialId: plan.trialId, title: plan.title, subject: plan.subject, state: 'proven', recorded: 20, planned: 20 }], nextCursor: null,
    } },
    { id: 'observe-fixture', op: 'observe', whenFeature: 'observe', params: { trialId: plan.trialId, observation: observed }, result: { trialId: plan.trialId, observations: 1 } },
    { id: 'report-fixture', op: 'report', whenFeature: 'report', params: period, result: {
      ...period, with: { count: 1, mean: 21 }, without: { count: 0, mean: null }, gain: null, trialGain: 10, health: 'too-few',
    } },
  ],
  checks: [
    { id: 'unknown-op', title: 'Reject an unknown operation', op: '__tck_nonexistent_op__', params: {}, expectOk: false, expectErrorCode: 'UNSUPPORTED_OP' },
    { id: 'propose', title: 'Fix a plan and accept an identical retry', op: 'propose', params: plan, repeat: 2, expectOk: true,
      assertions: [{ path: 'trialId', equals: plan.trialId }, { path: 'cases', minItems: MINIMUM_CASES, maxItems: MINIMUM_CASES }] },
    { id: 'record', title: 'Count an identical retry once', op: 'record', params: { trialId: plan.trialId, results: improved }, repeat: 2, expectOk: true,
      assertions: [{ path: 'recorded', equals: 20 }, { path: 'remaining', equals: 0 }] },
    { id: 'proven', title: 'Prove a clear gain', op: 'conclude', params: { trialId: plan.trialId }, repeat: 2, expectOk: true,
      assertions: [{ path: 'verdict', equals: 'proven' }, { path: 'better', equals: 20 }, { path: 'gain', equals: 10 }, { path: 'probability', maximum: 0.00001 }] },
    { id: 'read-conclusion', title: 'Read the stored verdict and results', op: 'read', params: { trialId: plan.trialId }, expectOk: true,
      assertions: [{ path: 'trial.state', equals: 'proven' }, { path: 'conclusion.verdict', equals: 'proven' }, { path: 'results', minItems: 20, maxItems: 20 }] },
    { id: 'propose-mixed', title: 'Fix a plan with a mixed outcome', op: 'propose', params: { ...plan, trialId: 'tck-mixed' }, expectOk: true },
    { id: 'record-mixed', title: 'Record a mixed outcome', op: 'record', params: { trialId: 'tck-mixed', results: mixed }, expectOk: true },
    { id: 'not-proven', title: 'Refuse to call a possible coincidence proven', op: 'conclude', params: { trialId: 'tck-mixed' }, expectOk: true,
      assertions: [{ path: 'verdict', equals: 'not-proven' }, { path: 'probability', equals: 1 }] },
    { id: 'propose-damaging', title: 'Fix a plan that breaks its guard', op: 'propose', params: { ...plan, trialId: 'tck-harmful' }, expectOk: true },
    { id: 'record-damaging', title: 'Record a broken guard', op: 'record', params: { trialId: 'tck-harmful', results: damaging }, expectOk: true },
    { id: 'harmful', title: 'Report harm despite a gain on the main measure', op: 'conclude', params: { trialId: 'tck-harmful' }, expectOk: true,
      assertions: [{ path: 'verdict', equals: 'harmful' }, { path: 'better', equals: 20 }, { path: 'guardWorse', equals: 1 }] },
    { id: 'propose-unfinished', title: 'Fix a plan without results', op: 'propose', params: unfinished, expectOk: true },
    { id: 'list', title: 'Filter trials by state', op: 'list', params: { state: 'collecting', limit: 1 }, expectOk: true,
      assertions: [{ path: 'trials', minItems: 1, maxItems: 1 }, { path: 'trials.0.state', equals: 'collecting' }] },
    { id: 'observe', title: 'Count an identical observation once', op: 'observe', whenFeature: 'observe', params: { trialId: plan.trialId, observation: observed }, repeat: 2,
      expectOk: true, assertions: [{ path: 'observations', equals: 1 }] },
    { id: 'report', title: 'Withhold judgment on too few observations', op: 'report', whenFeature: 'report', params: period, expectOk: true,
      assertions: [{ path: 'health', equals: 'too-few' }, { path: 'trialGain', equals: 10 }] },
  ],
  negative: [
    { id: 'unknown-trial', title: 'Reject an unknown trial', op: 'read', params: { trialId: 'tck-absent' }, expectErrorCode: 'UNKNOWN_TRIAL' },
    { id: 'too-few-cases', title: 'Reject a plan with too few cases', op: 'propose', params: { ...plan, trialId: 'tck-small', cases: cases.slice(1) }, expectErrorCode: 'INVALID_PARAMS' },
    { id: 'repeated-case', title: 'Reject a plan that repeats a case', op: 'propose', params: { ...plan, trialId: 'tck-repeat', cases: [...cases.slice(1), 'case-2'] }, expectErrorCode: 'INVALID_PARAMS' },
    { id: 'changed-plan', title: 'Reject a changed plan', op: 'propose', params: { ...plan, measure: { ...plan.measure, better: 'higher' } }, expectErrorCode: 'CONFLICT' },
    { id: 'unplanned-case', title: 'Reject a case outside the plan', op: 'record', params: { trialId: unfinished.trialId, results: [{ ...improved[0], caseId: 'case-extra' }] }, expectErrorCode: 'INVALID_PARAMS' },
    { id: 'changed-result', title: 'Reject a changed result', op: 'record', params: { trialId: plan.trialId, results: [{ ...improved[0], with: 1 }] }, expectErrorCode: 'CONFLICT' },
    { id: 'early-verdict', title: 'Refuse a verdict before every case has a result', op: 'conclude', params: { trialId: unfinished.trialId }, expectErrorCode: 'INCOMPLETE' },
    { id: 'unproven-use', title: 'Refuse to observe an unproven change', op: 'observe', whenFeature: 'observe', params: { trialId: unfinished.trialId, observation: observed }, expectErrorCode: 'NOT_PROVEN' },
  ],
};
