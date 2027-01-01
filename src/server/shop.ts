import { Router } from 'express';
import { authMiddleware } from './auth.js';
import { GameError, amount, giveItem, pick, spendStones, withMyCharacter } from './character.js';
import { GEAR, SUPPLIES, gearRefusal, leftToday, pieceOf } from './shop-rules.js';

export const shopRouter: Router = Router();
shopRouter.use(authMiddleware);

/** Through withMyCharacter, unlike GET /auth/character: the stones earned in the room since the last save count too. */
shopRouter.get('/', async (req, res) => {
  res.json(await withMyCharacter(req, ({ gender, weapon, realm, layer, spirit_stones, state }) => ({ gender, weapon, realm, layer, spirit_stones, state })));
});
/** `id` is a key of GEAR or SUPPLIES. The price always comes from the table, never from the request. */
shopRouter.post('/buy', async (req, res) => {
  const id = req.body?.id, item = pick({ ...GEAR, ...SUPPLIES }, id, 'Món hàng');
  const quantity = amount(req.body?.quantity ?? 1);
  res.json(await withMyCharacter(req, (c) => {
    if ('slot' in item) {
      if (quantity !== 1) throw new GameError('Trang bị chỉ mua từng món');
      const worn = c.state.equipment[item.slot], refusal = gearRefusal(item, c.realm, worn, c.layer);
      if (refusal) throw new GameError(refusal);
      spendStones(c, item.price);
      c.state.equipment[item.slot] = pieceOf(item, worn?.plus);
      return { bought: item.name };
    }
    const left = leftToday(id, c.state.shop);
    if (quantity > left) throw new GameError(left ? `Hôm nay chỉ còn mua được ${left} ${id}` : `Đã hết lượt mua ${id} hôm nay`);
    spendStones(c, item.price * quantity);
    c.state.shop.bought[id] = (c.state.shop.bought[id] ?? 0) + quantity;
    giveItem(c, id, quantity); // not stats.herbs: bought is not gathered
    return { bought: `${quantity} ${id}` };
  }));
});
