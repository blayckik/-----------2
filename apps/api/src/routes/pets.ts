import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { asyncHandler, badRequest, conflict, notFound, ok } from '../lib/http.js';
import { requireAuth } from '../middleware/auth.js';
import { stageFor, levelForXp, petBySlug, PETS } from '../content/pets.js';
import { grantCoins, spendCoins } from '../services/economy.js';

const router = Router();
router.use(requireAuth);

function petDto(pet: NonNullable<ReturnType<typeof petBySlug>>, owned?: { nickname: string; level: number; xp: number; mood: number; lastFedAt: Date | null } | null) {
  const level = owned?.level ?? 1;
  const stage = stageFor(pet, level);
  return {
    ...pet,
    stage,
    owned: Boolean(owned),
    nickname: owned?.nickname ?? null,
    level,
    xp: owned?.xp ?? 0,
    mood: owned?.mood ?? 80,
    lastFedAt: owned?.lastFedAt ?? null,
    nextLevelXp: level * 100,
  };
}

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const userId = req.auth!.id;
    const [profile, pets] = await Promise.all([
      prisma.userProfile.findUnique({ where: { userId }, select: { activePetSlug: true } }),
      prisma.userPet.findMany({ where: { userId } }),
    ]);
    const bySlug = new Map(pets.map((pet) => [pet.slug, pet]));
    return ok(res, {
      catalog: PETS.map((pet) => petDto(pet, bySlug.get(pet.slug))),
      owned: pets.length,
      activeSlug: profile?.activePetSlug ?? pets[0]?.slug ?? null,
      feedPrice: 25,
    });
  }),
);

router.post(
  '/:slug/adopt',
  asyncHandler(async (req, res) => {
    const slug = req.params.slug;
    const pet = petBySlug(slug);
    if (!pet) return notFound('Питомец не найден');
    const userId = req.auth!.id;
    const existing = await prisma.userPet.findUnique({ where: { userId_slug: { userId, slug } } });
    if (existing) throw conflict('Этот питомец уже живёт у вас');
    let spent = false;
    if (pet.price > 0) {
      try {
        await spendCoins({
          userId,
          amount: pet.price,
          type: 'SHOP',
          description: `Питомец: ${pet.name}`,
          reference: `pet-adopt:${userId}:${slug}`,
          metadata: { slug },
        });
        spent = true;
      } catch (error) {
        if (error instanceof Error && error.message === 'INSUFFICIENT_COINS') throw badRequest('Недостаточно FUN Coins');
        throw error;
      }
    }
    try {
      const created = await prisma.userPet.create({
        data: { userId, slug, nickname: pet.name },
      });
      const current = await prisma.userProfile.findUnique({ where: { userId }, select: { activePetSlug: true } });
      const profile = await prisma.userProfile.upsert({
        where: { userId },
        update: { activePetSlug: current?.activePetSlug ?? slug },
        create: { userId, activePetSlug: slug },
        select: { activePetSlug: true },
      });
      return ok(res, { pet: petDto(pet, created), activeSlug: profile.activePetSlug ?? slug });
    } catch (error) {
      if (spent) {
        await grantCoins({
          userId,
          amount: pet.price,
          type: 'SHOP',
          description: `Возврат за питомца ${pet.name}`,
          reference: `pet-adopt-refund:${userId}:${slug}:${Date.now()}`,
        }).catch(() => {});
      }
      throw error;
    }
  }),
);

router.post(
  '/:slug/feed',
  asyncHandler(async (req, res) => {
    const slug = req.params.slug;
    const pet = petBySlug(slug);
    if (!pet) return notFound('Питомец не найден');
    const userId = req.auth!.id;
    const owned = await prisma.userPet.findUnique({ where: { userId_slug: { userId, slug } } });
    if (!owned) return notFound('Сначала заведите питомца');
    try {
      await spendCoins({
        userId,
        amount: 25,
        type: 'SHOP',
        description: `Корм для ${owned.nickname}`,
        reference: `pet-feed:${userId}:${slug}:${Date.now()}`,
        metadata: { slug },
      });
    } catch (error) {
      if (error instanceof Error && error.message === 'INSUFFICIENT_COINS') throw badRequest('Недостаточно FUN Coins');
      throw error;
    }
    const xp = owned.xp + 20;
    const level = levelForXp(xp);
    const updated = await prisma.userPet.update({
      where: { id: owned.id },
      data: { xp, level, mood: Math.min(100, owned.mood + 12), lastFedAt: new Date() },
    });
    return ok(res, { pet: petDto(pet, updated), levelUp: level > owned.level });
  }),
);

router.post(
  '/:slug/activate',
  asyncHandler(async (req, res) => {
    const slug = req.params.slug;
    const pet = petBySlug(slug);
    if (!pet) return notFound('Питомец не найден');
    const userId = req.auth!.id;
    const owned = await prisma.userPet.findUnique({ where: { userId_slug: { userId, slug } } });
    if (!owned) return badRequest('Сначала заведите питомца');
    await prisma.userProfile.upsert({
      where: { userId },
      update: { activePetSlug: slug },
      create: { userId, activePetSlug: slug },
    });
    return ok(res, { activeSlug: slug });
  }),
);

router.patch(
  '/:slug/name',
  asyncHandler(async (req, res) => {
    const slug = req.params.slug;
    const pet = petBySlug(slug);
    if (!pet) return notFound('Питомец не найден');
    const body = z.object({ nickname: z.string().trim().min(2).max(20) }).parse(req.body);
    const userId = req.auth!.id;
    const owned = await prisma.userPet.findUnique({ where: { userId_slug: { userId, slug } } });
    if (!owned) return notFound('Сначала заведите питомца');
    const updated = await prisma.userPet.update({ where: { id: owned.id }, data: { nickname: body.nickname } });
    return ok(res, { pet: petDto(pet, updated) });
  }),
);

export default router;
