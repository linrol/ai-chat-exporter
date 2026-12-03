/**
 * Generates crisp anti-aliased PNG icons (16x16, 48x48, 128x128) and icon.svg
 * for ChatVault using pure Node.js (zero native dependencies).
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';

const __dirname = dirname(fileURLToPath(import.meta.url));
const outDir = resolve(__dirname, '../public/icons');
mkdirSync(outDir, { recursive: true });

const svgContent = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" fill="none">
  <defs>
    <linearGradient id="bg" x1="12" y1="8" x2="116" y2="120" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#4F46E5"/>
      <stop offset="100%" stop-color="#7C3AED"/>
    </linearGradient>
    <linearGradient id="accent" x1="40" y1="32" x2="92" y2="96" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#FFFFFF"/>
      <stop offset="100%" stop-color="#E0E7FF"/>
    </linearGradient>
  </defs>
  <rect x="6" y="6" width="116" height="116" rx="28" fill="url(#bg)"/>
  <path d="M32 34C32 27.3726 37.3726 22 44 22H84C90.6274 22 96 27.3726 96 34V74C96 80.6274 90.6274 86 84 86H55L38 102V86H44C37.3726 86 32 80.6274 32 74V34Z" fill="url(#accent)" fill-opacity="0.16" stroke="#FFFFFF" stroke-width="5" stroke-linejoin="round"/>
  <path d="M64 38V68M64 68L51 55M64 68L77 55" stroke="#FFFFFF" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>
  <path d="M47 76H81" stroke="#A5B4FC" stroke-width="6" stroke-linecap="round"/>
</svg>
`;

writeFileSync(resolve(outDir, 'icon.svg'), svgContent, 'utf8');

// CRC32 table for PNG chunk encoding
const crcTable = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) {
    c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  crcTable[n] = c >>> 0;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const body = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(body), 0);
  return Buffer.concat([lenBuf, body, crcBuf]);
}

function encodePng(width, height, rgba) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4 + 1;
  const raw = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    raw[y * stride] = 0; // filter None
    rgba.copy(raw, y * stride + 1, y * width * 4, (y + 1) * width * 4);
  }

  const compressed = deflateSync(raw, { level: 9 });
  return Buffer.concat([
    sig,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', compressed),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

// Signed distance helpers in normalized [0..1] coordinate space
function sdRoundedBox(px, py, cx, cy, hx, hy, r) {
  const qx = Math.abs(px - cx) - hx + r;
  const qy = Math.abs(py - cy) - hy + r;
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
}

function sdSegment(px, py, ax, ay, bx, by) {
  const pax = px - ax;
  const pay = py - ay;
  const bax = bx - ax;
  const bay = by - ay;
  const h = Math.max(0, Math.min(1, (pax * bax + pay * bay) / (bax * bax + bay * bay)));
  return Math.hypot(pax - bax * h, pay - bay * h);
}

function clamp(v, lo = 0, hi = 1) {
  return Math.max(lo, Math.min(hi, v));
}

function blend(dst, src) {
  const sa = src[3];
  const da = dst[3];
  const outA = sa + da * (1 - sa);
  if (outA <= 0) return [0, 0, 0, 0];
  return [
    (src[0] * sa + dst[0] * da * (1 - sa)) / outA,
    (src[1] * sa + dst[1] * da * (1 - sa)) / outA,
    (src[2] * sa + dst[2] * da * (1 - sa)) / outA,
    outA,
  ];
}

function renderIcon(size) {
  const rgba = Buffer.alloc(size * size * 4);
  const samples = 4; // 4x4 supersampling for crisp edges
  const pxScale = 1 / size;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let rAcc = 0;
      let gAcc = 0;
      let bAcc = 0;
      let aAcc = 0;

      for (let sy = 0; sy < samples; sy++) {
        for (let sx = 0; sx < samples; sx++) {
          const u = (x + (sx + 0.5) / samples) / size;
          const v = (y + (sy + 0.5) / samples) / size;

          let col = [0, 0, 0, 0];

          // Background rounded square
          const dBg = sdRoundedBox(u, v, 0.5, 0.5, 0.455, 0.455, 0.22);
          const bgAlpha = clamp(0.5 - dBg / pxScale);
          if (bgAlpha > 0) {
            const t = clamp(u * 0.55 + v * 0.55);
            const br = 79 + (124 - 79) * t; // #4F46E5 -> #7C3AED
            const bg = 70 + (58 - 70) * t;
            const bb = 229 + (237 - 229) * t;
            col = blend(col, [br, bg, bb, bgAlpha]);
          }

          // Subtle chat bubble container
          const dBubble = sdRoundedBox(u, v, 0.5, 0.455, 0.27, 0.245, 0.09);
          const bubbleFillAlpha = clamp(0.5 - dBubble / pxScale) * 0.16;
          if (bubbleFillAlpha > 0) {
            col = blend(col, [255, 255, 255, bubbleFillAlpha]);
          }
          const bubbleStroke = Math.abs(dBubble) - 0.022;
          const bubbleStrokeAlpha = clamp(0.5 - bubbleStroke / pxScale) * 0.92;
          if (bubbleStrokeAlpha > 0) {
            col = blend(col, [255, 255, 255, bubbleStrokeAlpha]);
          }

          // Export arrow (downward shaft + chevron)
          const strokeR = size <= 16 ? 0.048 : 0.036;
          const dShaft = sdSegment(u, v, 0.5, 0.29, 0.5, 0.54) - strokeR;
          const dLeft = sdSegment(u, v, 0.5, 0.54, 0.39, 0.43) - strokeR;
          const dRight = sdSegment(u, v, 0.5, 0.54, 0.61, 0.43) - strokeR;
          const dArrow = Math.min(dShaft, dLeft, dRight);
          const arrowAlpha = clamp(0.5 - dArrow / pxScale);
          if (arrowAlpha > 0) {
            col = blend(col, [255, 255, 255, arrowAlpha]);
          }

          // Bottom tray bar inside bubble
          const dBar = sdSegment(u, v, 0.36, 0.62, 0.64, 0.62) - (size <= 16 ? 0.04 : 0.028);
          const barAlpha = clamp(0.5 - dBar / pxScale);
          if (barAlpha > 0) {
            col = blend(col, [199, 210, 254, barAlpha]);
          }

          // Subtle chat bubble tail at bottom-left
          const dTail = sdSegment(u, v, 0.34, 0.70, 0.30, 0.79) - 0.026;
          const tailAlpha = clamp(0.5 - dTail / pxScale) * 0.92;
          if (tailAlpha > 0) {
            col = blend(col, [255, 255, 255, tailAlpha]);
          }

          rAcc += col[0] * col[3];
          gAcc += col[1] * col[3];
          bAcc += col[2] * col[3];
          aAcc += col[3];
        }
      }

      const n = samples * samples;
      const outA = aAcc / n;
      const idx = (y * size + x) * 4;
      if (outA > 0) {
        rgba[idx] = Math.round(clamp(rAcc / aAcc, 0, 255));
        rgba[idx + 1] = Math.round(clamp(gAcc / aAcc, 0, 255));
        rgba[idx + 2] = Math.round(clamp(bAcc / aAcc, 0, 255));
        rgba[idx + 3] = Math.round(clamp(outA * 255, 0, 255));
      }
    }
  }

  return encodePng(size, size, rgba);
}

for (const size of [16, 48, 128]) {
  const png = renderIcon(size);
  writeFileSync(resolve(outDir, `icon${size}.png`), png);
  console.log(`Generated public/icons/icon${size}.png (${png.length} bytes)`);
}
console.log('Generated public/icons/icon.svg');
