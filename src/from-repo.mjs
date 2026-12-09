import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import {
  ASPECT_PRESETS,
  VALID_BGMS,
  VALID_THEMES,
  validateStoryboard,
} from './schema.mjs';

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
  // Convert SSH git@host:owner/repo.git -> host/owner/repo
  const sshMatch = /^(?:ssh:\/\/)?git@([^:/]+)[:/](.+)$/i.exec(cleaned);
  if (sshMatch) {
    cleaned = `${sshMatch[1]}/${sshMatch[2]}`;
  } else {
    // Strip scheme + any embedded user:token@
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

function parseReadme(readmeText) {
  if (!readmeText) {
    return { title: '', tagline: '', features: [], commands: [], cjkRatio: 0 };
  }

  const lines = readmeText.split(/\r?\n/);
  let title = '';
  let tagline = '';
  const features = [];
  const commands = [];
  let inCodeBlock = false;
  let codeLang = '';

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
        commands.length < 10
      ) {
        const cmdLine = sanitizeText(trimmed.replace(/^\$\s+/, ''));
        if (
          cmdLine &&
          !cmdLine.startsWith('#') &&
          cmdLine.length <= 64 &&
          /^(?:npx|npm|pnpm|yarn|bun|pip|uv|cargo|go|codepop|git clone|node|python|claude|codex)\b/i.test(cmdLine)
        ) {
          commands.push(cmdLine);
        }
      }
      continue;
    }

    if (!trimmed) continue;
    // Skip badge-only lines, HTML-only lines, tables, horizontal rules
    if (/^(\[!\[|!\[|<img|<a |<div|<p |<\/|---|\*\*\*|\|)/.test(trimmed)) continue;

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

    if (/^[-*+]\s+/.test(trimmed) && features.length < 12) {
      const clean = stripMarkdown(trimmed);
      if (clean.length >= 8 && !/^https?:\/\//i.test(clean)) {
        features.push(clean);
      }
    }
  }

  return {
    title,
    tagline,
    features,
    commands,
    cjkRatio: countCjkRatio(readmeText.slice(0, 6000)),
  };
}

function scanRepoStructure(repoDir) {
  const directories = [];
  const langCounts = new Map();
  let fileCount = 0;

  let topEntries = [];
  try {
    topEntries = fs.readdirSync(repoDir, { withFileTypes: true });
  } catch {
    return { directories: [], languages: [], fileCount: 0 };
  }

  const walk = (dir, depth) => {
    if (depth > 2 || fileCount > 300) return;
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (fileCount > 300) break;
      if (entry.isDirectory()) {
        if (IGNORED_DIRS.has(entry.name) || entry.name.startsWith('.')) continue;
        walk(path.join(dir, entry.name), depth + 1);
      } else if (entry.isFile()) {
        fileCount += 1;
        const ext = path.extname(entry.name).toLowerCase();
        const lang = EXT_TO_LANG[ext];
        if (lang && lang !== 'Markdown') {
          langCounts.set(lang, (langCounts.get(lang) || 0) + 1);
        }
      }
    }
  };

  for (const entry of topEntries) {
    if (entry.isDirectory()) {
      if (!IGNORED_DIRS.has(entry.name) && !entry.name.startsWith('.')) {
        directories.push(entry.name);
        walk(path.join(repoDir, entry.name), 1);
      }
    } else if (entry.isFile()) {
      fileCount += 1;
      const ext = path.extname(entry.name).toLowerCase();
      const lang = EXT_TO_LANG[ext];
      if (lang && lang !== 'Markdown') {
        langCounts.set(lang, (langCounts.get(lang) || 0) + 1);
      }
    }
  }

  const languages = [...langCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([lang]) => lang);

  return {
    directories: directories.sort(),
    languages,
    fileCount,
  };
}

function formatDisplayName(name) {
  return name
    .replace(/^@[^/]+\//, '')
    .split(/[-_]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ') || name;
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
  let manifestLicense = '';
  let manifestRepoUrl = '';
  let binCommands = [];
  let scripts = {};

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
      const depCount = pkg.dependencies && typeof pkg.dependencies === 'object'
        ? Object.keys(pkg.dependencies).length
        : 0;
      zeroDeps = depCount === 0;
      if (typeof pkg.bin === 'string') {
        binCommands = [name.replace(/^@[^/]+\//, '')];
      } else if (pkg.bin && typeof pkg.bin === 'object') {
        binCommands = Object.keys(pkg.bin);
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

  const readmeEn = parseReadme(readmeEnText);
  const readmeZh = parseReadme(readmeZhText);

  const structure = scanRepoStructure(absDir);
  if (ecosystem === 'Software' && structure.directories.includes('skills')) {
    ecosystem = 'Agent Skill';
  }

  const gitRemoteUrl = detectGitRemote(absDir);
  const repoUrl = manifestRepoUrl || gitRemoteUrl || `github.com/your-org/${name}`;
  const repoSlug = extractRepoSlug(repoUrl);
  const license = detectLicense(absDir, manifestLicense);
  const language = structure.languages[0] || (ecosystem === 'Agent Skill' ? 'Markdown' : ecosystem);

  const allCommands = [...readmeEn.commands, ...readmeZh.commands];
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
    binCommands,
    scripts: Object.keys(scripts),
    directories: structure.directories,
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

function pickDefaultThemeAndBgm(analysis) {
  const dirs = new Set(analysis.directories);
  if (dirs.has('skills') || analysis.ecosystem === 'Rust' || analysis.ecosystem === 'Go') {
    return { theme: 'cyber-neon', bgm: 'cyber-120' };
  }
  if (analysis.ecosystem === 'Python') {
    return { theme: 'chalk-3b1b', bgm: 'lofi-88' };
  }
  if (analysis.zeroDeps) {
    return { theme: 'candy-pop', bgm: 'pop-128' };
  }
  return { theme: 'sunset-arcade', bgm: 'arcade-136' };
}

function buildFeatureCards(analysis, isZh) {
  const accents = ['#FF3B9A', '#2CF6B3', '#FFD23F', '#60A5FA'];
  const icons = ['⚡', '🧩', '🚀', '🛡️'];
  const rawFeatures = isZh
    ? (analysis.featuresZh.length > 0 ? analysis.featuresZh : analysis.featuresEn)
    : (analysis.featuresEn.length > 0 ? analysis.featuresEn : analysis.featuresZh);

  const cards = [];
  for (const item of rawFeatures) {
    if (cards.length >= 3) break;
    const split = item.split(/[:：—–-]\s+/);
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
      tag: isZh ? `亮点 0${idx + 1}` : `CORE 0${idx + 1}`,
      icon: icons[idx % icons.length],
      accent: accents[idx % accents.length],
    });
  }

  // Enrich with concrete repo facts until we have 4 crisp cards
  const factCards = isZh
    ? [
        analysis.zeroDeps
          ? { title: '零外部依赖', desc: `纯 ${analysis.ecosystem} 实现，秒装即用`, tag: 'ZERO DEPS', icon: '⚡', accent: '#2CF6B3' }
          : { title: `${analysis.ecosystem} 驱动`, desc: `基于 ${analysis.language} 构建，结构清晰`, tag: 'STACK', icon: '🧩', accent: '#2CF6B3' },
        analysis.binCommands.length > 0
          ? { title: '开箱即用 CLI', desc: `内置 ${analysis.binCommands[0]} 命令行工具`, tag: 'CLI', icon: '💻', accent: '#FFD23F' }
          : { title: '模块化目录', desc: `涵盖 ${analysis.directories.slice(0, 3).join(' / ') || 'src'} 核心模块`, tag: 'MODULES', icon: '📦', accent: '#FFD23F' },
        { title: `${analysis.license} 开源协议`, desc: '社区友好，随时复用与二次开发', tag: 'OSS', icon: '🌟', accent: '#60A5FA' },
        { title: '工程化就绪', desc: `${analysis.fileCount} 个源文件，文档与示例齐全`, tag: 'READY', icon: '🚀', accent: '#FF3B9A' },
      ]
    : [
        analysis.zeroDeps
          ? { title: 'Zero Dependencies', desc: `Pure ${analysis.ecosystem} runtime — instant install`, tag: 'ZERO DEPS', icon: '⚡', accent: '#2CF6B3' }
          : { title: `${analysis.ecosystem} Core`, desc: `Clean ${analysis.language} architecture ready to scale`, tag: 'STACK', icon: '🧩', accent: '#2CF6B3' },
        analysis.binCommands.length > 0
          ? { title: 'Ergonomic CLI', desc: `Ships with ready-to-run "${analysis.binCommands[0]}" command`, tag: 'CLI', icon: '💻', accent: '#FFD23F' }
          : { title: 'Modular Layout', desc: `Organized across ${analysis.directories.slice(0, 3).join(', ') || 'src'}`, tag: 'MODULAR', icon: '📦', accent: '#FFD23F' },
        { title: `${analysis.license} Licensed`, desc: 'Open source, auditable, and easy to customize', tag: 'OSS', icon: '🌟', accent: '#60A5FA' },
        { title: 'Production Ready', desc: `${analysis.fileCount} files with docs and examples built in`, tag: 'READY', icon: '🚀', accent: '#FF3B9A' },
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

  const nodes = [];
  if (dirs.has('bin') || analysis.binCommands.length > 0) {
    nodes.push({
      id: 'entry',
      label: analysis.binCommands[0] ? `${analysis.binCommands[0]} CLI` : 'CLI Entry',
      sub: dirs.has('bin') ? 'bin/' : (isZh ? '命令入口' : 'command entry'),
      icon: '⌨️',
      color: colors[0],
    });
  } else if (dirs.has('skills')) {
    nodes.push({
      id: 'entry',
      label: isZh ? 'AI Agent 触发' : 'Agent Trigger',
      sub: 'skills/',
      icon: '🤖',
      color: colors[0],
    });
  } else {
    nodes.push({
      id: 'entry',
      label: isZh ? '配置与输入' : 'Config & Input',
      sub: analysis.ecosystem,
      icon: '📝',
      color: colors[0],
    });
  }

  nodes.push({
    id: 'core',
    label: isZh ? '核心引擎' : 'Core Engine',
    sub: dirs.has('src') ? 'src/' : (dirs.has('lib') ? 'lib/' : analysis.language),
    icon: '⚡',
    color: colors[1],
  });

  if (dirs.has('examples') || dirs.has('assets') || dirs.has('docs') || dirs.has('templates')) {
    const dirLabel = ['examples', 'templates', 'assets', 'docs'].find((d) => dirs.has(d)) || 'docs';
    nodes.push({
      id: 'kit',
      label: isZh ? '模板与资源' : 'Templates & Kit',
      sub: `${dirLabel}/`,
      icon: '🎨',
      color: colors[2],
    });
  } else {
    nodes.push({
      id: 'kit',
      label: isZh ? '工作流集成' : 'Workflow Layer',
      sub: analysis.zeroDeps ? 'zero deps' : 'modular',
      icon: '🔗',
      color: colors[2],
    });
  }

  nodes.push({
    id: 'ship',
    label: dirs.has('tests') || dirs.has('test') ? (isZh ? '验证并交付' : 'Verified Output') : (isZh ? '即刻交付' : 'Ready Output'),
    sub: dirs.has('tests') ? 'tests/' : `${analysis.license} OSS`,
    icon: '🚀',
    color: colors[3],
  });

  const edgeLabels = isZh ? ['解析', '处理', '输出'] : ['invoke', 'process', 'deliver'];
  const edges = [
    { from: nodes[0].id, to: nodes[1].id, label: edgeLabels[0] },
    { from: nodes[1].id, to: nodes[2].id, label: edgeLabels[1] },
    { from: nodes[2].id, to: nodes[3].id, label: edgeLabels[2] },
  ];

  return { nodes, edges };
}

function buildWorkflowScene(analysis, isZh) {
  const hasCli = analysis.binCommands.length > 0 || Boolean(analysis.runCommand);
  if (hasCli) {
    const cmd = truncateText(analysis.runCommand || analysis.installCommand, 44);
    return {
      id: 'workflow-diff',
      type: 'code-diff',
      duration: 4.5,
      transition: 'glitch',
      sfx: ['glitch', { time: 2.0, type: 'sparkle', gain: 0.78 }],
      voiceover: isZh
        ? `告别繁琐的手动配置，一行 ${analysis.displayName} 命令直接搞定全流程！`
        : `Replace manual boilerplate with a single clean ${analysis.displayName} workflow.`,
      caption: isZh
        ? `一行 ${analysis.displayName}，告别繁琐手动流程`
        : `Replace boilerplate with one crisp ${analysis.displayName} command`,
      props: {
        badge: isZh ? '效率对比' : 'BEFORE / AFTER',
        title: isZh ? '从繁琐手动到一行搞定' : 'CLEANER DEVELOPER WORKFLOW',
        filename: analysis.ecosystem.startsWith('Node') ? 'workflow.sh' : 'setup.sh',
        lang: 'bash',
        beforeLines: isZh
          ? [
              '# 旧方式：手动配置 + 重复粘贴上下文',
              'install-heavy-toolchain --deps 240',
              'edit-config-manually --error-prone',
            ]
          : [
              '# Old way: heavy setup & manual glue',
              'install-bloated-deps --packages 200+',
              'glue-scripts-manually --fragile',
            ],
        afterLines: isZh
          ? [
              `# 使用 ${analysis.displayName}：即装即用`,
              analysis.installCommand,
              cmd !== analysis.installCommand ? cmd : '# 完成！自动验证与交付',
            ]
          : [
              `# With ${analysis.displayName}: clean & fast`,
              analysis.installCommand,
              cmd !== analysis.installCommand ? cmd : '# Done! Ready to ship',
            ],
        summary: isZh
          ? (analysis.zeroDeps ? '零依赖 · 秒级启动' : '简洁高效 · 开箱即用')
          : (analysis.zeroDeps ? '0 deps · Instant startup' : 'Clean · Fast · Repeatable'),
      },
    };
  }

  return {
    id: 'workflow-steps',
    type: 'timeline-steps',
    duration: 4.5,
    transition: 'pop-zoom',
    sfx: ['pop', { time: 2.2, type: 'sparkle', gain: 0.78 }],
    voiceover: isZh
      ? `三步上手 ${analysis.displayName}：安装项目、运行核心流程、直接交付成果。`
      : `Get started with ${analysis.displayName} in three fast steps: install, run, and ship.`,
    caption: isZh ? '三步上手：安装 · 运行 · 交付' : 'Three steps: Install · Run · Ship',
    props: {
      badge: isZh ? '快速路径' : '3-STEP ROADMAP',
      title: isZh ? '三步极速上手' : 'SHIP IN 3 STEPS',
      subtitle: truncateText(isZh ? analysis.taglineZh : analysis.taglineEn, 58),
      steps: isZh
        ? [
            { step: '01', title: '一键获取', desc: analysis.installCommand, icon: '📦', accent: '#FFD23F' },
            { step: '02', title: '即刻运行', desc: analysis.runCommand, icon: '⚡', accent: '#2CF6B3' },
            { step: '03', title: '开源交付', desc: `${analysis.license} 协议，轻松集成到项目`, icon: '🚀', accent: '#FF3B9A' },
          ]
        : [
            { step: '01', title: 'Install', desc: analysis.installCommand, icon: '📦', accent: '#FFD23F' },
            { step: '02', title: 'Run', desc: analysis.runCommand, icon: '⚡', accent: '#2CF6B3' },
            { step: '03', title: 'Ship', desc: `${analysis.license} licensed and ready for production`, icon: '🚀', accent: '#FF3B9A' },
          ],
    },
  };
}

export function generateStoryboardFromRepo(
  repoDir,
  { aspect = '9:16', theme, bgm, lang = 'en' } = {},
) {
  const analysis = analyzeRepo(repoDir);

  const resolvedAspect = Object.prototype.hasOwnProperty.call(ASPECT_PRESETS, aspect) ? aspect : '9:16';
  const defaults = pickDefaultThemeAndBgm(analysis);
  const resolvedTheme = theme && VALID_THEMES.includes(theme) ? theme : defaults.theme;
  const resolvedBgm = bgm && VALID_BGMS.includes(bgm) ? bgm : defaults.bgm;

  const resolvedLang =
    lang === 'zh'
      ? 'zh'
      : lang === 'auto'
        ? (analysis.cjkRatio >= 0.2 ? 'zh' : 'en')
        : 'en';
  const isZh = resolvedLang === 'zh';

  const tagline = truncateText(isZh ? analysis.taglineZh : analysis.taglineEn, 74);
  const cards = buildFeatureCards(analysis, isZh);
  const flow = buildArchitectureFlow(analysis, isZh);
  const workflowScene = buildWorkflowScene(analysis, isZh);
  const dirSummary = analysis.directories.slice(0, 4).join(' · ') || 'src';
  const badgeMeta = [
    analysis.zeroDeps ? (isZh ? '零依赖' : 'ZERO DEPS') : analysis.ecosystem.toUpperCase(),
    analysis.version ? `v${analysis.version}` : analysis.license.toUpperCase(),
  ].join(' · ');

  const storyboard = {
    meta: {
      title: `${analysis.displayName} — ${truncateText(tagline, 48)}`,
      aspect: resolvedAspect,
      fps: 30,
      theme: resolvedTheme,
      bgm: resolvedBgm,
      voice: isZh ? 'zh-CN-YunxiNeural' : 'en-US-AndrewNeural',
      voiceRate: isZh ? '+16%' : '+12%',
      showCaptions: true,
      showWaveform: true,
      showProgress: true,
      brand: analysis.name,
    },
    scenes: [
      {
        id: 'hook',
        type: 'hook-burst',
        duration: 3.5,
        transition: 'none',
        sfx: ['drop', 'pop'],
        voiceover: isZh
          ? `认识一下 ${analysis.displayName}！${tagline}`
          : `Meet ${analysis.displayName}! ${tagline}`,
        caption: isZh
          ? `${analysis.displayName}：${truncateText(tagline, 36)}`
          : `${analysis.displayName}: ${truncateText(tagline, 46)}`,
        props: {
          badge: badgeMeta,
          headline: isZh
            ? `${analysis.displayName.toUpperCase()} 开源利器`
            : `${analysis.displayName.toUpperCase()}`,
          subheadline: tagline,
          stickers: ['⚡', '🚀', '✨', '🔥'],
        },
      },
      {
        id: 'highlights',
        type: 'bento-cards',
        duration: 4.5,
        transition: 'pop-zoom',
        sfx: ['pop', 'boing', { time: 2.2, type: 'sparkle', gain: 0.72 }],
        voiceover: isZh
          ? `它具备四大核心亮点：${cards.slice(0, 3).map((c) => c.title).join('、')}，开箱即用！`
          : `Built around ${cards.slice(0, 3).map((c) => c.title).join(', ')}, and ready out of the box.`,
        caption: cards.slice(0, 3).map((c) => c.title).join(' · '),
        props: {
          title: isZh ? '核心亮点一览' : 'WHY DEVELOPERS LOVE IT',
          subtitle: isZh
            ? `${analysis.ecosystem} · ${analysis.license} 开源项目`
            : `${analysis.ecosystem} · ${analysis.license} Open Source`,
          cards,
        },
      },
      {
        id: 'architecture',
        type: 'vector-flow',
        duration: 4.5,
        transition: 'wipe-slide',
        sfx: ['whoosh', 'ding'],
        voiceover: isZh
          ? `架构清晰直观，从入口一路流畅贯通到交付输出。`
          : `A clean modular pipeline connects entry, core engine, and verified output seamlessly.`,
        caption: flow.nodes.map((n) => n.label).join(' -> '),
        props: {
          title: isZh ? '清晰模块化架构' : 'CLEAN ARCHITECTURE FLOW',
          subtitle: isZh ? `仓库模块：${dirSummary}` : `Modules: ${dirSummary}`,
          nodes: flow.nodes,
          edges: flow.edges,
        },
      },
      workflowScene,
      {
        id: 'quickstart',
        type: 'terminal-pop',
        duration: 4.25,
        transition: 'flash-drop',
        sfx: ['click', { time: 2.4, type: 'sparkle', gain: 0.8 }, 'ding'],
        voiceover: isZh
          ? `只需一条命令即可在本地快速启动，马上体验！`
          : `Run one command in your terminal and see it spring to life immediately.`,
        caption: isZh
          ? `终端执行：${truncateText(analysis.installCommand, 38)}`
          : `Run: ${truncateText(analysis.installCommand, 46)}`,
        props: {
          badge: isZh ? '快速开始' : 'QUICK START',
          title: `${analysis.name} — shell`,
          command: analysis.installCommand,
          lines: isZh
            ? [
                { text: `✔ 已加载 ${analysis.displayName}${analysis.version ? ` v${analysis.version}` : ''}`, tone: 'success' },
                { text: `⚡ 技术栈：${analysis.ecosystem} (${dirSummary})`, tone: 'info' },
                { text: `🚀 推荐命令：${analysis.runCommand}`, tone: 'accent' },
              ]
            : [
                { text: `✔ Loaded ${analysis.displayName}${analysis.version ? ` v${analysis.version}` : ''}`, tone: 'success' },
                { text: `⚡ Stack: ${analysis.ecosystem} (${dirSummary})`, tone: 'info' },
                { text: `🚀 Next: ${analysis.runCommand}`, tone: 'accent' },
              ],
          successPill: isZh ? '准备就绪' : 'READY TO SHIP',
          confetti: true,
        },
      },
      {
        id: 'finale',
        type: 'cta-finale',
        duration: 4.0,
        transition: 'pop-zoom',
        sfx: ['sparkle', 'ding'],
        voiceover: isZh
          ? `项目完全开源，欢迎去 GitHub 点个 Star 试试看！`
          : `${analysis.displayName} is open source. Star the repo and try it on your next project!`,
        caption: isZh
          ? `开源仓库：${analysis.repoUrl}`
          : `Open source at ${analysis.repoUrl}`,
        props: {
          title: analysis.displayName,
          subtitle: truncateText(tagline, 62),
          command: analysis.installCommand,
          badges: [
            analysis.license,
            analysis.zeroDeps ? (isZh ? '零依赖' : 'Zero Deps') : analysis.language,
            analysis.version ? `v${analysis.version}` : (isZh ? '开源免费' : 'Open Source'),
          ],
          repo: analysis.repoUrl,
          cta: isZh ? '点个 Star · 马上体验！' : 'Star on GitHub & Try It Now!',
        },
      },
    ],
  };

  const check = validateStoryboard(storyboard);
  if (!check.valid) {
    throw new Error(`Generated invalid storyboard for ${repoDir}: ${check.errors.join('; ')}`);
  }

  return storyboard;
}
