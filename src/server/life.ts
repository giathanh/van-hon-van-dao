import { advanceDaily } from './daily-quests.js';
import { randomUUID } from 'node:crypto';
import { Router } from 'express';
import { authMiddleware } from './auth.js';
import { GameError, giveItem, onlineCharacters, pick, season, spendStones, takeItem, withMyCharacter } from './character.js';

export const lifeRouter: Router = Router();
lifeRouter.use(authMiddleware);

// Spirit beasts
lifeRouter.get('/beasts', async (req, res) => {
  res.json(await withMyCharacter(req, (c) => ({ beasts: c.state.beasts, activeBeast: c.state.activeBeast })));
});
lifeRouter.post('/beasts/active', async (req, res) => {
  res.json(await withMyCharacter(req, (c) => {
    if (!c.state.beasts.some((b: any) => b.name === req.body?.name)) throw new GameError('Chưa có linh thú này');
    c.state.activeBeast = req.body.name;
    return { activeBeast: c.state.activeBeast };
  }));
});
lifeRouter.post('/beasts/feed', async (req, res) => {
  res.json(await withMyCharacter(req, (c) => {
    const beast = c.state.beasts.find((b: any) => b.name === (req.body?.name || c.state.activeBeast));
    if (!beast) throw new GameError('Chưa có linh thú này');
    takeItem(c, 'Linh Thảo');
    beast.intimacy += 10;
    if (beast.intimacy >= 100 && beast.stage === 'Ấu niên') { beast.stage = 'Trưởng thành'; beast.level++; }
    else if (beast.intimacy >= 200 && beast.stage === 'Trưởng thành') { beast.stage = 'Tiến hóa'; beast.level++; }
    else if (beast.intimacy % 50 === 0) beast.level++;
    return { beast };
  }));
});

// Cave herb garden
lifeRouter.post('/cave/plant', async (req, res) => {
  res.json(await withMyCharacter(req, (c) => {
    const idx = c.state.cave.plots.findIndex((p: any) => !p);
    if (idx < 0) throw new GameError('Dược viên đầy');
    spendStones(c, 10);
    advanceDaily(c, 'plant');
    c.state.cave.plots[idx] = { plantedAt: Date.now(), readyAt: Date.now() + 30_000 };
    return { plot: idx, readyInSeconds: 30 };
  }));
});
lifeRouter.post('/cave/harvest', async (req, res) => {
  res.json(await withMyCharacter(req, (c) => {
    const ripe = (p: any) => p && p.readyAt <= Date.now();
    const harvested = c.state.cave.plots.filter(ripe).length;
    if (!harvested) throw new GameError('Chưa có ô nào chín (30 giây mỗi ô)');
    c.state.cave.plots = c.state.cave.plots.map((p: any) => (ripe(p) ? null : p));
    const gained = harvested * (season() === 'Xuân' ? 3 : 2);
    giveItem(c, 'Linh Thảo', gained);
    return { harvested, season: season(), gained, inventory: c.state.inventory };
  }));
});
lifeRouter.post('/cave/upgrade', async (req, res) => {
  res.json(await withMyCharacter(req, (c) => {
    if (c.state.cave.level >= 10) throw new GameError('Động phủ đã đạt cấp tối đa 10');
    spendStones(c, c.state.cave.level * 100);
    c.state.cave.level++;
    c.state.cave.plots.push(null, null);
    return { caveLevel: c.state.cave.level, plots: c.state.cave.plots.length };
  }));
});

// Alchemy
const RECIPES: Record<string, { herbs: number; fish: number; cultivation: number }> = {
  'Ngưng Khí Đan': { herbs: 3, fish: 0, cultivation: 50 },
  'Trúc Cơ Đan': { herbs: 5, fish: 1, cultivation: 200 },
  'Kết Đan Hoàn': { herbs: 10, fish: 2, cultivation: 500 },
  'Nguyên Anh Đan': { herbs: 20, fish: 3, cultivation: 1200 },
  'Hồi Xuân Đan': { herbs: 3, fish: 1, cultivation: 0 },
};
lifeRouter.get('/alchemy/recipes', (_req, res) => { res.json({ recipes: RECIPES }); });
lifeRouter.post('/alchemy/craft', async (req, res) => {
  const recipe = pick(RECIPES, req.body?.pill, 'Đan phương');
  res.json(await withMyCharacter(req, (c) => {
    takeItem(c, 'Linh Thảo', recipe.herbs);
    if (recipe.fish) takeItem(c, 'Linh Ngư', recipe.fish);
    giveItem(c, req.body.pill);
    advanceDaily(c, 'craft');
    return { crafted: req.body.pill, inventory: c.state.inventory };
  }));
});
lifeRouter.post('/alchemy/use', async (req, res) => {
  const recipe = pick(RECIPES, req.body?.pill, 'Đan dược');
  const healFull = req.body.pill === 'Hồi Xuân Đan';
  let applyPill: () => boolean;
  let interrupted = false;
  const out = await withMyCharacter(req, (c) => {
    if (healFull) {
      const player = onlineCharacters.get(c.id);
      if (!player?.canHeal()) throw new GameError('Cần vào game và còn sống để dùng Hồi Xuân Đan');
      if (player.isFull()) throw new GameError('Khí huyết và linh lực đang đầy, chưa cần dùng đan');
      if (c.state.vitals?.pillId) throw new GameError('Đang đồng bộ lần dùng đan trước, hãy thử lại');
      const pillId = randomUUID();
      applyPill = player.preparePill(pillId);
      // Reserve the pill without persisting a heal until the room confirms the outcome.
      c.state.vitals = { ...c.state.vitals, pillId, pillReserved: true };
    }
    takeItem(c, req.body.pill);
    c.cultivation += recipe.cultivation;
    return { used: req.body.pill, cultivation: c.cultivation, healFull };
  }, healFull ? () => { interrupted = !applyPill(); } : undefined);
  if (interrupted) {
    throw new GameError('Đã trọng thương trước khi dùng đan, Hồi Xuân Đan được giữ lại');
  }
  res.json(out);
});
