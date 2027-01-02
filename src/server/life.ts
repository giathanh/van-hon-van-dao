import { advanceDaily } from './daily-quests.js';
import { randomUUID } from 'node:crypto';
import { Router } from 'express';
import { authMiddleware } from './auth.js';
import { GameError, giveItem, onlineCharacters, pick, season, spendStones, takeItem, withMyCharacter } from './character.js';
import { CAVE_SEED_COST, pillDailyCap, pillRefusal } from './rules.js';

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
const CAVE_GROW_SECONDS = 30;
lifeRouter.post('/cave/plant', async (req, res) => {
  res.json(await withMyCharacter(req, (c) => {
    const empty: number[] = c.state.cave.plots.flatMap((p: any, i: number) => (p ? [] : [i]));
    if (!empty.length) throw new GameError('Dược viên đầy');
    // Sowing everything stops at what the player can pay for; it still costs at least one seed.
    const sown = empty.slice(0, req.body?.all === true ? Math.max(1, Math.floor(c.spirit_stones / CAVE_SEED_COST)) : 1);
    spendStones(c, CAVE_SEED_COST * sown.length);
    advanceDaily(c, 'plant', sown.length);
    const now = Date.now();
    for (const i of sown) c.state.cave.plots[i] = { plantedAt: now, readyAt: now + CAVE_GROW_SECONDS * 1000 };
    return { planted: sown.length, message: `Đã trồng ${sown.length} ô (-${CAVE_SEED_COST * sown.length} Linh Thạch), chín sau ${CAVE_GROW_SECONDS} giây` };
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
lifeRouter.get('/alchemy/recipes', async (req, res) => {
  res.json(await withMyCharacter(req, (c) => ({ recipes: RECIPES, pillGain: { used: c.state.pills.gained, cap: pillDailyCap(c.realm) } })));
});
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
    const player = onlineCharacters.get(c.id);
    const arena = player?.arena(); if (arena) throw new GameError('Không dùng được đan dược trong ' + arena);
    if (healFull) {
      if (!player?.canHeal()) throw new GameError('Cần vào game và còn sống để dùng Hồi Xuân Đan');
      if (player.isFull()) throw new GameError('Khí huyết và linh lực đang đầy, chưa cần dùng đan');
      if (c.state.vitals?.pillId) throw new GameError('Đang đồng bộ lần dùng đan trước, hãy thử lại');
      const pillId = randomUUID();
      applyPill = player.preparePill(pillId);
      // Reserve the pill without persisting a heal until the room confirms the outcome.
      c.state.vitals = { ...c.state.vitals, pillId, pillReserved: true };
    }
    takeItem(c, req.body.pill);
    const refusal = pillRefusal(c.realm, c.state.pills.gained, recipe.cultivation);
    if (refusal) throw new GameError(refusal); // rolls back, so the pill stays
    c.state.pills.gained += recipe.cultivation;
    c.cultivation += recipe.cultivation;
    return { used: req.body.pill, cultivation: c.cultivation, healFull };
  }, healFull ? () => { interrupted = !applyPill(); } : undefined);
  if (interrupted) {
    throw new GameError('Đã trọng thương trước khi dùng đan, Hồi Xuân Đan được giữ lại');
  }
  res.json(out);
});
