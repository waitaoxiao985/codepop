// 抖音竖版数据面板示例：Canvas 2D 柱状图 + 安全区布局 + cuesSrc 外部字幕。
// render(t) 纯函数，零随机。字幕在同目录 vo.srt，改字幕不用动代码。
import { clamp, easeOutCubic } from '@waitaoxiao985/codepop';

export const meta = { width: 1080, height: 1440, fps: 30, duration: 6, title: 'douyin-data-panel', platform: 'douyin' };
export const audio = { cuesSrc: './vo.srt', tracks: [] };

const DATA = [42, 68, 55, 91, 77, 120];
const LABELS = ['周一', '周二', '周三', '周四', '周五', '周六'];

export function mount(root, ctx) {
  const canvas = ctx.createCanvas(ctx.width, ctx.height);
  root.appendChild(canvas);
  ctx.g = canvas.getContext('2d');
}

export function render(t, ctx) {
  const { g, width: W, height: H } = ctx;
  const sz = ctx.safeZone || { x: 64, y: 64, width: W - 128, height: H - 128 };
  g.fillStyle = '#0b1020';
  g.fillRect(0, 0, W, H);
  g.fillStyle = '#f5f7ff';
  g.font = '700 64px sans-serif';
  g.fillText('本周播放量', sz.x, sz.y + 72);
  g.font = '400 36px sans-serif';
  g.fillStyle = '#8fa3c8';
  g.fillText('单位：万', sz.x, sz.y + 128);

  const baseY = sz.y + sz.height - 140;
  const chartH = sz.height - 420;
  const slot = sz.width / DATA.length;
  const max = Math.max(...DATA);
  DATA.forEach((v, i) => {
    const p = easeOutCubic(clamp((t - i * 0.35) / 0.8, 0, 1));
    const h = (v / max) * chartH * p;
    const x = sz.x + i * slot + slot * 0.18;
    const w = slot * 0.64;
    g.fillStyle = i === DATA.length - 1 ? '#ffcf4d' : '#4d7cff';
    g.fillRect(x, baseY - h, w, h);
    g.fillStyle = '#f5f7ff';
    g.font = '700 40px sans-serif';
    g.textAlign = 'center';
    g.fillText(String(Math.round(v * p)), x + w / 2, baseY - h - 24);
    g.font = '400 34px sans-serif';
    g.fillStyle = '#8fa3c8';
    g.fillText(LABELS[i], x + w / 2, baseY + 56);
    g.textAlign = 'left';
  });

  const cue = (ctx.cues || []).find((c) => t >= c.start && t < c.end);
  if (cue) {
    g.font = '600 44px sans-serif';
    g.fillStyle = '#ffffff';
    g.textAlign = 'center';
    g.fillText(cue.text, W / 2, sz.y + sz.height - 36);
    g.textAlign = 'left';
  }
}
