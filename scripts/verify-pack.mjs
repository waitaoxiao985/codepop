#!/usr/bin/env node
// Prepublish gate: pack contents, zero deps, skill version sync, bin hygiene.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const errors = [];

if (Object.keys(pkg.dependencies || {}).length) errors.push('dependencies must stay {} (zero-dependency)');
const skillVersion = fs.readFileSync(path.join(ROOT, 'skills/codepop/VERSION'), 'utf8').trim();
if (skillVersion !== pkg.version) errors.push(`skill VERSION ${skillVersion} != package ${pkg.version}`);

const bin = fs.readFileSync(path.join(ROOT, 'bin/codepop.mjs'), 'utf8');
if (!bin.startsWith('#!/usr/bin/env node')) errors.push('bin/codepop.mjs missing shebang');
if (bin.includes('\r\n')) errors.push('bin/codepop.mjs has CRLF line endings');

const res = spawnSync('npm', ['pack', '--dry-run', '--json'], { cwd: ROOT, encoding: 'utf8' });
if (res.status !== 0) {
  errors.push(`npm pack failed: ${res.stderr}`);
} else {
  const info = JSON.parse(res.stdout)[0];
  const names = info.files.map((f) => f.path);
  for (const bad of names) {
    if (/\.(mp4|wav|mp3|gif)$/i.test(bad)) errors.push(`media file in pack: ${bad}`);
    if (bad.startsWith('tests/') || bad.includes('/output/')) errors.push(`junk in pack: ${bad}`);
  }
  for (const need of ['bin/codepop.mjs', 'skills/codepop/SKILL.md', 'skills/codepop/scripts/bootstrap.mjs', 'examples/v2/manifest.json']) {
    if (!names.includes(need)) errors.push(`pack missing ${need}`);
  }
  if (info.size >= 2 * 1024 * 1024) errors.push(`pack size ${info.size} >= 2MB`);
  console.log(`pack: ${(info.size / 1024).toFixed(0)} KB, ${info.entryCount} files`);
}

if (errors.length) {
  console.error('verify-pack FAILED:');
  for (const e of errors) console.error(`  - ${e}`);
  process.exit(1);
}
console.log('verify-pack OK.');
