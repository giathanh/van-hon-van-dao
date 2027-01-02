import { chapterReward } from './daily-quests.js';
import { skillSheet, trainSkill } from './skill-training.js';
import { claimHold, equipSoul, discardUnused, soulSheet } from './soul-rings.js';
import { Router } from 'express';
import { authMiddleware } from './auth.js';
import { qb, run } from './query.js';
import { GameError, pick, spendStones, withMyCharacter, myCharacterId } from './character.js';
import { REALMS } from './stats.js';
import { daoAnhName, wornDaoAnh } from './dao-anh.js';
import { ONBOARDING_DONE, nextOnboardingStep, onboardingProgress } from './onboarding-rules.js';
import { CHAPTERS, mountainLesson, storyLack } from './story.js';
import { derivedStats } from './stats.js';
import { onlineCharacters } from './character.js';
import { trialSheet } from './tribulation.js';
export { CHAPTERS } from './story.js';

export const progressionRouter: Router = Router();
progressionRouter.use(authMiddleware);
progressionRouter.get('/skills', async (req, res) => {
  res.json(await withMyCharacter(req, skillSheet));
});
progressionRouter.post('/skills', async (req, res) => {
  res.json(await withMyCharacter(req, c => trainSkill(c, req.body)));
});
progressionRouter.get('/soul-rings', async (req, res) => {
  res.json(await withMyCharacter(req, soulSheet));
});
progressionRouter.post('/soul-rings/equip', async (req, res) => {
  res.json(await withMyCharacter(req, c => equipSoul(c, req.body?.index, req.body?.slot)));
});
progressionRouter.post('/soul-rings/discard', async (req, res) => {
  res.json(await withMyCharacter(req, c => discardUnused(c, req.body?.id)));
});
progressionRouter.post('/soul-rings/claim', async (req, res) => {
  res.json(await withMyCharacter(req, claimHold));
});
/** Keyed by save id; dao-anh.ts holds the names on screen. price null = unlocked by the story, never for sale. */
export const DAO_ANH: Record<string, { daoThong: string; outfit: string; price: number | null }> = {
  'Lâm Nghịch': { daoThong: 'Cấm Chế', outfit: 'Thanh Sam Cấm Chế', price: 0 },
  'Uyển Nhi': { daoThong: 'Đan Đạo', outfit: 'Bạch Y Đan Sư', price: 0 },
  'Nam Cung Liệt': { daoThong: 'Hỏa Phượng Hỏa', outfit: 'Hỏa Diễm Trường Bào', price: null },
  'Điệp Vũ': { daoThong: 'Băng Tốc', outfit: 'Băng Lam Tiên Y', price: null },
  'Thanh Lôi': { daoThong: 'Lôi Sát', outfit: 'Lôi Văn Hắc Bào', price: null },
  'Thiên Cơ Tử': { daoThong: 'Nhân Quả', outfit: 'Thiên Cơ Đạo Bào', price: null },
  'Tử Mị Nhi': { daoThong: 'Mị Thuật', outfit: 'Tử Hà Tiên Y', price: 160 },
  'Bạch Kiếm Sinh': { daoThong: 'Tiên Kiếm', outfit: 'Bạch Y Kiếm Tiên', price: 180 },
  'Tuyết Vũ Dao': { daoThong: 'Tuyết Vũ', outfit: 'Tuyết Vũ Tiên Y', price: 220 },
  'Ảnh Vô Tung': { daoThong: 'Độn Thuật', outfit: 'Hắc Y Vô Tung', price: 260 },
  'Cự Nham': { daoThong: 'Cổ Thần', outfit: 'Cổ Thần Chiến Giáp', price: 300 },
  'Kim Giáp Hầu': { daoThong: 'Chiến Ý', outfit: 'Kim Giáp Chiến Hầu', price: 340 },
};
progressionRouter.get('/story', async (req, res) => {
  res.json(await withMyCharacter(req, (c) => {
    const chapter = c.state.story.chapter, ch = CHAPTERS[chapter - 1];
    const lack = ch ? storyLack(c, ch) : 'Đã hoàn thành toàn bộ chính tuyến';
    const lesson = chapter === 3 && lack ? mountainLesson(c) : undefined;
    return {
      lesson, awaitClaim: chapter === 2 && !lack && REALMS.indexOf(c.realm) < 3,
      chapter, total: CHAPTERS.length, current: ch?.name ?? 'Hoàn thành', realm: ch?.realm,
      ...(ch && chapterReward(ch)),
      objective: lesson?.objective ?? (ch ? lack || 'Nhận thưởng chương' : ''), claimable: !lack, lack,
      daoAnh: c.state.daoAnh, activeDaoAnh: wornDaoAnh(c.state), catalog: DAO_ANH,
      upcoming: CHAPTERS.slice(chapter).map(ch => ({ name: ch.name, realm: ch.realm, ...chapterReward(ch), unlock: ch.unlock && daoAnhName(ch.unlock) })),
    };
  }));
});
progressionRouter.post('/story/claim', async (req, res) => {
  res.json(await withMyCharacter(req, (c) => {
    const ch = CHAPTERS[c.state.story.chapter - 1];
    if (!ch) throw new GameError('Đã hoàn thành cốt truyện');
    const lack = storyLack(c, ch);
    if (lack) throw new GameError(`Chưa đạt mục tiêu chương ${ch.name}: ${lack}`);
    const payout = chapterReward(ch);
    c.spirit_stones += payout.reward;
    c.cultivation += payout.cultivationGain;
    if (ch.unlock && !c.state.daoAnh.includes(ch.unlock)) c.state.daoAnh.push(ch.unlock);
    c.state.story.chapter++;
    c.state.story.kills = 0;
    return { completed: ch.name, ...payout, unlocked: ch.unlock ? daoAnhName(ch.unlock) : null, nextChapter: c.state.story.chapter };
  }));
});
progressionRouter.post('/daoanh/unlock', async (req, res) => {
  const name = req.body?.name;
  const info = pick(DAO_ANH, name, 'Đạo Ảnh');
  res.json(await withMyCharacter(req, (c) => {
    if (c.state.daoAnh.includes(name)) return { ok: true, already: true };
    if (info.price === null) throw new GameError('Đạo Ảnh này chỉ mở qua cốt truyện');
    spendStones(c, info.price);
    c.state.daoAnh.push(name);
    return { ok: true, daoAnh: c.state.daoAnh };
  }));
});
progressionRouter.post('/daoanh/activate', async (req, res) => {
  const name = req.body?.name;
  const info = pick(DAO_ANH, name, 'Đạo Ảnh');
  res.json(await withMyCharacter(req, (c) => {
    if (!c.state.daoAnh.includes(name)) throw new GameError('Chưa mở Đạo Ảnh này');
    c.state.activeDaoAnh = name;
    c.state.daoThong = info.daoThong;
    c.state.outfit = info.outfit;
    return { activeDaoAnh: name, daoThong: info.daoThong, outfit: info.outfit };
  }));
});
/** Back to the character's own body and clothes. */
progressionRouter.post('/daoanh/deactivate', async (req, res) => {
  res.json(await withMyCharacter(req, (c) => {
    delete c.state.activeDaoAnh; delete c.state.daoThong; delete c.state.outfit;
    return { activeDaoAnh: '' };
  }));
});
/** null in the final stage, which has no tribulation. POST only starts the trial; the room writes the result. */
progressionRouter.get('/tribulation', async (req, res) => {
  res.json(await withMyCharacter(req, (c) => {
    if (REALMS.indexOf(c.realm) >= REALMS.length - 1) return null;
    const { maxHp } = derivedStats(c.realm, c.layer, c.state);
    return trialSheet(c, maxHp);
  }));
});
progressionRouter.post('/tribulation', async (req, res, next) => {
  try {
    if (req.body && typeof req.body === 'object' && ('success' in req.body || 'result' in req.body)) {
      throw new GameError('Kết quả độ kiếp do máy chủ ghi, không nhận từ phía người chơi');
    }
    const id = await myCharacterId((req as any).userId);
    const live = onlineCharacters.get(id);
    if (!live?.startTribulation) throw new GameError('Cần vào game để độ kiếp');
    res.json(await live.startTribulation());
  } catch (e) { next(e); }
});
progressionRouter.get('/onboarding', async (req, res) => {
  res.json(await withMyCharacter(req, (c) => onboardingProgress(c.onboarding_step)));
});
progressionRouter.post('/onboarding', async (req, res) => {
  const input = { step: req.body?.step, skip: req.body?.skip };
  res.json(await withMyCharacter(req, async (c, client) => {
    const next = nextOnboardingStep(c.onboarding_step, input);
    if (next === null) throw new GameError('Bước hướng dẫn không hợp lệ');
    // The step jumps to the end either way, so only this tells a skipped tutorial from a finished one.
    if (input.skip === true && c.onboarding_step < ONBOARDING_DONE) {
      await run(client, qb.insertInto('character_milestones').values({ character_id: c.id, milestone: 'tutorial:skipped' }).onConflict(oc => oc.doNothing()));
    }
    c.onboarding_step = next;
    return onboardingProgress(c.onboarding_step);
  }));
});
