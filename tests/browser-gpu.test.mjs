import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import fsPromises from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {
  BROWSER_GPU_MODES,
  CdpBrowser,
  buildBrowserArgs,
  buildWindowsTaskkillCommand,
  closeAllBrowsers,
  getActiveBrowserCount,
  registerShutdownHooks,
  removeUserDataDir,
  resolveBrowserGpuMode,
  terminateChildProcess,
} from '../src/browser.mjs';

test('BROWSER_GPU_MODES exposes auto/hardware/software', () => {
  assert.deepEqual(BROWSER_GPU_MODES, ['auto', 'hardware', 'software']);
});

test('explicit hardware/software modes are returned as-is', () => {
  assert.equal(resolveBrowserGpuMode('hardware', { platform: 'linux', ci: true }), 'hardware');
  assert.equal(resolveBrowserGpuMode('software', { platform: 'win32', ci: false }), 'software');
});

test('auto picks hardware on win32/darwin and software on linux or CI', () => {
  assert.equal(resolveBrowserGpuMode('auto', { platform: 'win32', ci: false }), 'hardware');
  assert.equal(resolveBrowserGpuMode('auto', { platform: 'darwin', ci: false }), 'hardware');
  assert.equal(resolveBrowserGpuMode('auto', { platform: 'linux', ci: false }), 'software');
  assert.equal(resolveBrowserGpuMode('auto', { platform: 'win32', ci: true }), 'software');
  assert.equal(resolveBrowserGpuMode('auto', { platform: 'darwin', ci: true }), 'software');
});

test('invalid requested values fall back to the auto rules', () => {
  assert.equal(resolveBrowserGpuMode('nonsense', { platform: 'win32', ci: false }), 'hardware');
  assert.equal(resolveBrowserGpuMode(undefined, { platform: 'linux', ci: false }), 'software');
  assert.equal(resolveBrowserGpuMode(null, { platform: 'win32', ci: true }), 'software');
});

test('hardware args enable GPU and omit --disable-gpu and SwiftShader flags', () => {
  const args = buildBrowserArgs({ browserGpu: 'hardware', platform: 'win32' });
  assert.equal(args.includes('--disable-gpu'), false);
  assert.equal(args.includes('--use-angle=swiftshader'), false);
  assert.equal(args.includes('--enable-unsafe-swiftshader'), false);
  for (const flag of ['--enable-gpu', '--ignore-gpu-blocklist', '--enable-gpu-rasterization', '--enable-zero-copy', '--use-gl=angle', '--use-angle=d3d11']) {
    assert.ok(args.includes(flag), `missing ${flag}`);
  }
});

test('software args keep --disable-gpu and enable SwiftShader WebGL flags', () => {
  const args = buildBrowserArgs({ browserGpu: 'software', platform: 'win32' });
  for (const flag of ['--disable-gpu', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']) {
    assert.ok(args.includes(flag), `missing ${flag}`);
  }
  assert.equal(args.includes('--enable-gpu'), false);
});

test('ANGLE backend follows the platform', () => {
  assert.ok(buildBrowserArgs({ browserGpu: 'hardware', platform: 'darwin' }).includes('--use-angle=metal'));
  assert.ok(buildBrowserArgs({ browserGpu: 'hardware', platform: 'linux' }).includes('--use-angle=gl'));
  assert.ok(buildBrowserArgs({ browserGpu: 'hardware', platform: 'win32' }).includes('--use-angle=d3d11'));
});

test('window size and user-data-dir are passed through', () => {
  const args = buildBrowserArgs({ browserGpu: 'auto', width: 1080, height: 2060, userDataDir: 'C:\\tmp\\codepop-cdp-1', platform: 'win32', ci: false });
  assert.ok(args.includes('--window-size=1080,2060'));
  assert.ok(args.includes('--user-data-dir=C:\\tmp\\codepop-cdp-1'));
});

test('common Chrome flags are preserved in every mode', () => {
  for (const mode of BROWSER_GPU_MODES) {
    const args = buildBrowserArgs({ browserGpu: mode, platform: 'win32', ci: false });
    for (const flag of [
      '--headless=new', '--no-first-run', '--no-default-browser-check', '--hide-scrollbars', '--mute-audio',
      '--disable-background-timer-throttling', '--disable-renderer-backgrounding',
      '--disable-backgrounding-occluded-windows', '--disable-ipc-flooding-protection',
      '--disable-dev-shm-usage', '--disable-extensions', '--disable-sync',
      '--force-color-profile=srgb', '--remote-debugging-port=0',
    ]) {
      assert.ok(args.includes(flag), `${mode}: missing ${flag}`);
    }
  }
});

test('linux adds sandbox flags and CI auto resolves to software with SwiftShader flags', () => {
  const args = buildBrowserArgs({ browserGpu: 'auto', platform: 'linux', ci: true });
  assert.ok(args.includes('--no-sandbox'));
  assert.ok(args.includes('--disable-setuid-sandbox'));
  assert.ok(args.includes('--disable-gpu'));
  assert.ok(args.includes('--use-gl=angle'));
  assert.ok(args.includes('--use-angle=swiftshader'));
  assert.ok(args.includes('--enable-unsafe-swiftshader'));
});

test('buildWindowsTaskkillCommand constructs /PID /T /F command for valid PIDs only', () => {
  assert.deepEqual(buildWindowsTaskkillCommand(4242), {
    command: 'taskkill',
    args: ['/PID', '4242', '/T', '/F'],
    options: { stdio: 'ignore', windowsHide: true },
  });
  for (const badPid of [null, undefined, 0, -1, Number.NaN, 1.5, 'abc']) {
    assert.equal(buildWindowsTaskkillCommand(badPid), null);
  }
});

test('terminateChildProcess on win32 invokes taskkill /T /F directly without SIGTERM first', async () => {
  const proc = new EventEmitter();
  proc.pid = 9876;
  proc.exitCode = null;
  proc.signalCode = null;
  const killCalls = [];
  proc.kill = (sig) => { killCalls.push(sig); };

  const spawned = [];
  const killer = new EventEmitter();
  const spawnFn = (command, args, options) => {
    spawned.push({ command, args, options });
    queueMicrotask(() => {
      proc.exitCode = 0;
      proc.emit('exit', 0, null);
      killer.emit('close', 0);
    });
    return killer;
  };

  await terminateChildProcess(proc, { platform: 'win32', spawnFn, timeoutMs: 500 });
  assert.deepEqual(killCalls, []);
  assert.deepEqual(spawned, [{
    command: 'taskkill',
    args: ['/PID', '9876', '/T', '/F'],
    options: { stdio: 'ignore', windowsHide: true },
  }]);
});

test('terminateChildProcess on win32 falls back to proc.kill() when taskkill fails', async () => {
  const proc = new EventEmitter();
  proc.pid = 5432;
  proc.exitCode = null;
  proc.signalCode = null;
  const killCalls = [];
  proc.kill = (sig) => {
    killCalls.push(sig ?? 'default');
    proc.exitCode = 1;
    queueMicrotask(() => proc.emit('exit', 1, null));
  };

  const killer = new EventEmitter();
  const spawnFn = () => {
    queueMicrotask(() => killer.emit('error', new Error('ENOENT')));
    return killer;
  };

  await terminateChildProcess(proc, { platform: 'win32', spawnFn, timeoutMs: 500 });
  assert.deepEqual(killCalls, ['default']);
});

test('terminateChildProcess on linux sends SIGTERM without spawning taskkill', async () => {
  const proc = new EventEmitter();
  proc.pid = 2468;
  proc.exitCode = null;
  proc.signalCode = null;
  const killCalls = [];
  proc.kill = (sig) => {
    killCalls.push(sig);
    proc.exitCode = 0;
    queueMicrotask(() => proc.emit('exit', 0, sig));
  };

  let spawnCalled = false;
  await terminateChildProcess(proc, {
    platform: 'linux',
    spawnFn: () => { spawnCalled = true; return new EventEmitter(); },
    timeoutMs: 500,
  });
  assert.equal(spawnCalled, false);
  assert.deepEqual(killCalls, ['SIGTERM']);
});

test('removeUserDataDir retries transient Windows EBUSY/EPERM errors', async () => {
  let attempts = 0;
  const rmFn = async () => {
    attempts += 1;
    if (attempts === 1) throw Object.assign(new Error('busy'), { code: 'EBUSY' });
    if (attempts === 2) throw Object.assign(new Error('perm'), { code: 'EPERM' });
  };
  await removeUserDataDir('C:\\tmp\\fake-profile', { platform: 'win32', rmFn, maxAttempts: 4, retryDelayMs: 5 });
  assert.equal(attempts, 3);
});

function createFakeBrowser(userDataDir) {
  const proc = new EventEmitter();
  proc.pid = null;
  proc.exitCode = 0;
  proc.signalCode = null;
  proc.kill = () => {};
  const ws = {
    readyState: WebSocket.CLOSED,
    addEventListener() {},
    removeEventListener() {},
    close() {},
  };
  return new CdpBrowser({ proc, ws, userDataDir, wsUrl: 'ws://127.0.0.1:0/devtools/browser/test' });
}

test('closeAllBrowsers closes all active CdpBrowser instances and cleans their userDataDir', async () => {
  await closeAllBrowsers();
  const baseCount = getActiveBrowserCount();
  assert.equal(baseCount, 0);

  const dir1 = await fsPromises.mkdtemp(path.join(os.tmpdir(), 'codepop-test-b1-'));
  const dir2 = await fsPromises.mkdtemp(path.join(os.tmpdir(), 'codepop-test-b2-'));
  const b1 = createFakeBrowser(dir1);
  const b2 = createFakeBrowser(dir2);
  assert.equal(getActiveBrowserCount(), 2);

  await closeAllBrowsers();
  assert.equal(getActiveBrowserCount(), 0);
  assert.equal(b1._closed, true);
  assert.equal(b2._closed, true);
  await assert.rejects(fsPromises.stat(dir1), { code: 'ENOENT' });
  await assert.rejects(fsPromises.stat(dir2), { code: 'ENOENT' });
});

test('registerShutdownHooks is idempotent and closes active browsers on SIGINT', async () => {
  await closeAllBrowsers();
  const fakeProcess = new EventEmitter();
  const exits = [];

  const unregister1 = registerShutdownHooks({
    target: fakeProcess,
    exit: (code, signal) => exits.push({ code, signal }),
  });
  const unregister2 = registerShutdownHooks({
    target: fakeProcess,
    exit: (code, signal) => exits.push({ code, signal }),
  });

  assert.equal(unregister1, unregister2);
  assert.equal(fakeProcess.listenerCount('SIGINT'), 1);
  assert.equal(fakeProcess.listenerCount('SIGTERM'), 1);

  const dir = await fsPromises.mkdtemp(path.join(os.tmpdir(), 'codepop-test-sig-'));
  createFakeBrowser(dir);
  assert.equal(getActiveBrowserCount(), 1);

  fakeProcess.emit('SIGINT');
  await new Promise((r) => setTimeout(r, 30));

  assert.equal(getActiveBrowserCount(), 0);
  assert.deepEqual(exits, [{ code: 130, signal: 'SIGINT' }]);
  await assert.rejects(fsPromises.stat(dir), { code: 'ENOENT' });

  unregister1();
  assert.equal(fakeProcess.listenerCount('SIGINT'), 0);
  assert.equal(fakeProcess.listenerCount('SIGTERM'), 0);
});
