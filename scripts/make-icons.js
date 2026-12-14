// Draws the app icons (the Skip Smart bar + minimum marker) as PNG files: node scripts/make-icons.js
// No dependencies: shapes are rasterised here with 4x4 supersampling and written with zlib.
const fs = require('fs'), path = require('path'), zlib = require('zlib');
const OUT = path.join(__dirname, '..', 'public', 'icons');
const GREEN = [11, 93, 75], WHITE = [255, 255, 255];

// Shapes on a 26-unit grid: x, y, w, h, radius, colour, opacity (same drawing as the favicon).
const MARK = [[3, 10, 20, 6, 3, WHITE, .35], [3, 10, 13, 6, 3, WHITE, 1], [18, 6, 2.2, 14, 1.1, WHITE, 1]];
const inside = (px, py, [x, y, w, h, r]) => {
  if (px < x || py < y || px > x + w || py > y + h) return false;
  const dx = Math.max(x + r - px, 0, px - (x + w - r)), dy = Math.max(y + r - py, 0, py - (y + h - r));
  return dx * dx + dy * dy <= r * r;
};

function draw(size, { corner, scale }) {
  const shapes = [[0, 0, 26, 26, corner, GREEN, 1], ...MARK.map(([x, y, w, h, r, c, o]) => [13 + (x - 13) * scale, 13 + (y - 13) * scale, w * scale, h * scale, r * scale, c, o])];
  const N = 4, rows = [];
  for (let y = 0; y < size; y++) {
    const row = Buffer.alloc(1 + size * 4);
    for (let x = 0; x < size; x++) {
      let R = 0, G = 0, B = 0, A = 0;
      for (let i = 0; i < N * N; i++) {
        const px = (x + (i % N + .5) / N) / size * 26, py = (y + (Math.floor(i / N) + .5) / N) / size * 26;
        let r = 0, g = 0, b = 0, a = 0;
        for (const s of shapes) if (inside(px, py, s)) { const o = s[6]; r = s[5][0] * o + r * (1 - o); g = s[5][1] * o + g * (1 - o); b = s[5][2] * o + b * (1 - o); a = o + a * (1 - o); }
        R += r; G += g; B += b; A += a;
      }
      const k = 1 + x * 4; // colours are premultiplied while averaging, so divide by the coverage
      if (A) { row[k] = Math.round(R / A); row[k + 1] = Math.round(G / A); row[k + 2] = Math.round(B / A); row[k + 3] = Math.round(A / (N * N) * 255); }
    }
    rows.push(row);
  }
  const chunk = (type, data) => { const body = Buffer.concat([Buffer.from(type), data]), out = Buffer.alloc(body.length + 8); out.writeUInt32BE(data.length, 0); body.copy(out, 4); out.writeUInt32BE(zlib.crc32(body), body.length + 4); return out; };
  const head = Buffer.alloc(13); head.writeUInt32BE(size, 0); head.writeUInt32BE(size, 4); head[8] = 8; head[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', zlib.deflateSync(Buffer.concat(rows), { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

fs.mkdirSync(OUT, { recursive: true });
for (const [name, size, o] of [
  ['icon-192.png', 192, { corner: 6, scale: 1 }],
  ['icon-512.png', 512, { corner: 6, scale: 1 }],
  ['maskable-512.png', 512, { corner: 0, scale: .8 }], // Android crops this to its own shape, so the mark stays in the safe zone
  ['apple-touch-icon.png', 180, { corner: 0, scale: .9 }], // iOS rounds the corners itself
]) { fs.writeFileSync(path.join(OUT, name), draw(size, o)); console.log('wrote', name); }
