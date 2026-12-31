// Which sprites of public/assets the game shows: in an atlas or named in the source. For the status in the catalog only;
// the files that dist keeps are listed in src/client/loose-art.ts.
// Used by design/catalog.py.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export function usedSprites() {
  const client = path.join(root, 'src/client');
  const atlas: Record<string, { frames: object }> = JSON.parse(fs.readFileSync(path.join(client, 'atlas/atlas.json'), 'utf8'));
  const files = [client, path.join(root, 'src/server')].flatMap((dir) => fs.readdirSync(dir).filter((f) => /\.(ts|json|css)$/.test(f)).map((f) => path.join(dir, f)));
  const source = files.map((f) => fs.readFileSync(f, 'utf8')).join('\n') + fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const packed = new Set(Object.values(atlas).flatMap((g) => Object.keys(g.frames)));
  const named = new Set([...source.matchAll(/['"`/]([a-z][\w-]*)(?=['"`.])/g)].map((m) => m[1]));
  const list = (dir: string) => fs.existsSync(dir) ? fs.readdirSync(dir).map((f) => path.basename(f, '.webp')) : [];
  const icons = new Set([...list(path.join(client, 'icon')), ...list(path.join(root, 'public/assets/hud'))]); // drawn by the HUD and the panel
  /** Shown in this version of the game. */
  const inGame = (key: string) => packed.has(key) || named.has(key) || icons.has(key);
  return { inGame };
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { inGame } = usedSprites(), keys = fs.readdirSync(path.join(root, 'public/assets')).filter((f) => f.endsWith('.png')).map((f) => f.slice(0, -4));
  console.log(JSON.stringify({ game: keys.filter(inGame), all: keys.length }));
}
