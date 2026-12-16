#!/usr/bin/env node
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import process from 'node:process';

const MAX_PACK_BYTES = 2 * 1024 * 1024;

const ROOT = process.cwd();
const PACKAGE_PATH = path.join(ROOT, 'package.json');
const CHANGELOG_PATH = path.join(ROOT, 'CHANGELOG.md');

const USAGE = `Usage:
  node scripts/release.mjs <patch|minor|major|X.Y.Z> [--dry-run] [--skip-test]

Examples:
  npm run release -- patch
  npm run release -- minor --dry-run
  npm run release -- 1.2.3 --skip-test
`;

function log(message) {
  console.log(message);
}

function fail(message) {
  console.error(`ERROR: ${message}`);
  process.exit(1);
}

function parseArgs(argv) {
  const options = { action: '', dryRun: false, skipTest: false, help: false };

  for (const arg of argv) {
    if (arg === '--dry-run') {
      options.dryRun = true;
    } else if (arg === '--skip-test') {
      options.skipTest = true;
    } else if (arg === '--help' || arg === '-h') {
      options.help = true;
    } else if (arg.startsWith('-')) {
      fail(`unknown option "${arg}".\n\n${USAGE}`);
    } else if (options.action) {
      fail(`unexpected argument "${arg}". Only one version action is allowed.\n\n${USAGE}`);
    } else {
      options.action = arg;
    }
  }

  return options;
}

function parseSemver(input) {
  const match = /^v?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?$/.exec(String(input).trim());
  if (!match) return null;

  return {
    major: Number(match[1]),
    minor: Number(match[2]),
    patch: Number(match[3]),
    prerelease: match[4] || '',
  };
}

function formatSemver(version) {
  const core = `${version.major}.${version.minor}.${version.patch}`;
  return version.prerelease ? `${core}-${version.prerelease}` : core;
}

function compareSemver(a, b) {
  for (const key of ['major', 'minor', 'patch']) {
    if (a[key] !== b[key]) return a[key] - b[key];
  }

  if (a.prerelease === b.prerelease) return 0;
  if (!a.prerelease) return 1;
  if (!b.prerelease) return -1;

  const left = a.prerelease.split('.');
  const right = b.prerelease.split('.');
  const length = Math.max(left.length, right.length);

  for (let index = 0; index < length; index += 1) {
    const leftPart = left[index];
    const rightPart = right[index];
    if (leftPart === undefined) return -1;
    if (rightPart === undefined) return 1;
    if (leftPart === rightPart) continue;

    const leftNumber = /^\d+$/.test(leftPart) ? Number(leftPart) : null;
    const rightNumber = /^\d+$/.test(rightPart) ? Number(rightPart) : null;
    if (leftNumber !== null && rightNumber !== null) return leftNumber - rightNumber;
    if (leftNumber !== null) return -1;
    if (rightNumber !== null) return 1;
    return leftPart < rightPart ? -1 : 1;
  }

  return 0;
}

function nextVersion(current, action) {
  if (action === 'patch') {
    return {
      major: current.major,
      minor: current.minor,
      patch: current.prerelease ? current.patch : current.patch + 1,
      prerelease: '',
    };
  }
  if (action === 'minor') {
    return {
      major: current.major,
      minor: current.minor + (current.patch !== 0 || !current.prerelease ? 1 : 0),
      patch: 0,
      prerelease: '',
    };
  }
  if (action === 'major') {
    return {
      major: current.major + (current.minor !== 0 || current.patch !== 0 || !current.prerelease ? 1 : 0),
      minor: 0,
      patch: 0,
      prerelease: '',
    };
  }

  const explicit = parseSemver(action);
  if (!explicit) {
    fail(`invalid version action "${action}". Use patch, minor, major, or an explicit X.Y.Z version.`);
  }
  if (compareSemver(explicit, current) <= 0) {
    fail(`version ${formatSemver(explicit)} must be greater than the current version ${formatSemver(current)}.`);
  }

  return explicit;
}

function capture(command, args) {
  const result = spawnSync(command, args, { cwd: ROOT, encoding: 'utf8' });
  if (result.error) fail(`failed to run ${command}: ${result.error.message}`);
  return result;
}

function gitStatus() {
  const result = capture('git', ['status', '--porcelain']);
  if (result.status !== 0) {
    fail(`git status failed: ${(result.stderr || '').trim() || `exit code ${result.status}`}`);
  }
  return result.stdout.trim();
}

function currentBranch() {
  const result = capture('git', ['branch', '--show-current']);
  return result.status === 0 ? result.stdout.trim() : '';
}

function tagExists(tag) {
  const result = capture('git', ['rev-parse', '-q', '--verify', `refs/tags/${tag}`]);
  return result.status === 0;
}

function runGit(args) {
  const result = spawnSync('git', args, { cwd: ROOT, stdio: 'inherit' });
  if (result.error) fail(`failed to run git: ${result.error.message}`);
  if (result.status !== 0) {
    fail(`git ${args.join(' ')} failed with exit code ${result.status}.`);
  }
}

function collectMjsFiles(dirs) {
  const files = [];
  const walk = (dir) => {
    if (!existsSync(dir)) return;
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.isFile() && entry.name.endsWith('.mjs')) files.push(full);
    }
  };
  for (const rel of dirs) walk(path.join(ROOT, rel));
  return files.sort();
}

function runNpm(args, { captureOutput = false } = {}) {
  const result = spawnSync('npm', args, {
    cwd: ROOT,
    encoding: captureOutput ? 'utf8' : undefined,
    stdio: captureOutput ? ['ignore', 'pipe', 'pipe'] : 'inherit',
    shell: process.platform === 'win32',
  });
  if (result.error) fail(`failed to start npm ${args.join(' ')}: ${result.error.message}`);
  if (result.status !== 0) {
    const detail = captureOutput ? `: ${(result.stderr || result.stdout || '').trim()}` : '';
    fail(`npm ${args.join(' ')} failed with exit code ${result.status}${detail}`);
  }
  return result;
}

function runPreReleaseChecks(pkg, { skipTest = false } = {}) {
  // 1. Recursive syntax check across bin/, src/, scripts/
  const mjsFiles = collectMjsFiles(['bin', 'src', 'scripts']);
  for (const file of mjsFiles) {
    const res = spawnSync(process.execPath, ['--check', file], { cwd: ROOT, stdio: 'inherit' });
    if (res.error) fail(`failed to syntax-check ${file}: ${res.error.message}`);
    if (res.status !== 0) fail(`syntax check failed for ${path.relative(ROOT, file)}.`);
  }
  log(`      Syntax check passed (${mjsFiles.length} .mjs files).`);

  // 2. Zero npm dependencies invariant
  const depKeys = Object.keys(pkg.dependencies || {});
  if (depKeys.length > 0) {
    fail(`package.json "dependencies" must be {} (found: ${depKeys.join(', ')}).`);
  }
  log('      Zero-dependency check passed ("dependencies": {}).');

  // 3. Bundled examples validation
  runNpm(['run', 'validate:examples']);

  // 4. Tarball size budget (< 2 MB)
  const packRes = runNpm(['pack', '--dry-run', '--json'], { captureOutput: true });
  let packInfo;
  try {
    const parsed = JSON.parse(packRes.stdout);
    packInfo = Array.isArray(parsed) ? parsed[0] : parsed;
  } catch (error) {
    fail(`could not parse npm pack --dry-run --json output: ${error.message}`);
  }
  if (!Number.isFinite(packInfo?.size)) {
    fail('npm pack --dry-run --json did not report a tarball size.');
  }
  if (packInfo.size >= MAX_PACK_BYTES) {
    fail(`npm pack tarball size ${(packInfo.size / (1024 * 1024)).toFixed(2)} MB exceeds 2 MB limit.`);
  }
  log(`      Tarball size check passed (${(packInfo.size / 1024).toFixed(1)} KB < 2048 KB).`);

  // 5. Full test suite
  if (!skipTest) {
    runNpm(['test']);
  }
}

function today() {
  const date = new Date();
  const pad = (value) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function updateChangelog(content, version, date) {
  const eol = content.includes('\r\n') ? '\r\n' : '\n';
  const lines = content.split(/\r?\n/);
  const heading = `## [${version}] - ${date}`;
  const unreleasedIndex = lines.findIndex((line) => /^##\s+\[Unreleased\]\s*$/.test(line));

  if (unreleasedIndex !== -1) {
    const block = ['## [Unreleased]', '', heading];
    if (lines[unreleasedIndex + 1] === undefined || lines[unreleasedIndex + 1].trim() !== '') {
      block.push('');
    }
    lines.splice(unreleasedIndex, 1, ...block);
    return { content: lines.join(eol), mode: 'moved Unreleased section' };
  }

  const titleIndex = lines.findIndex((line) => /^#\s+Changelog\s*$/.test(line.trim()));
  if (titleIndex === -1) {
    fail('CHANGELOG.md must contain a "# Changelog" heading.');
  }

  let insertIndex = lines.findIndex((line, index) => index > titleIndex && /^##\s+/.test(line.trim()));
  if (insertIndex === -1) insertIndex = lines.length;

  const block = ['## [Unreleased]', '', heading, ''];
  if (insertIndex > 0 && lines[insertIndex - 1].trim() !== '') {
    block.unshift('');
  }
  lines.splice(insertIndex, 0, ...block);

  return { content: lines.join(eol), mode: 'inserted a new version section' };
}

function main() {
  const options = parseArgs(process.argv.slice(2));
  if (options.help) {
    log(USAGE.trimEnd());
    return;
  }
  if (!options.action) {
    console.error(USAGE.trimEnd());
    process.exit(1);
  }

  let packageText;
  let pkg;
  try {
    packageText = readFileSync(PACKAGE_PATH, 'utf8');
    pkg = JSON.parse(packageText);
  } catch (error) {
    fail(`could not read package.json: ${error.message}`);
  }

  const current = parseSemver(pkg.version);
  if (!current) fail(`package.json has an invalid version "${pkg.version}".`);

  const next = nextVersion(current, options.action);
  const version = formatSemver(next);
  const tag = `v${version}`;
  const date = today();

  log(`CodePop release${options.dryRun ? ' (dry run)' : ''}`);
  log(`Current version: ${formatSemver(current)}`);
  log(`Next version:    ${version}`);

  const status = gitStatus();
  const branch = currentBranch();
  const branchLabel = branch || 'detached HEAD';

  if (status) {
    const changedPaths = status.split(/\r?\n/).filter(Boolean);
    if (options.dryRun) {
      log(`[1/7] Workspace is dirty (${changedPaths.length} path(s)); a real release would abort here.`);
    } else {
      fail(`workspace is not clean. Commit or stash these changes first:\n${status}`);
    }
  } else {
    log(`[1/7] Workspace is clean (branch: ${branchLabel}).`);
  }

  if (branch !== 'main') {
    const label = branch || 'detached HEAD';
    if (options.dryRun) {
      log(`      Warning: a real release must run from main, but the current branch is ${label}.`);
    } else {
      fail(`release must run from the main branch (current: ${label}).`);
    }
  }
  if (tagExists(tag)) fail(`tag ${tag} already exists.`);

  let changelogText;
  try {
    changelogText = readFileSync(CHANGELOG_PATH, 'utf8');
  } catch (error) {
    fail(`could not read CHANGELOG.md: ${error.message}`);
  }

  const changelog = updateChangelog(changelogText, version, date);
  const nextPackageText = `${JSON.stringify({ ...pkg, version }, null, 2)}\n`;

  if (options.dryRun) {
    log(`[2/7] Would run pre-release checks: recursive syntax check, zero-dep check, npm run validate:examples, npm pack < 2 MB, and npm test${options.skipTest ? ' (npm test skipped by --skip-test)' : ''}`);
    log(`[3/7] Would update package.json: ${formatSemver(current)} -> ${version}`);
    log(`[4/7] Would update CHANGELOG.md (${changelog.mode}): add "${`## [${version}] - ${date}`}" and keep an empty "## [Unreleased]".`);
    log('[5/7] Would stage package.json, CHANGELOG.md and skills/codepop/VERSION, then commit:');
    log(`      git add package.json CHANGELOG.md skills/codepop/VERSION`);
    log(`      git commit -m "chore(release): ${tag}"`);
    log(`[6/7] Would create annotated tag: git tag -a ${tag} -m "CodePop ${tag}"`);
    log('[7/7] Would push: git push origin main --follow-tags');
    log('Dry run complete; no files were changed.');
    return;
  }

  log(`[2/7] Running pre-release checks${options.skipTest ? ' (skipping npm test)' : ''}...`);
  runPreReleaseChecks(pkg, { skipTest: options.skipTest });

  log(`[3/7] Updating package.json: ${formatSemver(current)} -> ${version}`);
  writeFileSync(PACKAGE_PATH, nextPackageText, 'utf8');

  log(`[4/7] Updating CHANGELOG.md (${changelog.mode})`);
  writeFileSync(CHANGELOG_PATH, changelog.content, 'utf8');
  // Keep the bundled skill's pinned engine version in lockstep.
  writeFileSync(path.join(ROOT, 'skills', 'codepop', 'VERSION'), `${version}\n`, 'utf8');

  log('[5/7] Committing release files...');
  runGit(['add', 'package.json', 'CHANGELOG.md', 'skills/codepop/VERSION']);
  runGit(['commit', '-m', `chore(release): ${tag}`]);

  log(`[6/7] Creating annotated tag ${tag}...`);
  runGit(['tag', '-a', tag, '-m', `CodePop ${tag}`]);

  log('[7/7] Pushing main with tags...');
  runGit(['push', 'origin', 'main', '--follow-tags']);

  log(`Done. Pushed ${tag}; GitHub Actions will create the release.`);
}

main();
