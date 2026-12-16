// 桌面模拟示例：DOM 窗口 + 终端打字 + 光标。窗口即镜头，鼠标即演员。
import { clamp } from '@waitaoxiao985/codepop';

export const meta = { width: 1920, height: 1080, fps: 30, duration: 8, title: 'desktop-sim' };

const LINES = ['$ codepop check film.mjs --det', '✓ 0 errors, 0 warnings', '$ codepop render film.mjs --audit', '✓ Done, audit PASS'];

export function mount(root, ctx) {
  root.style.cssText = 'position:absolute;inset:0;background:linear-gradient(135deg,#1b3a6b,#0d1b33);font-family:sans-serif;';
  const win = document.createElement('div');
  win.style.cssText = 'position:absolute;left:260px;top:140px;width:1400px;height:800px;background:#101418;border-radius:16px;box-shadow:0 40px 120px rgba(0,0,0,.55);overflow:hidden;';
  const bar = document.createElement('div');
  bar.style.cssText = 'height:56px;background:#1c2128;display:flex;align-items:center;gap:10px;padding:0 20px;';
  for (const color of ['#ff5f57', '#febc2e', '#28c840']) {
    const dot = document.createElement('div');
    dot.style.cssText = `width:16px;height:16px;border-radius:50%;background:${color};`;
    bar.appendChild(dot);
  }
  const title = document.createElement('div');
  title.textContent = 'Terminal — codepop';
  title.style.cssText = 'color:#aeb8c4;font-size:24px;margin-left:14px;';
  bar.appendChild(title);
  const body = document.createElement('div');
  body.style.cssText = 'padding:36px 44px;color:#d6e4f0;font:32px/1.7 ui-monospace,monospace;white-space:pre-wrap;';
  const cursor = document.createElement('div');
  cursor.style.cssText = 'position:absolute;width:26px;height:36px;background:#fff;clip-path:polygon(0 0,100% 70%,55% 72%,75% 100%,55% 100%,35% 75%,0 100%);filter:drop-shadow(0 2px 4px rgba(0,0,0,.5));';
  win.append(bar, body);
  root.append(win, cursor);
  ctx.body = body;
  ctx.cursor = cursor;
}

export function render(t, ctx) {
  const charsPerSec = 26;
  let budget = Math.floor(t * charsPerSec);
  const shown = [];
  for (const line of LINES) {
    if (budget <= 0) break;
    shown.push(line.slice(0, budget));
    budget -= line.length + 6;
  }
  ctx.body.textContent = shown.join('\n') + (Math.floor(t * 2) % 2 ? '▌' : '');
  const p = clamp(t / ctx.duration, 0, 1);
  const x = 420 + p * 980;
  const y = 820 - Math.sin(p * Math.PI) * 260;
  ctx.cursor.style.left = `${x}px`;
  ctx.cursor.style.top = `${y}px`;
}
