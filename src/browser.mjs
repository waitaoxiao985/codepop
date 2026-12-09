import fs from 'node:fs';
import fsPromises from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';

function findInPath(names) {
  const pathEnv = process.env.PATH || process.env.Path || '';
  if (!pathEnv) return null;
  const dirs = pathEnv.split(path.delimiter).filter(Boolean);
  for (const dir of dirs) {
    for (const name of names) {
      const candidate = path.join(dir, name);
      try {
        if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
          return candidate;
        }
      } catch {
        // ignore inaccessible PATH entries
      }
    }
  }
  return null;
}

export function findBrowserExecutable() {
  const envBrowser = process.env.CODEPOP_BROWSER;
  if (envBrowser && fs.existsSync(envBrowser)) {
    return envBrowser;
  }

  const candidates = [];

  if (process.platform === 'win32') {
    const localAppData = process.env.LOCALAPPDATA || '';
    candidates.push(
      'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
      'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
      'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
      'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    );
    if (localAppData) {
      candidates.push(
        path.join(localAppData, 'Google', 'Chrome', 'Application', 'chrome.exe'),
        path.join(localAppData, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
        path.join(localAppData, 'Chromium', 'Application', 'chrome.exe'),
      );
    }
  } else if (process.platform === 'darwin') {
    candidates.push(
      '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
      '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
      '/Applications/Chromium.app/Contents/MacOS/Chromium',
    );
  } else {
    candidates.push(
      '/usr/bin/google-chrome',
      '/usr/bin/google-chrome-stable',
      '/usr/bin/chromium',
      '/usr/bin/chromium-browser',
      '/usr/bin/microsoft-edge',
      '/snap/bin/chromium',
    );
  }

  for (const candidate of candidates) {
    try {
      if (candidate && fs.existsSync(candidate)) {
        return candidate;
      }
    } catch {
      // ignore stat errors
    }
  }

  if (process.platform === 'win32') {
    return findInPath(['msedge.exe', 'chrome.exe']);
  }
  return findInPath(['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', 'microsoft-edge']);
}

function waitForWebSocketOpen(ws, timeoutMs = 15000) {
  return new Promise((resolve, reject) => {
    if (ws.readyState === WebSocket.OPEN) {
      resolve();
      return;
    }

    const timer = setTimeout(() => {
      cleanup();
      reject(new Error(`Timed out connecting to CDP WebSocket after ${timeoutMs}ms`));
    }, timeoutMs);

    const onOpen = () => {
      cleanup();
      resolve();
    };

    const onError = (event) => {
      cleanup();
      const reason = event?.message || event?.error?.message || 'WebSocket connection error';
      reject(new Error(`CDP WebSocket error: ${reason}`));
    };

    const onClose = () => {
      cleanup();
      reject(new Error('CDP WebSocket closed before opening'));
    };

    const cleanup = () => {
      clearTimeout(timer);
      ws.removeEventListener('open', onOpen);
      ws.removeEventListener('error', onError);
      ws.removeEventListener('close', onClose);
    };

    ws.addEventListener('open', onOpen);
    ws.addEventListener('error', onError);
    ws.addEventListener('close', onClose);
  });
}

async function safeRemoveDir(dirPath) {
  if (!dirPath) return;
  try {
    await fsPromises.rm(dirPath, {
      recursive: true,
      force: true,
      maxRetries: 8,
      retryDelay: 200,
    });
  } catch {
    // Best-effort cleanup on Windows where Edge child helpers may release locks slightly later
  }
}

function terminateChildProcess(proc) {
  return new Promise((resolve) => {
    if (!proc || proc.exitCode !== null || proc.signalCode !== null) {
      resolve();
      return;
    }

    let settled = false;
    const done = () => {
      if (!settled) {
        settled = true;
        clearTimeout(killTimer);
        clearTimeout(giveUpTimer);
        resolve();
      }
    };

    proc.once('exit', done);

    try {
      proc.kill('SIGTERM');
    } catch {
      // ignore
    }

    const killTimer = setTimeout(() => {
      if (proc.exitCode === null && proc.signalCode === null) {
        if (process.platform === 'win32' && proc.pid) {
          try {
            const killer = spawn('taskkill', ['/PID', String(proc.pid), '/T', '/F'], {
              stdio: 'ignore',
              windowsHide: true,
            });
            killer.on('error', () => {
              try { proc.kill('SIGKILL'); } catch { /* ignore */ }
            });
          } catch {
            try { proc.kill('SIGKILL'); } catch { /* ignore */ }
          }
        } else {
          try {
            proc.kill('SIGKILL');
          } catch {
            // ignore
          }
        }
      }
    }, 800);

    const giveUpTimer = setTimeout(done, 4000);
  });
}

export class CdpBrowser {
  constructor({ proc, ws, userDataDir, wsUrl }) {
    this._proc = proc;
    this._ws = ws;
    this._userDataDir = userDataDir;
    this.wsUrl = wsUrl;
    this._nextId = 1;
    this._pending = new Map();
    this._sessionListeners = new Map();
    this._closed = false;

    this._onMessage = (event) => {
      let text;
      if (typeof event.data === 'string') {
        text = event.data;
      } else if (event.data instanceof ArrayBuffer) {
        text = Buffer.from(event.data).toString('utf8');
      } else if (ArrayBuffer.isView(event.data)) {
        text = Buffer.from(event.data.buffer, event.data.byteOffset, event.data.byteLength).toString('utf8');
      } else {
        text = String(event.data);
      }

      let msg;
      try {
        msg = JSON.parse(text);
      } catch {
        return;
      }

      if (msg.id !== undefined) {
        const entry = this._pending.get(msg.id);
        if (!entry) return;
        this._pending.delete(msg.id);
        clearTimeout(entry.timer);
        if (msg.error) {
          entry.reject(new Error(`CDP ${entry.method} failed (${msg.error.code}): ${msg.error.message}`));
        } else {
          entry.resolve(msg.result ?? {});
        }
        return;
      }

      if (msg.method) {
        const key = msg.sessionId || '__browser__';
        const listeners = this._sessionListeners.get(key);
        if (listeners) {
          for (const listener of [...listeners]) {
            try {
              listener(msg.method, msg.params ?? {});
            } catch {
              // isolate listener errors
            }
          }
        }
      }
    };

    this._onClose = () => {
      this._rejectPending(new Error('CDP WebSocket connection closed'));
    };

    this._ws.addEventListener('message', this._onMessage);
    this._ws.addEventListener('close', this._onClose);
    this._ws.addEventListener('error', this._onClose);
  }

  static async launch({ executablePath, width = 1080, height = 1920, launchTimeoutMs = 20000 } = {}) {
    if (typeof globalThis.WebSocket !== 'function') {
      throw new Error('Node.js built-in globalThis.WebSocket is required (Node v22+/v24+)');
    }

    const execPath = executablePath || findBrowserExecutable();
    if (!execPath) {
      throw new Error(
        'Could not locate Chrome or Edge executable. Install Microsoft Edge or Google Chrome, or set CODEPOP_BROWSER.',
      );
    }

    const userDataDir = await fsPromises.mkdtemp(path.join(os.tmpdir(), 'codepop-cdp-'));
    const args = [
      '--headless=new',
      '--disable-gpu',
      '--no-first-run',
      '--no-default-browser-check',
      '--hide-scrollbars',
      '--mute-audio',
      '--disable-background-timer-throttling',
      '--disable-renderer-backgrounding',
      '--disable-backgrounding-occluded-windows',
      '--disable-ipc-flooding-protection',
      '--disable-dev-shm-usage',
      '--disable-extensions',
      '--disable-sync',
      '--force-color-profile=srgb',
      `--window-size=${width},${height}`,
      '--remote-debugging-port=0',
      `--user-data-dir=${userDataDir}`,
      'about:blank',
    ];

    if (process.platform === 'linux') {
      args.unshift('--no-sandbox', '--disable-setuid-sandbox');
    }

    const proc = spawn(execPath, args, {
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    });

    let wsUrl;
    try {
      wsUrl = await new Promise((resolve, reject) => {
        let output = '';
        let settled = false;

        const finish = (fn, val) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          proc.stderr?.off('data', onData);
          proc.stdout?.off('data', onData);
          proc.off('error', onError);
          proc.off('exit', onExit);
          fn(val);
        };

        const onData = (chunk) => {
          output += chunk.toString('utf8');
          const match = output.match(/DevTools listening on (ws:\/\/[^\s]+)/);
          if (match) {
            finish(resolve, match[1].trim());
          }
        };

        const onError = (err) => {
          finish(reject, new Error(`Failed to spawn browser (${execPath}): ${err.message}`));
        };

        const onExit = (code, signal) => {
          const snippet = output.trim().slice(-600);
          finish(
            reject,
            new Error(`Browser exited before DevTools ready (code=${code}, signal=${signal})${snippet ? `\n${snippet}` : ''}`),
          );
        };

        const timer = setTimeout(() => {
          const snippet = output.trim().slice(-600);
          finish(
            reject,
            new Error(`Timed out waiting for DevTools WebSocket after ${launchTimeoutMs}ms${snippet ? `\n${snippet}` : ''}`),
          );
        }, launchTimeoutMs);

        proc.stderr?.on('data', onData);
        proc.stdout?.on('data', onData);
        proc.once('error', onError);
        proc.once('exit', onExit);
      });

      const ws = new WebSocket(wsUrl);
      await waitForWebSocketOpen(ws, launchTimeoutMs);
      return new CdpBrowser({ proc, ws, userDataDir, wsUrl });
    } catch (err) {
      await terminateChildProcess(proc);
      await safeRemoveDir(userDataDir);
      throw err;
    }
  }

  _rejectPending(err) {
    for (const entry of this._pending.values()) {
      clearTimeout(entry.timer);
      entry.reject(err);
    }
    this._pending.clear();
  }

  send(method, params = {}, sessionId = undefined, options = {}) {
    if (this._closed || this._ws.readyState !== WebSocket.OPEN) {
      return Promise.reject(new Error(`Cannot send CDP command "${method}": browser connection is closed`));
    }

    let resolvedSessionId = sessionId;
    let resolvedOptions = options;
    if (resolvedSessionId && typeof resolvedSessionId === 'object') {
      resolvedOptions = resolvedSessionId;
      resolvedSessionId = undefined;
    }

    const timeoutMs = resolvedOptions?.timeoutMs ?? 30000;
    const id = this._nextId++;
    const payload = resolvedSessionId
      ? { id, method, params, sessionId: resolvedSessionId }
      : { id, method, params };

    return new Promise((resolve, reject) => {
      let timer = null;
      if (Number.isFinite(timeoutMs) && timeoutMs > 0) {
        timer = setTimeout(() => {
          if (!this._pending.has(id)) return;
          this._pending.delete(id);
          reject(new Error(`CDP ${method} timed out after ${timeoutMs}ms`));
        }, timeoutMs);
        timer.unref?.();
      }

      this._pending.set(id, { resolve, reject, method, timer });
      try {
        this._ws.send(JSON.stringify(payload));
      } catch (err) {
        clearTimeout(timer);
        this._pending.delete(id);
        reject(err);
      }
    });
  }

  _addSessionListener(sessionId, listener) {
    const key = sessionId || '__browser__';
    let set = this._sessionListeners.get(key);
    if (!set) {
      set = new Set();
      this._sessionListeners.set(key, set);
    }
    set.add(listener);
    return () => {
      set.delete(listener);
      if (set.size === 0) {
        this._sessionListeners.delete(key);
      }
    };
  }

  async createPage({ width = 1080, height = 1920 } = {}) {
    let targetId;
    try {
      ({ targetId } = await this.send('Target.createTarget', {
        url: 'about:blank',
        newWindow: true,
        width,
        height,
      }));
    } catch {
      ({ targetId } = await this.send('Target.createTarget', { url: 'about:blank' }));
    }
    const { sessionId } = await this.send('Target.attachToTarget', {
      targetId,
      flatten: true,
    });

    const sendPage = (method, params = {}, options = undefined) =>
      this.send(method, params, sessionId, options);

    await sendPage('Page.enable');
    await sendPage('Runtime.enable');
    await sendPage('Emulation.setDeviceMetricsOverride', {
      width,
      height,
      deviceScaleFactor: 1,
      mobile: false,
      screenWidth: width,
      screenHeight: height,
    });
    await sendPage('Page.bringToFront').catch(() => {});

    let pageClosed = false;

    const evaluate = async (expr, { timeoutMs = 30000 } = {}) => {
      const expression = typeof expr === 'function' ? `(${expr.toString()})()` : String(expr);
      const res = await sendPage(
        'Runtime.evaluate',
        {
          expression,
          awaitPromise: true,
          returnByValue: true,
        },
        { timeoutMs },
      );

      if (res.exceptionDetails) {
        const detail =
          res.exceptionDetails.exception?.description ||
          res.exceptionDetails.exception?.value ||
          res.exceptionDetails.text ||
          'Unknown page evaluation error';
        throw new Error(`Page evaluation failed: ${detail}`);
      }

      return res.result?.value;
    };

    const goto = async (url, { timeoutMs = 30000 } = {}) => {
      let resolveLoad;
      let rejectLoad;
      const loadPromise = new Promise((resolve, reject) => {
        resolveLoad = resolve;
        rejectLoad = reject;
      });

      const timer = setTimeout(() => {
        unsubscribe();
        rejectLoad(new Error(`Timed out loading ${url} after ${timeoutMs}ms`));
      }, timeoutMs);

      const unsubscribe = this._addSessionListener(sessionId, (method) => {
        if (method === 'Page.loadEventFired') {
          clearTimeout(timer);
          unsubscribe();
          resolveLoad();
        }
      });

      try {
        const navRes = await sendPage('Page.navigate', { url }, { timeoutMs });
        if (navRes.errorText) {
          clearTimeout(timer);
          unsubscribe();
          throw new Error(`Navigation to ${url} failed: ${navRes.errorText}`);
        }
        await loadPromise;

        // Ensure document.readyState === 'complete' and fonts settle briefly
        await evaluate(
          `(async () => {
          if (document.readyState !== 'complete') {
            await new Promise((r) => window.addEventListener('load', r, { once: true }));
          }
          if (document.fonts && document.fonts.ready) {
            await Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 1500))]);
          }
          return document.readyState;
        })()`,
          { timeoutMs },
        );
      } catch (err) {
        clearTimeout(timer);
        unsubscribe();
        throw err;
      }
    };

    const screenshot = async ({ format = 'jpeg', quality = 94, timeoutMs = 30000 } = {}) => {
      const normalizedFormat = format === 'jpg' ? 'jpeg' : format;
      const params = {
        format: normalizedFormat,
        fromSurface: true,
      };
      if (normalizedFormat === 'jpeg' || normalizedFormat === 'webp') {
        params.quality = quality;
      }
      const { data } = await sendPage('Page.captureScreenshot', params, { timeoutMs });
      return Buffer.from(data, 'base64');
    };

    const close = async () => {
      if (pageClosed) return;
      pageClosed = true;
      this._sessionListeners.delete(sessionId);
      if (!this._closed && this._ws.readyState === WebSocket.OPEN) {
        try {
          await this.send('Target.closeTarget', { targetId }, undefined, { timeoutMs: 2000 });
        } catch {
          // ignore close race
        }
      }
    };

    return {
      targetId,
      sessionId,
      send: sendPage,
      goto,
      evaluate,
      screenshot,
      close,
    };
  }

  async close() {
    if (this._closePromise) return this._closePromise;
    this._closePromise = (async () => {
      try {
        if (this._ws.readyState === WebSocket.OPEN) {
          await this.send('Browser.close', {}, undefined, { timeoutMs: 1200 }).catch(() => {});
        }
      } catch {
        // ignore
      }

      this._closed = true;

      try {
        this._ws.removeEventListener('message', this._onMessage);
        this._ws.removeEventListener('close', this._onClose);
        this._ws.removeEventListener('error', this._onClose);
        if (this._ws.readyState === WebSocket.OPEN || this._ws.readyState === WebSocket.CONNECTING) {
          this._ws.close();
        }
      } catch {
        // ignore
      }

      this._rejectPending(new Error('Browser closed'));
      this._sessionListeners.clear();

      await terminateChildProcess(this._proc);
      await safeRemoveDir(this._userDataDir);
    })();
    return this._closePromise;
  }
}
