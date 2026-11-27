// news-image-20261126 — "THE WORLD TODAY": a newspaper front page summing up
// Thursday 26 November 2026 in six stories. Pure TypeScript, standard library
// only: a software rasterizer, a hand-built 5x7 bitmap font, and a PNG encoder
// (node:zlib). No network, no randomness, no external files — the output is
// byte-identical on every run.
//
// Stories (all reported on 26 Nov 2026):
//  1. Drone strike in Kuwait kills two Italian technicians; Iran denies a role.
//  2. US proposes new tariffs on 14 trading partners over excess factory capacity.
//  3. Pablo Hernandez de Cos picked to lead the European Central Bank.
//  4. DR Congo Ebola cases pass 12,000 — the second-largest outbreak on record.
//  5. Macy's Thanksgiving Day Parade postponed by a nor'easter, a first in 100 years.
//  6. Solomon Islands signs a treaty naming Australia its primary security partner.

import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { deflateSync } from 'node:zlib';

const W = 1024;
const H = 1024;

// ---------------------------------------------------------------- palette
const PAPER = [246, 241, 227] as const;
const PANEL = [255, 253, 244] as const;
const INK = [23, 21, 15] as const;
const RED = [168, 35, 26] as const;
const NAVY = [29, 58, 95] as const;
const GOLD = [201, 162, 39] as const;
const GREY = [90, 86, 76] as const;
const WHITE = [255, 255, 255] as const;

type RGB = readonly [number, number, number];

// ---------------------------------------------------------------- framebuffer
const fb = new Uint8Array(W * H * 3);

function fillAll(c: RGB): void {
  for (let i = 0; i < W * H; i++) {
    fb[i * 3] = c[0];
    fb[i * 3 + 1] = c[1];
    fb[i * 3 + 2] = c[2];
  }
}

function setPx(x: number, y: number, c: RGB): void {
  if (x < 0 || y < 0 || x >= W || y >= H) return;
  const i = (y * W + x) * 3;
  fb[i] = c[0];
  fb[i + 1] = c[1];
  fb[i + 2] = c[2];
}

function rect(x: number, y: number, w: number, h: number, c: RGB): void {
  const x0 = Math.max(0, Math.floor(x));
  const y0 = Math.max(0, Math.floor(y));
  const x1 = Math.min(W, Math.ceil(x + w));
  const y1 = Math.min(H, Math.ceil(y + h));
  for (let yy = y0; yy < y1; yy++) {
    for (let xx = x0; xx < x1; xx++) setPx(xx, yy, c);
  }
}

function hline(x: number, y: number, w: number, c: RGB): void {
  rect(x, y, w, 1, c);
}

function circle(cx: number, cy: number, r: number, c: RGB): void {
  const x0 = Math.floor(cx - r);
  const x1 = Math.ceil(cx + r);
  const y0 = Math.floor(cy - r);
  const y1 = Math.ceil(cy + r);
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const dx = x - cx;
      const dy = y - cy;
      if (dx * dx + dy * dy <= r * r) setPx(x, y, c);
    }
  }
}

function ellipse(cx: number, cy: number, rx: number, ry: number, c: RGB): void {
  const x0 = Math.floor(cx - rx);
  const x1 = Math.ceil(cx + rx);
  const y0 = Math.floor(cy - ry);
  const y1 = Math.ceil(cy + ry);
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const dx = (x - cx) / rx;
      const dy = (y - cy) / ry;
      if (dx * dx + dy * dy <= 1) setPx(x, y, c);
    }
  }
}

function ring(cx: number, cy: number, r: number, t: number, c: RGB): void {
  const x0 = Math.floor(cx - r - t);
  const x1 = Math.ceil(cx + r + t);
  const y0 = Math.floor(cy - r - t);
  const y1 = Math.ceil(cy + r + t);
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const d = Math.sqrt((x - cx) * (x - cx) + (y - cy) * (y - cy));
      if (Math.abs(d - r) <= t / 2) setPx(x, y, c);
    }
  }
}

// Bresenham line, thickness w (draws a disc at every step).
function line(x0: number, y0: number, x1: number, y1: number, c: RGB, w = 1): void {
  const dx = Math.abs(x1 - x0);
  const dy = Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1;
  const sy = y0 < y1 ? 1 : -1;
  let err = dx - dy;
  let x = x0;
  let y = y0;
  const r = Math.max(0, (w - 1) / 2);
  for (;;) {
    if (r <= 0.5) setPx(x, y, c);
    else circle(x, y, r, c);
    if (x === x1 && y === y1) break;
    const e2 = 2 * err;
    if (e2 > -dy) {
      err -= dy;
      x += sx;
    }
    if (e2 < dx) {
      err += dx;
      y += sy;
    }
  }
}

// Scanline fill of a simple polygon given as [x, y, x, y, ...].
function poly(pts: number[], c: RGB): void {
  let minY = Infinity;
  let maxY = -Infinity;
  for (let i = 1; i < pts.length; i += 2) {
    if (pts[i] < minY) minY = pts[i];
    if (pts[i] > maxY) maxY = pts[i];
  }
  for (let y = Math.floor(minY); y <= Math.ceil(maxY); y++) {
    const xs: number[] = [];
    for (let i = 0; i < pts.length; i += 2) {
      const x1 = pts[i];
      const y1 = pts[i + 1];
      const x2 = pts[(i + 2) % pts.length];
      const y2 = pts[(i + 3) % pts.length];
      if ((y1 <= y && y2 > y) || (y2 <= y && y1 > y)) {
        xs.push(x1 + ((y - y1) / (y2 - y1)) * (x2 - x1));
      }
    }
    xs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      for (let x = Math.ceil(xs[k]); x <= Math.floor(xs[k + 1]); x++) setPx(x, y, c);
    }
  }
}

function star(cx: number, cy: number, rOuter: number, rInner: number, points: number, c: RGB): void {
  const pts: number[] = [];
  const n = points * 2;
  for (let i = 0; i < n; i++) {
    const r = i % 2 === 0 ? rOuter : rInner;
    const a = (Math.PI * i) / points - Math.PI / 2;
    pts.push(cx + r * Math.cos(a), cy + r * Math.sin(a));
  }
  poly(pts, c);
}

// ---------------------------------------------------------------- 5x7 font
// Each glyph is 7 rows of 5 bits, written as strings for readability.
const FONT: Record<string, string[]> = {
  A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
  B: ['11110', '10001', '10001', '11110', '10001', '10001', '11110'],
  C: ['01110', '10001', '10000', '10000', '10000', '10001', '01110'],
  D: ['11110', '10001', '10001', '10001', '10001', '10001', '11110'],
  E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
  F: ['11111', '10000', '10000', '11110', '10000', '10000', '10000'],
  G: ['01110', '10001', '10000', '10111', '10001', '10001', '01111'],
  H: ['10001', '10001', '10001', '11111', '10001', '10001', '10001'],
  I: ['01110', '00100', '00100', '00100', '00100', '00100', '01110'],
  J: ['00111', '00010', '00010', '00010', '00010', '10010', '01100'],
  K: ['10001', '10010', '10100', '11000', '10100', '10010', '10001'],
  L: ['10000', '10000', '10000', '10000', '10000', '10000', '11111'],
  M: ['10001', '11011', '10101', '10101', '10001', '10001', '10001'],
  N: ['10001', '11001', '10101', '10011', '10001', '10001', '10001'],
  O: ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
  P: ['11110', '10001', '10001', '11110', '10000', '10000', '10000'],
  Q: ['01110', '10001', '10001', '10001', '10101', '10010', '01101'],
  R: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
  S: ['01111', '10000', '10000', '01110', '00001', '00001', '11110'],
  T: ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
  U: ['10001', '10001', '10001', '10001', '10001', '10001', '01110'],
  V: ['10001', '10001', '10001', '10001', '10001', '01010', '00100'],
  W: ['10001', '10001', '10001', '10101', '10101', '11011', '10001'],
  X: ['10001', '10001', '01010', '00100', '01010', '10001', '10001'],
  Y: ['10001', '10001', '01010', '00100', '00100', '00100', '00100'],
  Z: ['11111', '00001', '00010', '00100', '01000', '10000', '11111'],
  '0': ['01110', '10001', '10011', '10101', '11001', '10001', '01110'],
  '1': ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
  '2': ['01110', '10001', '00001', '00110', '01000', '10000', '11111'],
  '3': ['11111', '00010', '00100', '00010', '00001', '10001', '01110'],
  '4': ['00010', '00110', '01010', '10010', '11111', '00010', '00010'],
  '5': ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
  '6': ['00110', '01000', '10000', '11110', '10001', '10001', '01110'],
  '7': ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
  '8': ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
  '9': ['01110', '10001', '10001', '01111', '00001', '00010', '01100'],
  ' ': ['00000', '00000', '00000', '00000', '00000', '00000', '00000'],
  '.': ['00000', '00000', '00000', '00000', '00000', '01100', '01100'],
  ',': ['00000', '00000', '00000', '00000', '01100', '00100', '01000'],
  "'": ['00100', '00100', '01000', '00000', '00000', '00000', '00000'],
  ':': ['00000', '01100', '01100', '00000', '01100', '01100', '00000'],
  ';': ['00000', '01100', '01100', '00000', '01100', '00100', '01000'],
  '-': ['00000', '00000', '00000', '01110', '00000', '00000', '00000'],
  '—': ['00000', '00000', '00000', '11111', '00000', '00000', '00000'],
  '(': ['00010', '00100', '01000', '01000', '01000', '00100', '00010'],
  ')': ['01000', '00100', '00010', '00010', '00010', '00100', '01000'],
  '/': ['00001', '00010', '00010', '00100', '01000', '01000', '10000'],
  '!': ['00100', '00100', '00100', '00100', '00100', '00000', '00100'],
  '?': ['01110', '10001', '00001', '00110', '00100', '00000', '00100'],
  '%': ['11001', '11010', '00010', '00100', '01000', '01011', '10011'],
  '&': ['01100', '10010', '10100', '01000', '10101', '10010', '01101'],
  '+': ['00000', '00100', '00100', '01110', '00100', '00100', '00000'],
  '=': ['00000', '00000', '11111', '00000', '11111', '00000', '00000'],
  '"': ['01010', '01010', '01010', '00000', '00000', '00000', '00000'],
  '•': ['00000', '00000', '01100', '01100', '01100', '00000', '00000'],
  $: ['00100', '01111', '10100', '01110', '00101', '11110', '00100'],
};

function textWidth(s: string, scale: number): number {
  if (s.length === 0) return 0;
  return s.length * 6 * scale - scale;
}

function drawText(s: string, x: number, y: number, scale: number, c: RGB): void {
  const up = s.toUpperCase();
  let cx = x;
  for (const ch of up) {
    const g = FONT[ch] ?? FONT['?'];
    for (let r = 0; r < 7; r++) {
      const row = g[r];
      for (let col = 0; col < 5; col++) {
        if (row[col] === '1') rect(cx + col * scale, y + r * scale, scale, scale, c);
      }
    }
    cx += 6 * scale;
  }
}

function drawTextCentered(s: string, cx: number, y: number, scale: number, c: RGB): void {
  drawText(s, Math.round(cx - textWidth(s, scale) / 2), y, scale, c);
}

// Greedy word wrap to a pixel width.
function wrapText(s: string, maxW: number, scale: number): string[] {
  const words = s.split(' ');
  const lines: string[] = [];
  let cur = '';
  for (const w of words) {
    const cand = cur === '' ? w : cur + ' ' + w;
    if (textWidth(cand, scale) <= maxW) {
      cur = cand;
    } else {
      if (cur !== '') lines.push(cur);
      cur = w;
    }
  }
  if (cur !== '') lines.push(cur);
  return lines;
}

// ---------------------------------------------------------------- PNG encoder
const CRC_TABLE: Uint32Array = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Buffer): Buffer {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, 'ascii');
  data.copy(out, 8);
  const crc = crc32(Buffer.concat([Buffer.from(type, 'ascii'), data]));
  out.writeUInt32BE(crc, 8 + data.length);
  return out;
}

function encodePNG(): Buffer {
  const raw = Buffer.alloc(H * (1 + W * 3));
  for (let y = 0; y < H; y++) {
    raw[y * (1 + W * 3)] = 0; // filter: none
    raw.set(fb.subarray(y * W * 3, (y + 1) * W * 3), y * (1 + W * 3) + 1);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(W, 0);
  ihdr.writeUInt32BE(H, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // colour type: RGB
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  const idat = deflateSync(raw, { level: 9 });
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', idat),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// ---------------------------------------------------------------- scenes
// Each scene draws a small flat pictogram inside (sx, sy, sw, sh).
const SKY1 = [188, 216, 234] as const;
const SKY2 = [217, 230, 242] as const;
const SKY3 = [230, 226, 239] as const;
const SKY4 = [251, 227, 224] as const;
const SKY5 = [207, 223, 242] as const;
const SKY6 = [220, 235, 216] as const;

function sceneDrone(sx: number, sy: number, sw: number, sh: number): void {
  rect(sx, sy, sw, sh, SKY1);
  circle(sx + 408, sy + 16, 11, GOLD);
  ellipse(sx + 60, sy + 14, 26, 7, WHITE);
  ellipse(sx + 96, sy + 20, 18, 6, WHITE);
  // ground + buildings
  rect(sx, sy + sh - 16, sw, 16, [61, 90, 58]);
  rect(sx + 20, sy + sh - 38, 34, 22, [52, 58, 66]);
  rect(sx + 62, sy + sh - 30, 24, 14, [70, 76, 84]);
  for (let i = 0; i < 3; i++) rect(sx + 27 + i * 9, sy + sh - 33, 4, 4, [240, 220, 120]);
  // drone, side view, centre-left
  const dx = sx + 175;
  const dy = sy + 34;
  line(dx - 34, dy - 12, dx - 8, dy - 4, INK, 2);
  line(dx + 8, dy - 4, dx + 34, dy - 12, INK, 2);
  ellipse(dx - 40, dy - 14, 22, 3, INK);
  ellipse(dx + 40, dy - 14, 22, 3, INK);
  ellipse(dx, dy, 26, 10, INK);
  circle(dx + 18, dy + 2, 4, RED);
  line(dx - 12, dy + 8, dx - 16, dy + 20, INK, 2);
  line(dx + 12, dy + 8, dx + 16, dy + 20, INK, 2);
  // explosion burst, right
  const ex = sx + 350;
  const ey = sy + 42;
  star(ex, ey, 30, 13, 9, [232, 106, 28]);
  star(ex, ey, 17, 8, 9, [242, 201, 76]);
  circle(ex - 22, ey - 26, 7, [120, 120, 120]);
  circle(ex - 30, ey - 18, 5, [150, 150, 150]);
  circle(ex + 24, ey - 28, 6, [120, 120, 120]);
}

function sceneTrade(sx: number, sy: number, sw: number, sh: number): void {
  rect(sx, sy, sw, sh, SKY2);
  circle(sx + 400, sy + 15, 11, GOLD);
  ellipse(sx + 70, sy + 12, 24, 6, WHITE);
  // crane, left
  line(sx + 30, sy + 8, sx + 30, sy + sh - 26, [90, 90, 96], 4);
  line(sx + 30, sy + 10, sx + 96, sy + 10, [90, 90, 96], 3);
  line(sx + 90, sy + 10, sx + 90, sy + 26, [90, 90, 96], 2);
  rect(sx + 82, sy + 26, 16, 10, [70, 70, 76]);
  // sea
  rect(sx, sy + sh - 26, sw, 26, [47, 111, 143]);
  for (let i = 0; i < 5; i++) hline(sx + 40 + i * 80, sy + sh - 16, 34, [120, 180, 205]);
  // ship hull
  poly(
    [sx + 150, sy + sh - 26, sx + 420, sy + sh - 26, sx + 398, sy + sh - 8, sx + 172, sy + sh - 8],
    [29, 58, 95],
  );
  // containers on deck
  const conts: RGB[] = [
    [192, 57, 43],
    [46, 134, 193],
    [241, 196, 15],
  ];
  for (let i = 0; i < 3; i++) {
    rect(sx + 168 + i * 62, sy + sh - 52, 56, 24, conts[i]);
    for (let k = 1; k < 4; k++) hline(sx + 168 + i * 62, sy + sh - 52 + k * 6, 56, [255, 255, 255]);
  }
  rect(sx + 356, sy + sh - 52, 44, 24, [46, 134, 193]);
}

function sceneECB(sx: number, sy: number, sw: number, sh: number): void {
  rect(sx, sy, sw, sh, SKY3);
  // bank building, centre-left
  const bx = sx + 60;
  const by = sy + 12;
  poly([bx, by + 18, bx + 150, by + 18, bx + 75, by], NAVY);
  circle(bx + 75, by + 11, 5, GOLD);
  rect(bx + 6, by + 18, 138, 4, NAVY);
  for (let i = 0; i < 4; i++) rect(bx + 14 + i * 34, by + 24, 12, 34, WHITE);
  rect(bx, by + 58, 150, 4, NAVY);
  rect(bx - 8, by + 62, 166, 4, [120, 116, 106]);
  rect(bx - 14, by + 66, 178, 4, [100, 96, 86]);
  // EU flag on a pole, right
  const fx = sx + 330;
  line(fx, sy + 6, fx, sy + sh - 6, [90, 90, 96], 3);
  circle(fx, sy + 4, 4, GOLD);
  rect(fx + 2, sy + 8, 78, 46, [31, 58, 158]);
  for (let i = 0; i < 8; i++) {
    const a = (Math.PI * 2 * i) / 8 - Math.PI / 2;
    circle(fx + 41 + 15 * Math.cos(a), sy + 31 + 13 * Math.sin(a), 2, GOLD);
  }
}

function virus(cx: number, cy: number, r: number, body: RGB, spike: RGB): void {
  for (let i = 0; i < 10; i++) {
    const a = (Math.PI * 2 * i) / 10;
    const x2 = cx + (r + 9) * Math.cos(a);
    const y2 = cy + (r + 9) * Math.sin(a);
    line(Math.round(cx + r * 0.8 * Math.cos(a)), Math.round(cy + r * 0.8 * Math.sin(a)), Math.round(x2), Math.round(y2), spike, 3);
    circle(Math.round(x2), Math.round(y2), 3, spike);
  }
  circle(cx, cy, r, body);
  circle(cx - r * 0.35, cy - r * 0.3, Math.max(2, r * 0.18), [255, 255, 255]);
  circle(cx + r * 0.4, cy + r * 0.25, Math.max(2, r * 0.14), [255, 255, 255]);
}

function sceneEbola(sx: number, sy: number, sw: number, sh: number): void {
  rect(sx, sy, sw, sh, SKY4);
  virus(sx + 130, sy + 46, 26, [192, 57, 43], [142, 42, 32]);
  virus(sx + 300, sy + 40, 17, [192, 57, 43], [142, 42, 32]);
  virus(sx + 380, sy + 62, 11, [205, 92, 82], [142, 42, 32]);
  // medical cross badge, far right
  circle(sx + 424, sy + 30, 18, WHITE);
  ring(sx + 424, sy + 30, 18, 2, [46, 134, 80]);
  rect(sx + 418, sy + 22, 12, 16, [46, 134, 80]);
  rect(sx + 416, sy + 26, 16, 8, [46, 134, 80]);
}

function sceneParade(sx: number, sy: number, sw: number, sh: number): void {
  rect(sx, sy, sw, sh, SKY5);
  // wind streaks
  for (let i = 0; i < 3; i++) line(sx + 300 + i * 40, sy + 12 + i * 14, sx + 340 + i * 40, sy + 18 + i * 14, WHITE, 3);
  // rain
  for (let i = 0; i < 4; i++) line(sx + 330 + i * 26, sy + 52 + (i % 2) * 8, sx + 326 + i * 26, sy + 62 + (i % 2) * 8, [90, 140, 190], 2);
  // big balloon
  const bx = sx + 130;
  const by = sy + 34;
  ellipse(bx, by, 58, 32, [214, 69, 69]);
  ellipse(bx - 18, by - 10, 20, 9, [235, 120, 120]);
  line(bx - 30, by + 26, bx - 44, sy + sh - 22, INK, 2);
  line(bx + 30, by + 26, bx + 44, sy + sh - 22, INK, 2);
  // small balloon
  ellipse(sx + 250, sy + 22, 26, 15, [241, 196, 15]);
  line(sx + 238, sy + 34, sx + 232, sy + sh - 22, INK, 2);
  line(sx + 262, sy + 34, sx + 268, sy + sh - 22, INK, 2);
  // crowd silhouettes on the ground
  rect(sx, sy + sh - 14, sw, 14, [90, 110, 130]);
  for (let i = 0; i < 5; i++) {
    const px = sx + 60 + i * 62;
    circle(px, sy + sh - 26, 6, INK);
    rect(px - 6, sy + sh - 21, 12, 9, INK);
  }
}

function sceneTreaty(sx: number, sy: number, sw: number, sh: number): void {
  rect(sx, sy, sw, sh, SKY6);
  circle(sx + 410, sy + 14, 10, GOLD);
  rect(sx, sy + sh - 14, sw, 14, [122, 154, 106]);
  // left flag: blue with white stars (Australia)
  const lx = sx + 90;
  line(lx, sy + 8, lx, sy + sh - 14, [90, 90, 96], 3);
  circle(lx, sy + 6, 4, GOLD);
  rect(lx + 2, sy + 10, 84, 48, [31, 58, 158]);
  circle(lx + 24, sy + 26, 3, WHITE);
  circle(lx + 60, sy + 22, 3, WHITE);
  circle(lx + 44, sy + 44, 3, WHITE);
  circle(lx + 66, sy + 44, 2, WHITE);
  // right flag: blue over green with a yellow band (Solomon Islands)
  const rx = sx + 280;
  line(rx, sy + 8, rx, sy + sh - 14, [90, 90, 96], 3);
  circle(rx, sy + 6, 4, GOLD);
  rect(rx + 2, sy + 10, 84, 48, [31, 90, 158]);
  poly([rx + 2, sy + 58, rx + 86, sy + 10, rx + 86, sy + 22, rx + 2, sy + 58], [241, 196, 15]);
  poly([rx + 2, sy + 34, rx + 86, sy + 10, rx + 86, sy + 58, rx + 2, sy + 58], [46, 134, 80]);
  circle(rx + 24, sy + 22, 3, WHITE);
  circle(rx + 44, sy + 30, 2, WHITE);
  circle(rx + 62, sy + 20, 2, WHITE);
  // gold star of agreement between the flags
  star(sx + 227, sy + 40, 16, 7, 5, GOLD);
  circle(sx + 227, sy + 40, 5, WHITE);
}

// ---------------------------------------------------------------- page layout
type Story = {
  kicker: string;
  headline: string;
  subhead: string;
  scene: (sx: number, sy: number, sw: number, sh: number) => void;
};

const STORIES: Story[] = [
  {
    kicker: 'MIDDLE EAST - CONFLICT',
    headline: 'DRONE STRIKE KILLS TWO IN KUWAIT',
    subhead: 'ITALY BLAMES IRAN; TEHRAN DENIES ROLE',
    scene: sceneDrone,
  },
  {
    kicker: 'TRADE - UNITED STATES',
    headline: 'US TARIFFS HIT 14 TRADING PARTNERS',
    subhead: 'WASHINGTON CITES EXCESS FACTORY CAPACITY',
    scene: sceneTrade,
  },
  {
    kicker: 'EUROPE - ECONOMY',
    headline: 'HERNANDEZ DE COS TO LEAD THE ECB',
    subhead: "SPAIN'S BANK CHIEF TO SUCCEED LAGARDE",
    scene: sceneECB,
  },
  {
    kicker: 'AFRICA - HEALTH',
    headline: 'CONGO EBOLA CASES PASS 12,000',
    subhead: 'SECOND-LARGEST OUTBREAK ON RECORD',
    scene: sceneEbola,
  },
  {
    kicker: 'UNITED STATES - WEATHER',
    headline: "MACY'S PARADE POSTPONED BY STORM",
    subhead: 'FIRST WEATHER DELAY IN 100 YEARS',
    scene: sceneParade,
  },
  {
    kicker: 'PACIFIC - SECURITY',
    headline: 'SOLOMONS CHOOSE AUSTRALIA PACT',
    subhead: 'TREATY BARS FOREIGN MILITARY BASES',
    scene: sceneTreaty,
  },
];

const TICKER =
  'ALSO TODAY: EU BUDGET SUMMIT - TANKER CAPSIZES OFF IBIZA - GAZA STRIKE';

function drawPanel(px: number, py: number, pw: number, ph: number, s: Story): void {
  rect(px, py, pw, ph, PANEL);
  rect(px, py, pw, 2, INK);
  rect(px, py + ph - 2, pw, 2, INK);
  rect(px, py, 2, ph, INK);
  rect(px + pw - 2, py, 2, ph, INK);
  // kicker
  drawText(s.kicker, px + 14, py + 11, 2, RED);
  hline(px + 14, py + 30, pw - 28, [210, 204, 188]);
  // pictogram scene
  const sx = px + 14;
  const sy = py + 36;
  const sw = pw - 28;
  const sh = 88;
  rect(sx - 1, sy - 1, sw + 2, sh + 2, INK);
  s.scene(sx, sy, sw, sh);
  // headline, up to 2 lines at scale 4
  const head = wrapText(s.headline, sw, 4).slice(0, 2);
  head.forEach((ln, i) => drawText(ln, px + 14, py + 134 + i * 32, 4, INK));
  // subhead, up to 2 lines at scale 3
  const sub = wrapText(s.subhead, sw, 3).slice(0, 2);
  sub.forEach((ln, i) => drawText(ln, px + 14, py + 204 + i * 24, 3, GREY));
}

function drawPage(): void {
  fillAll(PAPER);
  // outer double border
  rect(8, 8, W - 16, H - 16, INK);
  rect(12, 12, W - 24, H - 24, PAPER);
  hline(12, 14, W - 24, INK);
  // masthead
  drawTextCentered("ONE DAY IN THE WORLD'S NEWS", W / 2, 30, 2, GREY);
  drawTextCentered('THE WORLD TODAY', W / 2, 52, 9, INK);
  hline(24, 122, W - 48, INK);
  hline(24, 125, W - 48, INK);
  // date band
  rect(24, 132, W - 48, 44, RED);
  drawTextCentered('THURSDAY 26 NOVEMBER 2026', W / 2, 142, 4, WHITE);
  // story grid: 2 columns x 3 rows
  const pw = 482;
  const ph = 253;
  const gap = 12;
  const x0 = 24;
  const y0 = 190;
  for (let i = 0; i < 6; i++) {
    const col = i % 2;
    const row = Math.floor(i / 2);
    drawPanel(x0 + col * (pw + gap), y0 + row * (ph + gap), pw, ph, STORIES[i]);
  }
  // ticker
  rect(24, 978, W - 48, 34, NAVY);
  drawTextCentered(TICKER, W / 2, 988, 2, WHITE);
}

// ---------------------------------------------------------------- main
function main(): void {
  drawPage();
  const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
  mkdirSync(outDir, { recursive: true });
  writeFileSync(join(outDir, 'entry.png'), encodePNG());
}

main();
