import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import {
  ASPECT_PRESETS, VALID_BGMS, VALID_SCENE_LAYOUTS, VALID_STYLES, VALID_THEMES, validateStoryboard,
} from './schema.mjs';

export const TEMPLATE_NAMES = Object.freeze([
  'launch-reel', 'deep-dive', 'release-notes', 'benchmark-battle', 'quick-tip',
]);

const TEMPLATE_CONFIGS = Object.freeze({
  'launch-reel': { style: 'keynote-aurora', theme: 'studio-light', bgm: 'pop-128', layouts: ['center', 'split-left', 'split-right', 'editorial', 'center', 'split-left', 'center'] },
  'deep-dive': { style: 'swiss-editorial', theme: 'chalk-3b1b', bgm: 'lofi-88', bgPattern: 'blueprint', layouts: ['editorial', 'split-left', 'center', 'editorial', 'split-right', 'center', 'split-left', 'center'] },
  'release-notes': { style: 'kinetic-neon', theme: 'candy-pop', bgm: 'pop-128', layouts: ['center', 'split-left', 'editorial', 'split-right', 'center', 'split-left', 'center'] },
  'benchmark-battle': { style: 'neo-brutal', theme: 'sunset-arcade', bgm: 'arcade-136', layouts: ['center', 'editorial', 'center', 'split-left', 'split-right', 'editorial', 'center'] },
  'quick-tip': { style: 'retro-crt', theme: 'cyber-neon', bgm: 'cyber-120', layouts: ['center', 'split-left', 'split-right', 'center'] },
});

const IGNORED_DIRS = new Set([
  '.git', '.github', '.vscode', '.idea', '.tmp', 'node_modules', 'dist', 'build',
  'out', 'output', 'target', 'coverage', '__pycache__', '.venv', 'venv', '.next', '.nuxt',
]);
const SRC_ROOT_DIRS = new Set(['src', 'lib', 'bin', 'packages', 'app', 'crates', 'internal', 'cmd']);
const STATIC_IMAGE_EXTS = new Set(['.png', '.jpg', '.jpeg', '.webp']);
const EXT_TO_LANG = Object.freeze({
  '.mjs': 'JavaScript', '.cjs': 'JavaScript', '.js': 'JavaScript', '.jsx': 'JavaScript',
  '.ts': 'TypeScript', '.tsx': 'TypeScript', '.py': 'Python', '.rs': 'Rust', '.go': 'Go',
  '.sh': 'Shell', '.ps1': 'PowerShell', '.rb': 'Ruby', '.java': 'Java', '.kt': 'Kotlin',
  '.cpp': 'C++', '.c': 'C', '.cs': 'C#', '.swift': 'Swift', '.md': 'Markdown',
});

const TOKEN_PATTERN = /\b(?:gho_|ghp_|ghu_|ghs_|github_pat_|sk-[A-Za-z0-9]{10,}|xox[baprs]-)\S*/gi;
const LOCAL_PATH_PATTERN = /(?:[A-Za-z]:\\Users\\[^\s"'`]+|\/(?:Users|home)\/[^\s"'`]+)/g;
const LICENSE_RULES = [
  [/MIT License/i, 'MIT'], [/Apache License/i, 'Apache-2.0'],
  [/GNU GENERAL PUBLIC LICENSE/i, 'GPL'], [/BSD 3-Clause/i, 'BSD-3-Clause'], [/ISC License/i, 'ISC'],
];
const SHELL_LANGS = new Set(['', 'sh', 'bash', 'zsh', 'shell', 'powershell', 'ps1', 'console', 'cmd']);
const STRONG_PERF_RE = /\b(\d+(?:\.\d+)?)\s*(x(?:\s+(?:faster|speedup|quicker|smaller))?|ms|µs|us|ns|ops\/s|req\/s|rps|qps|MB\/s|GB\/s|KB\/s|tokens\/s)\b/i;
const PCT_PERF_RE = /\b(\d+(?:\.\d+)?)\s*%\s*(?:faster|smaller|less|reduction|speedup|throughput|uptime)/i;
const CJK_PERF_RE = /(\d+(?:\.\d+)?)\s*(倍|毫秒|微秒)/;
const SIZE_PERF_RE = /\b(\d+(?:\.\d+)?)\s*(MB|GB|KB)\b/i;

const bi = (isZh, zh, en) => (isZh ? zh : en);
const capCaption = (text, isZh) => truncateText(text, isZh ? 22 : 54);
const scrubSecrets = (s, tok = '', loc = '') =>
  s.replace(TOKEN_PATTERN, tok).replace(LOCAL_PATH_PATTERN, loc).replace(/https?:\/\/[^/\s@]+@/gi, 'https://');

const sanitizeText = (raw) => (typeof raw === 'string' ? scrubSecrets(raw).replace(/\s+/g, ' ').trim() : '');
const sanitizeRelPath = (p) => String(p || '').replace(/\\/g, '/').replace(LOCAL_PATH_PATTERN, '').replace(/^\/+/, '');
const truncateText = (text, maxLen) => {
  const clean = sanitizeText(text);
  return clean.length <= maxLen ? clean : `${clean.slice(0, Math.max(1, maxLen - 1)).trimEnd()}…`;
};

function sanitizeCodeLine(raw, maxLen = 56) {
  if (typeof raw !== 'string') return '';
  const cleaned = scrubSecrets(raw, '[REDACTED]', '<repo>').replace(/\t/g, '  ').replace(/\s+$/g, '');
  return cleaned.length <= maxLen ? cleaned : `${cleaned.slice(0, Math.max(1, maxLen - 1)).trimEnd()}…`;
}

const stripMarkdown = (line) => sanitizeText(
  line.replace(/!\[[^\]]*\]\([^)]*\)/g, '').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/<[^>]+>/g, '').replace(/[`*_~]/g, '')
    .replace(/^\s*(?:[-*+•]|\d+\.)\s+/, '').replace(/^#+\s*/, ''),
);

function countCjkRatio(text) {
  if (!text) return 0;
  const cjk = (text.match(/[\u4e00-\u9fff]/g) || []).length;
  const total = cjk + (text.match(/[A-Za-z]/g) || []).length;
  return total === 0 ? 0 : cjk / total;
}

function safeReadText(filePath, maxBytes = 128 * 1024) {
  try {
    if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) return null;
    const buf = fs.readFileSync(filePath);
    const str = (buf.length > maxBytes ? buf.subarray(0, maxBytes) : buf).toString('utf8');
    return str.charCodeAt(0) === 0xFEFF ? str.slice(1) : str;
  } catch { return null; }
}

function sanitizeRepoUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return '';
  const trimmed = rawUrl.trim();
  const ssh = /^(?:ssh:\/\/)?git@([^:/]+)[:/](.+)$/i.exec(trimmed);
  const cleaned = (ssh ? `${ssh[1]}/${ssh[2]}` : trimmed.replace(/^[a-z]+:\/\/(?:[^/@]+@)?/i, '')).replace(/\.git$/i, '').replace(/\/+$/, '');
  return !cleaned || cleaned.includes('@') || cleaned.search(TOKEN_PATTERN) >= 0 ? '' : cleaned;
}

const extractRepoSlug = (cleanUrl) =>
  (cleanUrl && /(?:github\.com|gitlab\.com|bitbucket\.org)\/([^/\s]+\/[^/\s#?]+)/i.exec(cleanUrl)?.[1]) || '';

function runGit(repoDir, args, timeout = 2000) {
  try {
    return execFileSync('git', args, { cwd: repoDir, encoding: 'utf8', timeout, stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true });
  } catch { return ''; }
}

function parseTomlSection(text, sectionName) {
  const result = {};
  let inSection = false;
  for (const rawLine of (text || '').split(/\r?\n/)) {
    const line = rawLine.replace(/#.*$/, '').trim();
    if (!line) continue;
    const h = /^\s*\[([^\]]+)\]\s*$/.exec(line);
    if (h) inSection = h[1].trim() === sectionName;
    else if (inSection) {
      const kv = /^([A-Za-z0-9_-]+)\s*=\s*"([^"]*)"/.exec(line);
      if (kv) result[kv[1]] = kv[2];
    }
  }
  return result;
}

function detectLicense(repoDir, manifestLicense) {
  if (typeof manifestLicense === 'string' && manifestLicense.trim()) return sanitizeText(manifestLicense);
  for (const name of ['LICENSE', 'LICENSE.md', 'LICENSE.txt']) {
    const text = safeReadText(path.join(repoDir, name), 4096);
    if (text) return LICENSE_RULES.find(([re]) => re.test(text))?.[1] || 'Open Source';
  }
  return 'Open Source';
}

function parseMarkdownTables(lines, repoName) {
  const tables = [];
  const splitCells = (l) => l.replace(/^\|/, '').replace(/\|$/, '').split('|').map(stripMarkdown);
  const repoLower = String(repoName || '').toLowerCase();

  for (let i = 0; i < lines.length; i += 1) {
    const row = lines[i]?.trim() || '';
    const sep = lines[i + 1]?.trim() || '';
    if (!row.startsWith('|') || !/^\|[\s:|-]+\|?$/.test(sep)) continue;
    const rawHeaders = splitCells(row).filter(Boolean);
    const rawRows = [];
    let j = i + 2;
    while (j < lines.length && lines[j].trim().startsWith('|')) {
      const cells = splitCells(lines[j].trim());
      if (cells.length >= 2 && cells[0]) rawRows.push(cells);
      j += 1;
    }
    if (rawHeaders.length >= 2 && rawRows.length >= 2) {
      let projIdx = rawHeaders.findIndex((h, idx) => idx > 0 && h.toLowerCase().includes(repoLower));
      if (projIdx < 0) projIdx = 1;
      const cols = [0, projIdx];
      for (let c = 1; c < rawHeaders.length && cols.length < 4; c += 1) if (c !== projIdx) cols.push(c);
      tables.push({
        headers: cols.map((c) => truncateText(rawHeaders[c] || `Col ${c}`, 20)),
        winnerIndex: 0,
        rows: rawRows.slice(0, 6).map((cells) => ({
          feature: truncateText(cells[0], 30),
          values: cols.slice(1).map((c) => truncateText(cells[c] || '—', 24)),
        })),
      });
    }
    i = j - 1;
  }
  return tables;
}

function tryExtractBenchmark(clean, results, seen) {
  if (results.length >= 8 || !clean || clean.length < 6) return;
  let match = STRONG_PERF_RE.exec(clean);
  const strong = Boolean(match);
  if (!match) match = PCT_PERF_RE.exec(clean) || CJK_PERF_RE.exec(clean);
  if (!match && /(?:^|[:：]\s*|under\s+|only\s+|just\s+|<\s*)\d+(?:\.\d+)?\s*(?:MB|GB|KB)\b/i.test(clean)) {
    match = SIZE_PERF_RE.exec(clean);
  }
  if (!match) return;
  const numVal = Number(match[1]);
  const unit = (match[2] || '%').trim();
  const key = `${numVal}:${unit.toLowerCase()}`;
  if (!Number.isFinite(numVal) || numVal <= 0 || seen.has(key)) return;
  seen.add(key);
  const labelSrc = clean.replace(match[0], '').replace(/^[:：|\-–—\s]+/, '').trim();
  results.push({
    label: truncateText(labelSrc || clean, 32), value: numVal,
    raw: sanitizeText(match[0]), unit, strong, context: truncateText(clean, 64),
  });
}

function parseReadme(readmeText, repoName = '') {
  const result = {
    title: '', tagline: '', features: [], commands: [], benchmarks: [],
    comparisonTable: null, hasPerfKeywords: false, hasReleaseSection: false, cjkRatio: 0,
  };
  if (!readmeText) return result;
  const lines = readmeText.split(/\r?\n/);
  const benchSeen = new Set();
  const rawFeatures = [];
  let inCodeBlock = false;
  let codeLang = '';

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (trimmed.startsWith('```')) {
      inCodeBlock = !inCodeBlock;
      codeLang = inCodeBlock ? trimmed.slice(3).trim().toLowerCase() : '';
      continue;
    }
    if (inCodeBlock) {
      const cmd = SHELL_LANGS.has(codeLang) && result.commands.length < 12 ? sanitizeText(trimmed.replace(/^\$\s+/, '')) : '';
      if (cmd && !cmd.startsWith('#') && cmd.length <= 64 && !result.commands.includes(cmd) &&
        /^(?:npx|npm|pnpm|yarn|bun|pip|uv|cargo|go|codepop|git clone|node|python|claude|codex)\b/i.test(cmd)) {
        result.commands.push(cmd);
      }
      continue;
    }
    if (!trimmed || /^(\[!\[|!\[|<img|<a |<div|<p |<\/|---|\*\*\*)/.test(trimmed)) continue;

    const clean = stripMarkdown(trimmed);
    tryExtractBenchmark(clean, result.benchmarks, benchSeen);
    if (/^#{1,3}\s+/.test(trimmed)) {
      if (/\b(?:benchmarks?|performance|latency|throughput|speed|comparison|vs\.?)\b|性能|基准|跑分|对比/i.test(trimmed)) result.hasPerfKeywords = true;
      if (/\b(?:what'?s new|release notes?|changelog|releases)\b|更新日志|版本发布/i.test(trimmed)) result.hasReleaseSection = true;
    } else if (/\b(?:benchmark|speedup|faster than|p99|p95|ops\/s|req\/s|throughput)\b|吞吐量|基准测试|延迟对比/i.test(trimmed)) {
      result.hasPerfKeywords = true;
    }
    if (/^\|/.test(trimmed)) continue;
    if (!result.title && /^#\s+/.test(trimmed)) result.title = clean;
    else if (result.title && !result.tagline && !/^[#>\-*+]/.test(trimmed) && !/^[-*+]\s+/.test(trimmed) && clean.length >= 12) result.tagline = clean;
    else if (!result.tagline && trimmed.startsWith('>')) {
      const quote = stripMarkdown(trimmed.replace(/^>\s*/, ''));
      if (quote.length >= 12) result.tagline = quote;
    } else if (/^[-*+]\s+/.test(trimmed) && rawFeatures.length < 16 && clean.length >= 8 && !/^https?:\/\//i.test(clean)) {
      rawFeatures.push(clean);
    }
  }
  const descriptive = rawFeatures.filter((f) => !/^--?[a-z0-9]/i.test(f));
  result.features = (descriptive.length >= 3 ? descriptive : rawFeatures).slice(0, 12);
  result.comparisonTable = parseMarkdownTables(lines, repoName)[0] || null;
  result.cjkRatio = countCjkRatio(readmeText.slice(0, 6000));
  return result;
}

function parseChangelog(repoDir) {
  const versionRe = /^#{1,3}\s+(?:\[?v?(\d+\.\d+(?:\.\d+)?(?:-[A-Za-z0-9.-]+)?)\]?(?:\([^)]*\))?)(?:\s*[-–—(]+\s*(\d{4}-\d{2}-\d{2}|\d{4}\/\d{2}\/\d{2}))?/i;
  for (const fileName of ['CHANGELOG.md', 'changelog.md', 'CHANGELOG', 'RELEASES.md', 'HISTORY.md', 'NEWS.md']) {
    const text = safeReadText(path.join(repoDir, fileName), 64 * 1024);
    if (!text) continue;
    const entries = [];
    let current = null;
    for (const rawLine of text.split(/\r?\n/)) {
      const trimmed = rawLine.trim();
      const vMatch = versionRe.exec(trimmed);
      if (vMatch) {
        if (current) entries.push(current);
        if (entries.length >= 4) { current = null; break; }
        current = { version: sanitizeText(vMatch[1]), date: sanitizeText(vMatch[2] || ''), items: [] };
      } else if (current && /^[-*+]\s+/.test(trimmed) && current.items.length < 6) {
        const cleanItem = stripMarkdown(trimmed);
        if (cleanItem.length >= 4) current.items.push(truncateText(cleanItem, 64));
      }
    }
    if (current && entries.length < 4) entries.push(current);
    return { hasChangelog: true, fileName, entries, latestVersion: entries[0]?.version || '', latestDate: entries[0]?.date || '' };
  }
  return { hasChangelog: false, fileName: '', latestVersion: '', latestDate: '', entries: [] };
}

function readLeadingComment(filePath) {
  const text = safeReadText(filePath, 1024);
  if (!text) return '';
  for (const rawLine of text.split(/\r?\n/).slice(0, 8)) {
    const t = rawLine.trim();
    if (!t || t.startsWith('#!')) continue;
    if (t.startsWith('//') || t.startsWith('#')) {
      const comment = sanitizeText(t.replace(/^(?:\/\/+|#+)\s*/, ''));
      if (comment.length >= 6 && !/^eslint|^@ts-/i.test(comment)) return truncateText(comment, 44);
    } else if (!t.startsWith('/*') && !t.startsWith('*')) break;
  }
  return '';
}

function walkTree(dir, relBase, maxDepth, visitor, depth = 0) {
  if (depth > maxDepth) return true;
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return true;
  }
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    const relPath = sanitizeRelPath(path.posix.join(relBase, entry.name));
    if (entry.isDirectory()) {
      if (!IGNORED_DIRS.has(entry.name) && !entry.name.startsWith('.')) {
        if (walkTree(fullPath, relPath, maxDepth, visitor, depth + 1) === false) return false;
      }
    } else if (entry.isFile() && visitor(entry, relPath) === false) return false;
  }
  return true;
}

function scanScreenshots(repoDir) {
  const staticShots = [];
  const fallbackShots = [];
  for (const root of ['assets', 'docs', 'screenshots', 'images', 'media']) {
    const full = path.join(repoDir, root);
    if (!fs.existsSync(full) || !fs.statSync(full).isDirectory()) continue;
    walkTree(full, root, 2, (entry, relPath) => {
      const ext = path.extname(entry.name).toLowerCase();
      if (STATIC_IMAGE_EXTS.has(ext)) staticShots.push(relPath);
      else if (ext === '.gif' || ext === '.svg') fallbackShots.push(relPath);
    });
  }
  return staticShots.length > 0 ? staticShots.slice(0, 6) : fallbackShots.slice(0, 4);
}

function scanRepoStructure(repoDir) {
  const directories = [];
  const dirFileCounts = new Map();
  const langCounts = new Map();
  const srcModules = [];
  const allCodeFiles = [];
  let fileCount = 0;

  let topEntries = [];
  try {
    topEntries = fs.readdirSync(repoDir, { withFileTypes: true });
  } catch {
    return { directories: [], dirFileCounts: {}, languages: [], fileCount: 0, srcModules: [], treeItems: [], screenshots: [] };
  }

  const recordFile = (ext, rel, topDir) => {
    fileCount += 1;
    if (topDir) dirFileCounts.set(topDir, (dirFileCounts.get(topDir) || 0) + 1);
    const lang = EXT_TO_LANG[ext];
    if (lang && lang !== 'Markdown') {
      langCounts.set(lang, (langCounts.get(lang) || 0) + 1);
      allCodeFiles.push(rel);
      if (topDir && SRC_ROOT_DIRS.has(topDir)) srcModules.push(rel);
    }
  };

  for (const entry of topEntries) {
    if (entry.isDirectory() && !IGNORED_DIRS.has(entry.name) && !entry.name.startsWith('.')) {
      directories.push(entry.name);
      dirFileCounts.set(entry.name, 0);
      walkTree(path.join(repoDir, entry.name), entry.name, 2, (sub, rel) => {
        if (fileCount > 300) return false;
        recordFile(path.extname(sub.name).toLowerCase(), rel, entry.name);
        return fileCount <= 300;
      }, 1);
    } else if (entry.isFile()) {
      recordFile(path.extname(entry.name).toLowerCase(), sanitizeRelPath(entry.name), '');
    }
  }

  const sortedDirs = directories.sort();
  const sortedModules = (srcModules.length > 0 ? srcModules : allCodeFiles).sort();
  const languages = [...langCounts.entries()].sort((a, b) => b[1] - a[1]).map(([lang]) => lang);
  const preferredSet = new Set(['bin', 'src', 'lib', 'packages', 'app', 'crates', 'internal', 'skills', 'tests', 'examples', 'assets', 'docs']);
  const orderedDirs = [...sortedDirs.filter((d) => preferredSet.has(d)), ...sortedDirs.filter((d) => !preferredSet.has(d))].slice(0, 5);
  const treeItems = [];

  for (const dirName of orderedDirs) {
    if (treeItems.length >= 9) break;
    const count = dirFileCounts.get(dirName) || 0;
    const isCore = SRC_ROOT_DIRS.has(dirName);
    treeItems.push({
      path: `${dirName}/`, kind: 'dir', depth: 0, highlight: isCore,
      desc: count > 0 ? `${count} ${count === 1 ? 'file' : 'files'}` : `${dirName} directory`,
      tag: isCore ? 'CORE' : dirName.toUpperCase(),
    });
    for (const modPath of sortedModules.filter((m) => m.startsWith(`${dirName}/`)).slice(0, isCore ? 3 : 1)) {
      if (treeItems.length >= 9) break;
      const modLang = EXT_TO_LANG[path.extname(modPath).toLowerCase()] || 'Code';
      treeItems.push({
        path: path.posix.basename(modPath), kind: 'file', depth: Math.min(2, modPath.split('/').length - 1),
        desc: readLeadingComment(path.join(repoDir, modPath)) || `${modPath} (${modLang})`,
        highlight: isCore && treeItems.filter((item) => item.highlight).length < 3,
        tag: modLang.slice(0, 6).toUpperCase(),
      });
    }
  }

  for (const topFile of ['package.json', 'pyproject.toml', 'Cargo.toml', 'go.mod', 'README.md']) {
    if (treeItems.length < 9 && fs.existsSync(path.join(repoDir, topFile))) {
      treeItems.push({
        path: topFile, kind: 'file', depth: 0, highlight: false, tag: 'META',
        desc: topFile === 'README.md' ? 'Documentation & examples' : 'Project manifest',
      });
    }
  }

  return {
    directories: sortedDirs, dirFileCounts: Object.fromEntries(dirFileCounts), languages,
    fileCount, srcModules: sortedModules, treeItems: treeItems.slice(0, 9), screenshots: scanScreenshots(repoDir),
  };
}

function extractCodeSnippet(absDir, structure, mainCandidates) {
  const candidates = [
    ...mainCandidates, 'src/index.ts', 'src/index.mjs', 'src/index.js', 'src/main.ts',
    'src/main.mjs', 'src/main.rs', 'src/lib.rs', 'src/main.py', 'main.go', 'app.py', ...structure.srcModules,
  ];
  let chosenRel = '';
  let rawText = null;
  for (const rel of candidates) {
    if (!rel) continue;
    const cleanRel = sanitizeRelPath(rel.replace(/^\.\//, ''));
    if (cleanRel.startsWith('tests/') || cleanRel.endsWith('.test.mjs')) continue;
    const content = safeReadText(path.join(absDir, cleanRel), 24 * 1024);
    if (content && content.trim().length > 20) {
      chosenRel = cleanRel;
      rawText = content;
      break;
    }
  }
  if (!rawText) {
    rawText = safeReadText(path.join(absDir, 'package.json'), 8 * 1024);
    if (!rawText) {
      return {
        filename: 'README.md', lang: 'MD', lines: ['# Repository entry', '# No source files scanned'],
        spotlights: [{ fromLine: 1, toLine: 2, title: 'Overview', desc: 'Documentation root' }],
      };
    }
    chosenRel = 'package.json';
  }

  const allLines = rawText.split(/\r?\n/);
  let inImport = false;
  let startIdx = allLines.findIndex((line) =>
    /^(?:export\s+(?:async\s+)?function\s+|(?:async\s+)?function\s+|export\s+const\s+|def\s+|fn\s+|pub\s+fn\s+|func\s+)/.test(line.trim()),
  );
  if (startIdx < 0) {
    startIdx = allLines.findIndex((line) => {
      const t = line.trim();
      if (!t || /^(?:#!|\/\/|#|\/\*|\*)/.test(t)) return false;
      if (t.startsWith('import ') || t.startsWith('import{')) {
        inImport = !t.endsWith(';');
        return false;
      }
      if (inImport) {
        if (t.endsWith(';')) inImport = false;
        return false;
      }
      return true;
    });
  }

  const picked = [];
  for (let idx = Math.max(0, startIdx); idx < allLines.length && picked.length < 10; idx += 1) {
    const line = sanitizeCodeLine(allLines[idx], 54);
    if (picked.length > 0 || line.trim()) picked.push(line || ' ');
  }
  while (picked.length > 1 && (!picked[picked.length - 1].trim() || /\{\s*$/.test(picked[picked.length - 1]))) picked.pop();
  if (picked.length === 0) picked.push(sanitizeCodeLine(allLines[0] || '// Entry module', 54));

  const total = picked.length;
  const mid = Math.max(1, Math.min(total, Math.ceil(total * 0.45)));
  return {
    filename: chosenRel, lang: path.extname(chosenRel).replace(/^\./, '').toUpperCase() || 'TXT', lines: picked,
    spotlights: [
      { fromLine: 1, toLine: Math.min(total, Math.max(2, mid - 1)), title: 'Entry Signature', desc: `${chosenRel} setup & parameters` },
      ...(total >= 4 ? [{ fromLine: Math.min(total, mid), toLine: total, title: 'Core Execution', desc: 'Deterministic logic & return path' }] : []),
    ],
  };
}

const formatDisplayName = (name) =>
  name.replace(/^@[^/]+\//, '').split(/[-_]+/).filter(Boolean).map((p) => p[0].toUpperCase() + p.slice(1)).join(' ') || name;

export function analyzeRepo(repoDir) {
  const absDir = path.resolve(repoDir || process.cwd());
  if (!fs.existsSync(absDir) || !fs.statSync(absDir).isDirectory()) {
    throw new Error(`Repository directory not found: ${absDir}`);
  }

  const meta = {
    name: path.basename(absDir), version: '', description: '', ecosystem: 'Software',
    zeroDeps: false, dependencyCount: 0, license: '', repoUrl: '',
    binCommands: [], scripts: {}, mainCandidates: [],
  };
  const cleanStr = (v) => (typeof v === 'string' && v.trim() ? sanitizeText(v) : '');

  const pkgText = safeReadText(path.join(absDir, 'package.json'));
  if (pkgText) {
    try {
      const pkg = JSON.parse(pkgText);
      meta.name = cleanStr(pkg.name) || meta.name;
      meta.version = cleanStr(pkg.version) || meta.version;
      meta.description = cleanStr(pkg.description) || meta.description;
      if (typeof pkg.license === 'string') meta.license = pkg.license;
      const repoField = typeof pkg.repository === 'string' ? pkg.repository : pkg.repository?.url;
      if (repoField) meta.repoUrl = sanitizeRepoUrl(repoField);
      meta.ecosystem = pkg.type === 'module' ? 'Node.js ESM' : 'Node.js';
      meta.dependencyCount = pkg.dependencies && typeof pkg.dependencies === 'object' ? Object.keys(pkg.dependencies).length : 0;
      meta.zeroDeps = meta.dependencyCount === 0;
      const pushStrings = (obj) => obj && typeof obj === 'object' && Object.values(obj).forEach((v) => typeof v === 'string' && meta.mainCandidates.push(v));
      if (typeof pkg.main === 'string') meta.mainCandidates.push(pkg.main);
      if (typeof pkg.bin === 'string') {
        meta.binCommands = [meta.name.replace(/^@[^/]+\//, '')];
        meta.mainCandidates.push(pkg.bin);
      } else if (pkg.bin && typeof pkg.bin === 'object') {
        meta.binCommands = Object.keys(pkg.bin);
        pushStrings(pkg.bin);
      }
      pushStrings(pkg.exports);
      if (pkg.scripts && typeof pkg.scripts === 'object') meta.scripts = pkg.scripts;
    } catch { /* ignore malformed package.json */ }
  }

  for (const [file, section, eco] of [['pyproject.toml', 'project', 'Python'], ['Cargo.toml', 'package', 'Rust']]) {
    const sec = parseTomlSection(safeReadText(path.join(absDir, file)), section);
    if (sec.name) meta.name = sanitizeText(sec.name);
    if (sec.version) meta.version = sanitizeText(sec.version);
    if (!meta.description && sec.description) meta.description = sanitizeText(sec.description);
    if (!meta.license && sec.license) meta.license = sec.license;
    if (meta.ecosystem === 'Software' && Object.keys(sec).length) meta.ecosystem = eco;
  }

  const modMatch = /^module\s+(\S+)/m.exec(safeReadText(path.join(absDir, 'go.mod')) || '');
  if (modMatch) {
    const modPath = sanitizeRepoUrl(modMatch[1]);
    if (!meta.repoUrl && modPath.includes('/')) meta.repoUrl = modPath;
    meta.name = path.basename(modPath) || meta.name;
    if (meta.ecosystem === 'Software') meta.ecosystem = 'Go';
  }

  const readmeEnText = safeReadText(path.join(absDir, 'README.md')) || safeReadText(path.join(absDir, 'readme.md'));
  const readmeZhText = safeReadText(path.join(absDir, 'README.zh-CN.md')) || safeReadText(path.join(absDir, 'README.zh.md'));
  const readmeEn = parseReadme(readmeEnText, meta.name);
  const readmeZh = parseReadme(readmeZhText, meta.name);
  const structure = scanRepoStructure(absDir);
  if (meta.ecosystem === 'Software' && structure.directories.includes('skills')) meta.ecosystem = 'Agent Skill';

  const changelog = parseChangelog(absDir);
  const gitTag = sanitizeText(runGit(absDir, ['describe', '--tags', '--abbrev=0'], 1500)).replace(/^v/i, '');
  const recentVersion = changelog.latestVersion || (/^\d+\.\d+/.test(gitTag) ? gitTag : '') || (readmeEn.hasReleaseSection && meta.version ? meta.version : '');
  const repoUrl = meta.repoUrl || sanitizeRepoUrl(runGit(absDir, ['remote', 'get-url', 'origin'], 2000)) || `github.com/your-org/${meta.name}`;
  const repoSlug = extractRepoSlug(repoUrl);
  const license = detectLicense(absDir, meta.license);
  const language = structure.languages[0] || (meta.ecosystem === 'Agent Skill' ? 'Markdown' : meta.ecosystem);
  const displayName = formatDisplayName(meta.name);

  const allCommands = [...new Set([...readmeEn.commands, ...readmeZh.commands])];
  const preferredInstall =
    allCommands.find((cmd) => /^(?:npx|npm i|npm install|pip install|cargo install|go install)\b/i.test(cmd)) ||
    (structure.directories.includes('skills') && repoSlug ? `npx skills add ${repoSlug}` : '') ||
    (meta.binCommands.length > 0 ? `npx ${meta.binCommands[0]} --help` : '') ||
    (meta.ecosystem.startsWith('Node') ? `npm install ${meta.name}` : meta.ecosystem === 'Python' ? `pip install ${meta.name}` : meta.ecosystem === 'Rust' ? `cargo install ${meta.name}` : `git clone https://${repoUrl}`);
  const preferredRun =
    allCommands.find((cmd) => meta.binCommands.some((b) => cmd.startsWith(`${b} `))) ||
    allCommands.find((cmd) => !cmd.startsWith('git clone') && cmd !== preferredInstall) ||
    (meta.binCommands.length > 0 ? `${meta.binCommands[0]} --help` : '') ||
    (meta.scripts.test ? 'npm test' : preferredInstall);

  const benchmarks = [...readmeEn.benchmarks];
  for (const bm of readmeZh.benchmarks) if (!benchmarks.some((e) => e.raw === bm.raw)) benchmarks.push(bm);
  const taglineEn = meta.description || readmeEn.tagline || `${displayName} — open-source ${language} project`;
  const taglineZh = readmeZh.tagline || meta.description || `${displayName} — 开源 ${language} 项目`;

  return {
    name: meta.name, displayName, version: meta.version, description: taglineEn, taglineEn, taglineZh,
    license, repoUrl, repoSlug, language, languages: structure.languages, ecosystem: meta.ecosystem,
    zeroDeps: meta.zeroDeps, dependencyCount: meta.dependencyCount, binCommands: meta.binCommands,
    scripts: Object.keys(meta.scripts), directories: structure.directories, dirFileCounts: structure.dirFileCounts,
    srcModules: structure.srcModules, treeItems: structure.treeItems, screenshots: structure.screenshots,
    codeSnippet: extractCodeSnippet(absDir, structure, meta.mainCandidates),
    changelog, recentVersion, benchmarks,
    hasChangelog: Boolean(changelog.hasChangelog && (changelog.entries.length > 0 || recentVersion)),
    hasBenchmarks: ((readmeEn.hasPerfKeywords || readmeZh.hasPerfKeywords) && benchmarks.length >= 2) || benchmarks.filter((b) => b.strong).length >= 2,
    comparisonTable: readmeEn.comparisonTable || readmeZh.comparisonTable,
    comparisonTableEn: readmeEn.comparisonTable, comparisonTableZh: readmeZh.comparisonTable,
    commands: allCommands, featuresEn: readmeEn.features, featuresZh: readmeZh.features,
    installCommand: truncateText(preferredInstall, 54), runCommand: truncateText(preferredRun, 54),
    hasReadme: Boolean(readmeEnText), hasZhReadme: Boolean(readmeZhText),
    cjkRatio: readmeEn.cjkRatio, fileCount: structure.fileCount,
  };
}

export function pickTemplate(analysis) {
  if (!analysis || typeof analysis !== 'object') return 'launch-reel';
  if (analysis.hasChangelog || analysis.recentVersion || analysis.changelog?.entries?.length > 0) return 'release-notes';
  if (analysis.hasBenchmarks || analysis.benchmarks?.filter((b) => b?.strong !== false).length >= 2) return 'benchmark-battle';
  const fileCount = Number(analysis.fileCount) || 0;
  const dirCount = Array.isArray(analysis.directories) ? analysis.directories.length : 0;
  const srcCount = Array.isArray(analysis.srcModules) ? analysis.srcModules.length : 0;
  const cmdCount = Array.isArray(analysis.commands) ? analysis.commands.length : 0;
  if ((fileCount > 0 && fileCount <= 6 && srcCount <= 2) || (cmdCount === 1 && fileCount > 0 && fileCount <= 12 && srcCount <= 2 && dirCount <= 2)) {
    return 'quick-tip';
  }
  if (srcCount >= 5 || (fileCount >= 14 && dirCount >= 3 && analysis.directories?.some((d) => SRC_ROOT_DIRS.has(d)))) {
    return 'deep-dive';
  }
  return 'launch-reel';
}

const pickTable = (a, isZh) => (isZh ? (a.comparisonTableZh || a.comparisonTableEn) : (a.comparisonTableEn || a.comparisonTableZh));

function buildRepoFactCards(a, isZh, preferredItems = []) {
  const accents = ['#FF3B9A', '#2CF6B3', '#FFD23F', '#60A5FA'];
  const icons = ['bolt', 'terminal', 'layers', 'shield'];
  const b = (zh, en) => bi(isZh, zh, en);
  const cards = [];

  for (const item of preferredItems) {
    if (cards.length >= 3) break;
    const split = item.split(/[:：]\s*|[—–-]\s+/);
    const hasSplit = split.length >= 2 && split[0].length <= 34;
    const idx = cards.length;
    cards.push({
      title: truncateText(hasSplit ? split[0] : item, hasSplit ? 26 : 24),
      desc: truncateText(hasSplit ? split.slice(1).join(' — ') : item, 64),
      tag: b(`特性 0${idx + 1}`, `FACT 0${idx + 1}`), icon: icons[idx % 4], accent: accents[idx % 4],
    });
  }

  const dirList = a.directories.slice(0, 3).join(' · ') || 'root';
  const fallbacks = [
    a.zeroDeps
      ? [b('0 第三方依赖', '0 External Dependencies'), b(`${a.ecosystem} 纯原生构建，无需安装依赖树`, `Pure ${a.ecosystem} implementation with zero npm packages`), '0 DEPS', 'bolt', '#2CF6B3']
      : [b(`${a.ecosystem} 技术栈`, `${a.ecosystem} Stack`), b(`${a.dependencyCount} 个依赖 · ${a.language} 主导实现`, `${a.dependencyCount} deps · written in ${a.language}`), 'STACK', 'cpu', '#2CF6B3'],
    a.binCommands.length > 0
      ? [`CLI: ${a.binCommands[0]}`, b(`直接执行 ${truncateText(a.runCommand, 38)}`, `Invoke directly via ${truncateText(a.runCommand, 40)}`), 'CLI', 'terminal', '#FFD23F']
      : [b(`${a.fileCount} 个仓库文件`, `${a.fileCount} Tracked Files`), b(`目录结构：${dirList}`, `Organized under ${dirList}`), 'TREE', 'folder', '#FFD23F'],
    [b(`${a.license} 协议`, `${a.license} License`), b(`${a.scripts.length} 条 npm 脚本 · 源码 ${a.srcModules.length || a.fileCount} 个文件`, `${a.scripts.length} scripts · ${a.srcModules.length || a.fileCount} source modules`), 'OSS', 'shield', '#60A5FA'],
    [a.languages.slice(0, 2).join(' + ') || a.language, b(`覆盖 ${dirList} 等 ${a.directories.length || 1} 个核心目录`, `Spans ${dirList} across ${a.directories.length || 1} directories`), 'CODE', 'code', '#FF3B9A'],
  ];
  for (const [title, desc, tag, icon, accent] of fallbacks) if (cards.length < 4) cards.push({ title, desc, tag, icon, accent });
  return cards.slice(0, 4);
}

function buildArchitectureFlow(a, isZh) {
  const dirs = new Set(a.directories);
  const b = (zh, en) => bi(isZh, zh, en);
  const srcDir = ['src', 'lib', 'packages', 'app', 'crates', 'internal'].find((d) => dirs.has(d)) || 'src';
  const kitDir = ['examples', 'templates', 'assets', 'docs', 'skills'].find((d) => dirs.has(d));
  const testDir = ['tests', 'test', '__tests__'].find((d) => dirs.has(d));
  const entry = dirs.has('bin') || a.binCommands.length > 0
    ? ['entry', a.binCommands[0] ? `${a.binCommands[0]} CLI` : 'bin/ Entry', dirs.has('bin') ? `bin/ (${a.dirFileCounts?.bin || 1})` : a.installCommand, 'terminal']
    : dirs.has('skills')
      ? ['entry', b('Agent 技能入口', 'Skill Entry'), 'skills/', 'bot']
      : ['entry', path.posix.basename(a.codeSnippet?.filename || a.name), a.ecosystem, 'file'];
  const colors = ['#FFD23F', '#FF3B9A', '#2CF6B3', '#60A5FA'];
  const nodes = [
    entry,
    ['core', `${srcDir}/ (${a.dirFileCounts?.[srcDir] || a.srcModules.length || a.fileCount})`, a.languages.slice(0, 2).join(' · ') || a.language, 'cpu'],
    kitDir ? ['kit', `${kitDir}/`, `${a.dirFileCounts?.[kitDir] || 1} ${b('项资源', 'files')}`, 'layers'] : ['kit', b(`${a.scripts.length} 条工程脚本`, `${a.scripts.length} Scripts`), a.zeroDeps ? '0 npm deps' : `${a.dependencyCount} deps`, 'link'],
    ['ship', testDir ? `${testDir}/ (${a.dirFileCounts?.[testDir] || 1})` : `${a.license} Release`, a.version ? `v${a.version}` : a.license, 'shield'],
  ].map(([id, label, sub, icon], i) => ({ id, label, sub, icon, color: colors[i] }));
  return {
    nodes,
    edges: (isZh ? ['调用', '编排', '校验'] : ['invoke', 'process', 'verify']).map((label, i) => ({ from: nodes[i].id, to: nodes[i + 1].id, label })),
  };
}

function buildComparisonMatrix(a, isZh) {
  const b = (zh, en) => bi(isZh, zh, en);
  const table = pickTable(a, isZh);
  if (table && table.headers.length >= 2 && table.rows.length >= 2) {
    return {
      columns: table.headers.slice(1).map((label, idx) => ({ label, winner: idx === table.winnerIndex })),
      rows: table.rows.slice(0, 5).map((r) => ({
        feature: r.feature,
        values: r.values.map((val, idx) =>
          /^(?:built-in|0 npm|yes|true|内置|支持|开箱)/i.test(val) ? { text: val, tone: 'good' }
            : /^(?:none|no|manual|无|手动)/i.test(val) ? { text: val, tone: idx === table.winnerIndex ? 'warn' : 'bad' }
              : idx === table.winnerIndex ? { text: val, tone: 'good' } : val),
      })),
      footnote: b(`数据来源：${a.name} README 对比矩阵`, `Source: ${a.name} README comparison matrix`),
    };
  }
  const firstBench = a.benchmarks[0]?.raw || `${a.fileCount} files`;
  return {
    columns: [{ label: a.displayName, winner: true }, { label: b('传统重型方案', 'Heavy Stack') }, { label: b('手工脚本', 'Manual Glue') }],
    rows: [
      { feature: b('依赖体量', 'Dependencies'), values: [{ text: a.zeroDeps ? b('0 npm 依赖', '0 npm deps') : `${a.dependencyCount} ${b('个依赖', 'deps')}`, tone: 'good' }, { text: b('多包依赖树', 'Heavy tree'), tone: 'bad' }, b('手动维护', 'Ad-hoc')] },
      { feature: b('核心入口', 'CLI / Entry'), values: [{ text: a.binCommands[0] || a.language, tone: 'good' }, b('繁琐配置文件', 'Multi-config'), { text: b('分散命令', 'Manual steps'), tone: 'warn' }] },
      { feature: b('实测指标', 'Measured Signal'), values: [{ text: firstBench, tone: 'good' }, b('需额外搭建', 'Extra runtime'), { text: b('无基准校验', 'Unverified'), tone: 'bad' }] },
      { feature: b('开源协议', 'License'), values: [{ text: a.license, tone: 'good' }, b('视组件而定', 'Mixed'), false] },
    ],
    footnote: `${a.ecosystem} · ${a.repoUrl}`,
  };
}

function buildLeaderboardData(a, isZh) {
  const b = (zh, en) => bi(isZh, zh, en);
  const table = pickTable(a, isZh);
  if (table && table.headers.length >= 3 && table.rows.length >= 3) {
    const totalRows = table.rows.length;
    const items = table.headers.slice(1).map((col, cIdx) => {
      const score = table.rows.reduce((sum, row) => {
        const v = (row.values[cIdx] || '').toLowerCase();
        return sum + (cIdx === table.winnerIndex ? 1 : v && !/^(?:none|no|manual|extra|diy|无|手动|需额外|自行|部分)/.test(v) ? 0.5 : 0);
      }, 0);
      const rounded = Math.max(1, Math.round(score * 10) / 10);
      return { label: col, value: rounded, max: totalRows, tag: `${rounded}/${totalRows}`, winner: cIdx === table.winnerIndex };
    }).sort((x, y) => y.value - x.value);
    return { unit: b(' 项能力', ' pts'), items, footnote: b(`统计自 README ${totalRows} 项能力对比`, `Scored across ${totalRows} README matrix capabilities`) };
  }

  const numericBms = a.benchmarks.filter((bm) => Number.isFinite(bm.value) && bm.value > 0);
  const primaryUnit = numericBms[0]?.unit || '';
  const sameUnit = primaryUnit ? numericBms.filter((bm) => bm.unit.toLowerCase() === primaryUnit.toLowerCase()) : [];
  if (sameUnit.length >= 2) {
    const sorted = [...sameUnit].sort((x, y) => y.value - x.value).slice(0, 5);
    const maxVal = Math.max(...sorted.map((s) => s.value), 1);
    return {
      unit: ` ${primaryUnit}`,
      items: sorted.map((bm, i) => ({ label: truncateText(bm.label, 24), value: bm.value, max: maxVal, tag: bm.raw, winner: i === 0 })),
      footnote: b('直接提取自仓库 README 实测数字', 'Extracted directly from repository README numbers'),
    };
  }

  const dirPairs = Object.entries(a.dirFileCounts || {}).filter(([, c]) => c > 0).sort((x, y) => y[1] - x[1]).slice(0, 5);
  if (dirPairs.length >= 2) {
    const maxFiles = Math.max(...dirPairs.map(([, c]) => c), 1);
    return {
      unit: b(' 文件', ' files'),
      items: dirPairs.map(([d, count], i) => ({ label: `${d}/`, value: count, max: maxFiles, tag: i === 0 ? b('核心最多', 'TOP DIR') : `${count}`, winner: i === 0 })),
      footnote: b(`仓库共扫描 ${a.fileCount} 个源文件`, `Measured across ${a.fileCount} scanned files`),
    };
  }

  const maxFallback = Math.max(1, a.fileCount);
  return {
    unit: b(' 项', ' items'),
    items: [
      { label: a.displayName, value: maxFallback, max: maxFallback, tag: a.license, winner: true },
      { label: b('脚本命令', 'Scripts & CLI'), value: Math.max(1, a.scripts.length + a.binCommands.length), max: maxFallback, tag: `${a.commands.length} cmds` },
    ],
    footnote: `${a.ecosystem} · ${a.repoUrl}`,
  };
}

const mkScene = (type, id, dur, tr, sfx, vo, cap, props) =>
  ({ id, type, duration: dur, transition: tr, sfx, voiceover: vo, caption: cap, props });

function createSceneCtx(a, isZh, isPortrait) {
  const b = (zh, en) => bi(isZh, zh, en);
  const latest = a.changelog?.entries?.[0];
  const prev = a.changelog?.entries?.[1];
  return {
    a, isZh, isPortrait, b, cap: (t) => capCaption(t, isZh),
    sc: (type, id, dur, tr, sfx, vo, capText, props) => mkScene(
      type, id, dur, tr, sfx, Array.isArray(vo) ? b(vo[0], vo[1]) : vo,
      capCaption(Array.isArray(capText) ? b(capText[0], capText[1]) : capText, isZh), props,
    ),
    tagline: truncateText(b(a.taglineZh, a.taglineEn), 70),
    dirSummary: a.directories.slice(0, 4).join(' · ') || 'src',
    maxCodeLen: isPortrait ? 40 : 54,
    modCount: a.srcModules.length || a.fileCount,
    snippet: a.codeSnippet,
    primaryShot: a.screenshots[0] || '',
    secondaryShot: a.screenshots[1] || a.screenshots[0] || '',
    mainFile: a.codeSnippet?.filename || a.srcModules[0] || a.name,
    ver: latest?.version || a.recentVersion || a.version || '1.0.0',
    prevVer: prev?.version ? `v${prev.version}` : b('旧版本', 'Previous'),
    prevEntry: prev,
    releaseItems: latest?.items?.length ? latest.items : b(a.featuresZh, a.featuresEn),
    rawFeatures: b(a.featuresZh.length ? a.featuresZh : a.featuresEn, a.featuresEn.length ? a.featuresEn : a.featuresZh),
    depsBadge: a.zeroDeps ? b('0 依赖', '0 Deps') : `${a.dependencyCount} Deps`,
  };
}

const scHook = (c, dur, sfx, vo, capText, badge, headline, subheadline, stickers) =>
  c.sc('hook-burst', 'hook', dur, 'none', sfx, vo, capText, { badge, headline, subheadline, stickers });
const scChapter = (c, id, kicker, title, subtitle, ruleText, vo, capText) =>
  c.sc('chapter-cover', id, 2.0, 'blur-morph', ['whoosh'], vo, capText, { chapter: '02', kicker, title, subtitle, ruleText });
const scCards = (c, id, dur, sfx, vo, capText, badge, title, subtitle, cards) =>
  c.sc('bento-cards', id, dur, 'pop-zoom', sfx, vo, capText, { badge, title, subtitle, cards });
const scQuote = (c, id, tr, sfx, vo, capText, badge, phrases, author, icons) =>
  c.sc('kinetic-quote', id, 3.75, tr, sfx, vo, capText, { badge, phrases, author, icons });

const scTerminal = (c, id, dur, tr, badge, title, ver = '') => {
  const { a, b, dirSummary } = c;
  const v = ver ? ` v${ver}` : '';
  return c.sc('terminal-pop', id, dur, tr, ['click', { time: 2.0, type: 'sparkle', gain: 0.78 }, 'ding'],
    [`终端执行 ${a.installCommand}，即可运行 ${a.displayName}${v}。`, `Run ${a.installCommand} in your terminal to launch ${a.displayName}${v}.`],
    [`执行：${a.installCommand}`, `Run: ${a.installCommand}`], {
      badge, title, windowTitle: `${a.name} — ${a.ecosystem}`, prompt: '$', command: a.installCommand, confetti: true,
      lines: [
        { text: `✓ ${a.displayName}${v} (${a.license})`, type: 'success' },
        { text: truncateText(`⚡ ${a.ecosystem} · ${a.fileCount} ${b('文件', 'files')} (${dirSummary})`, 48), type: 'warn' },
        { text: truncateText(`▶ ${a.runCommand}`, 48), type: 'accent' },
      ],
      success: b(a.zeroDeps ? '0 依赖启动完成' : `${a.displayName} 已就绪`, a.zeroDeps ? '0-Dep Run Complete' : `${a.displayName} Ready`),
    });
};

const scSpotlight = (c, id, dur, tr, sfx, vo, capText, badge, subtitle, lineLimit, spots) => {
  const lines = (c.snippet.lines || []).slice(0, lineLimit).map((l) => sanitizeCodeLine(l, c.maxCodeLen));
  return c.sc('code-spotlight', id, dur, tr, sfx, vo, capText, {
    badge, title: c.snippet.filename, subtitle, filename: c.snippet.filename, lang: c.snippet.lang, lines, spotlights: spots(lines),
  });
};

const scCta = (c, tr, dur = 4.5) => c.sc(
  'cta-finale', 'finale', dur, tr, ['sparkle', 'ding'],
  [`${c.a.displayName} 基于 ${c.a.license} 开源，执行 ${c.a.installCommand} 即可体验。`, `${c.a.displayName} is ${c.a.license} open source. Try ${c.a.installCommand} today.`],
  c.a.repoUrl, {
    badge: c.b(`${c.a.license} 开源仓库`, `${c.a.license} OPEN SOURCE`), title: c.a.displayName, subtitle: truncateText(c.tagline, 62),
    command: c.a.installCommand, repo: c.a.repoUrl, cta: c.b(`访问 ${c.a.repoSlug || c.a.name}`, `Explore ${c.a.repoSlug || c.a.name}`),
    badges: [c.a.license, c.a.zeroDeps ? c.b('0 依赖', '0 Deps') : c.a.language, c.a.version ? `v${c.a.version}` : c.a.ecosystem],
  },
);

const TEMPLATE_RECIPES = {
  'launch-reel'(c) {
    const { a, isZh, b, tagline, dirSummary, primaryShot, secondaryShot, mainFile } = c;
    const cards = buildRepoFactCards(a, isZh, c.rawFeatures);
    const badgeMeta = [a.zeroDeps ? b('0 依赖', '0 DEPS') : a.ecosystem.toUpperCase(), a.version ? `v${a.version}` : a.license.toUpperCase()].join(' · ');
    return [
      scHook(c, 4.0, ['drop', 'pop'], [`${a.displayName}，基于 ${a.ecosystem} 构建，共 ${a.fileCount} 个文件。${tagline}`, `Meet ${a.displayName} — ${a.ecosystem} with ${a.fileCount} files. ${tagline}`], `${a.displayName}: ${tagline}`, badgeMeta, a.displayName.toUpperCase(), tagline, ['⚡', '🚀', '✨']),
      c.sc('chat-clash', 'pain-clash', 4.75, 'iris-circle', ['boing', 'pop'],
        [`还在手动拼装 ${a.language} 脚本？${a.displayName} 用 ${a.runCommand} 一步直达。`, `Tired of wiring ${a.language} scripts by hand? ${a.displayName} runs with ${a.runCommand}.`],
        [`痛点终结：${a.runCommand}`, `Skip manual glue: ${a.runCommand}`],
        {
          badge: b('真实痛点', 'THE PROBLEM'), title: b(`为什么选择 ${a.displayName}`, `WHY ${a.displayName.toUpperCase()}`), chatTitle: `#${a.name}`,
          messages: [
            { side: 'right', sender: 'Dev', text: b(`跑通 ${a.language} 流程要装多少依赖、写多少胶水代码？`, `How many packages and glue scripts does this ${a.language} setup need?`), mood: 'confused' },
            { side: 'left', sender: a.displayName, text: b(`${a.zeroDeps ? '0 外部依赖' : `${a.dependencyCount} 个依赖`}，执行 ${a.installCommand}`, `${a.zeroDeps ? '0 npm deps' : `${a.dependencyCount} deps`} — run ${a.installCommand}`), mood: 'happy' },
            { side: 'right', sender: 'Dev', text: b(`${mainFile} 直接集成，马上验证！`, `Wired straight into ${mainFile}.`) },
          ],
          reactions: ['⚡', '✓', '0️⃣', '🚀'], tags: [c.depsBadge, `${a.fileCount} ${b('文件', 'Files')}`, a.license],
          counter: { label: b('源码模块', 'MODULES'), value: c.modCount, suffix: '' },
        }),
      c.sc('device-mockup', 'product-stage', 5.0, 'curtain-split', ['whoosh', { time: 1.4, type: 'pop', gain: 0.75 }],
        primaryShot ? [`直击 ${primaryShot} 实拍界面：${cards[0]?.title || a.displayName} 与实时交互一目了然。`, `Live preview from ${primaryShot}: ${cards[0]?.title || a.displayName} in action.`] : [`通过 ${a.runCommand} 即可调度 ${dirSummary} 等 ${a.fileCount} 个文件。`, `Drive ${a.fileCount} files across ${dirSummary} directly via ${a.runCommand}.`],
        primaryShot ? [`实拍界面：${primaryShot}`, `Preview: ${primaryShot}`] : `${a.displayName} · ${dirSummary}`,
        {
          badge: primaryShot ? b('界面预览', 'LIVE PREVIEW') : b('工作台视图', 'WORKSPACE'), title: a.displayName,
          subtitle: primaryShot || `${a.ecosystem} · ${dirSummary}`, device: 'browser', url: `https://${a.repoUrl}`,
          ...(primaryShot ? { image: primaryShot, scrollPreview: true } : { headline: a.displayName, lines: [`$ ${a.installCommand}`, `> ${a.runCommand}`, ...cards.slice(0, 2).map((x) => `• ${x.title}: ${x.desc}`)] }),
          cursor: true,
          cameraKeyframes: [
            { time: 1.4, x: 0.28, y: 0.34, zoom: 1.75, click: true, label: cards[0]?.title || a.ecosystem },
            { time: 3.1, x: 0.72, y: 0.68, zoom: 1.9, click: true, label: a.binCommands[0] || mainFile },
          ],
          callouts: [{ label: cards[0]?.title || a.ecosystem, x: 0.24, y: 0.28 }, { label: a.binCommands[0] || mainFile, x: 0.74, y: 0.72 }],
        }),
      scChapter(c, 'breather-capabilities', a.ecosystem.toUpperCase(), b('核心能力一览', 'KEY CAPABILITIES'), dirSummary, `${a.fileCount} ${b('个文件', 'FILES')} · ${a.license}`, ['核心特性来自仓库真实能力与工程约束。', 'Core capabilities backed by the repository codebase.'], ['02 核心能力', '02 Capabilities']),
      scCards(c, 'highlights', 5.0, ['pop', { time: 2.0, type: 'sparkle', gain: 0.72 }], [`四大真实能力：${cards.map((x) => x.title).join('、')}。`, `Four core highlights: ${cards.map((x) => x.title).join(', ')}.`], cards.slice(0, 3).map((x) => x.title).join(' · '), b('核心亮点', 'HIGHLIGHTS'), b(`${a.displayName} 能力矩阵`, `INSIDE ${a.displayName.toUpperCase()}`), `${a.ecosystem} · ${a.license}`, cards),
      secondaryShot
        ? c.sc('media-stage', 'visual-showcase', 4.75, 'wipe-slide', ['click', 'sparkle'],
            [`真实资产 ${secondaryShot} 展示完整运行效果，搭配 ${a.installCommand} 即刻复用。`, `Captured in ${secondaryShot}, ready to reproduce with ${a.installCommand}.`], secondaryShot,
            {
              badge: b('仓库截图', 'REPO ASSET'), title: b('真实运行效果', 'CAPTURED IN REPO'), subtitle: secondaryShot, image: secondaryShot, crop: 'full',
              callouts: [{ text: truncateText(a.runCommand, 24), x: 0.25, y: 0.22 }, { text: a.zeroDeps ? '0 npm deps' : a.ecosystem, x: 0.76, y: 0.78 }],
              pills: [a.language, `${a.fileCount} ${b('文件', 'files')}`, a.license],
            })
        : scTerminal(c, 'quickstart', 4.75, 'wipe-slide', b('快速运行', 'QUICK START'), `${a.name} CLI`, a.version),
      scCta(c, 'flash-drop'),
    ];
  },

  'deep-dive'(c) {
    const { a, isZh, isPortrait, b, tagline, dirSummary, modCount, snippet } = c;
    const flow = buildArchitectureFlow(a, isZh);
    const items = isZh
      ? a.treeItems.map((it) => ({ ...it, desc: it.desc.replace(/\b(\d+)\s+files?\b/, '$1 个文件').replace('Documentation & examples', '说明文档与示例').replace('Project manifest', '项目清单配置') }))
      : a.treeItems;
    const steps = [
      ['01', b('获取项目', 'Install'), a.installCommand, 'terminal', '#FFD23F'],
      ['02', b(`入口 ${path.posix.basename(snippet.filename)}`, path.posix.basename(snippet.filename)), b(`基于 ${a.ecosystem} 解析参数`, `Entrypoint in ${a.ecosystem}`), 'code', '#2CF6B3'],
      ['03', b(`核心 ${flow.nodes[1].label}`, flow.nodes[1].label), b(`调度 ${a.directories.slice(0, 3).join(' / ')}`, `Orchestrates ${a.directories.slice(0, 3).join(', ')}`), 'cpu', '#60A5FA'],
      ['04', b('运行与验证', 'Verify & Run'), a.runCommand, 'shield', '#FF3B9A'],
    ].map(([step, title, desc, icon, accent]) => ({ step, title, desc, icon, accent }));

    return [
      scHook(c, 4.0, ['drop', 'pop'], [`深度拆解 ${a.displayName}：${modCount} 个 ${a.language} 模块协同工作。`, `Deep dive into ${a.displayName}: ${modCount} ${a.language} modules wired cleanly.`], `${a.displayName} · ${modCount} ${b('模块架构', 'modules')}`, b('架构深潜', 'ARCHITECTURE DEEP DIVE'), a.displayName.toUpperCase(), b(`${modCount} 个源码模块 · ${dirSummary}`, `${modCount} modules across ${dirSummary}`), ['🧩', '📐', '⚡']),
      c.sc('file-tree-tour', 'repo-tree', 5.5, 'wipe-slide', ['click', { time: 1.8, type: 'click', gain: 0.65 }],
        [`目录树横跨 ${dirSummary}，核心逻辑集中在 ${snippet.filename}。`, `Explore the ${a.name} tree across ${dirSummary}, anchored by ${snippet.filename}.`],
        [`目录导览：${dirSummary}`, `Tree: ${dirSummary}`],
        {
          badge: b('目录拓扑', 'REPOSITORY TREE'), title: b(`${a.name}/ 结构导览`, `${a.name}/ STRUCTURE`),
          subtitle: b(`共 ${a.fileCount} 个文件 · ${a.languages.join(' / ')}`, `${a.fileCount} files · ${a.languages.join(' / ')}`),
          rootName: a.name, items, activeIndex: Math.min(1, Math.max(0, a.treeItems.length - 1)),
          codePreview: { filename: snippet.filename, lines: snippet.lines.slice(0, 6).map((l) => sanitizeCodeLine(l, isPortrait ? 38 : 50)) },
        }),
      c.sc('vector-flow', 'architecture', 5.25, 'curtain-split', ['whoosh', 'ding'],
        [`数据流从 ${flow.nodes[0].label} 进入 ${flow.nodes[1].label}，经 ${flow.nodes[2].label} 到 ${flow.nodes[3].label}。`, `Data flows from ${flow.nodes[0].label} through ${flow.nodes[1].label} to ${flow.nodes[3].label}.`],
        flow.nodes.map((n) => n.label).join(' → '),
        { badge: b('执行管线', 'EXECUTION PIPELINE'), title: b(`${a.displayName} 模块链路`, `${a.displayName.toUpperCase()} DATA FLOW`), subtitle: dirSummary, ...flow }),
      scChapter(c, 'breather-source', snippet.lang, b('核心源码解析', 'CORE IMPLEMENTATION'), snippet.filename, `${modCount} ${b('个模块', 'MODULES')}`, [`接下来直接阅读 ${snippet.filename} 核心实现。`, `Next, inspect the core implementation inside ${snippet.filename}.`], `02 ${snippet.filename}`),
      scSpotlight(c, 'spotlight', 5.75, 'glitch', ['whoosh', { time: 2.2, type: 'click', gain: 0.7 }],
        [`来看真实入口文件 ${snippet.filename}：这段 ${snippet.lang} 代码直接驱动 ${a.displayName} 核心流程。`, `Inside ${snippet.filename}: real ${snippet.lang} source driving ${a.displayName}.`],
        [`源码焦点：${snippet.filename}`, `Inside ${snippet.filename}`], b('源码聚焦', 'CODE SPOTLIGHT'),
        b(`${a.ecosystem} · 共 ${modCount} 个源码文件`, `${a.ecosystem} · ${modCount} source files`), isPortrait ? 8 : 10,
        (lines) => (snippet.spotlights || []).map((sp, i) => ({
          fromLine: Math.max(1, Math.min(sp.fromLine, lines.length)), toLine: Math.max(1, Math.min(sp.toLine, lines.length)),
          title: isZh ? (i === 0 ? '入口签名' : '核心执行逻辑') : sp.title,
          desc: truncateText(isZh ? (i === 0 ? `${snippet.filename} 入口参数` : `${a.ecosystem} 确定性逻辑`) : sp.desc, 48),
        }))),
      scQuote(c, 'engineering-principle', 'iris-circle', ['pop', 'sparkle'],
        [`${a.zeroDeps ? '零第三方依赖' : a.ecosystem}，用 ${modCount} 个清晰模块把复杂度关进盒子里。`, `${a.zeroDeps ? 'Zero external dependencies' : a.ecosystem}: ${modCount} focused modules keeping complexity small.`],
        `${a.zeroDeps ? b('0 外部依赖', '0 External Deps') : a.ecosystem} · ${modCount} ${b('模块', 'Modules')}`, b('工程原则', 'DESIGN PRINCIPLE'),
        [a.zeroDeps ? b('0 npm 第三方依赖', '0 npm Dependencies.') : b(`${a.dependencyCount} 个精简依赖`, `${a.dependencyCount} Lean Dependencies.`), b(`${modCount} 个职责单一模块`, `${modCount} Focused Modules.`), b(`${a.license} 开源可审计`, `Auditable ${a.license} Source.`)],
        `${a.name} (${a.language})`, ['cpu', 'code', 'shield', 'bolt']),
      c.sc('timeline-steps', 'lifecycle', 5.0, 'pop-zoom', ['pop', { time: 2.0, type: 'ding', gain: 0.78 }],
        [`从 ${a.installCommand} 到 ${a.runCommand}，四步跑通完整工程链路。`, `From ${a.installCommand} to ${a.runCommand}, trace the full 4-stage lifecycle.`],
        ['四步工程链路', '4-Stage Execution Lifecycle'],
        { badge: b('运行链路', 'LIFECYCLE'), title: b('从安装到验证', 'FROM ENTRY TO OUTPUT'), subtitle: truncateText(tagline, 56), steps }),
      scCta(c, 'flash-drop'),
    ];
  },

  'release-notes'(c) {
    const { a, isZh, isPortrait, b, tagline, ver, prevVer, prevEntry, releaseItems } = c;
    const cards = buildRepoFactCards(a, isZh, releaseItems);
    const diffFile = a.changelog?.fileName || a.codeSnippet?.filename || 'package.json';
    const maxLen = isPortrait ? 38 : 52;
    return [
      scHook(c, 4.0, ['drop', 'sparkle'], [`${a.displayName} v${ver} 正式发布！${releaseItems[0] || tagline}`, `${a.displayName} v${ver} is out! ${releaseItems[0] || tagline}`], `${a.displayName} v${ver}`, `RELEASE v${ver}`, `${a.displayName.toUpperCase()} v${ver}`, truncateText(releaseItems[0] || tagline, 68), ['🚀', `v${ver}`, '✨']),
      c.sc('before-after', 'upgrade-contrast', 5.0, 'curtain-split', ['whoosh', { time: 2.2, type: 'sparkle', gain: 0.78 }],
        [`从 ${prevVer} 升级到 v${ver}：${releaseItems.slice(0, 2).join('，')}。`, `Upgrading from ${prevVer} to v${ver}: ${releaseItems.slice(0, 2).join(', ')}.`],
        `${prevVer} → v${ver}`,
        {
          badge: b('版本跃迁', 'VERSION DELTA'), title: `${prevVer} → v${ver}`,
          before: { label: prevVer, items: [prevEntry?.items?.[0] || b(`${a.name} 早期版本`, `Earlier ${a.name} release`), b(`${a.binCommands[0] || a.name} 基础能力`, `Baseline ${a.binCommands[0] || a.name} flow`), b('手动串联部分流程', 'Manual configuration steps')] },
          after: { label: `v${ver}`, items: [truncateText(releaseItems[0] || a.runCommand, 42), truncateText(releaseItems[1] || `${a.fileCount} ${b('个文件完整就绪', 'files ready')}`, 42), truncateText(a.zeroDeps ? b('保持 0 npm 依赖', 'Still 0 npm dependencies') : a.ecosystem, 42)] },
        }),
      scChapter(c, 'breather-changes', `RELEASE v${ver}`, b('本版核心变更', 'WHAT CHANGED'), a.changelog?.fileName || `${a.name} v${ver}`, a.changelog?.latestDate || a.license, [`一起看看 v${ver} 的具体变更与新增能力。`, `Here is what shipped in ${a.displayName} v${ver}.`], `02 v${ver} ${b('变更清单', 'Changelog')}`),
      c.sc('code-diff', 'release-diff', 5.5, 'glitch', ['glitch', { time: 2.2, type: 'sparkle', gain: 0.75 }],
        [`一行升级到 v${ver}，立刻使用 ${a.runCommand}。`, `Upgrade to v${ver} and invoke ${a.runCommand} immediately.`], `${diffFile} · v${ver}`,
        {
          badge: b('版本差异', 'RELEASE DIFF'), title: `${a.name} ${prevVer} → v${ver}`, subtitle: diffFile, filename: diffFile,
          lang: path.extname(diffFile).replace(/^\./, '').toUpperCase() || 'SH',
          beforeLines: [sanitizeCodeLine(`# ${prevVer} (${a.name})`, maxLen), sanitizeCodeLine(`version: "${prevEntry?.version || '0.x'}"`, maxLen), sanitizeCodeLine(prevEntry?.items?.[0] || `# legacy ${a.language} workflow`, maxLen)],
          afterLines: [sanitizeCodeLine(`# v${ver} (${a.ecosystem})`, maxLen), sanitizeCodeLine(a.installCommand, maxLen), sanitizeCodeLine(a.runCommand, maxLen)],
          summary: `v${ver} · ${a.zeroDeps ? b('0 外部依赖', '0 External Deps') : a.ecosystem}`,
        }),
      scCards(c, 'shipped-cards', 5.25, ['pop', 'boing'], [`本版重点交付：${cards.slice(0, 3).map((x) => x.title).join('、')}。`, `Shipped in v${ver}: ${cards.slice(0, 3).map((x) => x.title).join(', ')}.`], cards.slice(0, 3).map((x) => x.title).join(' · '), `v${ver} SHIPPED`, b(`v${ver} 新增亮点`, `SHIPPED IN v${ver}`), `${a.displayName} · ${a.license}`, cards),
      scTerminal(c, 'upgrade-cli', 4.75, 'flash-drop', b('立即升级', 'UPGRADE NOW'), `${a.name} v${ver}`, ver),
      scCta(c, 'iris-circle'),
    ];
  },

  'benchmark-battle'(c) {
    const { a, isZh, b, tagline } = c;
    const tableData = buildComparisonMatrix(a, isZh);
    const raceData = buildLeaderboardData(a, isZh);
    const topMetric = a.benchmarks.find((bm) => bm.strong) || null;
    const hookStat = topMetric?.raw || (a.zeroDeps ? b('0 第三方依赖', '0 NPM DEPS') : (a.benchmarks[0]?.raw || `${a.fileCount} ${b('文件', 'FILES')}`));
    const dirCounts = Object.values(a.dirFileCounts || {}).filter((v) => v > 0);
    const bars = dirCounts.length >= 3 ? dirCounts.slice(0, 7) : [12, 24, 38, 52, 68, 84, 100];
    const metrics = [
      { value: a.dependencyCount, suffix: b(' 依赖', ' deps'), label: b('外部依赖数', 'Runtime Deps'), sub: a.ecosystem },
      { value: a.fileCount, suffix: '', label: b('仓库文件数', 'Repo Files'), sub: a.directories.slice(0, 2).join(' + ') || a.language },
      topMetric
        ? { value: topMetric.value, suffix: ` ${topMetric.unit}`, label: truncateText(topMetric.label, 20), sub: 'README' }
        : { value: Math.max(1, a.srcModules.length || a.commands.length || 1), suffix: '', label: b('核心模块', 'Core Modules'), sub: a.language },
    ];
    return [
      scHook(c, 4.0, ['alarm', 'drop'], [`用数字说话：${a.displayName} 做到 ${hookStat}，全面对比同类方案。`, `Proof in numbers: ${a.displayName} delivers ${hookStat}. Let's compare.`], `${a.displayName}: ${hookStat}`, b('硬核对决', 'BENCHMARK BATTLE'), `${a.displayName.toUpperCase()} vs ALL`, `${hookStat} · ${truncateText(tagline, 54)}`, ['⚡', '🏆', '📊']),
      c.sc('comparison-table', 'matrix', 5.75, 'flash-drop', ['pop', { time: 2.0, type: 'click', gain: 0.72 }],
        [`横向对比 ${tableData.columns.map((x) => x.label).join(' 与 ')}，${a.displayName} 核心维度全面领先。`, `Side-by-side against ${tableData.columns.slice(1).map((x) => x.label).join(' and ')}, ${a.displayName} wins on core capabilities.`],
        [`${a.displayName} 能力对比表`, `${a.displayName} Comparison Matrix`],
        { badge: b('横向对比', 'COMPARISON'), title: b(`${a.displayName} 对比主流方案`, `${a.displayName.toUpperCase()} VS ALTERNATIVES`), subtitle: tableData.footnote, ...tableData }),
      scChapter(c, 'breather-numbers', b('量化数据', 'MEASURED DATA'), b('数据排位赛', 'BY THE NUMBERS'), `${a.displayName} · ${hookStat}`, a.license, ['来看可复现的真实指标排行。', 'Now let the measured leaderboard numbers speak.'], ['02 实测排行', '02 By The Numbers']),
      c.sc('leaderboard-race', 'race', 5.25, 'wipe-slide', ['whoosh', { time: 2.4, type: 'ding', gain: 0.8 }],
        [`排行榜揭晓：${raceData.items[0].label} 以 ${raceData.items[0].tag} 领跑。`, `Leaderboard race: ${raceData.items[0].label} leads at ${raceData.items[0].tag}.`],
        `${raceData.items[0].label}: ${raceData.items[0].tag}`,
        { badge: b('排位榜单', 'LEADERBOARD'), title: b('硬核指标竞速榜', 'LEADERBOARD RACE'), subtitle: raceData.footnote, ...raceData }),
      c.sc('counter-surge', 'counters', 5.0, 'pop-zoom', ['pop', { time: 1.6, type: 'sparkle', gain: 0.78 }],
        [`${a.dependencyCount} 个外部依赖、${a.fileCount} 个文件，直接用数据验证实力。`, `${a.dependencyCount} external dependencies across ${a.fileCount} files — real numbers from the repo.`],
        `${a.dependencyCount} deps · ${a.fileCount} files`,
        { badge: b('关键指标', 'KEY METRICS'), title: b(`${a.displayName} 实测盘点`, `${a.displayName.toUpperCase()} METRICS`), subtitle: a.repoUrl, metrics, bars, tags: [c.depsBadge, a.language, a.license] }),
      scQuote(c, 'verdict', 'glitch', ['sparkle', 'ding'], [`少一点冗余依赖，多一份确定性交付：${a.installCommand}。`, `Fewer dependencies, verifiable output: run ${a.installCommand}.`], a.installCommand, b('结论', 'THE VERDICT'), [hookStat, b(`${a.fileCount} 个文件精炼直出`, `${a.fileCount} Lean Repo Files.`), a.runCommand], `${a.displayName} · ${a.license}`, ['bolt', 'flame', 'check', 'rocket']),
      scCta(c, 'curtain-split'),
    ];
  },

  'quick-tip'(c) {
    const { a, b, snippet } = c;
    const primaryCmd = a.runCommand || a.installCommand;
    return [
      scHook(c, 3.5, ['drop', 'pop'], [`15 秒掌握 ${a.displayName}：一条命令 ${primaryCmd}。`, `Master ${a.displayName} in one command: ${primaryCmd}.`], `${a.displayName}: ${primaryCmd}`, b(`实用技巧 · ${a.language}`, `QUICK TIP · ${a.language.toUpperCase()}`), truncateText(primaryCmd, 34), c.tagline, ['⚡', '⌨️', '✓']),
      scTerminal(c, 'run-tip', 5.25, 'glitch', b('终端实操', 'LIVE TERMINAL'), `${a.binCommands[0] || a.name}`, a.version),
      scSpotlight(c, 'tip-code', 5.5, 'iris-circle', ['whoosh', 'click'], [`核心实现就在 ${snippet.filename}，${a.zeroDeps ? '零依赖' : a.ecosystem} 直接执行。`, `Powered by ${snippet.filename} in ${a.zeroDeps ? 'zero-dep' : a.ecosystem} ${snippet.lang}.`], snippet.filename, b('核心代码', 'UNDER THE HOOD'), `${a.ecosystem} · ${a.license}`, 7, (lines) => {
        const mid = Math.ceil(lines.length / 2);
        return [
          { fromLine: 1, toLine: Math.min(lines.length, Math.max(2, mid)), title: b('关键入口', 'Entry Point'), desc: truncateText(primaryCmd, 44) },
          ...(lines.length >= 4 ? [{ fromLine: Math.min(lines.length, mid + 1), toLine: lines.length, title: b('直接输出', 'Fast Output'), desc: `${a.fileCount} ${b('个文件', 'files')} · ${a.license}` }] : []),
        ];
      }),
      scCta(c, 'pop-zoom', 4.25),
    ];
  },
};

function assignSceneLayouts(scenes, templateName, aspect) {
  if (aspect === '9:16') return scenes.map((scene) => ({ ...scene, layout: 'center' }));
  const plan = TEMPLATE_CONFIGS[templateName]?.layouts || TEMPLATE_CONFIGS['launch-reel'].layouts;
  const result = [];
  for (let i = 0; i < scenes.length; i += 1) {
    let layout = plan[i % plan.length] || 'center';
    if (i > 0 && layout === result[i - 1].layout) {
      layout = VALID_SCENE_LAYOUTS.find((candidate) => candidate !== result[i - 1].layout) || 'center';
    }
    result.push({ ...scenes[i], layout });
  }
  return result;
}

export function generateStoryboardFromRepo(
  repoDir, { aspect = '9:16', theme, bgm, lang = 'en', template = 'auto', style } = {},
) {
  const analysis = analyzeRepo(repoDir);
  const resolvedAspect = Object.prototype.hasOwnProperty.call(ASPECT_PRESETS, aspect) ? aspect : '9:16';
  const resolvedTemplate = template && TEMPLATE_NAMES.includes(template) ? template : pickTemplate(analysis);
  const cfg = TEMPLATE_CONFIGS[resolvedTemplate] || TEMPLATE_CONFIGS['launch-reel'];
  const resolvedStyle = style && VALID_STYLES.includes(style) ? style : cfg.style;
  const isZh = (lang === 'zh' ? 'zh' : lang === 'auto' ? (analysis.cjkRatio >= 0.2 ? 'zh' : 'en') : 'en') === 'zh';

  const ctx = createSceneCtx(analysis, isZh, resolvedAspect === '9:16');
  const scenes = assignSceneLayouts((TEMPLATE_RECIPES[resolvedTemplate] || TEMPLATE_RECIPES['launch-reel'])(ctx), resolvedTemplate, resolvedAspect);
  const tagline = truncateText(bi(isZh, analysis.taglineZh, analysis.taglineEn), 64);

  const storyboard = {
    meta: {
      title: `${analysis.displayName} — ${truncateText(tagline, 46)}`, aspect: resolvedAspect, fps: 30,
      theme: theme && VALID_THEMES.includes(theme) ? theme : cfg.theme, style: resolvedStyle,
      ...(cfg.bgPattern && resolvedStyle === cfg.style ? { bgPattern: cfg.bgPattern } : {}),
      bgm: bgm && VALID_BGMS.includes(bgm) ? bgm : cfg.bgm,
      voice: isZh ? 'zh-CN-YunxiNeural' : 'en-US-AndrewNeural', voiceRate: isZh ? '+16%' : '+12%',
      showCaptions: true, showWaveform: true, showProgress: true, brand: analysis.name,
    },
    scenes,
  };
  const check = validateStoryboard(storyboard);
  if (!check.valid) throw new Error(`Generated invalid storyboard for ${repoDir}: ${check.errors.join('; ')}`);
  return storyboard;
}
