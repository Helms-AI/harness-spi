// Disposable two-assignment authority. A transaction simulates both the ledger and the effect sink.
// Each request uses a new process so successful checks cannot depend on in-memory state.
import { existsSync, readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { isDeepStrictEqual } from 'node:util';
import { executionExamples as sample, executionProvider } from '../../catalog/src/execution-provider.mts';
import { validateOutputSchema } from '../../lib/tck.mts';
import type { GeneratedSpiContractRegistry } from '../../lib/generated-contracts.mts';
import type { OperationParamsOf, OperationResultOf } from '../../lib/types.mts';

type Core = GeneratedSpiContractRegistry;
type Channel = 'execution-provider@0.1';
type Operation = keyof typeof sample;
type Call = { [K in Operation]: { op: K; params: OperationParamsOf<Core, Channel, K> } }[Operation];
type Result = { [K in Operation]: OperationResultOf<Core, Channel, K> }[Operation];
type Refusal = 'PERMISSION_DENIED' | 'CONFLICT' | 'INVALID_PARAMS' | 'UNSUPPORTED_OP';
interface Ledger { readonly ceilingMicros: number; readonly reservedMicros: number; readonly spentMicros: number }

function valid(request: object): request is Call {
  if (!('op' in request && 'params' in request)) return false;
  const op = executionProvider.features.required.find(value => value === request.op);
  return !!op && !validateOutputSchema(request.params, executionProvider.operations[op].inputSchema,
    { models: executionProvider.models }).length;
}

function ledger(db: DatabaseSync): Ledger {
  const row = db.prepare('SELECT SUM(held) AS held, SUM(spent) AS spent FROM runs').get();
  return { ceilingMicros: 1000, reservedMicros: Number(row?.held ?? 0), spentMicros: Number(row?.spent ?? 0) };
}

function invoke(db: DatabaseSync, call: Call): Result | Refusal {
  const { op, params } = call;
  const scope = params.scope;
  const first = sample.capacity.scope;
  const second = { ...first, runId: 'run-2', correlationId: 'job-2', assignmentId: 'step-2' };
  if (![first, second].some(grant => isDeepStrictEqual(scope, grant)) ||
      Date.parse(scope.expiresAt) <= Date.now()) return 'PERMISSION_DENIED';
  const run = scope.runId;
  const reservationId = run === first.runId ? 'hold-1' : 'hold-2';
  const state = db.prepare('SELECT phase, held, spent FROM runs WHERE run = ?').get(run);
  const balances = ledger(db);
  const prior = 'requestId' in params ?
    db.prepare('SELECT ref FROM applied WHERE run = ? AND request = ?').get(run, params.requestId) : undefined;
  const old = sample.reserve.owner;
  const next = sample.effect.owner;
  const commitment = {
    issuerId: first.issuerId, owner: next, receiptRef: 'receipt-1', signatureRef: 'proof-1',
    messageSha256: 'a'.repeat(64), chargeMicros: 500,
  };
  if (op === 'capacity') {
    if (params.bindingId !== old.bindingId) return 'PERMISSION_DENIED';
    return { ...balances, availableSlots: 1, bindingId: old.bindingId,
      observedAt: '2026-01-01T00:00:00Z', expiresAt: first.expiresAt };
  }
  if (op === 'reconcile') {
    return { ...balances, requestId: params.requestId, state: prior ? 'applied' : 'unknown', recordRef: String(prior?.ref ?? 'none') };
  }
  if (op === 'receipt') {
    if (state?.phase !== 'done' || !isDeepStrictEqual(params.owner, next)) return 'CONFLICT';
    return { commitment };
  }
  const requestId = params.requestId;
  if (prior) return 'CONFLICT';
  function record(ref: string): void {
    db.prepare('INSERT INTO applied VALUES(?,?,?)').run(run, requestId, ref);
  }
  if (op === 'reserve') {
    const { maximumMicros } = params;
    if (state || !isDeepStrictEqual(params.owner, old) ||
        maximumMicros > balances.ceilingMicros - balances.reservedMicros - balances.spentMicros) return 'CONFLICT';
    db.prepare("INSERT INTO runs VALUES(?, 'held', ?, 0)").run(run, maximumMicros);
    record(reservationId);
    return { ...ledger(db), requestId, reservationId, maximumMicros };
  }
  if (params.reservationId !== reservationId || !state || run !== first.runId) return 'CONFLICT';
  function advance(phase: string, ref: string): void {
    db.prepare('UPDATE runs SET phase = ? WHERE run = ?').run(phase, run);
    record(ref);
  }
  if (op === 'release') {
    if (state.phase !== 'held' || !isDeepStrictEqual(params, sample.release)) return 'CONFLICT';
    advance('released', sample.claim.release.releaseId);
    return { requestId, release: sample.claim.release };
  }
  if (op === 'claim') {
    if (state.phase !== 'released' || !isDeepStrictEqual(params.release, sample.claim.release)) return 'CONFLICT';
    advance('claimed', next.ownerId);
    return { requestId, owner: next };
  }
  if (!isDeepStrictEqual(params.owner, next) || Number(state.held) < commitment.chargeMicros) return 'CONFLICT';
  if (op === 'effect') {
    if (state.phase !== 'claimed' || params.actionRef !== sample.effect.actionRef ||
        params.effectId !== sample.effect.effectId) return 'CONFLICT';
    advance('applied', params.effectId);
    return { requestId, effectId: params.effectId, owner: next };
  }
  if (state.phase !== 'applied' || params.evidenceRef !== sample.commit.evidenceRef) return 'CONFLICT';
  advance('done', commitment.receiptRef);
  db.prepare('UPDATE runs SET held = 0, spent = ? WHERE run = ?').run(commitment.chargeMicros, run);
  return { ...ledger(db), requestId, commitment };
}

function handle(request: unknown, path: string): Result | Refusal {
  if (!request || typeof request !== 'object' || !('op' in request) ||
      !executionProvider.features.required.some(op => op === request.op)) return 'UNSUPPORTED_OP';
  if (!valid(request)) return 'INVALID_PARAMS';
  const db = new DatabaseSync(path);
  try {
    db.exec(`PRAGMA busy_timeout=5000; BEGIN IMMEDIATE;
      CREATE TABLE IF NOT EXISTS runs(run TEXT PRIMARY KEY, phase TEXT, held INTEGER, spent INTEGER);
      CREATE TABLE IF NOT EXISTS applied(run TEXT, request TEXT, ref TEXT, PRIMARY KEY(run,request));`);
    if (existsSync(path + '.revoked')) return 'PERMISSION_DENIED';
    const result = invoke(db, request);
    if (existsSync(path + '.revoked')) return 'PERMISSION_DENIED';
    db.exec('COMMIT');
    return result;
  } finally {
    db.close();
  }
}

const request: unknown = JSON.parse(readFileSync(0, 'utf8'));
const path = process.argv[2];
if (!path || !request || typeof request !== 'object' || !('id' in request) || typeof request.id !== 'string') {
  throw new Error('Supply an isolated test database and request ID');
}
const envelope = { spi: '0.2', id: request.id, provider: 'sample-execution' };
const result = handle(request, path);
process.stdout.write(JSON.stringify(typeof result === 'string' ?
  { ...envelope, ok: false, error: { code: result, message: result, retryable: false } } :
  { ...envelope, ok: true, result }) + '\n');
