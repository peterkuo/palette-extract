// Project-specific icon generator for Palette Studio (palette-extract).
// Draws three rounded vertical color swatch bars on a warm paper canvas.
import { deflateSync, crc32 } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';

function u32(n) {
  const b = Buffer.alloc(4);
  b.writeUInt32BE(n);
  return b;
}

function chunk(type, data) {
  const input = Buffer.concat([Buffer.from(type), data]);
  return Buffer.concat([u32(data.length), input, u32(crc32(input))]);
}

function inRoundRect(x, y, rx, ry, rw, rh, rad) {
  const cx = Math.max(rx + rad, Math.min(x, rx + rw - rad));
  const cy = Math.max(ry + rad, Math.min(y, ry + rh - rad));
  const dx = x - cx;
  const dy = y - cy;
  return dx * dx + dy * dy <= rad * rad;
}

function blend(bg, fg, alpha) {
  const r = Math.round(((bg >> 16) & 255) * (1 - alpha) + ((fg >> 16) & 255) * alpha);
  const g = Math.round(((bg >> 8) & 255) * (1 - alpha) + ((fg >> 8) & 255) * alpha);
  const b = Math.round((bg & 255) * (1 - alpha) + (fg & 255) * alpha);
  return (r << 16) | (g << 8) | b;
}

mkdirSync('icons', { recursive: true });

const bg = 0xf5f2eb;
const swatches = [
  { x: 0.16, y: 0.22, w: 0.21, h: 0.56, r: 0.045, color: 0x22433b }, // Deep pine
  { x: 0.395, y: 0.17, w: 0.21, h: 0.66, r: 0.045, color: 0xc96f53 }, // Terracotta
  { x: 0.63, y: 0.26, w: 0.21, h: 0.52, r: 0.045, color: 0xd9a74a }  // Warm ochre
];

for (const n of [180, 192, 512]) {
  const data = Buffer.alloc((n * 3 + 1) * n);
  for (let y = 0; y < n; y++) {
    const rowOff = y * (n * 3 + 1);
    data[rowOff] = 0;
    for (let x = 0; x < n; x++) {
      // 2x2 supersampling for smooth rounded swatch edges
      let rSum = 0, gSum = 0, bSum = 0;
      for (let sy = 0; sy < 2; sy++) {
        for (let sx = 0; sx < 2; sx++) {
          const u = (x + (sx + 0.5) * 0.5) / n;
          const v = (y + (sy + 0.5) * 0.5) / n;
          let col = bg;
          // Subtle inner card frame
          if (!inRoundRect(u, v, 0.05, 0.05, 0.90, 0.90, 0.16)) {
            col = 0xeae5da;
          }
          for (const s of swatches) {
            if (inRoundRect(u, v, s.x, s.y, s.w, s.h, s.r)) {
              // Subtle lower paper-label highlight notch
              const notch = inRoundRect(u, v, s.x + 0.025, s.y + s.h - 0.11, s.w - 0.05, 0.075, 0.02);
              col = notch ? blend(s.color, 0xfffef9, 0.86) : s.color;
            }
          }
          rSum += (col >> 16) & 255;
          gSum += (col >> 8) & 255;
          bSum += col & 255;
        }
      }
      const px = rowOff + 1 + x * 3;
      data[px] = Math.round(rSum / 4);
      data[px + 1] = Math.round(gSum / 4);
      data[px + 2] = Math.round(bSum / 4);
    }
  }
  const png = Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    chunk('IHDR', Buffer.concat([u32(n), u32(n), Buffer.from([8, 2, 0, 0, 0])])),
    chunk('IDAT', deflateSync(data)),
    chunk('IEND', Buffer.alloc(0))
  ]);
  writeFileSync('icons/app-' + n + '.png', png);
}
console.log('Generated icons/app-180.png, app-192.png, app-512.png');
