import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { buildCatalog } from '../catalog/build-catalog.mts';
import { harnessAuth, harnessAuthSuite } from '../catalog/src/harness-auth.mts';
import { harnessLifecycle, harnessLifecycleSuite } from '../catalog/src/harness-lifecycle.mts';
import { HarnessSpiClient } from '../lib/client.mts';
import { registerProvider } from '../lib/container.mts';
import { lintContract } from '../lib/contracts-lifecycle.mts';
import { CollectionPort } from '../lib/ports.mts';
import { buildStaticRegistry, validateStaticRegistry } from '../lib/registry-builder.mts';
import { runTckVerification, validateOutputSchema } from '../lib/tck.mts';
import type { HelmsAiHarnessAuthV1, HelmsAiHarnessLifecycleV1 } from '../lib/generated-contracts.mts';
import type { ContractSpecification, TckSuite } from '../lib/types.mts';
import { startCatalogServer } from '../server/node-server.mts';

const REPO_ROOT = path.resolve(fileURLToPath(new URL('..', import.meta.url)));

const FORBIDDEN_SECRET_KEYS = new Set([
  'accessToken',
  'access_token',
  'refreshToken',
  'refresh_token',
  'idToken',
  'id_token',
  'apiKey',
  'api_key',
  'clientSecret',
  'client_secret',
  'secret',
  'password',
  'authorization',
  'bearer',
]);

function collectForbiddenSecretKeys(value: unknown, trail = '$'): string[] {
  const hits: string[] = [];
  if (Array.isArray(value)) {
    value.forEach((item, index) => {
      hits.push(...collectForbiddenSecretKeys(item, `${trail}[${index}]`));
    });
    return hits;
  }
  if (value && typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) {
      const next = `${trail}.${k}`;
      if (FORBIDDEN_SECRET_KEYS.has(k)) hits.push(next);
      hits.push(...collectForbiddenSecretKeys(v, next));
    }
  }
  return hits;
}

function writeExecFixtureProvider(filePath: string, fixturesJsonPath: string, contractId: string): void {
  const lines = [
    "import fs from 'node:fs';",
    "import readline from 'node:readline';",
    `const fixtures = JSON.parse(fs.readFileSync(${JSON.stringify(fixturesJsonPath)}, 'utf8'));`,
    'function findFixture(op, params) {',
    '  const serialized = JSON.stringify(params ?? {});',
    '  return fixtures.find((f) => f.op === op && JSON.stringify(f.params ?? {}) === serialized);',
    '}',
    "const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });",
    "rl.on('line', (line) => {",
    '  if (!line.trim()) return;',
    '  let req;',
    '  try {',
    '    req = JSON.parse(line);',
    '  } catch {',
    '    return;',
    '  }',
    '  const id = req.id ?? null;',
    "  if (req.op === 'spi.ping') {",
    `    process.stdout.write(JSON.stringify({ id, ok: true, result: { pong: true, contract: ${JSON.stringify(contractId)} } }) + '\\n');`,
    '    return;',
    '  }',
    '  const params = req.params && typeof req.params === "object" ? req.params : {};',
    '  const match = findFixture(req.op, params);',
    '  if (!match) {',
    '    if (!req.op || typeof req.op !== "string" || !fixtures.some((f) => f.op === req.op)) {',
    '      process.stdout.write(JSON.stringify({ id, ok: false, error: { code: "UNSUPPORTED_OP", message: `Unsupported op: ${String(req.op)}` } }) + "\\n");',
    '      return;',
    '    }',
    '    if (typeof params.harnessId !== "string" || !params.harnessId.trim()) {',
    '      process.stdout.write(JSON.stringify({ id, ok: false, error: { code: "INVALID_PARAMS", message: "Missing harnessId" } }) + "\\n");',
    '      return;',
    '    }',
    '    process.stdout.write(JSON.stringify({ id, ok: false, error: { code: "UNKNOWN_HARNESS", message: `Unknown harness: ${params.harnessId}` } }) + "\\n");',
    '    return;',
    '  }',
    '  if (match.expectOk === false) {',
    '    const err = match.error ?? { code: "INTERNAL", message: "Fixture error", retryable: false };',
    '    process.stdout.write(JSON.stringify({ id, ok: false, error: err }) + "\\n");',
    '    return;',
    '  }',
    '  process.stdout.write(JSON.stringify({ id, ok: true, result: match.result }) + "\\n");',
    '});',
  ];
  fs.writeFileSync(filePath, lines.join('\n') + '\n', 'utf8');
}

test('Workshop contracts match static JSON bundles under contracts/ and pass lint + static registry build', () => {
  const pairs: readonly {
    readonly slug: string;
    readonly spec: ContractSpecification;
    readonly suite: TckSuite;
  }[] = [
    { slug: '@helms-ai__harness-auth@1', spec: harnessAuth, suite: harnessAuthSuite },
    { slug: '@helms-ai__harness-lifecycle@1', spec: harnessLifecycle, suite: harnessLifecycleSuite },
  ];

  for (const pair of pairs) {
    const baseDir = path.join(REPO_ROOT, 'contracts', pair.slug, pair.spec.version);
    const diskContract = JSON.parse(fs.readFileSync(path.join(baseDir, 'contract.json'), 'utf8')) as unknown;
    const diskTck = JSON.parse(fs.readFileSync(path.join(baseDir, 'tck.json'), 'utf8')) as unknown;
    assert.deepEqual(diskContract, pair.spec);
    assert.deepEqual(diskTck, pair.suite);

    const lint = lintContract({ contract: pair.spec, tck: pair.suite });
    assert.equal(lint.ok, true, `${pair.spec.id}: ${lint.errors.join('; ')}`);

    for (const fix of pair.suite.fixtures ?? []) {
      if (fix.expectOk !== false) {
        const opSpec = pair.spec.operations[fix.op];
        assert.ok(opSpec?.outputSchema, `Missing outputSchema for ${pair.spec.id}/${fix.op}`);
        const errs = validateOutputSchema(fix.result, opSpec.outputSchema, {
          models: pair.spec.models,
          path: `${pair.spec.id}.${fix.id}`,
        });
        assert.deepEqual(errs, [], `Fixture ${fix.id} schema errors: ${errs.join('; ')}`);
      }
    }
  }

  assert.deepEqual(collectForbiddenSecretKeys(harnessAuthSuite.fixtures), []);

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'hspi-workshop-reg-'));
  try {
    const built = buildStaticRegistry({
      dir: REPO_ROOT,
      outDir: path.join(tmp, 'registry'),
      domain: 'harness-spi.helms.ai',
      trust: 'official',
    });
    assert.equal(built.ok, true, built.errors.join('; '));
    assert.equal(built.contracts, 2);
    assert.equal(built.tckSuites, 2);

    const validated = validateStaticRegistry(built.outDir);
    assert.equal(validated.ok, true, validated.errors.join('; '));
    assert.equal(validated.contractsChecked, 2);
    assert.equal(validated.versionsChecked, 2);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('Workshop contracts compile cleanly into dist/catalog with slugged TCK URLs and pass strictNegative + collection-isolation TCK suites', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'hspi-workshop-tck-'));
  const catalogDir = path.join(tmp, 'catalog');
  const spiHome = path.join(tmp, 'spi-home');
  buildCatalog(catalogDir);
  const srv = await startCatalogServer({ catalogDir, host: '127.0.0.1', port: 0 });
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    HOME: tmp,
    XDG_CONFIG_HOME: path.join(tmp, 'xdg-config'),
    XDG_DATA_HOME: path.join(tmp, 'xdg-data'),
    XDG_STATE_HOME: path.join(tmp, 'xdg-state'),
    HARNESS_SPI_HOME: spiHome,
    HARNESS_SPI_CATALOG_URL: srv.wellKnownUrl,
  };

  try {
    // Verify org-scoped slugged catalog & TCK URLs plus org namespace/owner metadata
    for (const id of ['@helms-ai/harness-auth@1', '@helms-ai/harness-lifecycle@1']) {
      const slug = id.replace(/\//g, '__');
      const contractRes = await fetch(`${srv.baseUrl}/v0.1/contracts/${slug}.json`);
      assert.equal(contractRes.status, 200);
      const tckRes = await fetch(`${srv.baseUrl}/v0.1/tck/${slug}.tck.json`);
      assert.equal(tckRes.status, 200);
    }
    const contractsIdx = JSON.parse(
      fs.readFileSync(path.join(catalogDir, 'v0.1', 'contracts', 'index.json'), 'utf8'),
    ) as { items: ReadonlyArray<{ id: string; namespace?: string; owner?: string | null; tckUrl?: string }> };
    const authIdx = contractsIdx.items.find((item) => item.id === harnessAuth.id);
    assert.equal(authIdx?.namespace, 'org');
    assert.equal(authIdx?.owner, '@helms-ai');
    assert.equal(authIdx?.tckUrl, '/v0.1/tck/@helms-ai__harness-auth@1.tck.json');

    const authFixPath = path.join(tmp, 'auth-fixtures.json');
    const authExecPath = path.join(tmp, 'auth-provider.mjs');
    fs.writeFileSync(authFixPath, JSON.stringify(harnessAuthSuite.fixtures), 'utf8');
    writeExecFixtureProvider(authExecPath, authFixPath, harnessAuth.id);

    const lifecycleFixPath = path.join(tmp, 'lifecycle-fixtures.json');
    const lifecycleExecPath = path.join(tmp, 'lifecycle-provider.mjs');
    fs.writeFileSync(lifecycleFixPath, JSON.stringify(harnessLifecycleSuite.fixtures), 'utf8');
    writeExecFixtureProvider(lifecycleExecPath, lifecycleFixPath, harnessLifecycle.id);

    registerProvider(
      {
        contract: harnessAuth.id,
        contractVersion: harnessAuth.version,
        id: 'workshop-auth-primary',
        priority: 100,
        features: ['capabilities', 'status', 'sign-in', 'refresh', 'sign-out'],
        transport: 'exec',
        exec: { command: process.execPath, args: [authExecPath] },
      },
      { env },
    );
    registerProvider(
      {
        contract: harnessAuth.id,
        contractVersion: harnessAuth.version,
        id: 'workshop-auth-secondary',
        priority: 50,
        features: ['capabilities', 'status'],
        transport: 'exec',
        exec: { command: process.execPath, args: [authExecPath] },
      },
      { env },
    );

    registerProvider(
      {
        contract: harnessLifecycle.id,
        contractVersion: harnessLifecycle.version,
        id: 'workshop-lifecycle-primary',
        priority: 100,
        features: ['inspect', 'install', 'update', 'remove'],
        transport: 'exec',
        exec: { command: process.execPath, args: [lifecycleExecPath] },
      },
      { env },
    );
    registerProvider(
      {
        contract: harnessLifecycle.id,
        contractVersion: harnessLifecycle.version,
        id: 'workshop-lifecycle-secondary',
        priority: 50,
        features: ['inspect'],
        transport: 'exec',
        exec: { command: process.execPath, args: [lifecycleExecPath] },
      },
      { env },
    );

    const authTck = await runTckVerification({
      contractId: harnessAuth.id,
      providerId: 'workshop-auth-primary',
      strictNegative: true,
      runComposition: true,
      env,
      workspaceRoot: REPO_ROOT,
    });
    assert.equal(authTck.ok, true, JSON.stringify(authTck, null, 2));
    assert.equal(authTck.summary?.failed, 0);
    assert.equal(authTck.summary?.skipped, 0);
    assert.ok((authTck.summary?.passed ?? 0) >= 24);

    const lifecycleTck = await runTckVerification({
      contractId: harnessLifecycle.id,
      providerId: 'workshop-lifecycle-primary',
      strictNegative: true,
      runComposition: true,
      env,
      workspaceRoot: REPO_ROOT,
    });
    assert.equal(lifecycleTck.ok, true, JSON.stringify(lifecycleTck, null, 2));
    assert.equal(lifecycleTck.summary?.failed, 0);
    assert.equal(lifecycleTck.summary?.skipped, 0);
    assert.ok((lifecycleTck.summary?.passed ?? 0) >= 19);

    // Verify strongly-typed generated contracts work through HarnessSpiClient + CollectionPort
    const authFix0 = harnessAuthSuite.fixtures.find((f) => f.id === 'fix-status-oauth-signed-in')!;
    const lcFix0 = harnessLifecycleSuite.fixtures.find((f) => f.id === 'fix-install-failed-postcondition')!;
    const client = HarnessSpiClient.builder()
      .withEnv(env)
      .withWorkspace(REPO_ROOT)
      .withInjectedProvider('@helms-ai/harness-auth@1', {
        id: 'injected-auth',
        contractVersion: '1.0.0',
        features: ['capabilities', 'status'],
        invoke: (op) => {
          if (op === 'status') return authFix0.result as Record<string, unknown>;
          return { error: { code: 'UNSUPPORTED_OP', message: 'Not implemented' } };
        },
      })
      .withInjectedProvider('@helms-ai/harness-lifecycle@1', {
        id: 'injected-lifecycle',
        contractVersion: '1.0.0',
        features: ['inspect', 'install'],
        invoke: (op) => {
          if (op === 'install') return lcFix0.result as Record<string, unknown>;
          return { error: { code: 'UNSUPPORTED_OP', message: 'Not implemented' } };
        },
      })
      .build();

    const authPort = new CollectionPort<HelmsAiHarnessAuthV1>('@helms-ai/harness-auth@1', client.container, {
      failMode: 'fail-closed',
    });
    const authRes = await authPort.invoke('status', { harnessId: 'claude' });
    const injectedAuthHit = authRes.results.find((r) => r.provider === 'injected-auth');
    assert.ok(injectedAuthHit?.result);
    assert.equal(injectedAuthHit.result.state, 'signed-in');
    assert.deepEqual(collectForbiddenSecretKeys(injectedAuthHit.result), []);

    const lcPort = new CollectionPort<HelmsAiHarnessLifecycleV1>('@helms-ai/harness-lifecycle@1', client.container, {
      failMode: 'fail-closed',
    });
    const lcRes = await lcPort.invoke('install', { harnessId: 'exit-zero-missing-binary' });
    const injectedLcHit = lcRes.results.find((r) => r.provider === 'injected-lifecycle');
    assert.ok(injectedLcHit?.result);
    assert.equal(injectedLcHit.result.ok, false);
    assert.equal(injectedLcHit.result.verified, false);

    // Verify fail-closed DENIED & UNKNOWN_HARNESS error propagation via disk-registered exec collection providers
    const execClient = HarnessSpiClient.builder().withEnv(env).withWorkspace(REPO_ROOT).build();
    const execAuthPort = new CollectionPort<HelmsAiHarnessAuthV1>('@helms-ai/harness-auth@1', execClient.container, {
      failMode: 'fail-closed',
    });
    const deniedAuth = await execAuthPort.invoke('status', { harnessId: 'denied-harness' });
    assert.equal(deniedAuth.results.length, 0);
    assert.equal(deniedAuth.errors.length, 2);
    assert.ok(deniedAuth.errors.every((e) => String(e.error?.code) === 'DENIED'));

    const execLcPort = new CollectionPort<HelmsAiHarnessLifecycleV1>(
      '@helms-ai/harness-lifecycle@1',
      execClient.container,
      { failMode: 'fail-closed' },
    );
    const unknownLifecycle = await execLcPort.invoke('inspect', { harnessId: '__tck_unknown_harness__' });
    assert.equal(unknownLifecycle.results.length, 0);
    assert.equal(unknownLifecycle.errors.length, 2);
    assert.ok(unknownLifecycle.errors.every((e) => String(e.error?.code) === 'UNKNOWN_HARNESS'));
  } finally {
    await srv.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
