#!/usr/bin/env node
// Validate v2 examples contract + docs/manifest drift (no browser needed).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'examples/v2/manifest.json'), 'utf8'));
const errors = [];

for (const ex of manifest) {
  const abs = path.join(ROOT, ex.path);
  if (!fs.existsSync(abs)) { errors.push(`manifest path missing: ${ex.path}`); continue; }
  const src = fs.readFileSync(abs, 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '');
  if (/https?:\/\/(?!www\.w3\.org)/.test(src)) errors.push(`${ex.id}: external URL not allowed in examples`);
  if (/Math\.random\s*\(|Date\.now\s*\(/.test(src)) errors.push(`${ex.id}: Math.random/Date.now breaks determinism`);
  const mod = await import(pathToFileURL(abs).href);
  if (!mod.meta || typeof mod.mount !== 'function' || typeof mod.render !== 'function') {
    errors.push(`${ex.id}: must export meta + mount + render`);
  }
  if (ex.kind === 'cover' && mod.meta?.kind !== 'cover') errors.push(`${ex.id}: cover example must set meta.kind='cover'`);
}

// Every examples/v2/*/film.mjs on disk must be registered.
const onDisk = fs.readdirSync(path.join(ROOT, 'examples/v2'), { withFileTypes: true })
  .filter((d) => d.isDirectory() && fs.existsSync(path.join(ROOT, 'examples/v2', d.name, 'film.mjs')))
  .map((d) => `examples/v2/${d.name}/film.mjs`);
for (const p of onDisk) {
  if (!manifest.some((e) => e.path === p)) errors.push(`unregistered example on disk: ${p} (add to manifest.json)`);
}

// Docs must not reference example paths that do not exist.
const docFiles = ['README.md', 'README.en.md', 'skills/codepop/SKILL.md'];
for (const doc of docFiles) {
  const abs = path.join(ROOT, doc);
  if (!fs.existsSync(abs)) continue;
  const text = fs.readFileSync(abs, 'utf8');
  for (const m of text.matchAll(/examples\/v2\/([\w-]+)\/film\.mjs/g)) {
    if (!fs.existsSync(path.join(ROOT, 'examples/v2', m[1], 'film.mjs'))) {
      errors.push(`${doc} references missing example: examples/v2/${m[1]}/film.mjs`);
    }
  }
}

if (errors.length) {
  console.error('validate-examples FAILED:');
  for (const e of errors) console.error(`  - ${e}`);
  process.exit(1);
}
console.log(`validate-examples OK: ${manifest.length} v2 examples, docs in sync.`);
