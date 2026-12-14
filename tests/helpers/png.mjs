import zlib from 'node:zlib';

export const PNG_SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

const COLOR_TYPE_BY_CHANNELS = Object.freeze({
  1: 0, // grayscale
  2: 4, // grayscale + alpha
  3: 2, // RGB
  4: 6, // RGBA
});

export function crc32(buf) {
  let c = 0xffffffff;
  for (const byte of buf) {
    c ^= byte;
    for (let k = 0; k < 8; k += 1) {
      c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

export function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typed = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(typed), 0);
  return Buffer.concat([len, typed, crc]);
}

/**
 * Build an uncompressed-filter 8-bit PNG buffer (supports 1, 2, 3, or 4 channels).
 * @param {number} width
 * @param {number} height
 * @param {(x: number, y: number) => number | number[]} pixelAt
 * @param {{ channels?: 1 | 2 | 3 | 4 }} [options]
 */
export function makePng(width, height, pixelAt, { channels = 4 } = {}) {
  const colorType = COLOR_TYPE_BY_CHANNELS[channels];
  if (colorType === undefined) {
    throw new Error(`Unsupported PNG channel count: ${channels} (expected 1, 2, 3, or 4)`);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = colorType;
  const stride = width * channels;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y += 1) {
    const rowStart = y * (stride + 1);
    raw[rowStart] = 0; // filter type 0 (None)
    for (let x = 0; x < width; x += 1) {
      const px = pixelAt(x, y);
      const off = rowStart + 1 + x * channels;
      if (channels === 1) {
        raw[off] = Array.isArray(px) ? px[0] : px;
      } else if (channels === 2) {
        raw[off] = px[0];
        raw[off + 1] = px[1] ?? 255;
      } else if (channels === 3) {
        raw[off] = px[0];
        raw[off + 1] = px[1];
        raw[off + 2] = px[2];
      } else {
        raw[off] = px[0];
        raw[off + 1] = px[1];
        raw[off + 2] = px[2];
        raw[off + 3] = px[3] ?? 255;
      }
    }
  }
  return Buffer.concat([
    PNG_SIG,
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}
