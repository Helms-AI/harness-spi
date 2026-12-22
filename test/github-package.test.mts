import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test, { type TestContext } from 'node:test';
import pkg from '../package.json' with { type: 'json' };
import { buildPackage } from '../scripts/build-package.mts';
import { PLACEHOLDER_VERSION, githubHost, publishPrivately, type PackageHost } from '../scripts/publish-package.mts';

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
  npm(built, 'pack', '--pack-destination', dir);
  const project = path.join(dir, 'project');
  fs.mkdirSync(project);
  fs.writeFileSync(path.join(project, 'package.json'), '{"private":true,"type":"module"}');
  npm(project, 'install', '--no-audit', '--no-fund', path.join(dir, `helms-ai-harness-spi-${pkg.version}.tgz`));

  const run = (command: string, ...args: readonly string[]): string => execFileSync(command, args, { cwd: project, env, encoding: 'utf8', timeout: 30_000 });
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

interface Fake extends PackageHost { readonly sent: string[] }

/** `created` is the visibility GitHub gives the package when its first version arrives. */
function fakeHost(created: string, versions: readonly string[] = []): Fake {
  const known = new Set(versions);
  const sent: string[] = [];
  return {
    sent,
    visibility: () => known.size === 0 ? 'missing' : created,
    versions: () => [...known],
    publish(directory, tag) {
      const manifest = JSON.parse(fs.readFileSync(path.join(directory, 'package.json'), 'utf8')) as { readonly version: string };
      if (manifest.version === PLACEHOLDER_VERSION) assert.deepEqual(fs.readdirSync(directory), ['package.json']);
      known.add(manifest.version);
      sent.push(`${manifest.version} ${tag}`);
    },
  };
}

test('a release is sent only while GitHub reports the package as private', t => {
  const dir = scratch(t);
  fs.writeFileSync(path.join(dir, 'package.json'), '{"version":"1.0.0"}');
  const fresh = fakeHost('private');
  // The first run sends only the empty version, even if someone has already confirmed the page.
  assert.equal(publishPrivately(fresh, dir, '1.0.0', true), 'awaiting-confirmation');
  assert.equal(publishPrivately(fresh, dir, '1.0.0', false), 'awaiting-confirmation');
  assert.deepEqual(fresh.sent, [`${PLACEHOLDER_VERSION} visibility-check`]);
  assert.equal(publishPrivately(fresh, dir, '1.0.0', true), 'published');
  assert.equal(publishPrivately(fresh, dir, '1.0.0', false), 'already-published');
  assert.deepEqual(fresh.sent, [`${PLACEHOLDER_VERSION} visibility-check`, '1.0.0 latest']);
  // Later releases need no new confirmation.
  fs.writeFileSync(path.join(dir, 'package.json'), '{"version":"1.1.0"}');
  assert.equal(publishPrivately(fresh, dir, '1.1.0', false), 'published');

  for (const visibility of ['public', 'internal', '', 'missing']) {
    const host = fakeHost(visibility);
    assert.throws(() => publishPrivately(host, dir, '1.0.0', true), /must be private/);
    assert.throws(() => publishPrivately(host, dir, '1.0.0', true), /must be private/);
    assert.deepEqual(host.sent, [`${PLACEHOLDER_VERSION} visibility-check`]);
  }
});

test('the GitHub commands keep failures apart from a missing package', t => {
  const dir = scratch(t);
  const previous = process.env['PATH'];
  t.after(() => { process.env['PATH'] = previous; });
  const fake = (name: string, status: number, output: string): void =>
    fs.writeFileSync(path.join(dir, name), `#!/bin/sh\necho '${output}'\necho "$@" > '${dir}/args'\nexit ${status}\n`, { mode: 0o755 });
  process.env['PATH'] = `${dir}:${previous}`;
  fake('gh', 0, 'private');
  assert.equal(githubHost.visibility(), 'private');
  assert.match(fs.readFileSync(path.join(dir, 'args'), 'utf8'), /orgs\/helms-ai\/packages\/npm\/harness-spi/);
  fake('gh', 1, 'gh: Not Found (HTTP 404)');
  assert.equal(githubHost.visibility(), 'missing');
  fake('gh', 1, 'gh: Forbidden (HTTP 403)');
  assert.throws(() => githubHost.visibility(), /403/);
  fake('npm', 0, '["1.0.0","1.1.0"]');
  assert.deepEqual(githubHost.versions(), ['1.0.0', '1.1.0']);
  fake('npm', 0, '"1.0.0"');
  assert.deepEqual(githubHost.versions(), ['1.0.0']);
  fake('npm', 0, '{"error":true}');
  assert.throws(() => githubHost.versions(), /published versions/);
  githubHost.publish(dir, 'latest');
  assert.match(fs.readFileSync(path.join(dir, 'args'), 'utf8'), /--access restricted --tag latest --registry https:\/\/npm\.pkg\.github\.com/);
  fake('npm', 1, 'npm error code E404');
  assert.deepEqual(githubHost.versions(), []);
  fake('npm', 1, 'npm error code E401');
  assert.throws(() => githubHost.versions(), /E401/);
  assert.throws(() => githubHost.publish(dir, 'latest'), /could not publish/);
});

test('the publish workflow runs only on main and gives the token to one step', () => {
  const workflow = fs.readFileSync(path.join(ROOT, '.github/workflows/publish-package.yml'), 'utf8');
  assert.match(workflow, /if: github\.repository == 'Helms-AI\/harness-spi' && github\.ref == 'refs\/heads\/main'/);
  assert.doesNotMatch(workflow, /pull_request|secrets\./);
  assert.match(workflow, /page_is_private:[\s\S]*?default: false/);
  assert.match(workflow, /CONFIRMED_PRIVATE: \$\{\{ inputs\.page_is_private \}\}/);
  assert.equal(workflow.match(/github\.token/g)?.length, 2);
  assert.ok(workflow.indexOf('npm ci') < workflow.indexOf('github.token'));
  assert.equal(spawnSync(process.execPath, ['--check', path.join(ROOT, 'scripts/publish-package.mts')]).status, 0);
});
