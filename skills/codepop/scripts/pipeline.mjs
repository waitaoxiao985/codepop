#!/usr/bin/env node
// CodePop one-shot pipeline for agents: check → render → audit, with a
// single JSON summary on stdout (progress goes to stderr).
//
// Usage:
//   node scripts/pipeline.mjs <film.mjs> [--out output/film.mp4]
//     [--quality draft|standard|delivery] [--audit-profile technical|douyin-knowledge]
//     [--allow-ranges s-e,s-e] [--skip-check] [--no-det] [--dry-run]
//
// Exit code: 0 only when check passes (or is skipped), render succeeds,
// and audit reports no errors.

import fs from 'node:fs';
import path from 'node:path';
import { locateEngine, captureEngine } from './bootstrap.mjs';

function parseArgs(argv) {
  const opts = { quality: 'standard', auditProfile: 'technical' };
  const positional = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--out') opts.out = argv[++i];
    else if (a === '--quality') opts.quality = argv[++i];
    else if (a === '--audit-profile') opts.auditProfile = argv[++i];
    else if (a === '--allow-ranges') opts.allowRanges = argv[++i];
    else if (a === '--skip-check') opts.skipCheck = true;
    else if (a === '--no-det') opts.noDet = true;
    else if (a === '--dry-run') opts.dryRun = true;
    else if (a.startsWith('--')) throw new Error(`Unknown flag ${a}`);
    else positional.push(a);
  }
  opts.film = positional[0] || null;
  return opts;
}

export function planPipeline(opts) {
  const film = path.resolve(opts.film);
  const out = path.resolve(opts.out || path.join(path.dirname(film), 'output', `${path.basename(film, '.mjs')}.mp4`));
  const steps = [];
  if (!opts.skipCheck) {
    steps.push({ name: 'check', args: ['check', film, '--json', ...(opts.noDet ? [] : ['--det'])] });
  }
  steps.push({
    name: 'render',
    args: ['render', film, '--out', out, '--quality', opts.quality, '--json',
      '--audit', '--audit-profile', opts.auditProfile,
      ...(opts.allowRanges ? ['--allow-ranges', opts.allowRanges] : [])],
  });
  steps.push({
    name: 'audit',
    args: ['audit', out, '--film', film, '--profile', opts.auditProfile, '--json',
      ...(opts.allowRanges ? ['--allow-ranges', opts.allowRanges] : [])],
  });
  return { film, out, steps };
}

async function main(argv) {
  const opts = parseArgs(argv);
  if (!opts.film) {
    console.error('Usage: node scripts/pipeline.mjs <film.mjs> [--out output/film.mp4] [--quality …] [--audit-profile …] [--skip-check] [--dry-run]');
    return 1;
  }
  if (!fs.existsSync(opts.film)) {
    console.error(`Error: film not found: ${opts.film}`);
    return 1;
  }
  const engine = await locateEngine({ log: (msg) => console.error(msg) });
  const { film, out, steps } = planPipeline(opts);
  const summary = {
    ok: false, film, out,
    engine: { version: engine.version, source: engine.source },
    check: null, render: null, audit: null,
  };
  if (opts.dryRun) {
    summary.dryRun = true;
    summary.steps = steps.map((s) => ({ name: s.name, args: s.args }));
    console.log(JSON.stringify(summary, null, 2));
    return 0;
  }

  for (const step of steps) {
    console.error(`[pipeline] ${step.name}: codepop ${step.args.join(' ')}`);
    const res = await captureEngine(engine, step.args);
    if (res.stderr) process.stderr.write(res.stderr);
    let envelope = null;
    try { envelope = JSON.parse(res.stdout); } catch { /* keep null */ }
    const report = envelope?.data ?? envelope;
    if (step.name === 'render') {
      summary.render = {
        ok: res.code === 0 && envelope?.ok !== false, exitCode: res.code, out,
        sizeBytes: fs.existsSync(out) ? fs.statSync(out).size : 0,
        engine: report?.engine ?? null, engineFallback: report?.engineFallback ?? null,
        sidecar: report?.sidecar ?? null,
      };
      if (!summary.render.ok) { console.log(JSON.stringify(summary, null, 2)); return 1; }
      continue;
    }
    summary[step.name] = report
      ? { ok: Boolean(report.ok), errors: report.summary?.errors ?? null, warnings: report.summary?.warnings ?? null, issues: report.issues || [] }
      : { ok: false, exitCode: res.code, stderr: res.stderr.trim().split('\n').slice(-3).join('\n') };
    if (!summary[step.name].ok) { console.log(JSON.stringify(summary, null, 2)); return 1; }
  }
  summary.ok = true;
  console.log(JSON.stringify(summary, null, 2));
  return 0;
}

if (process.argv[1] && path.resolve(process.argv[1]).endsWith('pipeline.mjs')) {
  main(process.argv.slice(2)).then(
    (code) => { process.exitCode = code; },
    (err) => { console.error(`Error: ${err.message || err}`); process.exitCode = 1; },
  );
}
