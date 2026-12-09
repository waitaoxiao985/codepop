import fs from 'node:fs';
import fsPromises from 'node:fs/promises';
import path from 'node:path';

const MIME_TYPES = Object.freeze({
  '.html': 'text/html; charset=utf-8', '.mjs': 'application/javascript; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.webp': 'image/webp', '.gif': 'image/gif', '.wav': 'audio/wav',
  '.mp3': 'audio/mpeg', '.mp4': 'video/mp4', '.woff2': 'font/woff2', '.ttf': 'font/ttf',
});

export const getMimeType = (filePath) =>
  MIME_TYPES[path.extname(filePath).toLowerCase()] || 'application/octet-stream';

export function isInsideDir(rootDir, targetPath) {
  const rel = path.relative(rootDir, targetPath);
  return rel !== '' && !rel.startsWith('..') && !path.isAbsolute(rel);
}

export function resolveSafeFile(rootDir, relPath) {
  if (!relPath || relPath.includes('\0')) return null;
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

export function sendFile(req, res, filePath) {
  try {
    const stat = fs.statSync(filePath);
    res.writeHead(200, { 'Content-Type': getMimeType(filePath), 'Content-Length': stat.size, 'Cache-Control': 'no-store' });
    if (req.method === 'HEAD') return res.end();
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
