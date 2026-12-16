#!/usr/bin/env node
// Real-machine benchmark: render every v2 example with --audit (software vs
// --gpu encoder), record wall time + peak RSS, write a JSON report.
// Needs Chrome/Edge + ffmpeg; exits with a clear message when missing.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CLI = path.join(ROOT, 'bin', 'codepop.mjs');

function run(args) {
  return new Promise((resolve) => {
    const started = Date.now();
    let peakRss = 0;
    const child = spawn(process.execPath, [CLI, ...args], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    child.stdout.on('data', (d) => { out += d; });
    child.stderr.on('data', (d) => { out += d; });
    const timer = setInterval(() => {
      try {
        const stat = fs.readFileSync(`/proc/${child.pid}/status`, 'utf8');
        const m = stat.match(/VmRSS:\s*(\d+) kB/);
        if (m) peakRss = Math.max(peakRss, Number(m[1]) * 1024);
      } catch { /* non-Linux or exited */ }
    }, 200);
    child.once('close', (code) => {
      clearInterval(timer);
      resolve({ code: code ?? 1, ms: Date.now() - started, peakRss, out });
    });
  });
}

const doctor = await run(['doctor', '--json']);
let doctorOk = false;
try { doctorOk = JSON.parse(doctor.out).ok === true; } catch { /* keep false */ }
if (!doctorOk) {
  console.error('bench-real-machine: doctor not green (need Chrome/Edge + ffmpeg). Run: codepop doctor');
  process.exit(2);
}

const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'examples/v2/manifest.json'), 'utf8'));
const films = manifest.filter((e) => e.kind === 'film');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'codepop-bench-'));
const results = [];
for (const film of films) {
  for (const mode of ['software', 'gpu']) {
    const out = path.join(tmp, `${film.id}-${mode}.mp4`);
    const args = ['render', film.path, '--out', out, '--audit', ...(mode === 'gpu' ? ['--gpu'] : [])];
    const r = await run(args);
    results.push({ id: film.id, mode, code: r.code, seconds: +(r.ms / 1000).toFixed(2), peakRssMB: +(r.peakRss / 1048576).toFixed(1) });
    console.log(`${film.id} [${mode}] exit=${r.code} ${results.at(-1).seconds}s peakRSS=${results.at(-1).peakRssMB}MB`);
  }
}
const report = { at: new Date().toISOString(), platform: `${os.platform()} ${os.arch()}`, node: process.version, results };
const dest = path.join(process.cwd(), 'bench-real-machine.json');
fs.writeFileSync(dest, `${JSON.stringify(report, null, 2)}\n`);
console.log(`Report: ${dest}`);
process.exit(results.every((r) => r.code === 0) ? 0 : 1);
