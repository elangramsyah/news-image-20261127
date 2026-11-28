// The World in One Image — Friday 27 November 2026.
// Entry for the make.fun bounty "Sum up 27 November's world news in one image".
// This program draws a one-page newspaper front page of that day's news with
// its own raster canvas, stroke typeface and PNG encoder (Node 22, standard
// library only, no network, no assets on disk), and writes it to
// /output/entry.png (or $MAKEFUN_OUTPUT_DIR/entry.png when run locally).
// Every run writes exactly the same bytes.

import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

// ---------------------------------------------------------------- canvas ----
// The page is composed in a 1024x1024 space and rasterised at 2x, then
// box-downsampled, so strokes and letterforms land smoothly.

const SS = 2;                 // supersampling factor
const W = 1024, H = 1024;     // final size
const RW = W * SS, RH = H * SS;
const px = new Float32Array(RW * RH * 3); // r,g,b in 0..255

type RGB = [number, number, number];
const rgb = (hex: number): RGB => [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255];

const PAPER: RGB = rgb(0xf7f1e3);
const INK: RGB = rgb(0x1d2733);
const BODY: RGB = rgb(0x39424d);
const MUTED: RGB = rgb(0x77808a);
const NAVY: RGB = rgb(0x16334f);
const NAVY2: RGB = rgb(0x1f4a73);
const CREAM: RGB = rgb(0xf3ead6);
const FAINT: RGB = rgb(0xd9d2c0);
const RED: RGB = rgb(0xbc3527);
const TEAL: RGB = rgb(0x1d7a6f);
const GOLD: RGB = rgb(0xd99a26);
const PLUM: RGB = rgb(0x6d4a9e);
const SKY: RGB = rgb(0x9fc3e8);

function blend(x: number, y: number, c: RGB, a: number): void {
  if (x < 0 || y < 0 || x >= RW || y >= RH || a <= 0) return;
  const i = (y * RW + x) * 3;
  if (a >= 1) { px[i] = c[0]; px[i + 1] = c[1]; px[i + 2] = c[2]; return; }
  px[i] += (c[0] - px[i]) * a;
  px[i + 1] += (c[1] - px[i + 1]) * a;
  px[i + 2] += (c[2] - px[i + 2]) * a;
}

function fillAll(c: RGB): void {
  for (let i = 0; i < RW * RH; i++) { px[i * 3] = c[0]; px[i * 3 + 1] = c[1]; px[i * 3 + 2] = c[2]; }
}

// All drawing primitives take page coordinates (1024 space).

function rect(x: number, y: number, w: number, h: number, c: RGB): void {
  const x0 = Math.round(x * SS), y0 = Math.round(y * SS);
  const x1 = Math.round((x + w) * SS), y1 = Math.round((y + h) * SS);
  for (let j = y0; j < y1; j++) for (let i = x0; i < x1; i++) blend(i, j, c, 1);
}

function disc(cx: number, cy: number, r: number, c: RGB): void {
  const R = r * SS, CX = cx * SS, CY = cy * SS;
  const x0 = Math.floor(CX - R - 1), x1 = Math.ceil(CX + R + 1);
  const y0 = Math.floor(CY - R - 1), y1 = Math.ceil(CY + R + 1);
  for (let j = y0; j <= y1; j++) for (let i = x0; i <= x1; i++) {
    const d = Math.hypot(i + 0.5 - CX, j + 0.5 - CY);
    blend(i, j, c, Math.min(1, Math.max(0, R + 0.5 - d)));
  }
}

function ring(cx: number, cy: number, r: number, w: number, c: RGB): void {
  const R = r * SS, CX = cx * SS, CY = cy * SS, hw = (w * SS) / 2;
  const x0 = Math.floor(CX - R - hw - 1), x1 = Math.ceil(CX + R + hw + 1);
  const y0 = Math.floor(CY - R - hw - 1), y1 = Math.ceil(CY + R + hw + 1);
  for (let j = y0; j <= y1; j++) for (let i = x0; i <= x1; i++) {
    const d = Math.abs(Math.hypot(i + 0.5 - CX, j + 0.5 - CY) - R);
    blend(i, j, c, Math.min(1, Math.max(0, hw + 0.5 - d)));
  }
}

// Scanline polygon fill (even-odd), page coordinates.
function poly(pts: number[][], c: RGB): void {
  const P = pts.map(([x, y]) => [x * SS, y * SS]);
  let minY = Infinity, maxY = -Infinity;
  for (const [, y] of P) { minY = Math.min(minY, y); maxY = Math.max(maxY, y); }
  const y0 = Math.max(0, Math.floor(minY)), y1 = Math.min(RH - 1, Math.ceil(maxY));
  for (let j = y0; j <= y1; j++) {
    const yc = j + 0.5, xs: number[] = [];
    for (let k = 0; k < P.length; k++) {
      const [ax, ay] = P[k], [bx, by] = P[(k + 1) % P.length];
      if ((ay <= yc && by > yc) || (by <= yc && ay > yc)) xs.push(ax + ((yc - ay) / (by - ay)) * (bx - ax));
    }
    xs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const xa = Math.max(0, Math.floor(xs[k])), xb = Math.min(RW - 1, Math.ceil(xs[k + 1]));
      for (let i = xa; i <= xb; i++) blend(i, j, c, 1);
    }
  }
}

// A thick round-capped segment, page coordinates.
function seg(x1: number, y1: number, x2: number, y2: number, w: number, c: RGB): void {
  const dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy);
  if (len < 1e-6) { disc(x1, y1, w / 2, c); return; }
  const nx = (-dy / len) * (w / 2), ny = (dx / len) * (w / 2);
  poly([[x1 + nx, y1 + ny], [x2 + nx, y2 + ny], [x2 - nx, y2 - ny], [x1 - nx, y1 - ny]], c);
  disc(x1, y1, w / 2, c); disc(x2, y2, w / 2, c);
}

function path(pts: number[][], w: number, c: RGB, close = false): void {
  for (let k = 0; k + 1 < pts.length; k++) seg(pts[k][0], pts[k][1], pts[k + 1][0], pts[k + 1][1], w, c);
  if (close && pts.length > 2) seg(pts[pts.length - 1][0], pts[pts.length - 1][1], pts[0][0], pts[0][1], w, c);
}

// ------------------------------------------------------------ PNG output ----

const CRC_TABLE = (() => {
  const t = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c;
  }
  return t;
})();

function crc32(buf: Buffer): number {
  let c = -1;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 255] ^ (c >>> 8);
  return (c ^ -1) >>> 0;
}

function chunk(type: string, data: Buffer): Buffer {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, 'ascii');
  data.copy(out, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
  return out;
}

function encodePNG(): Buffer {
  // Downsample 2x -> 1x by box average.
  const raw = Buffer.alloc(H * (1 + W * 3));
  for (let j = 0; j < H; j++) {
    raw[j * (1 + W * 3)] = 0; // filter: none
    for (let i = 0; i < W; i++) {
      let r = 0, g = 0, b = 0;
      for (let dj = 0; dj < SS; dj++) for (let di = 0; di < SS; di++) {
        const k = ((j * SS + dj) * RW + (i * SS + di)) * 3;
        r += px[k]; g += px[k + 1]; b += px[k + 2];
      }
      const n = SS * SS, o = j * (1 + W * 3) + 1 + i * 3;
      raw[o] = Math.round(r / n); raw[o + 1] = Math.round(g / n); raw[o + 2] = Math.round(b / n);
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(W, 0); ihdr.writeUInt32BE(H, 4);
  ihdr[8] = 8; ihdr[9] = 2; // 8-bit truecolour
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// ------------------------------------------------------------- typeface -----
// A hand-drawn stroke face. Each glyph is a tiny path program in a box
// 9 units tall: y=0 is the cap top, y=7 the baseline, y=9 the descender
// floor. Commands: M/L line, Q quadratic curve, O ellipse outline,
// F filled dot. The parser flattens everything to polylines.

const GLYPHS: Record<string, string> = {
  A: 'M0,7 L3,0 L6,7 M1.3,4.5 L4.7,4.5',
  B: 'M0,7 L0,0 L3.4,0 Q5.7,0.3 5.7,1.8 Q5.7,3.2 3.4,3.5 L0,3.5 M3.4,3.5 Q5.9,3.8 5.9,5.2 Q5.9,7 3.7,7 L0,7',
  C: 'M5.3,1.5 L4.1,0.4 L2.5,0 L1,0.7 L0.4,2.1 L0.4,4.9 L1,6.3 L2.5,7 L4.1,6.6 L5.3,5.5',
  D: 'M0,7 L0,0 L2.9,0 Q5.9,0.5 5.9,3.5 Q5.9,6.5 2.9,7 L0,7',
  E: 'M5.4,0 L0,0 L0,7 L5.4,7 M0,3.5 L4.4,3.5',
  F: 'M5.4,0 L0,0 L0,7 M0,3.5 L4.2,3.5',
  G: 'M5.3,1.5 L4.1,0.4 L2.5,0 L1,0.7 L0.4,2.1 L0.4,4.9 L1,6.3 L2.5,7 L4.1,6.6 L5.3,5.5 M3.3,3.9 L5.7,3.9 L5.7,6.2',
  H: 'M0,0 L0,7 M6,0 L6,7 M0,3.5 L6,3.5',
  I: 'M2.6,0 L2.6,7 M1,0 L4.2,0 M1,7 L4.2,7',
  J: 'M5.4,0 L5.4,5.1 Q5.4,7 3.6,7 Q1.9,7 1.7,5.5',
  K: 'M0,0 L0,7 M5.6,0 L0.7,3.6 M1.9,2.7 L6,7',
  L: 'M0,0 L0,7 L5.6,7',
  M: 'M0,7 L0,0 L3,4.4 L6,0 L6,7',
  N: 'M0,7 L0,0 L6,7 L6,0',
  O: 'O3,3.5,2.7,3.5',
  P: 'M0,7 L0,0 L3.4,0 Q5.8,0.3 5.8,2 Q5.8,3.7 3.4,3.8 L0,3.8',
  Q: 'O3,3.5,2.7,3.5 M4.1,5.4 L6.3,7.5',
  R: 'M0,7 L0,0 L3.4,0 Q5.8,0.3 5.8,2 Q5.8,3.7 3.4,3.8 L0,3.8 M3.3,3.8 L6,7',
  S: 'M5.4,1.3 Q4.6,0 3,0 Q0.9,0.2 0.9,1.9 Q0.9,3.2 3.1,3.6 Q5.4,3.9 5.4,5.3 Q5.4,7 3,7 Q1.3,7 0.6,5.8',
  T: 'M0,0 L6,0 M3,0 L3,7',
  U: 'M0,0 L0,4.7 Q0,7 3,7 Q6,7 6,4.7 L6,0',
  V: 'M0,0 L3,7 L6,0',
  W: 'M0,0 L1.5,7 L3,2.9 L4.5,7 L6,0',
  X: 'M0,0 L6,7 M6,0 L0,7',
  Y: 'M0,0 L3,3.4 L6,0 M3,3.4 L3,7',
  Z: 'M0,0 L6,0 L0,7 L6,7',
  a: 'O2.5,4.8,2.1,2.2 M4.7,2.6 L4.7,7',
  'á': 'O2.5,4.8,2.1,2.2 M4.7,2.6 L4.7,7 M4.4,1.3 L5.5,0.1',
  b: 'M0.7,0 L0.7,7 O3.2,4.8,2.2,2.2',
  c: 'M5,3.6 L4,2.8 L2.9,2.6 L1.6,2.9 L0.7,4 L0.7,5.6 L1.6,6.7 L2.9,7 L4,6.8 L5,6',
  d: 'O2.5,4.8,2.1,2.2 M4.7,0 L4.7,7',
  e: 'M0.6,4.7 L5,4.7 L4.9,3.4 L3.9,2.7 L2.8,2.6 L1.7,2.8 L0.8,3.6 L0.6,4.7 L0.7,5.9 L1.6,6.8 L2.9,7 L4.2,6.8 L5,5.9',
  f: 'M4.8,1.2 Q4.4,0 3,0 Q1.6,0 1.6,2 L1.6,7 M0.4,2.7 L4.2,2.7',
  g: 'O2.5,4.6,2.1,2.1 M4.7,2.6 L4.7,6.2 Q4.7,8.8 2.6,8.8 Q1.2,8.8 0.7,7.9',
  h: 'M0.6,0 L0.6,7 M0.6,4.4 Q0.8,2.6 3,2.6 Q5.1,2.6 5.1,4.6 L5.1,7',
  i: 'M2.4,2.6 L2.4,7 F2.4,0.9,0.55',
  j: 'M3.4,2.6 L3.4,6.7 Q3.4,8.8 1.8,8.8 Q0.8,8.8 0.6,7.8 F3.4,0.9,0.55',
  k: 'M0.6,0 L0.6,7 M4.8,2.6 L1,5 M2.1,4.2 L5.2,7',
  l: 'M1.8,0 L1.8,7',
  m: 'M0.4,2.6 L0.4,7 M0.4,4.3 Q0.6,2.6 2.2,2.6 Q3.8,2.6 3.8,4.5 L3.8,7 M3.8,4.3 Q4,2.6 5.6,2.6 Q7.2,2.6 7.2,4.5 L7.2,7',
  n: 'M0.4,2.6 L0.4,7 M0.4,4.4 Q0.6,2.6 2.8,2.6 Q5,2.6 5,4.6 L5,7',
  o: 'O2.8,4.8,2.4,2.2',
  p: 'O2.5,4.8,2.1,2.2 M0.5,2.6 L0.5,9',
  q: 'O2.5,4.8,2.1,2.2 M4.7,2.6 L4.7,8.5 Q5.3,9.2 6.3,8.7',
  r: 'M0.6,2.6 L0.6,7 M0.6,4.2 Q1,2.6 3,2.6 Q4.2,2.6 4.6,3.2',
  s: 'M4.8,3.4 Q4.2,2.6 2.8,2.6 Q1,2.6 1,3.8 Q1,4.8 2.9,5.1 Q4.9,5.4 4.9,6.1 Q4.9,7 2.9,7 Q1.4,7 0.7,6.1',
  t: 'M2.4,0.8 L2.4,5.8 Q2.4,7 3.8,7 Q4.6,7 5,6.6 M0.6,2.8 L4.8,2.8',
  u: 'M0.6,2.6 L0.6,4.8 Q0.6,7 2.9,7 Q5.2,7 5.2,4.8 L5.2,2.6 M5.2,4.8 L5.2,7',
  v: 'M0.4,2.6 L2.8,7 L5.4,2.6',
  w: 'M0.2,2.6 L1.4,7 L2.9,3.9 L4.4,7 L5.8,2.6',
  x: 'M0.6,2.6 L5,7 M5,2.6 L0.6,7',
  y: 'M0.4,2.6 L2.9,5.8 M5.4,2.6 L2.9,5.8 L2.7,7.4 Q2.6,8.9 1,8.9 Q0.2,8.9 0.1,8',
  z: 'M0.6,2.6 L5,2.6 L0.6,7 L5,7',
  '0': 'O3,3.5,2.5,3.5',
  '1': 'M1.5,1.5 L3.3,0 L3.3,7 M1.1,7 L5.3,7',
  '2': 'M0.8,1.6 Q1,0 3,0 Q5.4,0 5.4,1.8 Q5.4,3.4 0.8,7 L5.6,7',
  '3': 'M0.8,1.2 Q1.6,0 3,0 Q5.2,0 5.2,1.7 Q5.2,3.2 3.2,3.5 Q5.4,3.8 5.4,5.3 Q5.4,7 3,7 Q1.4,7 0.7,5.9',
  '4': 'M3.8,7 L3.8,0 L0.6,5 L5.8,5',
  '5': 'M5.2,0 L1,0 L0.9,3.4 Q2.2,2.9 3.4,3 Q5.4,3.2 5.4,5.1 Q5.4,7 3,7 Q1.2,7 0.7,5.8',
  '6': 'M5,1 Q3.4,0 2,1.2 Q0.6,2.5 0.6,4.8 Q0.6,7 3,7 Q5.4,7 5.4,5 Q5.4,3.1 3,3.1 Q1.4,3.1 0.7,4.4',
  '7': 'M0.6,0 L5.6,0 L2.6,7',
  '8': 'O3,1.8,2,1.8 O3,5.1,2.5,1.9',
  '9': 'M0.9,5.9 Q2.4,7 3.9,6 Q5.4,4.8 5.4,2.4 Q5.4,0 3,0 Q0.6,0 0.6,2.1 Q0.6,3.9 3,3.9 Q4.6,3.9 5.3,2.9',
  '.': 'F1.3,6.7,0.5',
  ',': 'F1.6,6.2,0.5 M1.9,6.6 Q1.7,7.8 0.7,8.4',
  ':': 'F1.3,2.1,0.5 F1.3,6.7,0.5',
  ';': 'F1.6,2.1,0.5 F1.6,6.2,0.5 M1.9,6.6 Q1.7,7.8 0.7,8.4',
  "'": 'M2.1,0.3 L1.4,2.2',
  '-': 'M0.6,4 L4.4,4',
  '–': 'M0.4,4 L5.2,4',
  '—': 'M0.2,4 L6.4,4',
  '€': 'M5.2,1.3 L4,0.3 L2.4,0 L0.9,0.7 L0.4,2.2 L0.4,4.8 L0.9,6.3 L2.4,7 L4,6.7 L5.2,5.7 M0.5,3 L4.4,3 M0.5,4.4 L4.4,4.4',
  '£': 'M4.8,1.2 Q4.2,0 2.8,0 Q1.2,0 1.4,1.8 L1.8,5 Q1.9,6.4 1.1,7 L5.4,7 M0.6,3.8 L4.4,3.8',
  '$': 'M5,1.3 Q4.3,0.2 2.9,0.2 Q0.9,0.4 0.9,1.8 Q0.9,3 2.9,3.4 Q5,3.7 5,5 Q5,6.8 2.9,6.8 Q1.3,6.8 0.7,5.7 M2.9,-0.5 L2.9,7.5',
  '%': 'O1.3,1.3,1.1,1.1 M5.4,0 L0.8,7 O4.9,5.7,1.1,1.1',
  '/': 'M5,0 L1,7',
  '(': 'M4.4,0.4 Q1.8,1.8 1.8,3.5 Q1.8,5.2 4.4,6.6',
  ')': 'M1.8,0.4 Q4.4,1.8 4.4,3.5 Q4.4,5.2 1.8,6.6',
  '!': 'M2.4,0 L2.4,4.8 F2.4,6.7,0.5',
  '?': 'M1,1.4 Q1.2,0 3.1,0 Q5.2,0 5.2,1.8 Q5.2,3.4 3.1,4.2 L3.1,5.2 F3.1,6.8,0.5',
  '+': 'M3,1.6 L3,5.6 M1,3.6 L5,3.6',
  '•': 'F2.5,3.8,0.95',
  '·': 'F2.5,3.8,0.8',
  '°': 'O1.7,1.4,1.25,1.25',
};

const ADV: Record<string, number> = {
  I: 3.8, M: 6.8, W: 7.2, m: 8.2, w: 6.6, '%': 7.2, '€': 6.2, '£': 6.2,
  a: 5.7, b: 5.9, c: 5.3, d: 5.7, e: 5.7, f: 4.7, h: 5.9, i: 3.1, j: 3.9,
  k: 5.5, l: 3.1, n: 5.9, o: 5.7, p: 5.7, q: 6.1, r: 4.8, s: 5.5, t: 5.1,
  u: 6.1, v: 5.9, x: 5.7, y: 5.9, z: 5.5, '.': 2.9, ',': 3.1, ':': 2.9,
  ';': 3.1, "'": 2.5, '-': 5, '–': 5.7, '—': 6.9, '/': 5.7, '(': 4.7,
  ')': 4.7, '!': 3.4, '?': 6.1, '+': 6.1, '•': 5.1, '·': 4.6, '°': 3.5,
};
const advOf = (ch: string): number => ADV[ch] ?? 6.5;

// Flatten a glyph path program into polylines and dots, in glyph units.
type GlyphShape = { lines: number[][][]; dots: number[][] };
const glyphCache = new Map<string, GlyphShape>();

function glyphShape(ch: string): GlyphShape {
  const hit = glyphCache.get(ch);
  if (hit) return hit;
  const src = GLYPHS[ch] ?? GLYPHS['?'];
  const lines: number[][][] = [];
  const dots: number[][] = [];
  let cur: number[][] | null = null;
  let cx = 0, cy = 0;
  // A Q command's four numbers arrive as two tokens; rejoin them.
  const raw = src.split(/\s+/).filter(Boolean);
  const toks: string[] = [];
  for (let i = 0; i < raw.length; i++) {
    if (raw[i][0] === 'Q' && i + 1 < raw.length) { toks.push(raw[i] + ',' + raw[i + 1]); i++; }
    else toks.push(raw[i]);
  }
  for (const tok of toks) {
    const cmd = tok[0];
    const nums = tok.slice(1).split(',').map(Number);
    if (cmd === 'M') { cur = [[nums[0], nums[1]]]; lines.push(cur); cx = nums[0]; cy = nums[1]; }
    else if (cmd === 'L') { cur?.push([nums[0], nums[1]]); cx = nums[0]; cy = nums[1]; }
    else if (cmd === 'Q') {
      const [qx, qy, x, y] = nums;
      for (let s = 1; s <= 10; s++) {
        const t = s / 10, u = 1 - t;
        cur?.push([u * u * cx + 2 * u * t * qx + t * t * x, u * u * cy + 2 * u * t * qy + t * t * y]);
      }
      cx = x; cy = y;
    } else if (cmd === 'O') {
      const [ox, oy, rx, ry] = nums;
      const ringPts: number[][] = [];
      for (let s = 0; s <= 24; s++) {
        const a = (s / 24) * Math.PI * 2;
        ringPts.push([ox + rx * Math.cos(a), oy + ry * Math.sin(a)]);
      }
      lines.push(ringPts); cur = null;
    } else if (cmd === 'F') { dots.push(nums); }
  }
  const shape = { lines, dots };
  glyphCache.set(ch, shape);
  return shape;
}

// size = cap height in page px; weight = stroke width in glyph units.
// (x, y) is the top of the cap line. Returns the advance width used.
function drawText(text: string, x: number, y: number, size: number, c: RGB,
                   weight = 0.92, tracking = 1): number {
  const u = size / 7;
  let pen = x;
  for (const ch of text) {
    if (ch === ' ') { pen += 3.3 * u * tracking; continue; }
    const sh = glyphShape(ch);
    for (const line of sh.lines) {
      const pts = line.map(([gx, gy]) => [pen + gx * u, y + gy * u]);
      path(pts, weight * u, c);
    }
    for (const [gx, gy, r] of sh.dots) disc(pen + gx * u, y + gy * u, r * u, c);
    pen += advOf(ch) * u * tracking;
  }
  return pen - x;
}

function textWidth(text: string, size: number, tracking = 1): number {
  const u = size / 7;
  let w = 0;
  for (const ch of text) w += (ch === ' ' ? 3.3 : advOf(ch)) * u * tracking;
  return w;
}

function drawCentered(text: string, cx: number, y: number, size: number, c: RGB,
                      weight = 0.92, tracking = 1): void {
  drawText(text, cx - textWidth(text, size, tracking) / 2, y, size, c, weight, tracking);
}

// Fit a single line into maxW by shrinking from startSize; returns size used.
function drawCenteredFit(text: string, cx: number, y: number, maxW: number,
                         startSize: number, c: RGB, weight = 0.92, tracking = 1): number {
  let s = startSize;
  while (s > 8 && textWidth(text, s, tracking) > maxW) s -= 1;
  drawCentered(text, cx, y, s, c, weight, tracking);
  return s;
}

// Greedy word wrap to a pixel width; returns the lines.
function wrap(text: string, maxW: number, size: number, tracking = 1): string[] {
  const words = text.split(' ');
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    const trial = line ? line + ' ' + word : word;
    if (line && textWidth(trial, size, tracking) > maxW) { lines.push(line); line = word; }
    else line = trial;
  }
  if (line) lines.push(line);
  return lines;
}

// ---------------------------------------------------------------- scene -----

function hline(x: number, y: number, w: number, t: number, c: RGB): void {
  rect(x, y - t / 2, w, t, c);
}

// A small category chip: coloured tab + label, returns width used.
function chip(x: number, y: number, label: string, c: RGB): number {
  rect(x, y, 10, 15, c);
  return 18 + drawText(label, x + 18, y + 1.5, 12.5, c, 1.15, 1.04);
}

// Brussels' Atomium, drawn as connected spheres, centred on (cx, cy).
function atomium(cx: number, cy: number): void {
  const s = 54; // half-spacing of the cube
  const back: [number, number][] = [[-s, -s], [s, -s], [-s, s], [s, s]];
  const front: [number, number][] = [[-s * 0.55, -s * 0.45], [s * 1.35, -s * 0.45], [-s * 0.55, s * 1.5], [s * 1.35, s * 1.5]];
  const ctr: [number, number] = [s * 0.4, s * 0.5];
  const rods: [number, number][][] = [];
  for (let i = 0; i < 4; i++) rods.push([back[i], front[i]]);
  rods.push([back[0], back[1]], [back[2], back[3]], [back[0], back[2]], [back[1], back[3]]);
  rods.push([front[0], front[1]], [front[2], front[3]], [front[0], front[2]], [front[1], front[3]]);
  for (const b of back) rods.push([b, ctr]);
  for (const f of front) rods.push([f, ctr]);
  for (const [a, b] of rods) seg(cx + a[0], cy + a[1], cx + b[0], cy + b[1], 5, NAVY2);
  const ball = (p: [number, number], r: number) => {
    disc(cx + p[0], cy + p[1], r, SKY);
    disc(cx + p[0] - r * 0.32, cy + p[1] - r * 0.32, r * 0.38, CREAM);
  };
  for (const b of back) ball(b, 17);
  for (const f of front) ball(f, 19);
  ball(ctr, 23);
  seg(cx + ctr[0], cy + ctr[1] + 21, cx + ctr[0], cy + s * 1.95, 6, NAVY2); // leg
}

// A ring of twelve gold stars, the European flag's motif.
function starRing(cx: number, cy: number, r: number): void {
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 - Math.PI / 2;
    const sx = cx + r * Math.cos(a), sy = cy + r * Math.sin(a);
    const pts: number[][] = [];
    for (let k = 0; k < 10; k++) {
      const ang = -Math.PI / 2 + (k * Math.PI) / 5;
      const rad = k % 2 === 0 ? 7.5 : 3.1;
      pts.push([sx + rad * Math.cos(ang), sy + rad * Math.sin(ang)]);
    }
    poly(pts, GOLD);
  }
}

// Small card icons, drawn in a 44x34 box at (x, y).
function iconDrone(x: number, y: number, c: RGB): void {
  rect(x + 17, y + 13, 12, 8, c);
  for (const [rx, ry] of [[4, 4], [38, 4], [4, 26], [38, 26]]) {
    seg(x + 23, y + 17, x + rx + 3, y + ry + 3, 2.6, c);
    ring(x + rx + 3, y + ry + 3, 5.5, 2.4, c);
  }
}
function iconBurst(x: number, y: number, c: RGB): void {
  const cx = x + 22, cy = y + 17, pts: number[][] = [];
  for (let k = 0; k < 16; k++) {
    const a = (k * Math.PI) / 8;
    const r = k % 2 === 0 ? 16 : 6.5;
    pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a) * 0.82]);
  }
  poly(pts, c);
  disc(cx, cy, 4, PAPER);
}
function iconTag(x: number, y: number, c: RGB): void {
  const pts = [[x + 6, y + 5], [x + 27, y + 5], [x + 42, y + 20], [x + 21, y + 32], [x + 6, y + 21]];
  path(pts, 3.2, c, true);
  disc(x + 13, y + 12, 3, c);
  drawText('%', x + 19, y + 11, 15, c, 1.3);
}
function iconBubbles(x: number, y: number, c: RGB): void {
  path([[x + 4, y + 4], [x + 30, y + 4], [x + 30, y + 20], [x + 16, y + 20], [x + 10, y + 27], [x + 11, y + 20], [x + 4, y + 20]], 3, c, true);
  path([[x + 36, y + 12], [x + 44, y + 12], [x + 44, y + 26], [x + 40, y + 26], [x + 41, y + 31], [x + 35, y + 26], [x + 36, y + 26]], 3, c, true);
}

function card(x: number, y: number, w: number, accent: RGB, cat: string, place: string,
              icon: (ix: number, iy: number, c: RGB) => void,
              headline: string, body: string): void {
  rect(x, y, w, 5, accent);
  chip(x, y + 16, cat, accent);
  const pw = textWidth(place, 12.5, 1.04);
  drawText(place, x + w - pw, y + 17.5, 12.5, MUTED, 1, 1.04);
  icon(x + w - 46, y + 36, accent);
  let cy = y + 44;
  for (const line of wrap(headline, w - 56, 25)) {
    drawText(line, x, cy, 25, INK, 1.22);
    cy += 32;
  }
  cy += 3;
  for (const line of wrap(body, w - 8, 15)) {
    drawText(line, x, cy, 15, BODY, 0.92);
    cy += 20.5;
  }
}

function compose(): void {
  fillAll(PAPER);

  // Frame: a heavy outer rule and a fine inner one.
  rect(10, 10, 1004, 3, INK); rect(10, 1011, 1004, 3, INK);
  rect(10, 10, 3, 1004, INK); rect(1011, 10, 3, 1004, INK);
  rect(19, 19, 986, 1.4, INK); rect(19, 1003.6, 986, 1.4, INK);
  rect(19, 19, 1.4, 986, INK); rect(1003.6, 19, 1.4, 986, INK);

  // Masthead.
  hline(56, 47, 218, 1.6, INK); hline(750, 47, 218, 1.6, INK);
  drawCentered("FRIDAY'S WORLD NEWS · IN ONE IMAGE", 512, 38, 15.5, INK, 1.1, 1.12);
  drawCenteredFit('27 NOVEMBER 2026', 512, 60, 950, 76, INK, 1.5, 0.98);
  hline(36, 152, 952, 3.4, INK);
  hline(36, 159, 952, 1.3, INK);

  // Lead panel: the Brussels summit.
  rect(36, 174, 952, 262, NAVY);
  atomium(178, 280);
  starRing(178, 280, 100);
  drawCentered('BRUSSELS', 178, 402, 13, SKY, 1.1, 1.15);
  rect(330, 196, 114, 21, RED);
  drawText('TOP STORY', 338, 199.5, 13, CREAM, 1.25, 1.02);
  drawText('EUROPE · EUROPEAN UNION', 458, 199.5, 13, SKY, 1.1, 1.04);
  let ly = 232;
  for (const line of wrap('EU summit ends with no deal on budget or Ukraine loan', 628, 39)) {
    drawText(line, 330, ly, 39, CREAM, 1.35);
    ly += 47;
  }
  ly += 6;
  for (const line of wrap('After 12+ hours, no deal on the 2028–2034 budget or the €45bn Ukraine loan; decision in December.', 628, 17)) {
    drawText(line, 330, ly, 17, rgb(0xcfe0ef), 0.95);
    ly += 23;
  }

  // Story cards, two by two.
  const cw = 464;
  card(36, 448, cw, RED, 'WAR · KUWAIT', 'KUWAIT',
    iconDrone,
    'Drone strike kills two Italian technicians',
    'Two Italian Rheinmetall technicians were killed in a drone strike in Kuwait.');
  card(524, 448, cw, GOLD, 'WAR · SAUDI ARABIA', 'JAZAN',
    iconBurst,
    'Saudi strikes destroy 50 Houthi targets',
    'Riyadh hit 50 Houthi targets after the attack on the Aramco Jazan refinery.');
  card(36, 604, cw, TEAL, 'TRADE · UNITED STATES', 'WASHINGTON',
    iconTag,
    "US partners reject Trump's new tariffs",
    'Trading partners push back on the new US tariffs proposed for 14 economies.');
  card(524, 604, cw, PLUM, 'DIPLOMACY · RUSSIA', 'FLORIDA',
    iconBubbles,
    'Trump urges Putin to end the aggression',
    'Trump pressed Putin to end the aggression and welcomed him to the G20.');
}

// One "ALSO TODAY" line: a coloured label, an em dash, then the item,
// wrapped with a hanging indent. Returns the y after the item.
function alsoLine(y: number, label: string, c: RGB, text: string): number {
  const indent = 36;
  const labelW = drawText(label, indent, y, 15, c, 1.3, 1.02);
  const textX = indent + labelW + 10;
  drawText('—', indent + labelW + 1, y, 15, MUTED, 1);
  const lines = wrap(text, 988 - textX, 15);
  lines.forEach((line, i) => {
    drawText(line, i === 0 ? textX : indent + 26, y + i * 20, 15, BODY, 0.95);
  });
  return y + lines.length * 20;
}

function composeAlsoToday(): void {
  let y = 760;
  drawText('ALSO TODAY', 36, y, 18, RED, 1.35, 1.06);
  hline(196, y + 11, 792, 1.6, INK);
  y += 26;
  y = alsoLine(y, 'NORTH KOREA', TEAL, 'Reports say Pyongyang is suspending its military aid to Russia');
  y = alsoLine(y, 'CONGO', RED, 'Ebola passes 12,000 cases: 12,021 infections and 5,904 deaths');
  y = alsoLine(y, 'NEW ZEALAND', NAVY2, 'Final count: coalition one short, 65 of 130; Opportunity (7) decides');
  y = alsoLine(y, 'BANGLADESH', GOLD, 'About 400 garment factories shut over the 17,000-taka minimum wage');
  y = alsoLine(y, 'EUROPE', PLUM, "Pablo Hernández de Cos is elected the ECB's next president");
  y = alsoLine(y, 'BRITAIN', NAVY2, 'Net migration falls to 77,000 — the lowest since 1997');
  y = alsoLine(y, 'TECH', TEAL, 'Nvidia brings back Jensen Huang as its president and CEO');
  y = alsoLine(y, 'AND MORE', MUTED, "China probes Shanghai chief Chen Jining · Zelenskyy warns of a major grid strike · Spain's campaign ends · Mackenzie convicted over 123 more deaths");

  // Footer: one line with the markets figures and the sources credit.
  hline(36, 974, 952, 1.6, INK);
  drawCenteredFit('Brent crude about $97.71 · Inflation 3.8% · Black Friday — Sources: OpenChronicle · 10 Things Global News · wire reports', 512, 981, 940, 11.5, MUTED, 1, 1);
}

// ----------------------------------------------------------------- main -----

compose();
composeAlsoToday();

const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, 'entry.png'), encodePNG());
