// CodePop v2 neutral SDK — layout & typography helpers. No palette or world bias.
// Safe-area presets describe real platform physics (e.g. Douyin rails), not taste.

import { clamp } from './motion.mjs';

/** Strict optical center of the frame. */
export function opticalCenter(width, height) {
  return { cx: (Number(width) || 0) * 0.5, cy: (Number(height) || 0) * 0.5 };
}

const SAFE_PRESETS = Object.freeze({
  generic: Object.freeze({ top: 0.06, right: 0.06, bottom: 0.06, left: 0.06 }),
  'douyin-9x16': Object.freeze({ top: 0.12, right: 0.14, bottom: 0.22, left: 0.12 }),
  'reels-9x16': Object.freeze({ top: 0.13, right: 0.16, bottom: 0.25, left: 0.12 }),
  'shorts-9x16': Object.freeze({ top: 0.11, right: 0.15, bottom: 0.22, left: 0.11 }),
  'youtube-16x9': Object.freeze({ top: 0.08, right: 0.06, bottom: 0.12, left: 0.06 }),
  'action-safe-90': Object.freeze({ top: 0.05, right: 0.05, bottom: 0.05, left: 0.05 }),
  'title-safe-80': Object.freeze({ top: 0.1, right: 0.1, bottom: 0.1, left: 0.1 }),
});

/** Studio v2 safe-zone toggle names → platform preset ids (none = off). */
export const SAFE_ZONE_PLATFORMS = Object.freeze({
  none: null,
  douyin: 'douyin-9x16',
  reels: 'reels-9x16',
  shorts: 'shorts-9x16',
  youtube: 'youtube-16x9',
  'action-safe-90': 'action-safe-90',
  'title-safe-80': 'title-safe-80',
});

/**
 * Usable content rect inside platform safe zones. `platform` is a hint, not a rule;
 * pass custom fractions via `insets` to override.
 */
export function safeArea({ width = 1920, height = 1080, platform = 'generic', insets = null } = {}) {
  const W = Math.max(1, Number(width) || 1920);
  const H = Math.max(1, Number(height) || 1080);
  const resolvedKey = SAFE_PRESETS[platform] ? platform : SAFE_ZONE_PLATFORMS[platform];
  const f = insets || SAFE_PRESETS[resolvedKey] || SAFE_PRESETS.generic;
  const top = Math.round(H * clamp(Number(f.top) || 0, 0, 0.45));
  const right = Math.round(W * clamp(Number(f.right) || 0, 0, 0.45));
  const bottom = Math.round(H * clamp(Number(f.bottom) || 0, 0, 0.45));
  const left = Math.round(W * clamp(Number(f.left) || 0, 0, 0.45));
  return { top, right, bottom, left, x: left, y: top, w: Math.max(1, W - left - right), h: Math.max(1, H - top - bottom) };
}

/**
 * Positional shorthand for `safeArea`: `safeZone(width, height, platform = 'generic', insets = null)`.
 * Also accepts a `safeArea` options object as the first argument.
 */
export function safeZone(width, height, platform = 'generic', insets = null) {
  if (width && typeof width === 'object') return safeArea(width);
  return safeArea({ width, height, platform, insets });
}

const SAFE_ZONE_ALIASES = Object.freeze({
  'action-safe': 'action-safe-90',
  action90: 'action-safe-90',
  'title-safe': 'title-safe-80',
  title80: 'title-safe-80',
});

/** Default platform preset for a frame shape when a film declares none. */
export function defaultSafeZonePlatform(width, height) {
  const W = Math.max(1, Number(width) || 1920);
  const H = Math.max(1, Number(height) || 1080);
  if (H > W) return 'douyin-9x16';
  if (W > H) return 'youtube-16x9';
  return 'generic';
}

/**
 * Resolve the effective safe-zone rect for a film. Safe zones are ON by
 * default: an explicit `safeZone` option wins (`false`/`'none'` disables,
 * `true` = generic, a string = platform preset, an object = custom rect),
 * then the film's own `meta.safeZone` / `meta.platform`, then a preset
 * derived from the frame shape (portrait → Douyin, landscape → YouTube).
 * Returns `{ x, y, w, h, top, right, bottom, left, platform }` or null.
 */
export function resolveSafeZone({ width = 1920, height = 1080, safeZone: option = undefined, meta = null } = {}) {
  const W = Math.max(1, Number(width) || 1920);
  const H = Math.max(1, Number(height) || 1080);
  const declared = option !== undefined ? option : (meta?.safeZone !== undefined ? meta.safeZone : meta?.platform);
  if (declared === false || declared === null) {
    // An explicit false/null in meta or options is an opt-out; only a fully
    // undeclared film falls through to the shape-derived default below.
    if (option !== undefined || meta?.safeZone !== undefined || meta?.platform !== undefined) return null;
  }
  if (declared && typeof declared === 'object') {
    const x = Number(declared.x);
    const y = Number(declared.y);
    const w = Number(declared.w);
    const h = Number(declared.h);
    if (Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(w) && Number.isFinite(h) && w > 0 && h > 0) {
      return {
        x, y, w, h,
        left: x, top: y, right: Math.max(0, W - x - w), bottom: Math.max(0, H - y - h),
        platform: 'custom',
      };
    }
    return null;
  }
  if (declared === true) return { ...safeArea({ width: W, height: H, platform: 'generic' }), platform: 'generic' };
  if (typeof declared === 'string') {
    const key = declared.trim().toLowerCase();
    if (!key || key === 'none' || key === 'off') return null;
    const platform = SAFE_ZONE_ALIASES[key] || SAFE_ZONE_PLATFORMS[key] || key;
    return { ...safeArea({ width: W, height: H, platform }), platform };
  }
  const platform = defaultSafeZonePlatform(W, H);
  return { ...safeArea({ width: W, height: H, platform }), platform };
}

/** Modular type scale (neutral ratio; agent picks base & ratio). */
export function typeScale(base = 32, ratio = 1.25, steps = 6) {
  const b = Math.max(1, Number(base) || 32);
  const r = Math.max(1.01, Number(ratio) || 1.25);
  const n = Math.max(1, Math.round(Number(steps) || 6));
  return Array.from({ length: n }, (_, i) => Math.round(b * Math.pow(r, i - 2)));
}

/** Measure a string with an explicit CSS font shorthand. */
export function measureText(ctx, text, font) {
  if (!ctx) return 0;
  const prev = ctx.font;
  if (font) ctx.font = font;
  const w = ctx.measureText(String(text ?? '')).width;
  ctx.font = prev;
  return w;
}

/** Largest font size (px) that keeps `text` within `maxWidth`, binary-searched. */
export function fitFontSize(ctx, text, maxWidth, { family = 'sans-serif', weight = 700, max = 200, min = 8 } = {}) {
  if (!ctx) return min;
  const target = Math.max(1, Number(maxWidth) || 1);
  let lo = Math.max(1, Number(min) || 8);
  let hi = Math.max(lo, Number(max) || 200);
  const fits = (px) => measureText(ctx, text, `${weight} ${px}px ${family}`) <= target;
  if (fits(hi)) return hi;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (fits(mid)) lo = mid; else hi = mid;
  }
  return lo;
}

// CJK ideographs, kana, hangul, bopomofo, CJK punctuation, and fullwidth forms.
const CJK_CHAR_RE = /[\u3000-\u303F\u3040-\u309F\u30A0-\u30FF\u3100-\u312F\u3130-\u318F\u3400-\u4DBF\u4E00-\u9FFF\uAC00-\uD7AF\uF900-\uFAFF\uFE30-\uFE4F\uFF00-\uFFEF]/;

// Basic kinsoku line-start prohibited (closing/trailing) punctuation.
const KINSOKU_NO_START = new Set([
  '。', '，', '、', '！', '？', '：', '；', '》', '）', '】', '」', '』', '〕', '〗', '〙', '〛', '〉',
  '.', ',', '!', '?', ':', ';', ')', ']', '}', '…', '—', '·', '～', '％', '%', '‰', '℃', '℉',
]);

// Basic kinsoku line-end prohibited (opening) punctuation.
const KINSOKU_NO_END = new Set([
  '（', '【', '《', '「', '『', '〔', '〖', '〘', '〚', '〈', '(', '[', '{', '¥', '￥',
]);

function tokenizeParagraph(para) {
  const chars = Array.from(para);
  const tokens = [];
  let i = 0;
  while (i < chars.length) {
    const ch = chars[i];
    if (/\s/.test(ch)) {
      let ws = ch;
      i += 1;
      while (i < chars.length && /\s/.test(chars[i])) { ws += chars[i]; i += 1; }
      tokens.push({ text: ws, isSpace: true });
    } else if (CJK_CHAR_RE.test(ch)) {
      tokens.push({ text: ch, isSpace: false });
      i += 1;
    } else if (KINSOKU_NO_START.has(ch) && (i + 1 >= chars.length || !/[A-Za-z0-9]/.test(chars[i + 1]))) {
      tokens.push({ text: ch, isSpace: false });
      i += 1;
    } else if (KINSOKU_NO_END.has(ch)) {
      tokens.push({ text: ch, isSpace: false });
      i += 1;
    } else {
      let word = ch;
      i += 1;
      while (i < chars.length) {
        const next = chars[i];
        if (/\s/.test(next) || CJK_CHAR_RE.test(next) || KINSOKU_NO_END.has(next)) break;
        if (KINSOKU_NO_START.has(next) && (i + 1 >= chars.length || !/[A-Za-z0-9]/.test(chars[i + 1]))) break;
        word += next;
        i += 1;
      }
      tokens.push({ text: word, isSpace: false });
    }
  }
  return tokens;
}

function joinTokens(list) {
  let out = '';
  for (let i = 0; i < list.length; i += 1) out += list[i].text;
  return out;
}

function trimTrailingSpaceTokens(list) {
  let end = list.length;
  while (end > 0 && list[end - 1].isSpace) end -= 1;
  return end === list.length ? list : list.slice(0, end);
}

/**
 * CJK-aware greedy word/character wrap into lines that fit `maxWidth`, with
 * explicit `\n` paragraph preservation, Latin word preservation (breaking
 * mid-word only when a single word exceeds `maxWidth`), and basic kinsoku
 * punctuation rules. Signature is backward-compatible with `(ctx, text, maxWidth, font)`.
 */
export function wrapText(ctx, text, maxWidth, font) {
  const raw = String(text ?? '');
  const paragraphs = raw.split(/\r\n|\r|\n/);
  if (!ctx) return paragraphs.length ? paragraphs : [''];

  const prev = ctx.font;
  if (font) ctx.font = font;
  const target = Math.max(1, Number(maxWidth) || 1);
  const measure = (s) => ctx.measureText(s).width;
  const allLines = [];

  for (const para of paragraphs) {
    if (para.length === 0) {
      allLines.push('');
      continue;
    }
    const tokens = tokenizeParagraph(para);
    const paraLines = [];
    let lineTokens = [];

    const flush = () => {
      const trimmed = trimTrailingSpaceTokens(lineTokens);
      if (trimmed.length > 0) paraLines.push(joinTokens(trimmed));
      lineTokens = [];
    };

    const pushOverlongWord = (wordText) => {
      const glyphs = Array.from(wordText);
      let chunk = '';
      for (const ch of glyphs) {
        const next = chunk + ch;
        if (!chunk || measure(next) <= target) {
          chunk = next;
        } else {
          paraLines.push(chunk);
          chunk = ch;
        }
      }
      if (chunk) lineTokens = [{ text: chunk, isSpace: false }];
    };

    for (const tok of tokens) {
      if (tok.isSpace) {
        if (lineTokens.length > 0) lineTokens.push(tok);
        continue;
      }

      const candidate = joinTokens(lineTokens) + tok.text;
      if (measure(candidate) <= target) {
        lineTokens.push(tok);
        continue;
      }

      const trimmed = trimTrailingSpaceTokens(lineTokens);
      if (trimmed.length === 0) {
        lineTokens = [];
        pushOverlongWord(tok.text);
        continue;
      }

      if (KINSOKU_NO_START.has(tok.text)) {
        // Pull the last breakable unit (and any immediately preceding opening
        // bracket) to the next line so the wrapped line never starts with
        // closing/prohibited punctuation.
        let pullStart = trimmed.length - 1;
        while (pullStart > 0 && KINSOKU_NO_END.has(trimmed[pullStart - 1].text)) {
          pullStart -= 1;
        }
        const head = trimTrailingSpaceTokens(trimmed.slice(0, pullStart));
        if (head.length > 0) {
          const pulled = trimmed.slice(pullStart);
          paraLines.push(joinTokens(head));
          lineTokens = [...pulled, tok];
        } else {
          // Cannot pull without emptying the current line: hang punctuation.
          lineTokens = [...trimmed, tok];
        }
        continue;
      }

      if (KINSOKU_NO_END.has(trimmed[trimmed.length - 1].text)) {
        let pullStart = trimmed.length - 1;
        while (pullStart > 0 && KINSOKU_NO_END.has(trimmed[pullStart - 1].text)) {
          pullStart -= 1;
        }
        const head = trimTrailingSpaceTokens(trimmed.slice(0, pullStart));
        if (head.length > 0) {
          const pulled = trimmed.slice(pullStart);
          paraLines.push(joinTokens(head));
          const combined = joinTokens(pulled) + tok.text;
          if (measure(combined) <= target) {
            lineTokens = [...pulled, tok];
          } else {
            lineTokens = pulled;
            if (measure(tok.text) <= target) {
              flush();
              lineTokens = [tok];
            } else {
              flush();
              pushOverlongWord(tok.text);
            }
          }
          continue;
        }
      }

      lineTokens = trimmed;
      flush();
      if (measure(tok.text) <= target) {
        lineTokens = [tok];
      } else {
        pushOverlongWord(tok.text);
      }
    }

    flush();
    allLines.push(...(paraLines.length ? paraLines : ['']));
  }

  ctx.font = prev;
  return allLines.length ? allLines : [''];
}

/**
 * Measure the advance width of `text` with extra letter-spacing `tracking` (px)
 * inserted between adjacent characters.
 */
export function measureTrackedText(ctx, text, tracking = 0) {
  if (!ctx) return 0;
  const s = String(text ?? '');
  if (!s) return 0;
  const tr = Number(tracking) || 0;
  if (tr === 0) return ctx.measureText(s).width;
  const chars = Array.from(s);
  let width = 0;
  for (let i = 0; i < chars.length; i += 1) {
    width += ctx.measureText(chars[i]).width;
  }
  return width + tr * Math.max(0, chars.length - 1);
}

/**
 * Draw `text` onto a 2D canvas context with explicit letter-spacing `tracking` (px)
 * and horizontal alignment (`'left'`, `'center'`, `'right'`). Restores `ctx.textAlign`
 * and returns the measured total width.
 */
export function fillTrackedText(ctx, text, x, y, tracking = 0, align = 'left') {
  if (!ctx) return 0;
  const s = String(text ?? '');
  if (!s) return 0;
  const tr = Number(tracking) || 0;
  const totalWidth = measureTrackedText(ctx, s, tr);
  const px = Number(x) || 0;
  const py = Number(y) || 0;
  let cursorX = px;
  if (align === 'center') cursorX = px - totalWidth * 0.5;
  else if (align === 'right' || align === 'end') cursorX = px - totalWidth;

  const prevAlign = ctx.textAlign;
  ctx.textAlign = 'left';
  if (tr === 0) {
    ctx.fillText(s, cursorX, py);
  } else {
    const chars = Array.from(s);
    for (let i = 0; i < chars.length; i += 1) {
      const ch = chars[i];
      ctx.fillText(ch, cursorX, py);
      cursorX += ctx.measureText(ch).width + tr;
    }
  }
  ctx.textAlign = prevAlign;
  return totalWidth;
}
