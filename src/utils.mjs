import fs from 'node:fs';
import fsPromises from 'node:fs/promises';
import path from 'node:path';

const MIME_TYPES = Object.freeze({
  '.html': 'text/html; charset=utf-8', '.mjs': 'application/javascript; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.webp': 'image/webp', '.gif': 'image/gif', '.wav': 'audio/wav',
  '.mp3': 'audio/mpeg', '.mp4': 'video/mp4', '.woff2': 'font/woff2',
  '.woff': 'font/woff', '.ttf': 'font/ttf', '.otf': 'font/otf',
});

export const getMimeType = (filePath) =>
  MIME_TYPES[path.extname(filePath).toLowerCase()] || 'application/octet-stream';

function isLexicallyInside(rootDir, targetPath) {
  const rel = path.relative(rootDir, targetPath);
  return rel !== '' && rel !== '..' && !rel.startsWith(`..${path.sep}`) && !path.isAbsolute(rel);
}

export function isInsideDir(rootDir, targetPath) {
  const absRoot = path.resolve(rootDir);
  const absTarget = path.resolve(targetPath);
  if (!isLexicallyInside(absRoot, absTarget)) return false;

  let realRoot;
  try {
    realRoot = fs.realpathSync(absRoot);
  } catch {
    return true;
  }

  try {
    const realTarget = fs.realpathSync(absTarget);
    return isLexicallyInside(realRoot, realTarget);
  } catch {
    try {
      if (fs.lstatSync(absTarget).isSymbolicLink()) return false;
    } catch {}
    let cur = path.dirname(absTarget);
    while (cur && cur !== absRoot && isLexicallyInside(absRoot, cur)) {
      try {
        const realCur = fs.realpathSync(cur);
        return realCur === realRoot || isLexicallyInside(realRoot, realCur);
      } catch {
        try {
          if (fs.lstatSync(cur).isSymbolicLink()) return false;
        } catch {}
        const parent = path.dirname(cur);
        if (parent === cur) break;
        cur = parent;
      }
    }
    return true;
  }
}

export function resolveSafeFile(rootDir, relPath) {
  if (!relPath || typeof relPath !== 'string' || relPath.includes('\0')) return null;
  const absRoot = path.resolve(rootDir);
  const candidate = path.resolve(absRoot, relPath);
  try {
    return isInsideDir(absRoot, candidate) && fs.statSync(candidate).isFile() ? candidate : null;
  } catch { return null; }
}

export function resolveAssetPath(baseDir, rawRelPath) {
  let decoded;
  try { decoded = decodeURIComponent(rawRelPath); } catch { return null; }
  const trimmed = decoded.includes('\0') ? '' : decoded.replace(/^[/\\]+/, '');
  return trimmed ? (resolveSafeFile(baseDir, trimmed) || resolveSafeFile(baseDir, path.join('assets', trimmed))) : null;
}

export async function safeRemoveDir(dirPath, maxRetries = 8, retryDelay = 200) {
  if (!dirPath) return;
  try { await fsPromises.rm(dirPath, { recursive: true, force: true, maxRetries, retryDelay }); } catch {}
}

export function findInPath(names) {
  const dirs = (process.env.PATH || process.env.Path || '').split(path.delimiter).filter(Boolean);
  for (const dir of dirs) {
    for (const name of names) {
      const candidate = path.join(dir, name);
      try { if (fs.statSync(candidate).isFile()) return candidate; } catch {}
    }
  }
  return null;
}

function parseByteRange(rangeHeader, size) {
  if (typeof rangeHeader !== 'string') return null;
  const trimmed = rangeHeader.trim();
  const match = /^bytes=(\d*)-(\d*)$/i.exec(trimmed);
  if (!match) return { invalid: true };
  const [, rawStart, rawEnd] = match;
  if (size === 0 || (rawStart === '' && rawEnd === '')) return { invalid: true };

  let start;
  let end;
  if (rawStart === '') {
    const suffix = Number(rawEnd);
    if (!Number.isSafeInteger(suffix) || suffix <= 0) return { invalid: true };
    start = Math.max(0, size - suffix);
    end = size - 1;
  } else {
    start = Number(rawStart);
    end = rawEnd === '' ? size - 1 : Number(rawEnd);
    if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end)) return { invalid: true };
    if (start < 0 || start >= size || start > end) return { invalid: true };
    if (end >= size) end = size - 1;
  }
  return { start, end };
}

export function sendFile(req, res, filePath) {
  try {
    const stat = fs.statSync(filePath);
    const contentType = getMimeType(filePath);
    const rangeHeader = req?.headers?.range;

    if (rangeHeader != null && String(rangeHeader).trim() !== '') {
      const parsed = parseByteRange(String(rangeHeader), stat.size);
      if (parsed?.invalid) {
        res.writeHead(416, {
          'Content-Range': `bytes */${stat.size}`,
          'Accept-Ranges': 'bytes',
          'Cache-Control': 'no-store',
        });
        return res.end();
      }
      const { start, end } = parsed;
      res.writeHead(206, {
        'Content-Type': contentType,
        'Content-Length': end - start + 1,
        'Content-Range': `bytes ${start}-${end}/${stat.size}`,
        'Accept-Ranges': 'bytes',
        'Cache-Control': 'no-store',
      });
      if (req?.method === 'HEAD') return res.end();
      const stream = fs.createReadStream(filePath, { start, end });
      stream.on('error', () => {
        if (!res.headersSent) res.writeHead(500);
        res.end();
      });
      return stream.pipe(res);
    }

    res.writeHead(200, {
      'Content-Type': contentType,
      'Content-Length': stat.size,
      'Accept-Ranges': 'bytes',
      'Cache-Control': 'no-store',
    });
    if (req?.method === 'HEAD') return res.end();
    const stream = fs.createReadStream(filePath);
    stream.on('error', () => {
      if (!res.headersSent) res.writeHead(500);
      res.end();
    });
    stream.pipe(res);
  } catch {
    if (!res.headersSent) res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Internal Server Error');
  }
}
