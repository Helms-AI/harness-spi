#!/usr/bin/env node
// Publishes dist/package to GitHub Packages. Only the publish-package workflow runs this.
// GitHub can never make a public package private again, so an empty first version proves the visibility
// before any real version is sent. A person then confirms it on the package page.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDirectEntrypoint } from '../lib/provider-base.mts';
import { PACKAGE_NAME, PACKAGE_REGISTRY, packageManifest } from './build-package.mts';

export const PLACEHOLDER_VERSION = '0.0.0-visibility-check';

export interface PackageHost {
  /** Returns the visibility GitHub reports, or `missing` when GitHub reports no such package. */
  visibility(): string;
  versions(): readonly string[];
  publish(directory: string, tag: string): void;
}
export type PublishOutcome = 'published' | 'already-published' | 'awaiting-confirmation';

/**
 * Sends the package only after GitHub reports that it is private. Every other answer stops the release.
 * The first real version also waits for `confirmed`, and is never sent in the run that creates the package.
 */
export function publishPrivately(host: PackageHost, directory: string, version: string, confirmed: boolean): PublishOutcome {
  const creating = host.visibility() === 'missing' && host.versions().length === 0;
  if (creating) {
    const empty = fs.mkdtempSync(path.join(os.tmpdir(), 'spi-placeholder-'));
    try {
      const { name, publishConfig } = packageManifest();
      fs.writeFileSync(path.join(empty, 'package.json'), JSON.stringify({ name, version: PLACEHOLDER_VERSION, publishConfig }));
      host.publish(empty, 'visibility-check');
    } finally {
      fs.rmSync(empty, { recursive: true, force: true });
    }
  }
  const visibility = host.visibility();
  if (visibility !== 'private') {
    throw new Error(`${PACKAGE_NAME} must be private, but GitHub reports "${visibility}". Harness SPI ${version} was not published.`);
  }
  const versions = host.versions();
  if (versions.includes(version)) return 'already-published';
  const released = versions.some(known => known !== PLACEHOLDER_VERSION);
  if (creating || (!released && !confirmed)) return 'awaiting-confirmation';
  host.publish(directory, 'latest');
  return 'published';
}

interface CommandResult { readonly status: number | null; readonly output: string }

function run(command: string, args: readonly string[], cwd?: string): CommandResult {
  const child = spawnSync(command, args, { cwd, encoding: 'utf8', timeout: 120_000 });
  if (child.error) throw child.error;
  // On success, keep warnings out of the answer.
  return { status: child.status, output: (child.status === 0 ? child.stdout : `${child.stdout}${child.stderr}`).trim() };
}

/** Talks to GitHub through the `gh` and `npm` commands. An unclear answer is an error, never "missing". */
export const githubHost: PackageHost = {
  visibility() {
    const [scope, name] = PACKAGE_NAME.slice(1).split('/');
    const reply = run('gh', ['api', `orgs/${scope}/packages/npm/${name}`, '--jq', '.visibility']);
    if (reply.status === 0) return reply.output;
    if (reply.output.includes('HTTP 404')) return 'missing';
    throw new Error(`Could not read the package visibility: ${reply.output}`);
  },
  versions() {
    const reply = run('npm', ['view', PACKAGE_NAME, 'versions', '--json', '--registry', PACKAGE_REGISTRY]);
    if (reply.status === 0) {
      const found: unknown = JSON.parse(reply.output);
      const versions: readonly unknown[] = Array.isArray(found) ? found : [found];
      if (versions.every(version => typeof version === 'string')) return versions;
    } else if (reply.output.includes('E404')) {
      return [];
    }
    throw new Error(`Could not read the published versions: ${reply.output}`);
  },
  publish(directory, tag) {
    const reply = run('npm', ['publish', '--ignore-scripts', '--access', 'restricted', '--tag', tag, '--registry', PACKAGE_REGISTRY], directory);
    if (reply.status !== 0) throw new Error(`npm could not publish the package: ${reply.output}`);
  },
};

if (isDirectEntrypoint(import.meta.url)) {
  const { version } = packageManifest();
  const outcome = publishPrivately(githubHost, fileURLToPath(new URL('../dist/package', import.meta.url)), version, process.env['CONFIRMED_PRIVATE'] === 'true');
  process.stdout.write(`${PACKAGE_NAME}@${version}: ${outcome}\n`);
}
