// After fetching the pinned assets, run "node design/ground-tiles.ts" with libwebp's dwebp/cwebp on PATH.
// Reassemble the two approved V4 panels before slicing. Their seam is inside column two.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { crc32, deflateSync } from 'node:zlib';
import { TILE_SIZE } from '../src/client/ground-tiles.ts';
import { mapSize } from '../src/server/map-size.ts';

const source = process.argv[2] ?? 'public/assets/v4/map', out = 'src/client/ground-tiles/village';
const { width, height } = mapSize('village');
// The approved panels are lossy WebP already. At 95 the tiles differ from them by about 1 of 255 on average, also along the borders,
// and take 2.2 MB instead of 11.2 MB without loss. Each tile is encoded alone: check the seams in the game after lowering this.
const TILE_QUALITY = ['-q', '95', '-m', '6', '-sharp_yuv'];
const panels = ['ground.webp', 'ground-east.webp'];
const digest = createHash('sha256');
const rgb = Buffer.alloc(width * height * 3);
for (const [index, file] of panels.entries()) {
  const path = `${source}/${file}`;
  digest.update(readFileSync(path));
  const ppm = execFileSync('dwebp', [path, '-quiet', '-ppm', '-o', '-'], { maxBuffer: rgb.length });
  const header = `P6\n${width / 2} ${height}\n255\n`;
  if (!ppm.subarray(0, header.length).equals(Buffer.from(header))) throw new Error(`Unexpected dimensions or PPM format for ${path}`);
  const stride = width / 2 * 3;
  for (let y = 0; y < height; y++) ppm.copy(rgb, (2 * y + index) * stride, header.length + y * stride, header.length + (y + 1) * stride);
}

// Give cwebp a lossless RGB PNG on stdin. No image library is needed by the game or the build.
function word(n: number) { const b = Buffer.alloc(4); b.writeUInt32BE(n); return b; }
function chunk(name: string, data: Buffer) {
  const body = Buffer.concat([Buffer.from(name), data]);
  return Buffer.concat([word(data.length), body, word(crc32(body))]);
}
function save(file: string, x: number, y: number, w: number, h: number, extra: string[] = []) {
  const rows = Buffer.alloc((w * 3 + 1) * h);
  for (let i = 0; i < h; i++) {
    const start = ((y + i) * width + x) * 3;
    rgb.copy(rows, i * (w * 3 + 1) + 1, start, start + w * 3);
  }
  const input = Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'),
    chunk('IHDR', Buffer.concat([word(w), word(h), Buffer.from([8, 2, 0, 0, 0])])),
    chunk('IDAT', deflateSync(rows, { level: 0 })), chunk('IEND', Buffer.alloc(0))]);
  execFileSync('cwebp', ['-quiet', ...extra, '-o', `${out}/${file}.webp`, '--', '-'], { input });
}
mkdirSync(out, { recursive: true });
for (let y = 0; y < height; y += TILE_SIZE) for (let x = 0; x < width; x += TILE_SIZE) {
  save(`${x / TILE_SIZE}-${y / TILE_SIZE}`, x, y, Math.min(TILE_SIZE, width - x), Math.min(TILE_SIZE, height - y), TILE_QUALITY);
}
save('overview', 0, 0, width, height, ['-resize', '880', '500', '-q', '90']);
writeFileSync(`${out}/source.sha256`, digest.digest('hex') + '\n');
