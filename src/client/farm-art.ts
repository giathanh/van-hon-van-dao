// Farm pixel art lives in the repo, unlike public/assets: built by pixel-art/nong-trai/build.py.
const files = import.meta.glob<string>('./farm/*.png', { eager: true, query: '?url', import: 'default' });
export const FARM_ART: Record<string, string> = Object.fromEntries(Object.entries(files).map(([path, url]) => [path.slice('./farm/'.length, -'.png'.length), url]));
/** Farm products by item name. */
export const ITEM_ART: Record<string, string> = {
  'Rau Cải': 'i-rau', 'Cà Rốt': 'i-carot', 'Lúa': 'i-lua', 'Bắp': 'i-bap', 'Trứng Gà': 'i-trung', 'Thịt Heo': 'thit-heo', 'Sữa Dê': 'sua-de', 'Sữa Bò': 'sua-bo',
};

// Approved catalog icons (52234f5) override only products, leaving farm scenery intact.
const products = import.meta.glob<string>('./nong-san/*.png', { eager: true, query: '?url', import: 'default' });
export const PRODUCT_ART = new Set(Object.values(ITEM_ART));
for (const name of PRODUCT_ART) FARM_ART[name] = products[`./nong-san/${name}.png`];
