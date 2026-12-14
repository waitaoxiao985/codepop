import fs from 'node:fs';
import fsPromises from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { findInPath } from './utils.mjs';

const BROWSER_PATHS = {
  win32: ['Program Files (x86)', 'Program Files'].flatMap((pf) => [
    `C:\\${pf}\\Microsoft\\Edge\\Application\\msedge.exe`,
    `C:\\${pf}\\Google\\Chrome\\Application\\chrome.exe`,
  ]),
  darwin: ['Google Chrome', 'Microsoft Edge', 'Chromium'].map((n) => `/Applications/${n}.app/Contents/MacOS/${n}`),
  linux: ['/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/microsoft-edge', '/snap/bin/chromium'],
};
export const BROWSER_GPU_MODES = ['auto', 'hardware', 'software'];

const ANGLE_BACKENDS = { win32: 'd3d11', darwin: 'metal', linux: 'gl' };
const SOFTWARE_GPU_ARGS = [
  '--disable-gpu', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
];
const RETRYABLE_RM_CODES = new Set(['EBUSY', 'EPERM', 'ENOTEMPTY', 'EACCES']);
const CHROME_ARGS = [
  '--headless=new', '--no-first-run', '--no-default-browser-check', '--hide-scrollbars',
  '--mute-audio', '--disable-background-timer-throttling', '--disable-renderer-backgrounding',
  '--disable-backgrounding-occluded-windows', '--disable-ipc-flooding-protection', '--disable-dev-shm-usage',
  '--disable-extensions', '--disable-sync', '--force-color-profile=srgb', '--remote-debugging-port=0',
];

export function resolveBrowserGpuMode(requested, { platform = process.platform, ci = Boolean(process.env.CI) } = {}) {
  if (requested === 'hardware' || requested === 'software') return requested;
  return (platform === 'win32' || platform === 'darwin') && !ci ? 'hardware' : 'software';
}

export function buildBrowserArgs({ browserGpu = 'auto', width, height, userDataDir, platform = process.platform, ci } = {}) {
  const mode = resolveBrowserGpuMode(browserGpu, { platform, ci });
  const gpuArgs = mode === 'hardware'
    ? [
      '--enable-gpu', '--ignore-gpu-blocklist', '--enable-gpu-rasterization', '--enable-zero-copy',
      '--use-gl=angle', `--use-angle=${ANGLE_BACKENDS[platform] || ANGLE_BACKENDS.linux}`,
    ]
    : [...SOFTWARE_GPU_ARGS];
  return [
    ...(platform === 'linux' ? ['--no-sandbox', '--disable-setuid-sandbox'] : []),
    ...CHROME_ARGS, ...gpuArgs,
    ...(width && height ? [`--window-size=${width},${height}`] : []),
    ...(userDataDir ? [`--user-data-dir=${userDataDir}`] : []),
  ];
}

export function findBrowserExecutable() {
  const envBrowser = process.env.CODEPOP_BROWSER;
  if (envBrowser && fs.existsSync(envBrowser)) return envBrowser;
  const candidates = [...(BROWSER_PATHS[process.platform] || BROWSER_PATHS.linux)];
  if (process.platform === 'win32' && process.env.LOCALAPPDATA) {
    for (const rel of ['Google\\Chrome\\Application\\chrome.exe', 'Microsoft\\Edge\\Application\\msedge.exe', 'Chromium\\Application\\chrome.exe']) {
      candidates.push(path.join(process.env.LOCALAPPDATA, rel));
    }
  }
  return candidates.find((c) => c && fs.existsSync(c)) || findInPath(
    process.platform === 'win32'
      ? ['msedge.exe', 'chrome.exe']
      : ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', 'microsoft-edge'],
  );
}

function waitWithTimeout(ms, getTimeoutMsg, setup) {
  return new Promise((resolve, reject) => {
    let settled = false;
    let cleanup = () => {};
    const finish = (fn, val) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      cleanup();
      fn(val);
    };
    const timer = setTimeout(() => finish(reject, new Error(getTimeoutMsg())), ms);
    cleanup = setup((v) => finish(resolve, v), (e) => finish(reject, e)) || (() => {});
  });
}

function waitForWebSocketOpen(ws, timeoutMs = 15000) {
  if (ws.readyState === WebSocket.OPEN) return Promise.resolve();
  return waitWithTimeout(timeoutMs, () => `Timed out connecting to CDP WebSocket after ${timeoutMs}ms`, (res, rej) => {
    const onErr = (e) => rej(new Error(`CDP WebSocket error: ${e?.message || e?.error?.message || 'WebSocket connection error'}`));
    const onClose = () => rej(new Error('CDP WebSocket closed before opening'));
    const toggle = (fn) => [['open', res], ['error', onErr], ['close', onClose]].forEach(([ev, cb]) => ws[fn](ev, cb));
    toggle('addEventListener');
    return () => toggle('removeEventListener');
  });
}

export function buildWindowsTaskkillCommand(pid) {
  const numPid = Number(pid);
  if (!Number.isInteger(numPid) || numPid <= 0) return null;
  return {
    command: 'taskkill',
    args: ['/PID', String(numPid), '/T', '/F'],
    options: { stdio: 'ignore', windowsHide: true },
  };
}

export async function removeUserDataDir(
  dirPath,
  { platform = process.platform, rmFn = fsPromises.rm, maxAttempts = platform === 'win32' ? 6 : 2, retryDelayMs = 150 } = {},
) {
  if (!dirPath) return;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      await rmFn(dirPath, { recursive: true, force: true, maxRetries: 2, retryDelay: 80 });
      return;
    } catch (err) {
      if (!RETRYABLE_RM_CODES.has(err?.code) || attempt === maxAttempts) return;
      await new Promise((r) => setTimeout(r, retryDelayMs * attempt));
    }
  }
}

export function terminateChildProcess(
  proc,
  { platform = process.platform, spawnFn = spawn, gracefulMs = 800, timeoutMs = 4000 } = {},
) {
  if (!proc || proc.exitCode !== null || proc.signalCode !== null) return Promise.resolve();
  return new Promise((resolve) => {
    let settled = false;
    let killTimer = null;
    let killer = null;
    let procExited = false;
    let killerDone = false;

    const fallbackKill = (signal) => {
      try {
        if (signal) proc.kill(signal);
        else proc.kill();
      } catch {}
    };

    const done = () => {
      if (settled) return;
      settled = true;
      clearTimeout(killTimer);
      clearTimeout(giveUpTimer);
      proc.off?.('exit', onProcExit);
      killer?.off?.('error', onKillerError);
      killer?.off?.('exit', onKillerDone);
      killer?.off?.('close', onKillerDone);
      resolve();
    };

    const maybeDoneWin = () => {
      if ((procExited || proc.exitCode !== null || proc.signalCode !== null) && killerDone) done();
    };

    const onProcExit = () => {
      procExited = true;
      if (platform === 'win32') maybeDoneWin();
      else done();
    };

    const onKillerError = () => {
      if (killerDone) return;
      killerDone = true;
      if (!procExited) fallbackKill();
      maybeDoneWin();
    };

    const onKillerDone = (code) => {
      if (killerDone) return;
      killerDone = true;
      if (code !== 0 && !procExited) fallbackKill();
      maybeDoneWin();
    };

    const giveUpTimer = setTimeout(done, timeoutMs);
    proc.once?.('exit', onProcExit);

    if (platform === 'win32') {
      const killCmd = buildWindowsTaskkillCommand(proc.pid);
      if (killCmd) {
        try {
          killer = spawnFn(killCmd.command, killCmd.args, killCmd.options);
          killer?.once?.('error', onKillerError);
          killer?.once?.('exit', onKillerDone);
          killer?.once?.('close', onKillerDone);
          if (!killer || typeof killer.once !== 'function') {
            killerDone = true;
            maybeDoneWin();
          }
          return;
        } catch {
          killerDone = true;
          fallbackKill();
          maybeDoneWin();
          return;
        }
      }
      killerDone = true;
      fallbackKill();
      maybeDoneWin();
      return;
    }

    fallbackKill('SIGTERM');
    killTimer = setTimeout(() => {
      if (proc.exitCode !== null || proc.signalCode !== null) return;
      fallbackKill('SIGKILL');
    }, gracefulMs);
  });
}

const activeBrowsers = new Set();
const registeredShutdownTargets = new WeakMap();

export function getActiveBrowserCount() {
  return activeBrowsers.size;
}

export async function closeAllBrowsers() {
  const browsers = [...activeBrowsers];
  if (browsers.length === 0) return;
  await Promise.allSettled(browsers.map((browser) => browser.close()));
}

export function registerShutdownHooks({ target = process, exit = (code) => process.exit(code) } = {}) {
  if (registeredShutdownTargets.has(target)) {
    return registeredShutdownTargets.get(target);
  }
  let shuttingDown = false;
  const makeHandler = (signal, exitCode) => () => {
    if (shuttingDown) return;
    shuttingDown = true;
    Promise.resolve()
      .then(() => closeAllBrowsers())
      .catch(() => {})
      .finally(() => exit(exitCode, signal));
  };
  const onSigInt = makeHandler('SIGINT', 130);
  const onSigTerm = makeHandler('SIGTERM', 143);
  target.on('SIGINT', onSigInt);
  target.on('SIGTERM', onSigTerm);
  const unregister = () => {
    target.off('SIGINT', onSigInt);
    target.off('SIGTERM', onSigTerm);
    registeredShutdownTargets.delete(target);
  };
  registeredShutdownTargets.set(target, unregister);
  return unregister;
}

function waitForDevToolsUrl(proc, execPath, timeoutMs) {
  let output = '';
  const tail = () => (output.trim().slice(-600) ? `\n${output.trim().slice(-600)}` : '');
  return waitWithTimeout(timeoutMs, () => `Timed out waiting for DevTools WebSocket after ${timeoutMs}ms${tail()}`, (res, rej) => {
    const onData = (chunk) => {
      output += chunk.toString('utf8');
      const match = output.match(/DevTools listening on (ws:\/\/[^\s]+)/);
      if (match) res(match[1].trim());
    };
    const onError = (err) => rej(new Error(`Failed to spawn browser (${execPath}): ${err.message}`));
    const onExit = (code, signal) => rej(new Error(`Browser exited before DevTools ready (code=${code}, signal=${signal})${tail()}`));
    const toggle = (on) => {
      const m = on ? 'on' : 'off';
      proc.stderr?.[m]('data', onData);
      proc.stdout?.[m]('data', onData);
      proc[m]('error', onError);
      proc[m]('exit', onExit);
    };
    toggle(true);
    return () => toggle(false);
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

    const onClose = () => this._rejectPending(new Error('CDP WebSocket connection closed'));
    this._wsHandlers = [['message', (e) => this._handleMessage(e.data)], ['close', onClose], ['error', onClose]];
    for (const [ev, fn] of this._wsHandlers) ws.addEventListener(ev, fn);
    activeBrowsers.add(this);
  }

  _handleMessage(raw) {
    const text = typeof raw === 'string'
      ? raw
      : ArrayBuffer.isView(raw) || raw instanceof ArrayBuffer ? new TextDecoder().decode(raw) : String(raw);
    let msg;
    try { msg = JSON.parse(text); } catch { return; }
    if (msg.id !== undefined) {
      const entry = this._pending.get(msg.id);
      if (!entry) return;
      this._pending.delete(msg.id);
      clearTimeout(entry.timer);
      if (msg.error) entry.reject(new Error(`CDP ${entry.method} failed (${msg.error.code}): ${msg.error.message}`));
      else entry.resolve(msg.result ?? {});
      return;
    }
    if (msg.method) {
      for (const fn of [...(this._sessionListeners.get(msg.sessionId || '__browser__') || [])]) {
        try { fn(msg.method, msg.params ?? {}); } catch {}
      }
    }
  }

  static async launch({ executablePath, width = 1080, height = 2060, launchTimeoutMs = 20000, browserGpu = 'auto' } = {}) {
    if (typeof globalThis.WebSocket !== 'function') throw new Error('Node.js built-in globalThis.WebSocket is required (Node v22+/v24+)');
    const execPath = executablePath || findBrowserExecutable();
    if (!execPath) throw new Error('Could not locate Chrome or Edge executable. Install Microsoft Edge or Google Chrome, or set CODEPOP_BROWSER.');

    const mode = resolveBrowserGpuMode(browserGpu);
    try {
      return await CdpBrowser._launchOnce({ execPath, width, height, launchTimeoutMs, mode });
    } catch (err) {
      if (mode !== 'hardware') throw err;
      console.warn(`[codepop] Hardware GPU browser launch failed (${err.message}); retrying with software rendering.`);
      return CdpBrowser._launchOnce({ execPath, width, height, launchTimeoutMs, mode: 'software' });
    }
  }

  static async _launchOnce({ execPath, width, height, launchTimeoutMs, mode }) {
    const userDataDir = await fsPromises.mkdtemp(path.join(os.tmpdir(), 'codepop-cdp-'));
    const args = [...buildBrowserArgs({ browserGpu: mode, width, height, userDataDir }), 'about:blank'];
    const proc = spawn(execPath, args, { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    let ws;
    let pendingClosePromise = null;
    const pendingEntry = {
      close: () => {
        if (pendingClosePromise) return pendingClosePromise;
        pendingClosePromise = (async () => {
          try { if (ws && ws.readyState < WebSocket.CLOSED) ws.close(); } catch {}
          await terminateChildProcess(proc);
          await removeUserDataDir(userDataDir);
        })().finally(() => { activeBrowsers.delete(pendingEntry); });
        return pendingClosePromise;
      },
    };
    activeBrowsers.add(pendingEntry);
    try {
      const wsUrl = await waitForDevToolsUrl(proc, execPath, launchTimeoutMs);
      ws = new WebSocket(wsUrl);
      await waitForWebSocketOpen(ws, launchTimeoutMs);
      activeBrowsers.delete(pendingEntry);
      return new CdpBrowser({ proc, ws, userDataDir, wsUrl });
    } catch (err) {
      await pendingEntry.close();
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
    const hasOpts = sessionId && typeof sessionId === 'object';
    const sid = hasOpts ? undefined : sessionId;
    const timeoutMs = (hasOpts ? sessionId : options)?.timeoutMs ?? 30000;
    const id = this._nextId++;
    const payload = sid ? { id, method, params, sessionId: sid } : { id, method, params };
    return new Promise((resolve, reject) => {
      let timer = null;
      if (Number.isFinite(timeoutMs) && timeoutMs > 0) {
        timer = setTimeout(() => {
          if (this._pending.delete(id)) reject(new Error(`CDP ${method} timed out after ${timeoutMs}ms`));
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
    const set = this._sessionListeners.get(key) || new Set();
    this._sessionListeners.set(key, set);
    set.add(listener);
    return () => {
      set.delete(listener);
      if (set.size === 0) this._sessionListeners.delete(key);
    };
  }

  async createPage({ width = 1080, height = 2060, deviceScaleFactor = 1 } = {}) {
    const { targetId } = await this.send('Target.createTarget', { url: 'about:blank', newWindow: true, width, height })
      .catch(() => this.send('Target.createTarget', { url: 'about:blank' }));
    const { sessionId } = await this.send('Target.attachToTarget', { targetId, flatten: true });
    const sendPage = (method, params = {}, opts = undefined) => this.send(method, params, sessionId, opts);
    await Promise.all([
      sendPage('Page.enable'),
      sendPage('Runtime.enable'),
      sendPage('Emulation.setDeviceMetricsOverride', {
        width, height, deviceScaleFactor, mobile: false, screenWidth: width, screenHeight: height,
      }),
    ]);
    await sendPage('Page.bringToFront').catch(() => {});

    let pageClosed = false;
    const evaluate = async (expr, { timeoutMs = 30000 } = {}) => {
      const expression = typeof expr === 'function' ? `(${expr.toString()})()` : String(expr);
      const res = await sendPage('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }, { timeoutMs });
      const ex = res.exceptionDetails;
      if (ex) throw new Error(`Page evaluation failed: ${ex.exception?.description || ex.exception?.value || ex.text || 'Unknown page evaluation error'}`);
      return res.result?.value;
    };
    const goto = async (url, { timeoutMs = 30000 } = {}) => {
      await waitWithTimeout(timeoutMs, () => `Timed out loading ${url} after ${timeoutMs}ms`, (resolve, reject) => {
        const unsub = this._addSessionListener(sessionId, (m) => { if (m === 'Page.loadEventFired') resolve(); });
        sendPage('Page.navigate', { url }, { timeoutMs })
          .then((r) => { if (r.errorText) reject(new Error(`Navigation to ${url} failed: ${r.errorText}`)); })
          .catch(reject);
        return unsub;
      });
      await evaluate(async () => {
        if (document.readyState !== 'complete') await new Promise((r) => window.addEventListener('load', r, { once: true }));
        if (document.fonts?.ready) await Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 1500))]);
      }, { timeoutMs });
    };
    const screenshot = async ({ format = 'jpeg', quality = 94, optimizeForSpeed = true, timeoutMs = 30000 } = {}) => {
      const fmt = format === 'jpg' ? 'jpeg' : format;
      const params = { format: fmt, fromSurface: true, ...(optimizeForSpeed ? { optimizeForSpeed: true } : {}), ...(fmt === 'jpeg' || fmt === 'webp' ? { quality } : {}) };
      return Buffer.from((await sendPage('Page.captureScreenshot', params, { timeoutMs })).data, 'base64');
    };
    const close = async () => {
      if (pageClosed) return;
      pageClosed = true;
      this._sessionListeners.delete(sessionId);
      if (!this._closed && this._ws.readyState === WebSocket.OPEN) {
        await this.send('Target.closeTarget', { targetId }, undefined, { timeoutMs: 2000 }).catch(() => {});
      }
    };
    return { targetId, sessionId, send: sendPage, goto, evaluate, screenshot, close };
  }

  async close() {
    if (this._closePromise) return this._closePromise;
    this._closePromise = (async () => {
      try {
        if (this._ws.readyState === WebSocket.OPEN) await this.send('Browser.close', {}, undefined, { timeoutMs: 1200 }).catch(() => {});
        this._closed = true;
        try {
          for (const [ev, fn] of this._wsHandlers) this._ws.removeEventListener(ev, fn);
          if (this._ws.readyState <= WebSocket.OPEN) this._ws.close();
        } catch {}
        this._rejectPending(new Error('Browser closed'));
        this._sessionListeners.clear();
        await terminateChildProcess(this._proc);
        await removeUserDataDir(this._userDataDir);
      } finally {
        activeBrowsers.delete(this);
      }
    })();
    return this._closePromise;
  }
}
