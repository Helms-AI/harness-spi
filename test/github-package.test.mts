import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test, { type TestContext } from 'node:test';
import pkg from '../package.json' with { type: 'json' };
import { buildPackage } from '../scripts/build-package.mts';

const ROOT = path.join(import.meta.dirname, '..');

function scratch(t: TestContext): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'spi-npm-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test('the package installs and runs from node_modules', t => {
  const dir = scratch(t);
  const env = { PATH: process.env['PATH'], HOME: dir, HARNESS_SPI_HOME: path.join(dir, 'registry'), npm_config_offline: 'true', npm_config_cache: path.join(dir, 'cache') };
  const npm = (cwd: string, ...args: readonly string[]): string => execFileSync('npm', args, { cwd, env, encoding: 'utf8', timeout: 60_000 });
  const built = buildPackage(path.join(dir, 'package'));
  const manifest: unknown = JSON.parse(fs.readFileSync(path.join(built, 'package.json'), 'utf8'));
  assert.partialDeepStrictEqual(manifest, { publishConfig: { registry: 'https://npm.pkg.github.com', access: 'public' } });
  npm(built, 'pack', '--pack-destination', dir);
  const project = path.join(dir, 'project');
  fs.mkdirSync(project);
  fs.writeFileSync(path.join(project, 'package.json'), '{"private":true,"type":"module"}');
  npm(project, 'install', '--no-audit', '--no-fund', path.join(dir, `helms-ai-harness-spi-${pkg.version}.tgz`));

  const run = (command: string, ...args: readonly string[]): string => execFileSync(command, args, { cwd: project, env, encoding: 'utf8', timeout: 30_000 });
  const knowledge = run(process.execPath, '--input-type=module', '-e',
    "import { KNOWLEDGE_BEHAVIOR, runKnowledgeConformance } from '@helms-ai/harness-spi/knowledge-tck'; " +
    "console.log(KNOWLEDGE_BEHAVIOR.version, typeof runKnowledgeConformance);");
  assert.equal(knowledge.trim(), '1.0.0 function');
  assert.match(run('node_modules/.bin/harness-spi', '--help'), /harness-spi invoke /);
  const installed = path.join(project, 'node_modules/@helms-ai/harness-spi');
  const files = fs.readdirSync(installed, { recursive: true, encoding: 'utf8' });
  assert.deepEqual(files.filter(file => /\.mts$/.test(file) && !file.endsWith('.d.mts')), []);
  assert.equal(run(process.execPath, '--input-type=module', '--eval', `
    for (const entry of ${JSON.stringify(Object.keys(pkg.exports))}) await import('@helms-ai/harness-spi' + entry.slice(1));
    console.log('loaded');
  `).trim(), 'loaded');
  fs.writeFileSync(path.join(project, 'use.mts'), "import { HarnessSpiClient } from '@helms-ai/harness-spi/client';\nexport const client: HarnessSpiClient = HarnessSpiClient.builder().build();\n");
  run(process.execPath, path.join(ROOT, 'node_modules/typescript/bin/tsc'), '--noEmit', '--strict', '--module', 'nodenext', '--target', 'es2024',
    '--typeRoots', path.join(ROOT, 'node_modules/@types'), '--types', 'node', 'use.mts');
});

test('the publish workflow runs only on main and gives the token to one step', () => {
  const workflow = fs.readFileSync(path.join(ROOT, '.github/workflows/publish-package.yml'), 'utf8');
  assert.match(workflow, /if: github\.repository == 'Helms-AI\/harness-spi' && github\.ref == 'refs\/heads\/main'/);
  assert.doesNotMatch(workflow, /pull_request|secrets\./);
  assert.equal(workflow.match(/github\.token/g)?.length, 1);
  assert.ok(workflow.indexOf('npm ci') < workflow.indexOf('github.token'));
  assert.match(workflow, /npm publish --ignore-scripts/);
});
