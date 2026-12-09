import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BROWSER_GPU_MODES,
  buildBrowserArgs,
  resolveBrowserGpuMode,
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

test('hardware args enable GPU and omit --disable-gpu', () => {
  const args = buildBrowserArgs({ browserGpu: 'hardware', platform: 'win32' });
  assert.equal(args.includes('--disable-gpu'), false);
  for (const flag of ['--enable-gpu', '--ignore-gpu-blocklist', '--enable-gpu-rasterization', '--enable-zero-copy', '--use-gl=angle', '--use-angle=d3d11']) {
    assert.ok(args.includes(flag), `missing ${flag}`);
  }
});

test('software args keep --disable-gpu', () => {
  const args = buildBrowserArgs({ browserGpu: 'software', platform: 'win32' });
  assert.ok(args.includes('--disable-gpu'));
  assert.equal(args.includes('--enable-gpu'), false);
});

test('ANGLE backend follows the platform', () => {
  assert.ok(buildBrowserArgs({ browserGpu: 'hardware', platform: 'darwin' }).includes('--use-angle=metal'));
  assert.ok(buildBrowserArgs({ browserGpu: 'hardware', platform: 'linux' }).includes('--use-angle=gl'));
  assert.ok(buildBrowserArgs({ browserGpu: 'hardware', platform: 'win32' }).includes('--use-angle=d3d11'));
});

test('window size and user-data-dir are passed through', () => {
  const args = buildBrowserArgs({ browserGpu: 'auto', width: 1080, height: 1920, userDataDir: 'C:\\tmp\\codepop-cdp-1', platform: 'win32', ci: false });
  assert.ok(args.includes('--window-size=1080,1920'));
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

test('linux adds sandbox flags and CI auto resolves to software', () => {
  const args = buildBrowserArgs({ browserGpu: 'auto', platform: 'linux', ci: true });
  assert.ok(args.includes('--no-sandbox'));
  assert.ok(args.includes('--disable-setuid-sandbox'));
  assert.ok(args.includes('--disable-gpu'));
});
