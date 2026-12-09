import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import {
  ASPECT_PRESETS,
  VALID_BGMS,
  VALID_SCENE_LAYOUTS,
  VALID_STYLES,
  VALID_THEMES,
  validateStoryboard,
} from './schema.mjs';

export const TEMPLATE_NAMES = Object.freeze([
  'launch-reel',
  'deep-dive',
  'release-notes',
  'benchmark-battle',
  'quick-tip',
]);

const TEMPLATE_DEFAULTS = Object.freeze({
  'launch-reel': Object.freeze({
    style: 'keynote-aurora',
    theme: 'studio-light',
    bgm: 'pop-128',
  }),
  'deep-dive': Object.freeze({
    style: 'swiss-editorial',
    theme: 'chalk-3b1b',
    bgm: 'lofi-88',
    bgPattern: 'blueprint',
  }),
  'release-notes': Object.freeze({
    style: 'kinetic-neon',
    theme: 'candy-pop',
    bgm: 'pop-128',
  }),
  'benchmark-battle': Object.freeze({
    style: 'neo-brutal',
    theme: 'sunset-arcade',
    bgm: 'arcade-136',
  }),
  'quick-tip': Object.freeze({
    style: 'retro-crt',
    theme: 'cyber-neon',
    bgm: 'cyber-120',
  }),
});

const IGNORED_DIRS = new Set([
  '.git',
  '.github',
  '.vscode',
  '.idea',
  '.tmp',
  'node_modules',
  'dist',
  'build',
  'out',
  'output',
  'target',
  'coverage',
  '__pycache__',
  '.venv',
  'venv',
  '.next',
  '.nuxt',
]);

const SRC_ROOT_DIRS = new Set([
  'src',
  'lib',
  'bin',
  'packages',
  'app',
  'crates',
  'internal',
  'cmd',
]);

const EXT_TO_LANG = Object.freeze({
  '.mjs': 'JavaScript',
  '.cjs': 'JavaScript',
  '.js': 'JavaScript',
  '.jsx': 'JavaScript',
  '.ts': 'TypeScript',
  '.tsx': 'TypeScript',
  '.py': 'Python',
  '.rs': 'Rust',
  '.go': 'Go',
  '.sh': 'Shell',
  '.ps1': 'PowerShell',
  '.rb': 'Ruby',
  '.java': 'Java',
  '.kt': 'Kotlin',
  '.cpp': 'C++',
  '.c': 'C',
  '.cs': 'C#',
  '.swift': 'Swift',
  '.md': 'Markdown',
});

const STATIC_IMAGE_EXTS = new Set(['.png', '.jpg', '.jpeg', '.webp']);
const TOKEN_PATTERN = /\b(?:gho_|ghp_|ghu_|ghs_|github_pat_|sk-[A-Za-z0-9]{10,}|xox[baprs]-)\S*/gi;
const LOCAL_PATH_PATTERN = /(?:[A-Za-z]:\\Users\\[^\s"'`]+|\/(?:Users|home)\/[^\s"'`]+)/g;

function sanitizeText(raw) {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(TOKEN_PATTERN, '')
    .replace(LOCAL_PATH_PATTERN, '')
    .replace(/https?:\/\/[^/\s@]+@/gi, 'https://')
    .replace(/\s+/g, ' ')
    .trim();
}

function sanitizeCodeLine(raw, maxLen = 56) {
  if (typeof raw !== 'string') return '';
  const cleaned = raw
    .replace(TOKEN_PATTERN, '[REDACTED]')
    .replace(LOCAL_PATH_PATTERN, '<repo>')
    .replace(/https?:\/\/[^/\s@]+@/gi, 'https://')
    .replace(/\t/g, '  ')
    .replace(/\s+$/g, '');
  if (cleaned.length <= maxLen) return cleaned;
  return `${cleaned.slice(0, Math.max(1, maxLen - 1)).trimEnd()}…`;
}

function sanitizeRelPath(relPath) {
  return String(relPath || '')
    .replace(/\\/g, '/')
    .replace(LOCAL_PATH_PATTERN, '')
    .replace(/^\/+/, '');
}

function truncateText(text, maxLen) {
  const clean = sanitizeText(text);
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, Math.max(1, maxLen - 1)).trimEnd()}…`;
}

function stripMarkdown(line) {
  return sanitizeText(
    line
      .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
      .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
      .replace(/<[^>]+>/g, '')
      .replace(/[`*_~]/g, '')
      .replace(/^\s*[-*+•]\s+/, '')
      .replace(/^\s*\d+\.\s+/, '')
      .replace(/^#+\s*/, ''),
  );
}

function countCjkRatio(text) {
  if (!text) return 0;
  const cjk = (text.match(/[\u4e00-\u9fff]/g) || []).length;
  const latin = (text.match(/[A-Za-z]/g) || []).length;
  const total = cjk + latin;
  return total === 0 ? 0 : cjk / total;
}

function safeReadText(filePath, maxBytes = 128 * 1024) {
  try {
    if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) return null;
    const buf = fs.readFileSync(filePath);
    const sliced = buf.length > maxBytes ? buf.subarray(0, maxBytes) : buf;
    let str = sliced.toString('utf8');
    if (str.charCodeAt(0) === 0xFEFF) str = str.slice(1);
    return str;
  } catch {
    return null;
  }
}

function sanitizeRepoUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return '';
  let cleaned = rawUrl.trim();
  const sshMatch = /^(?:ssh:\/\/)?git@([^:/]+)[:/](.+)$/i.exec(cleaned);
  if (sshMatch) {
    cleaned = `${sshMatch[1]}/${sshMatch[2]}`;
  } else {
    cleaned = cleaned.replace(/^[a-z]+:\/\/(?:[^/@]+@)?/i, '');
  }
  cleaned = cleaned.replace(/\.git$/i, '').replace(/\/+$/, '');
  if (!cleaned || cleaned.includes('@') || TOKEN_PATTERN.test(cleaned)) {
    return '';
  }
  return cleaned;
}

function extractRepoSlug(cleanUrl) {
  if (!cleanUrl) return '';
  const match = /(?:github\.com|gitlab\.com|bitbucket\.org)\/([^/\s]+\/[^/\s#?]+)/i.exec(cleanUrl);
  return match ? match[1] : '';
}

function detectGitRemote(repoDir) {
  try {
    const raw = execFileSync('git', ['remote', 'get-url', 'origin'], {
      cwd: repoDir,
      encoding: 'utf8',
      timeout: 2000,
      stdio: ['ignore', 'pipe', 'ignore'],
      windowsHide: true,
    });
    return sanitizeRepoUrl(raw);
  } catch {
    return '';
  }
}

function detectGitTag(repoDir) {
  try {
    const raw = execFileSync('git', ['describe', '--tags', '--abbrev=0'], {
      cwd: repoDir,
      encoding: 'utf8',
      timeout: 1500,
      stdio: ['ignore', 'pipe', 'ignore'],
      windowsHide: true,
    });
    const clean = sanitizeText(raw).replace(/^v/i, '');
    return /^\d+\.\d+/.test(clean) ? clean : '';
  } catch {
    return '';
  }
}

function parseTomlSection(text, sectionName) {
  if (!text) return {};
  const lines = text.split(/\r?\n/);
  const result = {};
  let inSection = false;
  const headerRe = /^\s*\[([^\]]+)\]\s*$/;

  for (const rawLine of lines) {
    const line = rawLine.replace(/#.*$/, '').trim();
    if (!line) continue;
    const hMatch = headerRe.exec(line);
    if (hMatch) {
      inSection = hMatch[1].trim() === sectionName;
      continue;
    }
    if (!inSection) continue;
    const kv = /^([A-Za-z0-9_-]+)\s*=\s*"([^"]*)"/.exec(line);
    if (kv) {
      result[kv[1]] = kv[2];
    }
  }
  return result;
}

function detectLicense(repoDir, manifestLicense) {
  if (typeof manifestLicense === 'string' && manifestLicense.trim()) {
    return sanitizeText(manifestLicense);
  }
  for (const name of ['LICENSE', 'LICENSE.md', 'LICENSE.txt']) {
    const text = safeReadText(path.join(repoDir, name), 4096);
    if (!text) continue;
    if (/MIT License/i.test(text)) return 'MIT';
    if (/Apache License/i.test(text)) return 'Apache-2.0';
    if (/GNU GENERAL PUBLIC LICENSE/i.test(text)) return 'GPL';
    if (/BSD 3-Clause/i.test(text)) return 'BSD-3-Clause';
    if (/ISC License/i.test(text)) return 'ISC';
    return 'Open Source';
  }
  return 'Open Source';
}

function parseMarkdownTables(lines, repoName) {
  const tables = [];
  let i = 0;
  while (i < lines.length) {
    const row = lines[i]?.trim() || '';
    const sep = lines[i + 1]?.trim() || '';
    if (row.startsWith('|') && /^\|[\s:|-]+\|?$/.test(sep)) {
      const splitCells = (line) =>
        line
          .replace(/^\|/, '')
          .replace(/\|$/, '')
          .split('|')
          .map((cell) => stripMarkdown(cell));

      const rawHeaders = splitCells(row).filter(Boolean);
      const rawRows = [];
      let j = i + 2;
      while (j < lines.length && lines[j].trim().startsWith('|')) {
        const cells = splitCells(lines[j].trim());
        if (cells.length >= 2 && cells[0]) {
          rawRows.push(cells);
        }
        j += 1;
      }

      if (rawHeaders.length >= 2 && rawRows.length >= 2) {
        // Pick feature column + project column + up to 2 peer columns for compact display
        const repoLower = String(repoName || '').toLowerCase();
        let projIdx = rawHeaders.findIndex((h, idx) => idx > 0 && h.toLowerCase().includes(repoLower));
        if (projIdx < 0) projIdx = 1;

        const chosenCols = [0, projIdx];
        for (let c = 1; c < rawHeaders.length && chosenCols.length < 4; c += 1) {
          if (c !== projIdx) chosenCols.push(c);
        }

        const headers = chosenCols.map((c) => truncateText(rawHeaders[c] || `Col ${c}`, 20));
        const rows = rawRows.slice(0, 6).map((cells) => ({
          feature: truncateText(cells[0], 30),
          values: chosenCols.slice(1).map((c) => truncateText(cells[c] || '—', 24)),
        }));
        tables.push({
          headers,
          winnerIndex: 0, // corresponds to values[0], i.e. chosenCols[1] (projIdx)
          rows,
        });
      }
      i = j;
      continue;
    }
    i += 1;
  }
  return tables;
}

function extractBenchmarksFromLines(lines) {
  const results = [];
  const seen = new Set();
  const strongPerfRe =
    /\b(\d+(?:\.\d+)?)\s*(x(?:\s+(?:faster|speedup|quicker|smaller))?|ms|µs|us|ns|ops\/s|req\/s|rps|qps|MB\/s|GB\/s|KB\/s|tokens\/s)\b/i;
  const sizePerfRe = /\b(\d+(?:\.\d+)?)\s*(MB|GB|KB)\b/i;
  const pctPerfRe = /\b(\d+(?:\.\d+)?)\s*%\s*(?:faster|smaller|less|reduction|speedup|throughput|uptime)/i;
  const cjkPerfRe = /(\d+(?:\.\d+)?)\s*(倍|毫秒|微秒)/;

  let inCodeBlock = false;
  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (trimmed.startsWith('```')) {
      inCodeBlock = !inCodeBlock;
      continue;
    }
    if (inCodeBlock || !trimmed) continue;
    if (/^(\[!\[|!\[|<img|<a |<div|<\/|---)/.test(trimmed)) continue;

    const clean = stripMarkdown(trimmed);
    if (!clean || clean.length < 6) continue;

    let match = strongPerfRe.exec(clean);
    let strong = Boolean(match);
    if (!match) match = pctPerfRe.exec(clean);
    if (!match) match = cjkPerfRe.exec(clean);
    if (!match && /(?:^|[:：]\s*|under\s+|only\s+|just\s+|<\s*)\d+(?:\.\d+)?\s*(?:MB|GB|KB)\b/i.test(clean)) {
      match = sizePerfRe.exec(clean);
    }
    if (!match) continue;

    const numVal = Number(match[1]);
    if (!Number.isFinite(numVal) || numVal <= 0) continue;

    const rawMetric = sanitizeText(match[0]);
    const unit = (match[2] || '%').trim();
    const key = `${numVal}:${unit.toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);

    // Derive a short label from surrounding words
    const labelSrc = clean
      .replace(match[0], '')
      .replace(/^[:：|\-–—\s]+/, '')
      .trim();
    const label = truncateText(labelSrc || clean, 32);

    results.push({
      label,
      value: numVal,
      raw: rawMetric,
      unit,
      strong,
      context: truncateText(clean, 64),
    });
    if (results.length >= 8) break;
  }
  return results;
}

function parseReadme(readmeText, repoName = '') {
  if (!readmeText) {
    return {
      title: '',
      tagline: '',
      features: [],
      commands: [],
      benchmarks: [],
      comparisonTable: null,
      hasPerfKeywords: false,
      hasReleaseSection: false,
      cjkRatio: 0,
    };
  }

  const lines = readmeText.split(/\r?\n/);
  let title = '';
  let tagline = '';
  const features = [];
  const commands = [];
  let inCodeBlock = false;
  let codeLang = '';
  let hasPerfKeywords = false;
  let hasReleaseSection = false;

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();

    if (trimmed.startsWith('```')) {
      if (!inCodeBlock) {
        inCodeBlock = true;
        codeLang = trimmed.slice(3).trim().toLowerCase();
      } else {
        inCodeBlock = false;
        codeLang = '';
      }
      continue;
    }

    if (inCodeBlock) {
      if (
        (!codeLang || ['sh', 'bash', 'zsh', 'shell', 'powershell', 'ps1', 'console', 'cmd'].includes(codeLang)) &&
        commands.length < 12
      ) {
        const cmdLine = sanitizeText(trimmed.replace(/^\$\s+/, ''));
        if (
          cmdLine &&
          !cmdLine.startsWith('#') &&
          cmdLine.length <= 64 &&
          /^(?:npx|npm|pnpm|yarn|bun|pip|uv|cargo|go|codepop|git clone|node|python|claude|codex)\b/i.test(cmdLine)
        ) {
          if (!commands.includes(cmdLine)) commands.push(cmdLine);
        }
      }
      continue;
    }

    if (!trimmed) continue;
    if (/^(\[!\[|!\[|<img|<a |<div|<p |<\/|---|\*\*\*)/.test(trimmed)) continue;

    if (/^#{1,3}\s+/.test(trimmed)) {
      if (/\b(?:benchmarks?|performance|latency|throughput|speed|comparison|vs\.?)\b|性能|基准|跑分|对比/i.test(trimmed)) {
        hasPerfKeywords = true;
      }
      if (/\b(?:what'?s new|release notes?|changelog|releases)\b|更新日志|版本发布/i.test(trimmed)) {
        hasReleaseSection = true;
      }
    } else if (/\b(?:benchmark|speedup|faster than|p99|p95|ops\/s|req\/s|throughput)\b|吞吐量|基准测试|延迟对比/i.test(trimmed)) {
      hasPerfKeywords = true;
    }

    if (/^\|/.test(trimmed)) continue;

    if (!title && /^#\s+/.test(trimmed)) {
      title = stripMarkdown(trimmed);
      continue;
    }

    if (title && !tagline && !trimmed.startsWith('#') && !/^[-*+]\s+/.test(trimmed) && !trimmed.startsWith('>')) {
      const candidate = stripMarkdown(trimmed);
      if (candidate.length >= 12) {
        tagline = candidate;
      }
      continue;
    }

    if (!tagline && trimmed.startsWith('>')) {
      const candidate = stripMarkdown(trimmed.replace(/^>\s*/, ''));
      if (candidate.length >= 12) {
        tagline = candidate;
      }
      continue;
    }

    if (/^[-*+]\s+/.test(trimmed) && features.length < 16) {
      const clean = stripMarkdown(trimmed);
      if (clean.length >= 8 && !/^https?:\/\//i.test(clean)) {
        features.push(clean);
      }
    }
  }

  const descriptiveFeatures = features.filter((f) => !/^--?[a-z0-9]/i.test(f));
  const orderedFeatures = (descriptiveFeatures.length >= 3 ? descriptiveFeatures : features).slice(0, 12);

  const tables = parseMarkdownTables(lines, repoName);
  const benchmarks = extractBenchmarksFromLines(lines);

  return {
    title,
    tagline,
    features: orderedFeatures,
    commands,
    benchmarks,
    comparisonTable: tables[0] || null,
    hasPerfKeywords,
    hasReleaseSection,
    cjkRatio: countCjkRatio(readmeText.slice(0, 6000)),
  };
}

function parseChangelog(repoDir) {
  const candidates = ['CHANGELOG.md', 'changelog.md', 'CHANGELOG', 'RELEASES.md', 'HISTORY.md', 'NEWS.md'];
  for (const fileName of candidates) {
    const text = safeReadText(path.join(repoDir, fileName), 64 * 1024);
    if (!text) continue;

    const lines = text.split(/\r?\n/);
    const entries = [];
    let current = null;
    const versionHeaderRe = /^#{1,3}\s+(?:\[?v?(\d+\.\d+(?:\.\d+)?(?:-[A-Za-z0-9.-]+)?)\]?(?:\([^)]*\))?)(?:\s*[-–—(]+\s*(\d{4}-\d{2}-\d{2}|\d{4}\/\d{2}\/\d{2}))?/i;

    for (const rawLine of lines) {
      const trimmed = rawLine.trim();
      const vMatch = versionHeaderRe.exec(trimmed);
      if (vMatch) {
        if (current) entries.push(current);
        if (entries.length >= 4) {
          current = null;
          break;
        }
        current = {
          version: sanitizeText(vMatch[1]),
          date: sanitizeText(vMatch[2] || ''),
          items: [],
        };
        continue;
      }

      if (current && /^[-*+]\s+/.test(trimmed) && current.items.length < 6) {
        const cleanItem = stripMarkdown(trimmed);
        if (cleanItem.length >= 4) {
          current.items.push(truncateText(cleanItem, 64));
        }
      }
    }
    if (current && entries.length < 4) entries.push(current);

    return {
      hasChangelog: true,
      fileName,
      latestVersion: entries[0]?.version || '',
      latestDate: entries[0]?.date || '',
      entries,
    };
  }

  return {
    hasChangelog: false,
    fileName: '',
    latestVersion: '',
    latestDate: '',
    entries: [],
  };
}

function readLeadingComment(filePath) {
  const text = safeReadText(filePath, 1024);
  if (!text) return '';
  const lines = text.split(/\r?\n/).slice(0, 8);
  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed || trimmed.startsWith('#!')) continue;
    if (trimmed.startsWith('//')) {
      const comment = sanitizeText(trimmed.replace(/^\/\/+\s*/, ''));
      if (comment.length >= 6 && !/^eslint|^@ts-/i.test(comment)) {
        return truncateText(comment, 44);
      }
    }
    if (trimmed.startsWith('#') && !trimmed.startsWith('#!')) {
      const comment = sanitizeText(trimmed.replace(/^#+\s*/, ''));
      if (comment.length >= 6) {
        return truncateText(comment, 44);
      }
    }
    if (!trimmed.startsWith('/*') && !trimmed.startsWith('*')) break;
  }
  return '';
}

function scanScreenshots(repoDir) {
  const scanRoots = ['assets', 'docs', 'screenshots', 'images', 'media'];
  const staticShots = [];
  const fallbackShots = [];

  const visit = (dir, relBase, depth) => {
    if (depth > 2) return;
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name);
      const relPath = sanitizeRelPath(path.posix.join(relBase, entry.name));
      if (entry.isDirectory()) {
        if (!IGNORED_DIRS.has(entry.name) && !entry.name.startsWith('.')) {
          visit(fullPath, relPath, depth + 1);
        }
      } else if (entry.isFile()) {
        const ext = path.extname(entry.name).toLowerCase();
        if (STATIC_IMAGE_EXTS.has(ext)) {
          staticShots.push(relPath);
        } else if (ext === '.gif' || ext === '.svg') {
          fallbackShots.push(relPath);
        }
      }
    }
  };

  for (const root of scanRoots) {
    const full = path.join(repoDir, root);
    if (fs.existsSync(full) && fs.statSync(full).isDirectory()) {
      visit(full, root, 0);
    }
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
    return {
      directories: [],
      dirFileCounts: {},
      languages: [],
      fileCount: 0,
      srcModules: [],
      treeItems: [],
      screenshots: [],
    };
  }

  const walk = (dir, relBase, topDir, depth) => {
    if (depth > 2 || fileCount > 300) return;
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (fileCount > 300) break;
      const full = path.join(dir, entry.name);
      const rel = sanitizeRelPath(path.posix.join(relBase, entry.name));
      if (entry.isDirectory()) {
        if (IGNORED_DIRS.has(entry.name) || entry.name.startsWith('.')) continue;
        walk(full, rel, topDir, depth + 1);
      } else if (entry.isFile()) {
        fileCount += 1;
        dirFileCounts.set(topDir, (dirFileCounts.get(topDir) || 0) + 1);
        const ext = path.extname(entry.name).toLowerCase();
        const lang = EXT_TO_LANG[ext];
        if (lang && lang !== 'Markdown') {
          langCounts.set(lang, (langCounts.get(lang) || 0) + 1);
          allCodeFiles.push(rel);
          if (SRC_ROOT_DIRS.has(topDir)) {
            srcModules.push(rel);
          }
        }
      }
    }
  };

  for (const entry of topEntries) {
    if (entry.isDirectory()) {
      if (!IGNORED_DIRS.has(entry.name) && !entry.name.startsWith('.')) {
        directories.push(entry.name);
        dirFileCounts.set(entry.name, 0);
        walk(path.join(repoDir, entry.name), entry.name, entry.name, 1);
      }
    } else if (entry.isFile()) {
      fileCount += 1;
      const ext = path.extname(entry.name).toLowerCase();
      const lang = EXT_TO_LANG[ext];
      if (lang && lang !== 'Markdown') {
        langCounts.set(lang, (langCounts.get(lang) || 0) + 1);
        allCodeFiles.push(sanitizeRelPath(entry.name));
      }
    }
  }

  const sortedDirs = directories.sort();
  const sortedModules = (srcModules.length > 0 ? srcModules : allCodeFiles).sort();
  const languages = [...langCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([lang]) => lang);

  // Build curated file-tree-tour items grounded in real repo directories & files
  const treeItems = [];
  const primaryDirs = sortedDirs.filter((d) => ['bin', 'src', 'lib', 'packages', 'app', 'crates', 'internal', 'skills', 'tests', 'examples', 'assets', 'docs'].includes(d));
  const otherDirs = sortedDirs.filter((d) => !primaryDirs.includes(d));
  const orderedDirs = [...primaryDirs, ...otherDirs].slice(0, 5);

  for (const dirName of orderedDirs) {
    const count = dirFileCounts.get(dirName) || 0;
    const isCore = SRC_ROOT_DIRS.has(dirName);
    treeItems.push({
      path: `${dirName}/`,
      kind: 'dir',
      depth: 0,
      desc: count > 0 ? `${count} ${count === 1 ? 'file' : 'files'}` : `${dirName} directory`,
      highlight: isCore,
      tag: isCore ? 'CORE' : dirName.toUpperCase(),
    });

    const childModules = sortedModules
      .filter((m) => m.startsWith(`${dirName}/`))
      .slice(0, isCore ? 3 : 1);
    for (const modPath of childModules) {
      if (treeItems.length >= 9) break;
      const depth = Math.min(2, modPath.split('/').length - 1);
      const comment = readLeadingComment(path.join(repoDir, modPath));
      const modLang = EXT_TO_LANG[path.extname(modPath).toLowerCase()] || 'Code';
      treeItems.push({
        path: path.posix.basename(modPath),
        kind: 'file',
        depth,
        desc: comment || `${modPath} (${modLang})`,
        highlight: isCore && treeItems.filter((item) => item.highlight).length < 3,
        tag: modLang.slice(0, 6).toUpperCase(),
      });
    }
    if (treeItems.length >= 9) break;
  }

  for (const topFile of ['package.json', 'pyproject.toml', 'Cargo.toml', 'go.mod', 'README.md']) {
    if (treeItems.length >= 9) break;
    if (fs.existsSync(path.join(repoDir, topFile))) {
      treeItems.push({
        path: topFile,
        kind: 'file',
        depth: 0,
        desc: topFile === 'README.md' ? 'Documentation & examples' : 'Project manifest',
        highlight: false,
        tag: 'META',
      });
    }
  }

  return {
    directories: sortedDirs,
    dirFileCounts: Object.fromEntries(dirFileCounts),
    languages,
    fileCount,
    srcModules: sortedModules,
    treeItems: treeItems.slice(0, 9),
    screenshots: scanScreenshots(repoDir),
  };
}

function extractCodeSnippet(absDir, structure, mainCandidates) {
  const fallbackEntryCandidates = [
    ...mainCandidates,
    'src/index.ts',
    'src/index.mjs',
    'src/index.js',
    'src/main.ts',
    'src/main.mjs',
    'src/main.rs',
    'src/lib.rs',
    'src/main.py',
    'main.go',
    'app.py',
    ...structure.srcModules,
  ];

  let chosenRel = '';
  let rawText = null;
  for (const rel of fallbackEntryCandidates) {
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
    // Fallback to package.json or README command block for pure-doc repos
    const pkgText = safeReadText(path.join(absDir, 'package.json'), 8 * 1024);
    if (pkgText) {
      chosenRel = 'package.json';
      rawText = pkgText;
    } else {
      return {
        filename: 'README.md',
        lang: 'MD',
        lines: ['# Repository entry', '# No source files scanned'],
        spotlights: [{ fromLine: 1, toLine: 2, title: 'Overview', desc: 'Documentation root' }],
      };
    }
  }

  const allLines = rawText.split(/\r?\n/);
  // Prefer starting at the first exported/main function or declaration (skipping multi-line imports)
  let startIdx = allLines.findIndex((line) =>
    /^(?:export\s+(?:async\s+)?function\s+|(?:async\s+)?function\s+|export\s+const\s+|def\s+|fn\s+|pub\s+fn\s+|func\s+)/.test(line.trim()),
  );
  if (startIdx < 0) {
    let inImport = false;
    startIdx = allLines.findIndex((line) => {
      const t = line.trim();
      if (!t || t.startsWith('#!') || t.startsWith('//') || t.startsWith('#') || t.startsWith('/*') || t.startsWith('*')) {
        return false;
      }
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
  if (startIdx < 0) startIdx = 0;

  const picked = [];
  for (let idx = startIdx; idx < allLines.length && picked.length < 10; idx += 1) {
    const line = sanitizeCodeLine(allLines[idx], 54);
    if (picked.length === 0 && !line.trim()) continue;
    picked.push(line || ' ');
  }
  while (picked.length > 1 && (!picked[picked.length - 1].trim() || /\{\s*$/.test(picked[picked.length - 1]))) {
    picked.pop();
  }
  if (picked.length === 0) {
    picked.push(sanitizeCodeLine(allLines[0] || '// Entry module', 54));
  }

  const ext = path.extname(chosenRel).replace(/^\./, '').toUpperCase() || 'TXT';
  const total = picked.length;
  const mid = Math.max(1, Math.min(total, Math.ceil(total * 0.45)));
  const spotlights = [
    {
      fromLine: 1,
      toLine: Math.min(total, Math.max(2, mid - 1)),
      title: 'Entry Signature',
      desc: `${chosenRel} setup & parameters`,
    },
    ...(total >= 4
      ? [
          {
            fromLine: Math.min(total, mid),
            toLine: total,
            title: 'Core Execution',
            desc: 'Deterministic logic & return path',
          },
        ]
      : []),
  ];

  return {
    filename: chosenRel,
    lang: ext,
    lines: picked,
    spotlights,
  };
}

function formatDisplayName(name) {
  return (
    name
      .replace(/^@[^/]+\//, '')
      .split(/[-_]+/)
      .filter(Boolean)
      .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
      .join(' ') || name
  );
}

export function analyzeRepo(repoDir) {
  const absDir = path.resolve(repoDir || process.cwd());
  if (!fs.existsSync(absDir) || !fs.statSync(absDir).isDirectory()) {
    throw new Error(`Repository directory not found: ${absDir}`);
  }

  const folderName = path.basename(absDir);
  let name = folderName;
  let version = '';
  let description = '';
  let ecosystem = 'Software';
  let zeroDeps = false;
  let dependencyCount = 0;
  let manifestLicense = '';
  let manifestRepoUrl = '';
  let binCommands = [];
  let scripts = {};
  const mainCandidates = [];

  // 1. package.json
  const pkgText = safeReadText(path.join(absDir, 'package.json'));
  if (pkgText) {
    try {
      const pkg = JSON.parse(pkgText);
      if (typeof pkg.name === 'string' && pkg.name.trim()) name = sanitizeText(pkg.name);
      if (typeof pkg.version === 'string' && pkg.version.trim()) version = sanitizeText(pkg.version);
      if (typeof pkg.description === 'string' && pkg.description.trim()) description = sanitizeText(pkg.description);
      if (typeof pkg.license === 'string') manifestLicense = pkg.license;
      const repoField = typeof pkg.repository === 'string' ? pkg.repository : pkg.repository?.url;
      if (repoField) manifestRepoUrl = sanitizeRepoUrl(repoField);
      ecosystem = pkg.type === 'module' ? 'Node.js ESM' : 'Node.js';
      dependencyCount =
        pkg.dependencies && typeof pkg.dependencies === 'object'
          ? Object.keys(pkg.dependencies).length
          : 0;
      zeroDeps = dependencyCount === 0;
      if (typeof pkg.main === 'string') mainCandidates.push(pkg.main);
      if (typeof pkg.bin === 'string') {
        binCommands = [name.replace(/^@[^/]+\//, '')];
        mainCandidates.push(pkg.bin);
      } else if (pkg.bin && typeof pkg.bin === 'object') {
        binCommands = Object.keys(pkg.bin);
        for (const target of Object.values(pkg.bin)) {
          if (typeof target === 'string') mainCandidates.push(target);
        }
      }
      if (pkg.exports && typeof pkg.exports === 'object') {
        for (const val of Object.values(pkg.exports)) {
          if (typeof val === 'string') mainCandidates.push(val);
        }
      }
      if (pkg.scripts && typeof pkg.scripts === 'object') {
        scripts = pkg.scripts;
      }
    } catch {
      // ignore malformed package.json
    }
  }

  // 2. pyproject.toml
  const pyprojectText = safeReadText(path.join(absDir, 'pyproject.toml'));
  if (pyprojectText) {
    const proj = parseTomlSection(pyprojectText, 'project');
    if (proj.name) name = sanitizeText(proj.name);
    if (proj.version) version = sanitizeText(proj.version);
    if (!description && proj.description) description = sanitizeText(proj.description);
    if (ecosystem === 'Software') ecosystem = 'Python';
  }

  // 3. Cargo.toml
  const cargoText = safeReadText(path.join(absDir, 'Cargo.toml'));
  if (cargoText) {
    const pkg = parseTomlSection(cargoText, 'package');
    if (pkg.name) name = sanitizeText(pkg.name);
    if (pkg.version) version = sanitizeText(pkg.version);
    if (!description && pkg.description) description = sanitizeText(pkg.description);
    if (!manifestLicense && pkg.license) manifestLicense = pkg.license;
    if (ecosystem === 'Software') ecosystem = 'Rust';
  }

  // 4. go.mod
  const goModText = safeReadText(path.join(absDir, 'go.mod'));
  if (goModText) {
    const modMatch = /^module\s+(\S+)/m.exec(goModText);
    if (modMatch) {
      const modPath = sanitizeRepoUrl(modMatch[1]);
      if (!manifestRepoUrl && modPath.includes('/')) manifestRepoUrl = modPath;
      name = path.basename(modPath) || name;
    }
    if (ecosystem === 'Software') ecosystem = 'Go';
  }

  const readmeEnText = safeReadText(path.join(absDir, 'README.md')) || safeReadText(path.join(absDir, 'readme.md'));
  const readmeZhText =
    safeReadText(path.join(absDir, 'README.zh-CN.md')) ||
    safeReadText(path.join(absDir, 'README.zh.md'));

  const readmeEn = parseReadme(readmeEnText, name);
  const readmeZh = parseReadme(readmeZhText, name);

  const structure = scanRepoStructure(absDir);
  if (ecosystem === 'Software' && structure.directories.includes('skills')) {
    ecosystem = 'Agent Skill';
  }

  const changelog = parseChangelog(absDir);
  const gitTagVersion = detectGitTag(absDir);
  const recentVersion = changelog.latestVersion || gitTagVersion || (readmeEn.hasReleaseSection && version ? version : '');
  const hasChangelog = Boolean(changelog.hasChangelog && (changelog.entries.length > 0 || recentVersion));

  const gitRemoteUrl = detectGitRemote(absDir);
  const repoUrl = manifestRepoUrl || gitRemoteUrl || `github.com/your-org/${name}`;
  const repoSlug = extractRepoSlug(repoUrl);
  const license = detectLicense(absDir, manifestLicense);
  const language = structure.languages[0] || (ecosystem === 'Agent Skill' ? 'Markdown' : ecosystem);

  const allCommands = [...new Set([...readmeEn.commands, ...readmeZh.commands])];
  const preferredInstall =
    allCommands.find((cmd) => /^(?:npx|npm i|npm install|pip install|cargo install|go install)\b/i.test(cmd)) ||
    (structure.directories.includes('skills') && repoSlug ? `npx skills add ${repoSlug}` : '') ||
    (binCommands.length > 0 ? `npx ${binCommands[0]} --help` : '') ||
    (ecosystem.startsWith('Node') ? `npm install ${name}` : '') ||
    (ecosystem === 'Python' ? `pip install ${name}` : '') ||
    (ecosystem === 'Rust' ? `cargo install ${name}` : '') ||
    `git clone https://${repoUrl}`;

  const preferredRun =
    allCommands.find((cmd) => binCommands.some((b) => cmd.startsWith(`${b} `))) ||
    allCommands.find((cmd) => !cmd.startsWith('git clone') && cmd !== preferredInstall) ||
    (binCommands.length > 0 ? `${binCommands[0]} --help` : '') ||
    (scripts.test ? 'npm test' : preferredInstall);

  const taglineEn = description || readmeEn.tagline || `${formatDisplayName(name)} — open-source ${language} project`;
  const taglineZh = readmeZh.tagline || description || `${formatDisplayName(name)} — 开源 ${language} 项目`;

  // Merge benchmarks across EN/ZH READMEs without duplicating identical numeric metrics
  const benchmarks = [...readmeEn.benchmarks];
  for (const bm of readmeZh.benchmarks) {
    if (!benchmarks.some((existing) => existing.raw === bm.raw)) {
      benchmarks.push(bm);
    }
  }
  const strongBenchmarks = benchmarks.filter((b) => b.strong);
  const hasBenchmarks =
    ((readmeEn.hasPerfKeywords || readmeZh.hasPerfKeywords) && benchmarks.length >= 2) ||
    strongBenchmarks.length >= 2;

  const codeSnippet = extractCodeSnippet(absDir, structure, mainCandidates);

  return {
    name,
    displayName: formatDisplayName(name),
    version,
    description: taglineEn,
    taglineEn,
    taglineZh,
    license,
    repoUrl,
    repoSlug,
    language,
    languages: structure.languages,
    ecosystem,
    zeroDeps,
    dependencyCount,
    binCommands,
    scripts: Object.keys(scripts),
    directories: structure.directories,
    dirFileCounts: structure.dirFileCounts,
    srcModules: structure.srcModules,
    treeItems: structure.treeItems,
    screenshots: structure.screenshots,
    codeSnippet,
    changelog,
    hasChangelog,
    recentVersion,
    benchmarks,
    hasBenchmarks,
    comparisonTable: readmeEn.comparisonTable || readmeZh.comparisonTable,
    comparisonTableEn: readmeEn.comparisonTable,
    comparisonTableZh: readmeZh.comparisonTable,
    commands: allCommands,
    featuresEn: readmeEn.features,
    featuresZh: readmeZh.features,
    installCommand: truncateText(preferredInstall, 54),
    runCommand: truncateText(preferredRun, 54),
    hasReadme: Boolean(readmeEnText),
    hasZhReadme: Boolean(readmeZhText),
    cjkRatio: readmeEn.cjkRatio,
    fileCount: structure.fileCount,
  };
}

export function pickTemplate(analysis) {
  if (!analysis || typeof analysis !== 'object') {
    return 'launch-reel';
  }

  const hasChangelog = Boolean(
    analysis.hasChangelog ||
      analysis.recentVersion ||
      (analysis.changelog && Array.isArray(analysis.changelog.entries) && analysis.changelog.entries.length > 0),
  );
  if (hasChangelog) {
    return 'release-notes';
  }

  const hasPerfBenchmarks = Boolean(
    analysis.hasBenchmarks ||
      (Array.isArray(analysis.benchmarks) && analysis.benchmarks.filter((b) => b?.strong !== false).length >= 2),
  );
  if (hasPerfBenchmarks) {
    return 'benchmark-battle';
  }

  const fileCount = Number(analysis.fileCount) || 0;
  const dirCount = Array.isArray(analysis.directories) ? analysis.directories.length : 0;
  const srcCount = Array.isArray(analysis.srcModules) ? analysis.srcModules.length : 0;
  const cmdCount = Array.isArray(analysis.commands) ? analysis.commands.length : 0;

  if (
    (fileCount > 0 && fileCount <= 6 && srcCount <= 2) ||
    (cmdCount === 1 && fileCount > 0 && fileCount <= 12 && srcCount <= 2 && dirCount <= 2)
  ) {
    return 'quick-tip';
  }

  const hasArchDirs =
    Array.isArray(analysis.directories) &&
    analysis.directories.some((d) => SRC_ROOT_DIRS.has(d));
  if (srcCount >= 5 || (fileCount >= 14 && hasArchDirs && dirCount >= 3)) {
    return 'deep-dive';
  }

  return 'launch-reel';
}

function capCaption(text, isZh) {
  return truncateText(text, isZh ? 22 : 54);
}

function buildRepoFactCards(analysis, isZh, preferredItems = []) {
  const accents = ['#FF3B9A', '#2CF6B3', '#FFD23F', '#60A5FA'];
  const icons = ['bolt', 'terminal', 'layers', 'shield'];
  const cards = [];

  for (const item of preferredItems) {
    if (cards.length >= 3) break;
    const split = item.split(/[:：]\s*|[—–-]\s+/);
    let title;
    let desc;
    if (split.length >= 2 && split[0].length <= 34) {
      title = truncateText(split[0], 26);
      desc = truncateText(split.slice(1).join(' — '), 64);
    } else {
      title = truncateText(item, 24);
      desc = truncateText(item, 64);
    }
    const idx = cards.length;
    cards.push({
      title,
      desc,
      tag: isZh ? `特性 0${idx + 1}` : `FACT 0${idx + 1}`,
      icon: icons[idx % icons.length],
      accent: accents[idx % accents.length],
    });
  }

  const dirList = analysis.directories.slice(0, 3).join(' · ') || 'root';
  const factCards = isZh
    ? [
        analysis.zeroDeps
          ? {
              title: '0 第三方依赖',
              desc: `${analysis.ecosystem} 纯原生构建，无需安装依赖树`,
              tag: '0 DEPS',
              icon: 'bolt',
              accent: '#2CF6B3',
            }
          : {
              title: `${analysis.ecosystem} 技术栈`,
              desc: `${analysis.dependencyCount} 个依赖 · ${analysis.language} 主导实现`,
              tag: 'STACK',
              icon: 'cpu',
              accent: '#2CF6B3',
            },
        analysis.binCommands.length > 0
          ? {
              title: `CLI: ${analysis.binCommands[0]}`,
              desc: `直接执行 ${truncateText(analysis.runCommand, 38)}`,
              tag: 'CLI',
              icon: 'terminal',
              accent: '#FFD23F',
            }
          : {
              title: `${analysis.fileCount} 个仓库文件`,
              desc: `目录结构：${dirList}`,
              tag: 'TREE',
              icon: 'folder',
              accent: '#FFD23F',
            },
        {
          title: `${analysis.license} 协议`,
          desc: `${analysis.scripts.length} 条 npm 脚本 · 源码 ${analysis.srcModules.length || analysis.fileCount} 个文件`,
          tag: 'OSS',
          icon: 'shield',
          accent: '#60A5FA',
        },
        {
          title: `${analysis.languages.slice(0, 2).join(' + ') || analysis.language}`,
          desc: `覆盖 ${dirList} 等 ${analysis.directories.length || 1} 个核心目录`,
          tag: 'CODE',
          icon: 'code',
          accent: '#FF3B9A',
        },
      ]
    : [
        analysis.zeroDeps
          ? {
              title: '0 External Dependencies',
              desc: `Pure ${analysis.ecosystem} implementation with zero npm packages`,
              tag: '0 DEPS',
              icon: 'bolt',
              accent: '#2CF6B3',
            }
          : {
              title: `${analysis.ecosystem} Stack`,
              desc: `${analysis.dependencyCount} deps · written in ${analysis.language}`,
              tag: 'STACK',
              icon: 'cpu',
              accent: '#2CF6B3',
            },
        analysis.binCommands.length > 0
          ? {
              title: `CLI: ${analysis.binCommands[0]}`,
              desc: `Invoke directly via ${truncateText(analysis.runCommand, 40)}`,
              tag: 'CLI',
              icon: 'terminal',
              accent: '#FFD23F',
            }
          : {
              title: `${analysis.fileCount} Tracked Files`,
              desc: `Organized under ${dirList}`,
              tag: 'TREE',
              icon: 'folder',
              accent: '#FFD23F',
            },
        {
          title: `${analysis.license} License`,
          desc: `${analysis.scripts.length} scripts · ${analysis.srcModules.length || analysis.fileCount} source modules`,
          tag: 'OSS',
          icon: 'shield',
          accent: '#60A5FA',
        },
        {
          title: `${analysis.languages.slice(0, 2).join(' + ') || analysis.language}`,
          desc: `Spans ${dirList} across ${analysis.directories.length || 1} directories`,
          tag: 'CODE',
          icon: 'code',
          accent: '#FF3B9A',
        },
      ];

  for (const fc of factCards) {
    if (cards.length >= 4) break;
    cards.push(fc);
  }

  return cards.slice(0, 4);
}

function buildArchitectureFlow(analysis, isZh) {
  const dirs = new Set(analysis.directories);
  const colors = ['#FFD23F', '#FF3B9A', '#2CF6B3', '#60A5FA'];
  const srcDir = ['src', 'lib', 'packages', 'app', 'crates', 'internal'].find((d) => dirs.has(d)) || 'src';
  const srcCount = analysis.dirFileCounts?.[srcDir] || analysis.srcModules.length || analysis.fileCount;

  const nodes = [];
  if (dirs.has('bin') || analysis.binCommands.length > 0) {
    nodes.push({
      id: 'entry',
      label: analysis.binCommands[0] ? `${analysis.binCommands[0]} CLI` : 'bin/ Entry',
      sub: dirs.has('bin') ? `bin/ (${analysis.dirFileCounts?.bin || 1})` : analysis.installCommand,
      icon: 'terminal',
      color: colors[0],
    });
  } else if (dirs.has('skills')) {
    nodes.push({
      id: 'entry',
      label: isZh ? 'Agent 技能入口' : 'Skill Entry',
      sub: 'skills/',
      icon: 'bot',
      color: colors[0],
    });
  } else {
    nodes.push({
      id: 'entry',
      label: path.posix.basename(analysis.codeSnippet?.filename || analysis.name),
      sub: analysis.ecosystem,
      icon: 'file',
      color: colors[0],
    });
  }

  nodes.push({
    id: 'core',
    label: `${srcDir}/ (${srcCount})`,
    sub: analysis.languages.slice(0, 2).join(' · ') || analysis.language,
    icon: 'cpu',
    color: colors[1],
  });

  const kitDir = ['examples', 'templates', 'assets', 'docs', 'skills'].find((d) => dirs.has(d));
  if (kitDir) {
    nodes.push({
      id: 'kit',
      label: `${kitDir}/`,
      sub: `${analysis.dirFileCounts?.[kitDir] || 1} ${isZh ? '项资源' : 'files'}`,
      icon: 'layers',
      color: colors[2],
    });
  } else {
    nodes.push({
      id: 'kit',
      label: isZh ? `${analysis.scripts.length} 条工程脚本` : `${analysis.scripts.length} Scripts`,
      sub: analysis.zeroDeps ? '0 npm deps' : `${analysis.dependencyCount} deps`,
      icon: 'link',
      color: colors[2],
    });
  }

  const testDir = ['tests', 'test', '__tests__'].find((d) => dirs.has(d));
  nodes.push({
    id: 'ship',
    label: testDir ? `${testDir}/ (${analysis.dirFileCounts?.[testDir] || 1})` : `${analysis.license} Release`,
    sub: analysis.version ? `v${analysis.version}` : analysis.license,
    icon: 'shield',
    color: colors[3],
  });

  const edgeLabels = isZh ? ['调用', '编排', '校验'] : ['invoke', 'process', 'verify'];
  const edges = [
    { from: nodes[0].id, to: nodes[1].id, label: edgeLabels[0] },
    { from: nodes[1].id, to: nodes[2].id, label: edgeLabels[1] },
    { from: nodes[2].id, to: nodes[3].id, label: edgeLabels[2] },
  ];

  return { nodes, edges };
}

function buildComparisonMatrix(analysis, isZh) {
  const table = isZh
    ? (analysis.comparisonTableZh || analysis.comparisonTableEn)
    : (analysis.comparisonTableEn || analysis.comparisonTableZh);

  if (table && table.headers.length >= 2 && table.rows.length >= 2) {
    const peerHeaders = table.headers.slice(1);
    return {
      columns: peerHeaders.map((label, idx) => ({
        label,
        winner: idx === table.winnerIndex,
      })),
      rows: table.rows.slice(0, 5).map((r) => ({
        feature: r.feature,
        values: r.values.map((val, idx) => {
          if (/^(?:built-in|0 npm|yes|true|内置|支持|开箱)/i.test(val)) {
            return { text: val, tone: 'good' };
          }
          if (/^(?:none|no|manual|无|手动)/i.test(val)) {
            return { text: val, tone: idx === table.winnerIndex ? 'warn' : 'bad' };
          }
          return idx === table.winnerIndex ? { text: val, tone: 'good' } : val;
        }),
      })),
      footnote: isZh
        ? `数据来源：${analysis.name} README 对比矩阵`
        : `Source: ${analysis.name} README comparison matrix`,
    };
  }

  const firstBench = analysis.benchmarks[0]?.raw || `${analysis.fileCount} files`;
  return {
    columns: [
      { label: analysis.displayName, winner: true },
      { label: isZh ? '传统重型方案' : 'Heavy Stack' },
      { label: isZh ? '手工脚本' : 'Manual Glue' },
    ],
    rows: isZh
      ? [
          {
            feature: '依赖体量',
            values: [
              { text: analysis.zeroDeps ? '0 npm 依赖' : `${analysis.dependencyCount} 个依赖`, tone: 'good' },
              { text: '多包依赖树', tone: 'bad' },
              '手动维护',
            ],
          },
          {
            feature: '核心入口',
            values: [
              { text: analysis.binCommands[0] || analysis.language, tone: 'good' },
              '繁琐配置文件',
              { text: '分散命令', tone: 'warn' },
            ],
          },
          {
            feature: '实测指标',
            values: [
              { text: firstBench, tone: 'good' },
              '需额外搭建',
              { text: '无基准校验', tone: 'bad' },
            ],
          },
          {
            feature: '开源协议',
            values: [{ text: analysis.license, tone: 'good' }, '视组件而定', false],
          },
        ]
      : [
          {
            feature: 'Dependencies',
            values: [
              { text: analysis.zeroDeps ? '0 npm deps' : `${analysis.dependencyCount} deps`, tone: 'good' },
              { text: 'Heavy tree', tone: 'bad' },
              'Ad-hoc',
            ],
          },
          {
            feature: 'CLI / Entry',
            values: [
              { text: analysis.binCommands[0] || analysis.language, tone: 'good' },
              'Multi-config',
              { text: 'Manual steps', tone: 'warn' },
            ],
          },
          {
            feature: 'Measured Signal',
            values: [
              { text: firstBench, tone: 'good' },
              'Extra runtime',
              { text: 'Unverified', tone: 'bad' },
            ],
          },
          {
            feature: 'License',
            values: [{ text: analysis.license, tone: 'good' }, 'Mixed', false],
          },
        ],
    footnote: `${analysis.ecosystem} · ${analysis.repoUrl}`,
  };
}

function buildLeaderboardData(analysis, isZh) {
  // 1. If comparisonTable exists, count real winning/supported capabilities per column!
  const table = isZh
    ? (analysis.comparisonTableZh || analysis.comparisonTableEn)
    : (analysis.comparisonTableEn || analysis.comparisonTableZh);

  if (table && table.headers.length >= 3 && table.rows.length >= 3) {
    const colNames = table.headers.slice(1);
    const totalRows = table.rows.length;
    const scored = colNames.map((col, cIdx) => {
      let score = 0;
      for (const row of table.rows) {
        const v = (row.values[cIdx] || '').toLowerCase();
        if (cIdx === table.winnerIndex) {
          score += 1;
        } else if (v && !/^(?:none|no|manual|extra|diy|无|手动|需额外|自行|部分)/.test(v)) {
          score += 0.5;
        }
      }
      const rounded = Math.max(1, Math.round(score * 10) / 10);
      return {
        label: col,
        value: rounded,
        max: totalRows,
        tag: `${rounded}/${totalRows}`,
        winner: cIdx === table.winnerIndex,
      };
    });
    scored.sort((a, b) => b.value - a.value);
    return {
      unit: isZh ? ' 项能力' : ' pts',
      items: scored,
      footnote: isZh
        ? `统计自 README ${totalRows} 项能力对比`
        : `Scored across ${totalRows} README matrix capabilities`,
    };
  }

  // 2. If benchmarks share a numeric scale, plot real extracted benchmark values
  const numericBms = analysis.benchmarks.filter((b) => Number.isFinite(b.value) && b.value > 0);
  if (numericBms.length >= 2) {
    const primaryUnit = numericBms[0].unit;
    const sameUnit = numericBms.filter((b) => b.unit.toLowerCase() === primaryUnit.toLowerCase());
    if (sameUnit.length >= 2) {
      const sorted = [...sameUnit].sort((a, b) => b.value - a.value).slice(0, 5);
      const maxVal = Math.max(...sorted.map((s) => s.value), 1);
      return {
        unit: ` ${primaryUnit}`,
        items: sorted.map((b, idx) => ({
          label: truncateText(b.label, 24),
          value: b.value,
          max: maxVal,
          tag: b.raw,
          winner: idx === 0,
        })),
        footnote: isZh ? '直接提取自仓库 README 实测数字' : 'Extracted directly from repository README numbers',
      };
    }
  }

  // 3. Fallback: real measured directory file counts across the repo
  const dirPairs = Object.entries(analysis.dirFileCounts || {})
    .filter(([, count]) => count > 0)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5);

  if (dirPairs.length >= 2) {
    const maxFiles = Math.max(...dirPairs.map(([, c]) => c), 1);
    return {
      unit: isZh ? ' 文件' : ' files',
      items: dirPairs.map(([dirName, count], idx) => ({
        label: `${dirName}/`,
        value: count,
        max: maxFiles,
        tag: idx === 0 ? (isZh ? '核心最多' : 'TOP DIR') : `${count}`,
        winner: idx === 0,
      })),
      footnote: isZh
        ? `仓库共扫描 ${analysis.fileCount} 个源文件`
        : `Measured across ${analysis.fileCount} scanned files`,
    };
  }

  return {
    unit: isZh ? ' 项' : ' items',
    items: [
      { label: analysis.displayName, value: Math.max(1, analysis.fileCount), max: Math.max(1, analysis.fileCount), tag: analysis.license, winner: true },
      { label: isZh ? '脚本命令' : 'Scripts & CLI', value: Math.max(1, analysis.scripts.length + analysis.binCommands.length), max: Math.max(1, analysis.fileCount), tag: `${analysis.commands.length} cmds` },
    ],
    footnote: `${analysis.ecosystem} · ${analysis.repoUrl}`,
  };
}

function buildTerminalScene(analysis, isZh, { id, duration, transition, badge, title, versionLabel }) {
  const maxLine = 48;
  const dirSummary = analysis.directories.slice(0, 3).join(', ') || '.';
  const verSuffix = versionLabel ? ` v${versionLabel}` : '';
  return {
    id,
    type: 'terminal-pop',
    duration,
    transition,
    sfx: ['click', { time: 2.0, type: 'sparkle', gain: 0.78 }, 'ding'],
    voiceover: isZh
      ? `终端执行 ${analysis.installCommand}，即可运行 ${analysis.displayName}${verSuffix}。`
      : `Run ${analysis.installCommand} in your terminal to launch ${analysis.displayName}${verSuffix}.`,
    caption: capCaption(
      isZh ? `执行：${analysis.installCommand}` : `Run: ${analysis.installCommand}`,
      isZh,
    ),
    props: {
      badge,
      title,
      windowTitle: `${analysis.name} — ${analysis.ecosystem}`,
      prompt: '$',
      command: analysis.installCommand,
      lines: isZh
        ? [
            { text: `✓ ${analysis.displayName}${verSuffix} (${analysis.license})`, type: 'success' },
            { text: truncateText(`⚡ ${analysis.ecosystem} · ${analysis.fileCount} 文件 (${dirSummary})`, maxLine), type: 'warn' },
            { text: truncateText(`▶ ${analysis.runCommand}`, maxLine), type: 'accent' },
          ]
        : [
            { text: `✓ ${analysis.displayName}${verSuffix} (${analysis.license})`, type: 'success' },
            { text: truncateText(`⚡ ${analysis.ecosystem} · ${analysis.fileCount} files (${dirSummary})`, maxLine), type: 'warn' },
            { text: truncateText(`▶ ${analysis.runCommand}`, maxLine), type: 'accent' },
          ],
      success: isZh
        ? (analysis.zeroDeps ? '0 依赖启动完成' : `${analysis.displayName} 已就绪`)
        : (analysis.zeroDeps ? '0-Dep Run Complete' : `${analysis.displayName} Ready`),
      confetti: true,
    },
  };
}

function buildCodeSpotlightScene(analysis, isZh, { id, duration, transition, isPortrait }) {
  const snippet = analysis.codeSnippet;
  const maxCodeLen = isPortrait ? 40 : 54;
  const lines = (snippet.lines || []).slice(0, isPortrait ? 8 : 10).map((l) => sanitizeCodeLine(l, maxCodeLen));
  const clampedSpotlights = (snippet.spotlights || []).map((sp, idx) => ({
    fromLine: Math.max(1, Math.min(sp.fromLine, lines.length)),
    toLine: Math.max(1, Math.min(sp.toLine, lines.length)),
    title: isZh ? (idx === 0 ? '入口签名' : '核心执行逻辑') : sp.title,
    desc: isZh
      ? truncateText(idx === 0 ? `${snippet.filename} 入口参数` : `${analysis.ecosystem} 确定性逻辑`, 48)
      : truncateText(sp.desc, 48),
  }));

  return {
    id,
    type: 'code-spotlight',
    duration,
    transition,
    sfx: ['whoosh', { time: 2.2, type: 'click', gain: 0.7 }],
    voiceover: isZh
      ? `来看真实入口文件 ${snippet.filename}：这段 ${snippet.lang} 代码直接驱动 ${analysis.displayName} 核心流程。`
      : `Inside ${snippet.filename}: real ${snippet.lang} source driving ${analysis.displayName}.`,
    caption: capCaption(
      isZh ? `源码焦点：${snippet.filename}` : `Inside ${snippet.filename}`,
      isZh,
    ),
    props: {
      badge: isZh ? '源码聚焦' : 'CODE SPOTLIGHT',
      title: snippet.filename,
      subtitle: isZh
        ? `${analysis.ecosystem} · 共 ${analysis.srcModules.length || analysis.fileCount} 个源码文件`
        : `${analysis.ecosystem} · ${analysis.srcModules.length || analysis.fileCount} source files`,
      filename: snippet.filename,
      lang: snippet.lang,
      lines,
      spotlights: clampedSpotlights,
    },
  };
}

function buildCtaScene(analysis, isZh, { id, duration, transition, tagline }) {
  const verBadge = analysis.version ? `v${analysis.version}` : analysis.ecosystem;
  return {
    id,
    type: 'cta-finale',
    duration,
    transition,
    sfx: ['sparkle', 'ding'],
    voiceover: isZh
      ? `${analysis.displayName} 基于 ${analysis.license} 开源，执行 ${analysis.installCommand} 即可体验。`
      : `${analysis.displayName} is ${analysis.license} open source. Try ${analysis.installCommand} today.`,
    caption: capCaption(analysis.repoUrl, isZh),
    props: {
      badge: isZh ? `${analysis.license} 开源仓库` : `${analysis.license} OPEN SOURCE`,
      title: analysis.displayName,
      subtitle: truncateText(tagline, 62),
      command: analysis.installCommand,
      badges: [
        analysis.license,
        analysis.zeroDeps ? (isZh ? '0 依赖' : '0 Deps') : analysis.language,
        verBadge,
      ],
      repo: analysis.repoUrl,
      cta: isZh ? `访问 ${analysis.repoSlug || analysis.name}` : `Explore ${analysis.repoSlug || analysis.name}`,
    },
  };
}

function buildLaunchReelScenes(analysis, isZh, isPortrait) {
  const tagline = truncateText(isZh ? analysis.taglineZh : analysis.taglineEn, 72);
  const rawFeatures = isZh
    ? (analysis.featuresZh.length > 0 ? analysis.featuresZh : analysis.featuresEn)
    : (analysis.featuresEn.length > 0 ? analysis.featuresEn : analysis.featuresZh);
  const cards = buildRepoFactCards(analysis, isZh, rawFeatures);
  const dirSummary = analysis.directories.slice(0, 4).join(' · ') || 'src';
  const primaryShot = analysis.screenshots[0] || '';
  const secondaryShot = analysis.screenshots[1] || analysis.screenshots[0] || '';
  const mainFile = analysis.codeSnippet?.filename || analysis.srcModules[0] || analysis.name;

  const badgeMeta = [
    analysis.zeroDeps ? (isZh ? '0 依赖' : '0 DEPS') : analysis.ecosystem.toUpperCase(),
    analysis.version ? `v${analysis.version}` : analysis.license.toUpperCase(),
  ].join(' · ');

  const scenes = [
    {
      id: 'hook',
      type: 'hook-burst',
      duration: 4.0,
      transition: 'none',
      sfx: ['drop', 'pop'],
      voiceover: isZh
        ? `${analysis.displayName}，基于 ${analysis.ecosystem} 构建，共 ${analysis.fileCount} 个文件。${tagline}`
        : `Meet ${analysis.displayName} — ${analysis.ecosystem} with ${analysis.fileCount} files. ${tagline}`,
      caption: capCaption(`${analysis.displayName}: ${tagline}`, isZh),
      props: {
        badge: badgeMeta,
        headline: analysis.displayName.toUpperCase(),
        subheadline: tagline,
        stickers: ['⚡', '🚀', '✨'],
      },
    },
    {
      id: 'pain-clash',
      type: 'chat-clash',
      duration: 4.75,
      transition: 'iris-circle',
      sfx: ['boing', 'pop'],
      voiceover: isZh
        ? `还在手动拼装 ${analysis.language} 脚本？${analysis.displayName} 用 ${analysis.runCommand} 一步直达。`
        : `Tired of wiring ${analysis.language} scripts by hand? ${analysis.displayName} runs with ${analysis.runCommand}.`,
      caption: capCaption(
        isZh ? `痛点终结：${analysis.runCommand}` : `Skip manual glue: ${analysis.runCommand}`,
        isZh,
      ),
      props: {
        badge: isZh ? '真实痛点' : 'THE PROBLEM',
        title: isZh ? `为什么选择 ${analysis.displayName}` : `WHY ${analysis.displayName.toUpperCase()}`,
        chatTitle: `#${analysis.name}`,
        messages: isZh
          ? [
              { side: 'right', sender: 'Dev', text: `跑通 ${analysis.language} 流程要装多少依赖、写多少胶水代码？`, mood: 'confused' },
              { side: 'left', sender: analysis.displayName, text: `${analysis.zeroDeps ? '0 外部依赖' : `${analysis.dependencyCount} 个依赖`}，执行 ${analysis.installCommand}`, mood: 'happy' },
              { side: 'right', sender: 'Dev', text: `${mainFile} 直接集成，马上验证！` },
            ]
          : [
              { side: 'right', sender: 'Dev', text: `How many packages and glue scripts does this ${analysis.language} setup need?`, mood: 'confused' },
              { side: 'left', sender: analysis.displayName, text: `${analysis.zeroDeps ? '0 npm deps' : `${analysis.dependencyCount} deps`} — run ${analysis.installCommand}`, mood: 'happy' },
              { side: 'right', sender: 'Dev', text: `Wired straight into ${mainFile}.` },
            ],
        reactions: ['⚡', '✓', '0️⃣', '🚀'],
        tags: [
          analysis.zeroDeps ? (isZh ? '0 依赖' : '0 Deps') : `${analysis.dependencyCount} Deps`,
          `${analysis.fileCount} ${isZh ? '文件' : 'Files'}`,
          analysis.license,
        ],
        counter: {
          label: isZh ? '源码模块' : 'MODULES',
          value: Math.max(1, analysis.srcModules.length || analysis.fileCount),
          suffix: '',
        },
      },
    },
    {
      id: 'product-stage',
      type: 'device-mockup',
      duration: 5.0,
      transition: 'curtain-split',
      sfx: ['whoosh', { time: 1.4, type: 'pop', gain: 0.75 }],
      voiceover: primaryShot
        ? (isZh
            ? `直击 ${primaryShot} 实拍界面：${cards[0]?.title || analysis.displayName} 与实时交互一目了然。`
            : `Live preview from ${primaryShot}: ${cards[0]?.title || analysis.displayName} in action.`)
        : (isZh
            ? `通过 ${analysis.runCommand} 即可调度 ${dirSummary} 等 ${analysis.fileCount} 个文件。`
            : `Drive ${analysis.fileCount} files across ${dirSummary} directly via ${analysis.runCommand}.`),
      caption: capCaption(
        primaryShot
          ? (isZh ? `实拍界面：${primaryShot}` : `Preview: ${primaryShot}`)
          : `${analysis.displayName} · ${dirSummary}`,
        isZh,
      ),
      props: {
        badge: primaryShot ? (isZh ? '界面预览' : 'LIVE PREVIEW') : (isZh ? '工作台视图' : 'WORKSPACE'),
        title: analysis.displayName,
        subtitle: primaryShot || `${analysis.ecosystem} · ${dirSummary}`,
        device: 'browser',
        url: `https://${analysis.repoUrl}`,
        ...(primaryShot
          ? { image: primaryShot, scrollPreview: true }
          : {
              headline: analysis.displayName,
              lines: [
                `$ ${analysis.installCommand}`,
                `> ${analysis.runCommand}`,
                ...cards.slice(0, 2).map((c) => `• ${c.title}: ${c.desc}`),
              ],
            }),
        callouts: [
          { label: cards[0]?.title || analysis.ecosystem, x: 0.24, y: 0.28 },
          { label: analysis.binCommands[0] || mainFile, x: 0.74, y: 0.72 },
        ],
      },
    },
    {
      id: 'breather-capabilities',
      type: 'chapter-cover',
      duration: 2.0,
      transition: 'blur-morph',
      sfx: ['whoosh'],
      voiceover: isZh
        ? `核心特性来自仓库真实能力与工程约束。`
        : `Core capabilities backed by the repository codebase.`,
      caption: capCaption(isZh ? '02 核心能力' : '02 Capabilities', isZh),
      props: {
        chapter: '02',
        kicker: analysis.ecosystem.toUpperCase(),
        title: isZh ? '核心能力一览' : 'KEY CAPABILITIES',
        subtitle: dirSummary,
        ruleText: `${analysis.fileCount} ${isZh ? '个文件' : 'FILES'} · ${analysis.license}`,
      },
    },
    {
      id: 'highlights',
      type: 'bento-cards',
      duration: 5.0,
      transition: 'pop-zoom',
      sfx: ['pop', { time: 2.0, type: 'sparkle', gain: 0.72 }],
      voiceover: isZh
        ? `四大真实能力：${cards.map((c) => c.title).join('、')}。`
        : `Four core highlights: ${cards.map((c) => c.title).join(', ')}.`,
      caption: capCaption(cards.slice(0, 3).map((c) => c.title).join(' · '), isZh),
      props: {
        badge: isZh ? '核心亮点' : 'HIGHLIGHTS',
        title: isZh ? `${analysis.displayName} 能力矩阵` : `INSIDE ${analysis.displayName.toUpperCase()}`,
        subtitle: `${analysis.ecosystem} · ${analysis.license}`,
        cards,
      },
    },
  ];

  if (secondaryShot) {
    scenes.push({
      id: 'visual-showcase',
      type: 'media-stage',
      duration: 4.75,
      transition: 'wipe-slide',
      sfx: ['click', 'sparkle'],
      voiceover: isZh
        ? `真实资产 ${secondaryShot} 展示完整运行效果，搭配 ${analysis.installCommand} 即刻复用。`
        : `Captured in ${secondaryShot}, ready to reproduce with ${analysis.installCommand}.`,
      caption: capCaption(secondaryShot, isZh),
      props: {
        badge: isZh ? '仓库截图' : 'REPO ASSET',
        title: isZh ? '真实运行效果' : 'CAPTURED IN REPO',
        subtitle: secondaryShot,
        image: secondaryShot,
        crop: 'full',
        callouts: [
          { text: truncateText(analysis.runCommand, 24), x: 0.25, y: 0.22 },
          { text: analysis.zeroDeps ? '0 npm deps' : analysis.ecosystem, x: 0.76, y: 0.78 },
        ],
        pills: [
          analysis.language,
          `${analysis.fileCount} ${isZh ? '文件' : 'files'}`,
          analysis.license,
        ],
      },
    });
  } else {
    scenes.push(
      buildTerminalScene(analysis, isZh, {
        id: 'quickstart',
        duration: 4.75,
        transition: 'wipe-slide',
        badge: isZh ? '快速运行' : 'QUICK START',
        title: `${analysis.name} CLI`,
        versionLabel: analysis.version,
      }),
    );
  }

  scenes.push(
    buildCtaScene(analysis, isZh, {
      id: 'finale',
      duration: 4.5,
      transition: 'flash-drop',
      tagline,
    }),
  );

  return scenes;
}

function buildDeepDiveScenes(analysis, isZh, isPortrait) {
  const tagline = truncateText(isZh ? analysis.taglineZh : analysis.taglineEn, 70);
  const flow = buildArchitectureFlow(analysis, isZh);
  const modCount = analysis.srcModules.length || analysis.fileCount;
  const dirSummary = analysis.directories.slice(0, 4).join(' · ') || 'src';
  const snippet = analysis.codeSnippet;
  const maxPreviewLen = isPortrait ? 38 : 50;

  return [
    {
      id: 'hook',
      type: 'hook-burst',
      duration: 4.0,
      transition: 'none',
      sfx: ['drop', 'pop'],
      voiceover: isZh
        ? `深度拆解 ${analysis.displayName}：${modCount} 个 ${analysis.language} 模块协同工作。`
        : `Deep dive into ${analysis.displayName}: ${modCount} ${analysis.language} modules wired cleanly.`,
      caption: capCaption(`${analysis.displayName} · ${modCount} ${isZh ? '模块架构' : 'modules'}`, isZh),
      props: {
        badge: isZh ? '架构深潜' : 'ARCHITECTURE DEEP DIVE',
        headline: `${analysis.displayName.toUpperCase()}`,
        subheadline: isZh
          ? `${modCount} 个源码模块 · ${dirSummary}`
          : `${modCount} modules across ${dirSummary}`,
        stickers: ['🧩', '📐', '⚡'],
      },
    },
    {
      id: 'repo-tree',
      type: 'file-tree-tour',
      duration: 5.5,
      transition: 'wipe-slide',
      sfx: ['click', { time: 1.8, type: 'click', gain: 0.65 }],
      voiceover: isZh
        ? `目录树横跨 ${dirSummary}，核心逻辑集中在 ${snippet.filename}。`
        : `Explore the ${analysis.name} tree across ${dirSummary}, anchored by ${snippet.filename}.`,
      caption: capCaption(isZh ? `目录导览：${dirSummary}` : `Tree: ${dirSummary}`, isZh),
      props: {
        badge: isZh ? '目录拓扑' : 'REPOSITORY TREE',
        title: isZh ? `${analysis.name}/ 结构导览` : `${analysis.name}/ STRUCTURE`,
        subtitle: isZh
          ? `共 ${analysis.fileCount} 个文件 · ${analysis.languages.join(' / ')}`
          : `${analysis.fileCount} files · ${analysis.languages.join(' / ')}`,
        rootName: analysis.name,
        items: isZh
        ? analysis.treeItems.map((item) => ({
            ...item,
            desc: item.desc
              .replace(/\b(\d+)\s+files?\b/, '$1 个文件')
              .replace('Documentation & examples', '说明文档与示例')
              .replace('Project manifest', '项目清单配置'),
          }))
        : analysis.treeItems,
        activeIndex: Math.min(1, Math.max(0, analysis.treeItems.length - 1)),
        codePreview: {
          filename: snippet.filename,
          lines: snippet.lines.slice(0, 6).map((l) => sanitizeCodeLine(l, maxPreviewLen)),
        },
      },
    },
    {
      id: 'architecture',
      type: 'vector-flow',
      duration: 5.25,
      transition: 'curtain-split',
      sfx: ['whoosh', 'ding'],
      voiceover: isZh
        ? `数据流从 ${flow.nodes[0].label} 进入 ${flow.nodes[1].label}，经 ${flow.nodes[2].label} 到 ${flow.nodes[3].label}。`
        : `Data flows from ${flow.nodes[0].label} through ${flow.nodes[1].label} to ${flow.nodes[3].label}.`,
      caption: capCaption(flow.nodes.map((n) => n.label).join(' → '), isZh),
      props: {
        badge: isZh ? '执行管线' : 'EXECUTION PIPELINE',
        title: isZh ? `${analysis.displayName} 模块链路` : `${analysis.displayName.toUpperCase()} DATA FLOW`,
        subtitle: dirSummary,
        nodes: flow.nodes,
        edges: flow.edges,
      },
    },
    {
      id: 'breather-source',
      type: 'chapter-cover',
      duration: 2.0,
      transition: 'blur-morph',
      sfx: ['whoosh'],
      voiceover: isZh
        ? `接下来直接阅读 ${snippet.filename} 核心实现。`
        : `Next, inspect the core implementation inside ${snippet.filename}.`,
      caption: capCaption(`02 ${snippet.filename}`, isZh),
      props: {
        chapter: '02',
        kicker: snippet.lang,
        title: isZh ? '核心源码解析' : 'CORE IMPLEMENTATION',
        subtitle: snippet.filename,
        ruleText: `${modCount} ${isZh ? '个模块' : 'MODULES'}`,
      },
    },
    buildCodeSpotlightScene(analysis, isZh, {
      id: 'spotlight',
      duration: 5.75,
      transition: 'glitch',
      isPortrait,
    }),
    {
      id: 'engineering-principle',
      type: 'kinetic-quote',
      duration: 3.75,
      transition: 'iris-circle',
      sfx: ['pop', 'sparkle'],
      voiceover: isZh
        ? `${analysis.zeroDeps ? '零第三方依赖' : analysis.ecosystem}，用 ${modCount} 个清晰模块把复杂度关进盒子里。`
        : `${analysis.zeroDeps ? 'Zero external dependencies' : analysis.ecosystem}: ${modCount} focused modules keeping complexity small.`,
      caption: capCaption(
        isZh
          ? `${analysis.zeroDeps ? '0 外部依赖' : analysis.ecosystem} · ${modCount} 模块`
          : `${analysis.zeroDeps ? '0 External Deps' : analysis.ecosystem} · ${modCount} Modules`,
        isZh,
      ),
      props: {
        badge: isZh ? '工程原则' : 'DESIGN PRINCIPLE',
        phrases: isZh
          ? [
              analysis.zeroDeps ? '0 npm 第三方依赖' : `${analysis.dependencyCount} 个精简依赖`,
              `${modCount} 个职责单一模块`,
              `${analysis.license} 开源可审计`,
            ]
          : [
              analysis.zeroDeps ? '0 npm Dependencies.' : `${analysis.dependencyCount} Lean Dependencies.`,
              `${modCount} Focused Modules.`,
              `Auditable ${analysis.license} Source.`,
            ],
        author: `${analysis.name} (${analysis.language})`,
        icons: ['cpu', 'code', 'shield', 'bolt'],
      },
    },
    {
      id: 'lifecycle',
      type: 'timeline-steps',
      duration: 5.0,
      transition: 'pop-zoom',
      sfx: ['pop', { time: 2.0, type: 'ding', gain: 0.78 }],
      voiceover: isZh
        ? `从 ${analysis.installCommand} 到 ${analysis.runCommand}，四步跑通完整工程链路。`
        : `From ${analysis.installCommand} to ${analysis.runCommand}, trace the full 4-stage lifecycle.`,
      caption: capCaption(isZh ? '四步工程链路' : '4-Stage Execution Lifecycle', isZh),
      props: {
        badge: isZh ? '运行链路' : 'LIFECYCLE',
        title: isZh ? '从安装到验证' : 'FROM ENTRY TO OUTPUT',
        subtitle: truncateText(tagline, 56),
        steps: isZh
          ? [
              { step: '01', title: '获取项目', desc: analysis.installCommand, icon: 'terminal', accent: '#FFD23F' },
              { step: '02', title: `入口 ${path.posix.basename(snippet.filename)}`, desc: `基于 ${analysis.ecosystem} 解析参数`, icon: 'code', accent: '#2CF6B3' },
              { step: '03', title: `核心 ${flow.nodes[1].label}`, desc: `调度 ${analysis.directories.slice(0, 3).join(' / ')}`, icon: 'cpu', accent: '#60A5FA' },
              { step: '04', title: '运行与验证', desc: analysis.runCommand, icon: 'shield', accent: '#FF3B9A' },
            ]
          : [
              { step: '01', title: 'Install', desc: analysis.installCommand, icon: 'terminal', accent: '#FFD23F' },
              { step: '02', title: path.posix.basename(snippet.filename), desc: `Entrypoint in ${analysis.ecosystem}`, icon: 'code', accent: '#2CF6B3' },
              { step: '03', title: flow.nodes[1].label, desc: `Orchestrates ${analysis.directories.slice(0, 3).join(', ')}`, icon: 'cpu', accent: '#60A5FA' },
              { step: '04', title: 'Verify & Run', desc: analysis.runCommand, icon: 'shield', accent: '#FF3B9A' },
            ],
      },
    },
    buildCtaScene(analysis, isZh, {
      id: 'finale',
      duration: 4.5,
      transition: 'flash-drop',
      tagline,
    }),
  ];
}

function buildReleaseNotesScenes(analysis, isZh, isPortrait) {
  const tagline = truncateText(isZh ? analysis.taglineZh : analysis.taglineEn, 70);
  const latestEntry = analysis.changelog?.entries?.[0];
  const prevEntry = analysis.changelog?.entries?.[1];
  const ver = latestEntry?.version || analysis.recentVersion || analysis.version || '1.0.0';
  const prevVer = prevEntry?.version ? `v${prevEntry.version}` : (isZh ? '旧版本' : 'Previous');
  const releaseItems = latestEntry?.items?.length ? latestEntry.items : (isZh ? analysis.featuresZh : analysis.featuresEn);
  const cards = buildRepoFactCards(analysis, isZh, releaseItems);
  const diffFile = analysis.changelog?.fileName || analysis.codeSnippet?.filename || 'package.json';
  const maxCodeLen = isPortrait ? 38 : 52;

  return [
    {
      id: 'hook',
      type: 'hook-burst',
      duration: 4.0,
      transition: 'none',
      sfx: ['drop', 'sparkle'],
      voiceover: isZh
        ? `${analysis.displayName} v${ver} 正式发布！${releaseItems[0] || tagline}`
        : `${analysis.displayName} v${ver} is out! ${releaseItems[0] || tagline}`,
      caption: capCaption(`${analysis.displayName} v${ver}`, isZh),
      props: {
        badge: `RELEASE v${ver}`,
        headline: `${analysis.displayName.toUpperCase()} v${ver}`,
        subheadline: truncateText(releaseItems[0] || tagline, 68),
        stickers: ['🚀', `v${ver}`, '✨'],
      },
    },
    {
      id: 'upgrade-contrast',
      type: 'before-after',
      duration: 5.0,
      transition: 'curtain-split',
      sfx: ['whoosh', { time: 2.2, type: 'sparkle', gain: 0.78 }],
      voiceover: isZh
        ? `从 ${prevVer} 升级到 v${ver}：${releaseItems.slice(0, 2).join('，')}。`
        : `Upgrading from ${prevVer} to v${ver}: ${releaseItems.slice(0, 2).join(', ')}.`,
      caption: capCaption(`${prevVer} → v${ver}`, isZh),
      props: {
        badge: isZh ? '版本跃迁' : 'VERSION DELTA',
        title: `${prevVer} → v${ver}`,
        before: {
          label: prevVer,
          items: isZh
            ? [
                prevEntry?.items?.[0] || `${analysis.name} 早期版本`,
                `${analysis.binCommands[0] || analysis.name} 基础能力`,
                '手动串联部分流程',
              ]
            : [
                prevEntry?.items?.[0] || `Earlier ${analysis.name} release`,
                `Baseline ${analysis.binCommands[0] || analysis.name} flow`,
                'Manual configuration steps',
              ],
        },
        after: {
          label: `v${ver}`,
          items: [
            truncateText(releaseItems[0] || `${analysis.runCommand}`, 42),
            truncateText(releaseItems[1] || `${analysis.fileCount} ${isZh ? '个文件完整就绪' : 'files ready'}`, 42),
            truncateText(analysis.zeroDeps ? (isZh ? '保持 0 npm 依赖' : 'Still 0 npm dependencies') : analysis.ecosystem, 42),
          ],
        },
      },
    },
    {
      id: 'breather-changes',
      type: 'chapter-cover',
      duration: 2.0,
      transition: 'blur-morph',
      sfx: ['whoosh'],
      voiceover: isZh
        ? `一起看看 v${ver} 的具体变更与新增能力。`
        : `Here is what shipped in ${analysis.displayName} v${ver}.`,
      caption: capCaption(`02 v${ver} ${isZh ? '变更清单' : 'Changelog'}`, isZh),
      props: {
        chapter: '02',
        kicker: `RELEASE v${ver}`,
        title: isZh ? '本版核心变更' : 'WHAT CHANGED',
        subtitle: analysis.changelog?.fileName || `${analysis.name} v${ver}`,
        ruleText: analysis.changelog?.latestDate || analysis.license,
      },
    },
    {
      id: 'release-diff',
      type: 'code-diff',
      duration: 5.5,
      transition: 'glitch',
      sfx: ['glitch', { time: 2.2, type: 'sparkle', gain: 0.75 }],
      voiceover: isZh
        ? `一行升级到 v${ver}，立刻使用 ${analysis.runCommand}。`
        : `Upgrade to v${ver} and invoke ${analysis.runCommand} immediately.`,
      caption: capCaption(`${diffFile} · v${ver}`, isZh),
      props: {
        badge: isZh ? '版本差异' : 'RELEASE DIFF',
        title: `${analysis.name} ${prevVer} → v${ver}`,
        subtitle: diffFile,
        filename: diffFile,
        lang: path.extname(diffFile).replace(/^\./, '').toUpperCase() || 'SH',
        beforeLines: [
          sanitizeCodeLine(`# ${prevVer} (${analysis.name})`, maxCodeLen),
          sanitizeCodeLine(`version: "${prevEntry?.version || '0.x'}"`, maxCodeLen),
          sanitizeCodeLine(prevEntry?.items?.[0] || `# legacy ${analysis.language} workflow`, maxCodeLen),
        ],
        afterLines: [
          sanitizeCodeLine(`# v${ver} (${analysis.ecosystem})`, maxCodeLen),
          sanitizeCodeLine(analysis.installCommand, maxCodeLen),
          sanitizeCodeLine(analysis.runCommand, maxCodeLen),
        ],
        summary: isZh
          ? `v${ver} · ${analysis.zeroDeps ? '0 外部依赖' : analysis.ecosystem}`
          : `v${ver} · ${analysis.zeroDeps ? '0 External Deps' : analysis.ecosystem}`,
      },
    },
    {
      id: 'shipped-cards',
      type: 'bento-cards',
      duration: 5.25,
      transition: 'pop-zoom',
      sfx: ['pop', 'boing'],
      voiceover: isZh
        ? `本版重点交付：${cards.slice(0, 3).map((c) => c.title).join('、')}。`
        : `Shipped in v${ver}: ${cards.slice(0, 3).map((c) => c.title).join(', ')}.`,
      caption: capCaption(cards.slice(0, 3).map((c) => c.title).join(' · '), isZh),
      props: {
        badge: `v${ver} SHIPPED`,
        title: isZh ? `v${ver} 新增亮点` : `SHIPPED IN v${ver}`,
        subtitle: `${analysis.displayName} · ${analysis.license}`,
        cards,
      },
    },
    buildTerminalScene(analysis, isZh, {
      id: 'upgrade-cli',
      duration: 4.75,
      transition: 'flash-drop',
      badge: isZh ? '立即升级' : 'UPGRADE NOW',
      title: `${analysis.name} v${ver}`,
      versionLabel: ver,
    }),
    buildCtaScene(analysis, isZh, {
      id: 'finale',
      duration: 4.5,
      transition: 'iris-circle',
      tagline,
    }),
  ];
}

function buildBenchmarkBattleScenes(analysis, isZh) {
  const tagline = truncateText(isZh ? analysis.taglineZh : analysis.taglineEn, 70);
  const tableData = buildComparisonMatrix(analysis, isZh);
  const raceData = buildLeaderboardData(analysis, isZh);
  const topMetric = analysis.benchmarks.find((b) => b.strong) || null;
  const hookStat = topMetric
    ? topMetric.raw
    : (analysis.zeroDeps
        ? (isZh ? '0 第三方依赖' : '0 NPM DEPS')
        : (analysis.benchmarks[0]?.raw || `${analysis.fileCount} ${isZh ? '文件' : 'FILES'}`));

  const dirCounts = Object.values(analysis.dirFileCounts || {}).filter((v) => v > 0);
  const bars = dirCounts.length >= 3 ? dirCounts.slice(0, 7) : [12, 24, 38, 52, 68, 84, 100];

  const metrics = [
    {
      value: analysis.dependencyCount,
      suffix: isZh ? ' 依赖' : ' deps',
      label: isZh ? '外部依赖数' : 'Runtime Deps',
      sub: analysis.ecosystem,
    },
    {
      value: analysis.fileCount,
      suffix: '',
      label: isZh ? '仓库文件数' : 'Repo Files',
      sub: analysis.directories.slice(0, 2).join(' + ') || analysis.language,
    },
    topMetric
      ? {
          value: topMetric.value,
          suffix: ` ${topMetric.unit}`,
          label: truncateText(topMetric.label, 20),
          sub: 'README',
        }
      : {
          value: Math.max(1, analysis.srcModules.length || analysis.commands.length || 1),
          suffix: '',
          label: isZh ? '核心模块' : 'Core Modules',
          sub: analysis.language,
        },
  ];

  return [
    {
      id: 'hook',
      type: 'hook-burst',
      duration: 4.0,
      transition: 'none',
      sfx: ['alarm', 'drop'],
      voiceover: isZh
        ? `用数字说话：${analysis.displayName} 做到 ${hookStat}，全面对比同类方案。`
        : `Proof in numbers: ${analysis.displayName} delivers ${hookStat}. Let's compare.`,
      caption: capCaption(`${analysis.displayName}: ${hookStat}`, isZh),
      props: {
        badge: isZh ? '硬核对决' : 'BENCHMARK BATTLE',
        headline: `${analysis.displayName.toUpperCase()} vs ALL`,
        subheadline: `${hookStat} · ${truncateText(tagline, 54)}`,
        stickers: ['⚡', '🏆', '📊'],
      },
    },
    {
      id: 'matrix',
      type: 'comparison-table',
      duration: 5.75,
      transition: 'flash-drop',
      sfx: ['pop', { time: 2.0, type: 'click', gain: 0.72 }],
      voiceover: isZh
        ? `横向对比 ${tableData.columns.map((c) => c.label).join(' 与 ')}，${analysis.displayName} 核心维度全面领先。`
        : `Side-by-side against ${tableData.columns.slice(1).map((c) => c.label).join(' and ')}, ${analysis.displayName} wins on core capabilities.`,
      caption: capCaption(
        isZh ? `${analysis.displayName} 能力对比表` : `${analysis.displayName} Comparison Matrix`,
        isZh,
      ),
      props: {
        badge: isZh ? '横向对比' : 'COMPARISON',
        title: isZh ? `${analysis.displayName} 对比主流方案` : `${analysis.displayName.toUpperCase()} VS ALTERNATIVES`,
        subtitle: tableData.footnote,
        columns: tableData.columns,
        rows: tableData.rows,
        footnote: tableData.footnote,
      },
    },
    {
      id: 'breather-numbers',
      type: 'chapter-cover',
      duration: 2.0,
      transition: 'blur-morph',
      sfx: ['whoosh'],
      voiceover: isZh
        ? `来看可复现的真实指标排行。`
        : `Now let the measured leaderboard numbers speak.`,
      caption: capCaption(isZh ? '02 实测排行' : '02 By The Numbers', isZh),
      props: {
        chapter: '02',
        kicker: isZh ? '量化数据' : 'MEASURED DATA',
        title: isZh ? '数据排位赛' : 'BY THE NUMBERS',
        subtitle: `${analysis.displayName} · ${hookStat}`,
        ruleText: analysis.license,
      },
    },
    {
      id: 'race',
      type: 'leaderboard-race',
      duration: 5.25,
      transition: 'wipe-slide',
      sfx: ['whoosh', { time: 2.4, type: 'ding', gain: 0.8 }],
      voiceover: isZh
        ? `排行榜揭晓：${raceData.items[0].label} 以 ${raceData.items[0].tag} 领跑。`
        : `Leaderboard race: ${raceData.items[0].label} leads at ${raceData.items[0].tag}.`,
      caption: capCaption(`${raceData.items[0].label}: ${raceData.items[0].tag}`, isZh),
      props: {
        badge: isZh ? '排位榜单' : 'LEADERBOARD',
        title: isZh ? '硬核指标竞速榜' : 'LEADERBOARD RACE',
        subtitle: raceData.footnote,
        unit: raceData.unit,
        items: raceData.items,
        footnote: raceData.footnote,
      },
    },
    {
      id: 'counters',
      type: 'counter-surge',
      duration: 5.0,
      transition: 'pop-zoom',
      sfx: ['pop', { time: 1.6, type: 'sparkle', gain: 0.78 }],
      voiceover: isZh
        ? `${analysis.dependencyCount} 个外部依赖、${analysis.fileCount} 个文件，直接用数据验证实力。`
        : `${analysis.dependencyCount} external dependencies across ${analysis.fileCount} files — real numbers from the repo.`,
      caption: capCaption(
        `${analysis.dependencyCount} deps · ${analysis.fileCount} files`,
        isZh,
      ),
      props: {
        badge: isZh ? '关键指标' : 'KEY METRICS',
        title: isZh ? `${analysis.displayName} 实测盘点` : `${analysis.displayName.toUpperCase()} METRICS`,
        subtitle: analysis.repoUrl,
        metrics,
        bars,
        tags: [
          analysis.zeroDeps ? (isZh ? '0 依赖' : '0 Deps') : `${analysis.dependencyCount} Deps`,
          analysis.language,
          analysis.license,
        ],
      },
    },
    {
      id: 'verdict',
      type: 'kinetic-quote',
      duration: 3.75,
      transition: 'glitch',
      sfx: ['sparkle', 'ding'],
      voiceover: isZh
        ? `少一点冗余依赖，多一份确定性交付：${analysis.installCommand}。`
        : `Fewer dependencies, verifiable output: run ${analysis.installCommand}.`,
      caption: capCaption(analysis.installCommand, isZh),
      props: {
        badge: isZh ? '结论' : 'THE VERDICT',
        phrases: isZh
          ? [
              hookStat,
              `${analysis.fileCount} 个文件精炼直出`,
              analysis.runCommand,
            ]
          : [
              hookStat,
              `${analysis.fileCount} Lean Repo Files.`,
              analysis.runCommand,
            ],
        author: `${analysis.displayName} · ${analysis.license}`,
        icons: ['bolt', 'flame', 'check', 'rocket'],
      },
    },
    buildCtaScene(analysis, isZh, {
      id: 'finale',
      duration: 4.5,
      transition: 'curtain-split',
      tagline,
    }),
  ];
}

function buildQuickTipScenes(analysis, isZh, isPortrait) {
  const tagline = truncateText(isZh ? analysis.taglineZh : analysis.taglineEn, 68);
  const primaryCmd = analysis.runCommand || analysis.installCommand;
  const maxCodeLen = isPortrait ? 40 : 54;
  const snippet = analysis.codeSnippet;
  const snippetLines = (snippet.lines || []).slice(0, 7).map((l) => sanitizeCodeLine(l, maxCodeLen));

  return [
    {
      id: 'hook',
      type: 'hook-burst',
      duration: 3.5,
      transition: 'none',
      sfx: ['drop', 'pop'],
      voiceover: isZh
        ? `15 秒掌握 ${analysis.displayName}：一条命令 ${primaryCmd}。`
        : `Master ${analysis.displayName} in one command: ${primaryCmd}.`,
      caption: capCaption(`${analysis.displayName}: ${primaryCmd}`, isZh),
      props: {
        badge: isZh ? `实用技巧 · ${analysis.language}` : `QUICK TIP · ${analysis.language.toUpperCase()}`,
        headline: truncateText(primaryCmd, 34),
        subheadline: tagline,
        stickers: ['⚡', '⌨️', '✓'],
      },
    },
    buildTerminalScene(analysis, isZh, {
      id: 'run-tip',
      duration: 5.25,
      transition: 'glitch',
      badge: isZh ? '终端实操' : 'LIVE TERMINAL',
      title: `${analysis.binCommands[0] || analysis.name}`,
      versionLabel: analysis.version,
    }),
    {
      id: 'tip-code',
      type: 'code-spotlight',
      duration: 5.5,
      transition: 'iris-circle',
      sfx: ['whoosh', 'click'],
      voiceover: isZh
        ? `核心实现就在 ${snippet.filename}，${analysis.zeroDeps ? '零依赖' : analysis.ecosystem} 直接执行。`
        : `Powered by ${snippet.filename} in ${analysis.zeroDeps ? 'zero-dep' : analysis.ecosystem} ${snippet.lang}.`,
      caption: capCaption(snippet.filename, isZh),
      props: {
        badge: isZh ? '核心代码' : 'UNDER THE HOOD',
        title: snippet.filename,
        subtitle: `${analysis.ecosystem} · ${analysis.license}`,
        filename: snippet.filename,
        lang: snippet.lang,
        lines: snippetLines,
        spotlights: [
          {
            fromLine: 1,
            toLine: Math.min(snippetLines.length, Math.max(2, Math.ceil(snippetLines.length / 2))),
            title: isZh ? '关键入口' : 'Entry Point',
            desc: truncateText(primaryCmd, 44),
          },
          ...(snippetLines.length >= 4
            ? [
                {
                  fromLine: Math.min(snippetLines.length, Math.ceil(snippetLines.length / 2) + 1),
                  toLine: snippetLines.length,
                  title: isZh ? '直接输出' : 'Fast Output',
                  desc: `${analysis.fileCount} ${isZh ? '个文件' : 'files'} · ${analysis.license}`,
                },
              ]
            : []),
        ],
      },
    },
    buildCtaScene(analysis, isZh, {
      id: 'finale',
      duration: 4.25,
      transition: 'pop-zoom',
      tagline,
    }),
  ];
}

const TEMPLATE_LAYOUT_PLANS = Object.freeze({
  'launch-reel': ['center', 'split-left', 'split-right', 'editorial', 'center', 'split-left', 'center'],
  'deep-dive': ['editorial', 'split-left', 'center', 'editorial', 'split-right', 'center', 'split-left', 'center'],
  'release-notes': ['center', 'split-left', 'editorial', 'split-right', 'center', 'split-left', 'center'],
  'benchmark-battle': ['center', 'editorial', 'center', 'split-left', 'split-right', 'editorial', 'center'],
  'quick-tip': ['center', 'split-left', 'split-right', 'center'],
});

function assignSceneLayouts(scenes, templateName, aspect) {
  if (aspect === '9:16') {
    return scenes.map((scene) => ({ ...scene, layout: 'center' }));
  }

  const plan = TEMPLATE_LAYOUT_PLANS[templateName] || TEMPLATE_LAYOUT_PLANS['launch-reel'];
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
  repoDir,
  { aspect = '9:16', theme, bgm, lang = 'en', template = 'auto', style } = {},
) {
  const analysis = analyzeRepo(repoDir);

  const resolvedAspect = Object.prototype.hasOwnProperty.call(ASPECT_PRESETS, aspect) ? aspect : '9:16';
  const resolvedTemplate =
    template && TEMPLATE_NAMES.includes(template) ? template : pickTemplate(analysis);
  const templateDefaults = TEMPLATE_DEFAULTS[resolvedTemplate] || TEMPLATE_DEFAULTS['launch-reel'];

  const resolvedStyle =
    style && VALID_STYLES.includes(style) ? style : templateDefaults.style;
  const resolvedTheme =
    theme && VALID_THEMES.includes(theme) ? theme : templateDefaults.theme;
  const resolvedBgm =
    bgm && VALID_BGMS.includes(bgm) ? bgm : templateDefaults.bgm;

  const resolvedLang =
    lang === 'zh'
      ? 'zh'
      : lang === 'auto'
        ? (analysis.cjkRatio >= 0.2 ? 'zh' : 'en')
        : 'en';
  const isZh = resolvedLang === 'zh';
  const isPortrait = resolvedAspect === '9:16';

  let rawScenes;
  switch (resolvedTemplate) {
    case 'deep-dive':
      rawScenes = buildDeepDiveScenes(analysis, isZh, isPortrait);
      break;
    case 'release-notes':
      rawScenes = buildReleaseNotesScenes(analysis, isZh, isPortrait);
      break;
    case 'benchmark-battle':
      rawScenes = buildBenchmarkBattleScenes(analysis, isZh);
      break;
    case 'quick-tip':
      rawScenes = buildQuickTipScenes(analysis, isZh, isPortrait);
      break;
    case 'launch-reel':
    default:
      rawScenes = buildLaunchReelScenes(analysis, isZh, isPortrait);
      break;
  }

  const scenes = assignSceneLayouts(rawScenes, resolvedTemplate, resolvedAspect);
  const tagline = truncateText(isZh ? analysis.taglineZh : analysis.taglineEn, 64);

  const meta = {
    title: `${analysis.displayName} — ${truncateText(tagline, 46)}`,
    aspect: resolvedAspect,
    fps: 30,
    theme: resolvedTheme,
    style: resolvedStyle,
    ...(templateDefaults.bgPattern && resolvedStyle === templateDefaults.style
      ? { bgPattern: templateDefaults.bgPattern }
      : {}),
    bgm: resolvedBgm,
    voice: isZh ? 'zh-CN-YunxiNeural' : 'en-US-AndrewNeural',
    voiceRate: isZh ? '+16%' : '+12%',
    showCaptions: true,
    showWaveform: true,
    showProgress: true,
    brand: analysis.name,
  };

  const storyboard = { meta, scenes };

  const check = validateStoryboard(storyboard);
  if (!check.valid) {
    throw new Error(`Generated invalid storyboard for ${repoDir}: ${check.errors.join('; ')}`);
  }

  return storyboard;
}
