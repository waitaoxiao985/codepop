#!/usr/bin/env node
// Guard: docs/source must never tell users to install the unscoped name
// (npm rejected `codepop` as too similar to codecov). Scoped only.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TARGETS = ['README.md', 'README.en.md', 'README.zh-CN.md', 'HOW-TO-USE.md', 'docs', 'skills', 'src', 'bin'];
const BARE = /\b(?:npm\s+(?:i|install)\s+(?:-g\s+|--global\s+)?|npx\s+)codepop(?![\w/-])/g;

function* walk(p) {
  const abs = path.join(ROOT, p);
  if (!fs.existsSync(abs)) return;
  const st = fs.statSync(abs);
  if (st.isFile()) { yield abs; return; }
  for (const e of fs.readdirSync(abs, { withFileTypes: true })) {
    if (e.name === 'node_modules') continue;
    yield* walk(path.join(p, e.name));
  }
}

const hits = [];
for (const t of TARGETS) {
  for (const file of walk(t)) {
    if (!/\.(md|mjs|js|html|json|txt)$/i.test(file)) continue;
    const lines = fs.readFileSync(file, 'utf8').split('\n');
    lines.forEach((line, i) => {
      for (const m of line.matchAll(BARE)) {
        hits.push(`${path.relative(ROOT, file)}:${i + 1}: ${m[0]}`);
      }
    });
  }
}
if (hits.length) {
  console.error('Bare unscoped npm commands found (use @waitaoxiao985/codepop):');
  for (const h of hits) console.error(`  ${h}`);
  process.exit(1);
}
console.log('check-doc-commands OK: no bare npm/npx codepop commands.');
