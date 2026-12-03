import { Router } from 'express';
import { z } from 'zod';
import type { Prisma } from '@prisma/client';
import { prisma } from '../lib/prisma.js';
import { asyncHandler, badRequest, conflict, notFound, ok } from '../lib/http.js';
import { requireAuth } from '../middleware/auth.js';
import {
  COSMETICS_CATALOG,
  DEFAULT_LOADOUT,
  cosmeticById,
  defaultForSlot,
  normalizeLoadout,
  type CosmeticLoadout,
  type CosmeticSlot,
} from '../content/cosmetics.js';

const router = Router();
router.use(requireAuth);

async function loadoutFor(userId: string) {
  const profile = await prisma.userProfile.findUnique({
    where: { userId },
    select: { ownedCosmetics: true, equippedCosmetics: true },
  });
  const owned = new Set<string>([
    ...COSMETICS_CATALOG.filter((item) => item.price === 0).map((item) => item.id),
    ...(profile?.ownedCosmetics ?? []),
  ]);
  return {
    owned: [...owned],
    equipped: normalizeLoadout(profile?.equippedCosmetics ?? DEFAULT_LOADOUT),
  };
}

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const state = await loadoutFor(req.auth!.id);
    return ok(res, {
      catalog: COSMETICS_CATALOG,
      ...state,
    });
  }),
);

router.post(
  '/buy',
  asyncHandler(async (req, res) => {
    const body = z.object({ itemId: z.string() }).parse(req.body);
    const item = cosmeticById(body.itemId);
    if (!item) return notFound('РџСЂРµРґРјРµС‚ РЅРµ РЅР°Р№РґРµРЅ');
    if (item.price <= 0) throw badRequest('Р­С‚РѕС‚ РїСЂРµРґРјРµС‚ СѓР¶Рµ РґРѕСЃС‚СѓРїРµРЅ Р±РµСЃРїР»Р°С‚РЅРѕ');
    const userId = req.auth!.id;
    const profile = await prisma.userProfile.findUnique({
      where: { userId },
      select: { ownedCosmetics: true },
    });
    if (profile?.ownedCosmetics.includes(item.id)) throw conflict('Р­С‚РѕС‚ РїСЂРµРґРјРµС‚ СѓР¶Рµ РєСѓРїР»РµРЅ');

    const result = await prisma.$transaction(async (tx) => {
      const updated = await tx.user.updateMany({
        where: { id: userId, coins: { gte: item.price } },
        data: { coins: { decrement: item.price } },
      });
      if (updated.count === 0) throw badRequest('РќРµРґРѕСЃС‚Р°С‚РѕС‡РЅРѕ FUN Coins');
      await tx.userProfile.upsert({
        where: { userId },
        update: { ownedCosmetics: { push: item.id } },
        create: { userId, ownedCosmetics: [item.id] },
      });
      await tx.transaction.create({
        data: {
          userId,
          amount: -item.price,
          type: 'SHOP',
          description: `РљРѕСЃРјРµС‚РёРєР°: ${item.name}`,
          reference: `cosmetic:${userId}:${item.id}`,
          metadata: { itemId: item.id, slot: item.slot },
        },
      });
      await tx.wallet.upsert({
        where: { userId },
        update: { totalSpent: { increment: item.price } },
        create: { userId, totalSpent: item.price },
      });
      return tx.user.findUniqueOrThrow({ where: { id: userId }, select: { coins: true } });
    });

    return ok(res, { purchased: true, balance: result.coins, item });
  }),
);

router.post(
  '/equip',
  asyncHandler(async (req, res) => {
    const body = z
      .object({ slot: z.enum(['body', 'podium', 'reaction']), itemId: z.string() })
      .parse(req.body);
    const slot = body.slot as CosmeticSlot;
    const item = cosmeticById(body.itemId);
    if (!item || item.slot !== slot) throw badRequest('РџСЂРµРґРјРµС‚ РЅРµ РїРѕРґС…РѕРґРёС‚ РґР»СЏ СЌС‚РѕРіРѕ СЃР»РѕС‚Р°');
    const state = await loadoutFor(req.auth!.id);
    if (!state.owned.includes(item.id)) throw badRequest('РЎРЅР°С‡Р°Р»Р° РєСѓРїРёС‚Рµ РїСЂРµРґРјРµС‚');
    const key = slot === 'body' ? 'bodyId' : slot === 'podium' ? 'podiumId' : 'reactionId';
    const equipped: CosmeticLoadout = { ...state.equipped, [key]: item.id };
    await prisma.userProfile.upsert({
      where: { userId: req.auth!.id },
      update: { equippedCosmetics: equipped as unknown as Prisma.InputJsonValue },
      create: {
        userId: req.auth!.id,
        equippedCosmetics: equipped as unknown as Prisma.InputJsonValue,
        ownedCosmetics: [item.id],
      },
    });
    return ok(res, { equipped, item });
  }),
);

router.post(
  '/reset',
  asyncHandler(async (req, res) => {
    await prisma.userProfile.upsert({
      where: { userId: req.auth!.id },
      update: { equippedCosmetics: DEFAULT_LOADOUT as unknown as Prisma.InputJsonValue },
      create: { userId: req.auth!.id, equippedCosmetics: DEFAULT_LOADOUT as unknown as Prisma.InputJsonValue },
    });
    return ok(res, { equipped: DEFAULT_LOADOUT });
  }),
);

export { defaultForSlot };
export default router;

