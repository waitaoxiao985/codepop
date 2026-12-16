// 封面单帧示例：styleframe --times 0 批量出封面。kind:'cover' 标记单帧作品。
export const meta = { width: 1080, height: 1440, fps: 30, duration: 1 / 30, title: 'cover-card', kind: 'cover', platform: 'douyin' };

export function mount(root, ctx) {
  const canvas = ctx.createCanvas(ctx.width, ctx.height);
  root.appendChild(canvas);
  ctx.g = canvas.getContext('2d');
}

export function render(t, ctx) {
  const { g, width: W, height: H } = ctx;
  const sz = ctx.safeZone || { x: 64, y: 64, width: W - 128, height: H - 128 };
  const grad = g.createLinearGradient(0, 0, W, H);
  grad.addColorStop(0, '#171233');
  grad.addColorStop(1, '#3b1054');
  g.fillStyle = grad;
  g.fillRect(0, 0, W, H);
  g.fillStyle = '#ffcf4d';
  g.fillRect(sz.x, sz.y + 120, 120, 14);
  g.fillStyle = '#ffffff';
  g.font = '800 118px sans-serif';
  g.fillText('首帧抓错', sz.x, sz.y + 320);
  g.fillText('被门禁拦下', sz.x, sz.y + 470);
  g.font = '500 46px sans-serif';
  g.fillStyle = '#c9b8ff';
  g.fillText('codepop v2.4 首帧黄金比对', sz.x, sz.y + 580);
  g.font = '700 200px sans-serif';
  g.fillStyle = 'rgba(255,207,77,.16)';
  g.textAlign = 'right';
  g.fillText('0', sz.x + sz.width, sz.y + sz.height - 60);
  g.textAlign = 'left';
}
