import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { parseCuesText } from '../src/v2/audio/cues-parser.mjs';
import { fingerprintFilm, writeSidecar, verifyProvenance, resumeGuard } from '../src/v2/provenance.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BIN = path.join(ROOT, 'bin/codepop.mjs');
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'codepop-p1-'));

test('CLI --json: doctor/init/unknown emit one envelope on stdout', () => {
  const doc = spawnSync(process.execPath, [BIN, 'doctor', '--json'], { encoding: 'utf8' });
  const env = JSON.parse(doc.stdout);
  assert.equal(env.schemaVersion, 1);
  assert.equal(env.command, 'doctor');
  assert.ok('coreReady' in env.data);

  const bad = spawnSync(process.execPath, [BIN, 'bogus', '--json'], { encoding: 'utf8' });
  assert.equal(bad.status, 2);
  assert.equal(JSON.parse(bad.stdout).errors[0].code, 'UNKNOWN_COMMAND');

  const dir = tmp();
  const init = spawnSync(process.execPath, [BIN, 'init', dir, '--aspect', '3:4', '--json'], { encoding: 'utf8' });
  assert.equal(init.status, 0, init.stderr);
  const initEnv = JSON.parse(init.stdout);
  assert.equal(initEnv.data.width, 1080);
  assert.equal(initEnv.data.height, 1440);
});

test('cues parser: SRT/VTT/JSON dirty data', () => {
  const srt = '﻿1\r\n00:00:00,500 --> 00:00:02,000\r\n<i>Hello</i> world\r\n\r\n2\r\n00:00:02,500 --> 00:00:04,000\r\nSecond line';
  const a = parseCuesText(srt, '.srt');
  assert.equal(a.cues.length, 2);
  assert.equal(a.cues[0].text, 'Hello world');
  assert.equal(a.cues[0].start, 0.5);

  const vtt = 'WEBVTT\n\nNOTE ignore me\n\n00:01.000 --> 00:03.000 align:start\n{\\an8}Hi there\n';
  const b = parseCuesText(vtt, '.vtt');
  assert.equal(b.cues.length, 1);
  assert.equal(b.cues[0].text, 'Hi there');

  const whisper = JSON.stringify({ segments: [{ start: 0, end: 1.5, text: 'Yo', words: [{ start: 0, end: 0.5, word: 'Yo' }] }] });
  const c = parseCuesText(whisper, '.json');
  assert.equal(c.cues[0].words[0].text, 'Yo');

  const bad = parseCuesText('1\n00:00:05,000 --> 00:00:04,000\nBackwards\n', '.srt');
  assert.equal(bad.cues.length, 0);
  assert.equal(bad.warnings[0].code, 'CUE_INVALID_RANGE');
});

test('provenance: fingerprint covers submodules, sidecar catches stale/modified', () => {
  const dir = tmp();
  fs.mkdirSync(path.join(dir, 'scenes'));
  fs.writeFileSync(path.join(dir, 'scenes/a.mjs'), 'export const x = 1;\n');
  fs.writeFileSync(path.join(dir, 'vo.srt'), '1\n00:00:00,000 --> 00:00:01,000\nHi\n');
  const film = path.join(dir, 'film.mjs');
  fs.writeFileSync(film, "import { x } from './scenes/a.mjs';\nexport const audio = { cuesSrc: './vo.srt', tracks: [] };\nexport const meta = { width: 1080, height: 1440, fps: 30, duration: 2 };\nexport function mount() {}\nexport function render() {}\n");
  const fp1 = fingerprintFilm(film);
  assert.deepEqual(fp1.inputs.map((i) => i.path), ['film.mjs', 'scenes/a.mjs', 'vo.srt']);

  const mp4 = path.join(dir, 'film.mp4');
  fs.writeFileSync(mp4, Buffer.from('fake-mp4-bytes'));
  writeSidecar(mp4, { filmPath: film, engineVersion: '2.3.0', render: { width: 1080 } });
  assert.deepEqual(verifyProvenance(mp4, film), []);

  fs.writeFileSync(path.join(dir, 'scenes/a.mjs'), 'export const x = 2;\n');
  const stale = verifyProvenance(mp4, film);
  assert.equal(stale[0].code, 'STALE_ARTIFACT');
  assert.match(stale[0].message, /scenes\/a\.mjs/);

  fs.writeFileSync(path.join(dir, 'scenes/a.mjs'), 'export const x = 1;\n');
  fs.appendFileSync(mp4, 'tamper');
  assert.equal(verifyProvenance(mp4, film)[0].code, 'ARTIFACT_MODIFIED');

  fs.rmSync(`${mp4}.codepop.json`);
  assert.equal(verifyProvenance(mp4, film)[0].code, 'SIDECAR_MISSING');
  assert.equal(verifyProvenance(mp4, film, { strict: true })[0].severity, 'error');
});

test('resume guard: changed film clears stale segments', () => {
  const dir = tmp();
  const film = path.join(dir, 'film.mjs');
  fs.writeFileSync(film, 'export const meta = {};\n');
  const resume = path.join(dir, 'resume');
  fs.mkdirSync(resume);
  assert.equal(resumeGuard(resume, { filmPath: film, engineVersion: '2.3.0', render: { fps: 30 } }), false);
  fs.writeFileSync(path.join(resume, 'segment-0000.mp4'), 'old');
  assert.equal(resumeGuard(resume, { filmPath: film, engineVersion: '2.3.0', render: { fps: 30 } }), true);
  assert.ok(fs.existsSync(path.join(resume, 'segment-0000.mp4')));
  fs.writeFileSync(film, 'export const meta = { duration: 3 };\n');
  assert.equal(resumeGuard(resume, { filmPath: film, engineVersion: '2.3.0', render: { fps: 30 } }), false);
  assert.ok(!fs.existsSync(path.join(resume, 'segment-0000.mp4')));
});
