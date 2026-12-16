// Zero-dependency external subtitle parsing for audio.cuesSrc / track.cuesSrc.
// Supports SRT, VTT and JSON (native cues array or Whisper segments).
import fs from 'node:fs';
import path from 'node:path';

function parseTimestamp(raw) {
  const s = String(raw).trim().replace(',', '.');
  const m = s.match(/^(?:(\d+):)?([0-5]?\d):([0-5]?\d(?:\.\d{1,3})?)$/);
  if (!m) return null;
  return Number(m[1] || 0) * 3600 + Number(m[2]) * 60 + Number(m[3]);
}

function cleanText(raw) {
  return String(raw || '')
    .replace(/\{\\[^}]*\}/g, '')
    .replace(/<[^>]+>/g, '')
    .split(/\r?\n/).map((l) => l.trim()).filter(Boolean).join(' ')
    .trim();
}

function normalize(list, warnings) {
  const cues = [];
  for (const c of list) {
    const start = Number(c.start);
    const end = Number(c.end);
    const text = cleanText(c.text);
    if (!Number.isFinite(start) || !Number.isFinite(end) || !text) continue;
    if (end <= start) {
      warnings.push({ code: 'CUE_INVALID_RANGE', message: `Cue "${text.slice(0, 40)}" has end <= start (${start}..${end}); skipped.` });
      continue;
    }
    const cue = { start, end, text };
    if (Array.isArray(c.words) && c.words.length) {
      cue.words = c.words
        .map((w) => ({ start: Number(w.start), end: Number(w.end), text: cleanText(w.word ?? w.text) }))
        .filter((w) => Number.isFinite(w.start) && Number.isFinite(w.end) && w.text);
    }
    cues.push(cue);
  }
  const sorted = [...cues].sort((a, b) => a.start - b.start);
  if (sorted.some((c, i) => c !== cues[i])) {
    warnings.push({ code: 'CUES_RESORTED', message: 'External cues were out of order; sorted by start time.' });
  }
  return sorted.map((c, i) => ({ id: i, ...c }));
}

export function parseCuesText(text, ext = '') {
  const warnings = [];
  const body = String(text || '').replace(/^﻿/, '');
  const kind = String(ext).toLowerCase().replace(/^\./, '');
  if (kind === 'json' || /^\s*[[{]/.test(body)) {
    const parsed = JSON.parse(body);
    const list = Array.isArray(parsed) ? parsed : (parsed.cues || parsed.segments || []);
    return { cues: normalize(list, warnings), warnings };
  }
  const blocks = body.replace(/\r\n/g, '\n').split(/\n{2,}/);
  const list = [];
  for (const block of blocks) {
    const lines = block.split('\n').map((l) => l.trim()).filter(Boolean);
    if (!lines.length) continue;
    if (/^(WEBVTT|NOTE|STYLE|REGION)\b/.test(lines[0])) continue;
    const timeIdx = lines.findIndex((l) => l.includes('-->'));
    if (timeIdx === -1) continue;
    const [rawStart, rawEnd] = lines[timeIdx].split('-->').map((s) => s.trim().split(/\s+/)[0]);
    const start = parseTimestamp(rawStart);
    const end = parseTimestamp(rawEnd);
    if (start === null || end === null) {
      warnings.push({ code: 'CUE_BAD_TIMESTAMP', message: `Unparseable cue timing "${lines[timeIdx]}"; skipped.` });
      continue;
    }
    list.push({ start, end, text: lines.slice(timeIdx + 1).join('\n') });
  }
  return { cues: normalize(list, warnings), warnings };
}

export function loadCuesFile(filePath) {
  const text = fs.readFileSync(filePath, 'utf8');
  return parseCuesText(text, path.extname(filePath));
}
