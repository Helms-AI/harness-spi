#!/usr/bin/env node
// Builds the @helms-ai/harness-spi package in dist/package.
// Node does not run TypeScript inside node_modules, so the package ships JavaScript and type declarations.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDirectEntrypoint } from '../lib/provider-base.mts';
import pkg from '../package.json' with { type: 'json' };
import vendor from '../vendor.json' with { type: 'json' };

const ROOT = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
export const PACKAGE_NAME = '@helms-ai/harness-spi';
export const PACKAGE_REGISTRY = 'https://npm.pkg.github.com';

export interface PackageManifest {
  readonly name: string;
  readonly version: string;
  readonly description: string;
  readonly license: string;
  readonly type: 'module';
  readonly repository: { readonly type: 'git'; readonly url: string };
  readonly bin: Readonly<Record<string, string>>;
  readonly exports: Readonly<Record<string, string>>;
  readonly engines: Readonly<Record<string, string>>;
  readonly publishConfig: { readonly registry: string; readonly access: 'public' };
}

// Files that only the plugin hosts and the repository's own tooling read.
const PLUGIN_ONLY = /^(\.|skills$|plugin\.json$|mcp_config\.json$|package\.json$)/;
const DEVELOPMENT_SCRIPTS = new Set(['scripts/check-lifecycle.mts', 'scripts/generate-contracts.mts', 'scripts/build-package.mts']);

const toJavaScript = (entries: Readonly<Record<string, string>>): Readonly<Record<string, string>> =>
  Object.fromEntries(Object.entries(entries).map(([key, file]) => [key, file.replace(/\.mts$/, '.mjs')]));

export function packageManifest(): PackageManifest {
  return {
    name: PACKAGE_NAME,
    version: pkg.version,
    description: pkg.description,
    license: pkg.license,
    type: 'module',
    repository: { type: 'git', url: 'git+https://github.com/Helms-AI/harness-spi.git' },
    bin: toJavaScript(pkg.bin),
    exports: toJavaScript(pkg.exports),
    engines: pkg.engines,
    publishConfig: { registry: PACKAGE_REGISTRY, access: 'public' },
  };
}

function shippedFiles(): readonly string[] {
  return vendor.output.filter(entry => !PLUGIN_ONLY.test(entry)).flatMap(entry =>
    fs.statSync(path.join(ROOT, entry)).isDirectory()
      ? fs.readdirSync(path.join(ROOT, entry), { recursive: true, withFileTypes: true })
        .filter(file => file.isFile())
        .map(file => path.relative(ROOT, path.join(file.parentPath, file.name)))
      : [entry])
    .filter(file => !DEVELOPMENT_SCRIPTS.has(file));
}

export function buildPackage(output: string): string {
  const files = shippedFiles();
  fs.rmSync(output, { recursive: true, force: true });
  fs.mkdirSync(output, { recursive: true });
  const config = path.join(output, 'tsconfig.json');
  fs.writeFileSync(config, JSON.stringify({
    extends: path.join(ROOT, 'tsconfig.json'),
    compilerOptions: {
      noEmit: false, declaration: true, rewriteRelativeImportExtensions: true,
      rootDir: ROOT, outDir: output, typeRoots: [path.join(ROOT, 'node_modules/@types')],
    },
    include: [], files: files.filter(file => file.endsWith('.mts')).map(file => path.join(ROOT, file)),
  }));
  execFileSync(process.execPath, [path.join(ROOT, 'node_modules/typescript/bin/tsc'), '-p', config], { cwd: ROOT, stdio: 'inherit' });
  fs.rmSync(config);
  for (const file of files.filter(entry => !entry.endsWith('.mts'))) {
    fs.mkdirSync(path.dirname(path.join(output, file)), { recursive: true });
    fs.copyFileSync(path.join(ROOT, file), path.join(output, file));
  }
  fs.writeFileSync(path.join(output, 'package.json'), `${JSON.stringify(packageManifest(), null, 2)}\n`);
  return output;
}

if (isDirectEntrypoint(import.meta.url)) {
  process.stdout.write(`${buildPackage(path.join(ROOT, 'dist/package'))}\n`);
}
