// Every sprite of public/assets that the game loads as a file of its own. All others come from an atlas (atlas/) or from the art in git
// (repo-art.ts), so vite.config.ts leaves them out of dist. They stay in the asset release: to use one again, name it here.
// test/loose-art.test.ts compares this list with what the maps, the wardrobe and the pages ask for.
export const LOOSE_ART: ReadonlySet<string> = new Set([
  'npc-villager2-0', 'npc-villager2-1', 'npc-villager2-3', 'npc-villager2-4', 'npc-villager2-6', 'npc-villager2-8', // the people of Sơn Thôn
  'npc-villager2-10', 'npc-villager2-11', 'npc-villager2-12', 'npc-villager2-13',
  'mob-element-3', // Lôi Văn Thú comes to Huyết Nham Hiệp, its sprite is in the atlas of another map
  'critfx-3', // the first flash of rageMode()
  'weapon3-2', 'weapon2-4', // Lam Tinh Thương and Đào Hoa Cung of the wardrobe
  'bg-village', // behind the pages of /admin (admin.css)
]);
/** Folders of public/assets that are served whole. */
export const LOOSE_FOLDERS: ReadonlySet<string> = new Set(['v4', 'hud']);
