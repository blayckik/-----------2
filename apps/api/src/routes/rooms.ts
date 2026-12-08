import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { asyncHandler, badRequest, conflict, forbidden, notFound, ok } from '../lib/http.js';
import { requireAuth } from '../middleware/auth.js';
import { DEFAULT_ROOM, ROOM_ITEMS, ROOM_SLOTS, ROOM_THEMES, roomItemById, roomSlotDef, type RoomSlot } from '../content/rooms.js';
import { spendCoins } from '../services/economy.js';
import { petBySlug, stageFor } from '../content/pets.js';

const router = Router();
router.use(requireAuth);

type RoomItems = Partial<Record<RoomSlot, string>>;

function normalizeItems(value: unknown): RoomItems {
  if (!value || typeof value !== 'object') return {};
  const input = value as Record<string, unknown>;
  const result: RoomItems = {};
  for (const slot of ROOM_SLOTS) {
    const itemId = input[slot.id];
    if (typeof itemId !== 'string') continue;
    const item = roomItemById(itemId);
    if (item && item.slot === slot.type) result[slot.id] = itemId;
  }
  return result;
}

async function ensureRoom(userId: string) {
  return prisma.userRoom.upsert({
    where: { userId },
    update: {},
    create: { userId, ...DEFAULT_ROOM },
  });
}

async function activePetFor(userId: string) {
  const profile = await prisma.userProfile.findUnique({ where: { userId }, select: { activePetSlug: true } });
  if (!profile?.activePetSlug) return null;
  const pet = await prisma.userPet.findUnique({ where: { userId_slug: { userId, slug: profile.activePetSlug } } });
  const definition = pet ? petBySlug(pet.slug) : null;
  if (!pet || !definition) return null;
  return {
    slug: pet.slug,
    nickname: pet.nickname,
    level: pet.level,
    emoji: stageFor(definition, pet.level).emoji,
    stage: stageFor(definition, pet.level).name,
  };
}

function roomDto(room: Awaited<ReturnType<typeof ensureRoom>>) {
  return {
    theme: room.theme,
    background: room.background,
    isPublic: room.isPublic,
    ownedItems: room.ownedItems,
    items: normalizeItems(room.items),
    updatedAt: room.updatedAt,
  };
}

router.get(
  '/me',
  asyncHandler(async (req, res) => {
    const room = await ensureRoom(req.auth!.id);
    const pet = await activePetFor(req.auth!.id);
    return ok(res, {
      room: roomDto(room),
      catalog: ROOM_ITEMS,
      slots: ROOM_SLOTS,
      themes: ROOM_THEMES,
      pet,
    });
  }),
);

router.patch(
  '/me',
  asyncHandler(async (req, res) => {
    const body = z
      .object({
        theme: z.string().optional(),
        background: z.string().optional(),
        isPublic: z.boolean().optional(),
      })
      .parse(req.body);
    if (body.theme && !ROOM_THEMES.some((theme) => theme.id === body.theme)) throw badRequest('Неизвестная тема');
    if (body.background && !ROOM_THEMES.some((theme) => theme.id === body.background)) throw badRequest('Неизвестный фон');
    const room = await prisma.userRoom.upsert({
      where: { userId: req.auth!.id },
      update: body,
      create: { userId: req.auth!.id, ...DEFAULT_ROOM, ...body },
    });
    return ok(res, { room: roomDto(room) });
  }),
);

router.post(
  '/me/buy',
  asyncHandler(async (req, res) => {
    const body = z.object({ itemId: z.string() }).parse(req.body);
    const item = roomItemById(body.itemId);
    if (!item) return notFound('Предмет не найден');
    const userId = req.auth!.id;
    const room = await ensureRoom(userId);
    if (room.ownedItems.includes(item.id)) throw conflict('Этот предмет уже куплен');
    try {
      await spendCoins({
        userId,
        amount: item.price,
        type: 'SHOP',
        description: `Комната: ${item.name}`,
        reference: `room-buy:${userId}:${item.id}`,
        metadata: { itemId: item.id },
      });
    } catch (error) {
      if (error instanceof Error && error.message === 'INSUFFICIENT_COINS') throw badRequest('Недостаточно FUN Coins');
      throw error;
    }
    const updated = await prisma.userRoom.update({
      where: { id: room.id },
      data: { ownedItems: { push: item.id } },
    });
    return ok(res, { room: roomDto(updated), item });
  }),
);

router.post(
  '/me/place',
  asyncHandler(async (req, res) => {
    const body = z.object({ slot: z.string(), itemId: z.string().nullable() }).parse(req.body);
    const slot = roomSlotDef(body.slot);
    if (!slot) throw badRequest('Неизвестный слот');
    const userId = req.auth!.id;
    const room = await ensureRoom(userId);
    const items = normalizeItems(room.items);
    if (body.itemId === null) {
      delete items[slot.id];
    } else {
      const item = roomItemById(body.itemId);
      if (!item || !room.ownedItems.includes(item.id)) throw badRequest('Предмет не куплен');
      if (item.slot !== slot.type) throw badRequest('Предмет не подходит для этого слота');
      for (const [key, value] of Object.entries(items)) {
        if (value === item.id) delete items[key as RoomSlot];
      }
      items[slot.id] = item.id;
    }
    const updated = await prisma.userRoom.update({ where: { id: room.id }, data: { items } });
    return ok(res, { room: roomDto(updated) });
  }),
);

router.get(
  '/:userId',
  asyncHandler(async (req, res) => {
    const targetId = req.params.userId;
    const room = await prisma.userRoom.findUnique({ where: { userId: targetId } });
    if (!room) return notFound('Комната не найдена');
    if (!room.isPublic && targetId !== req.auth!.id) throw forbidden('Комната закрыта');
    const [user, pet] = await Promise.all([
      prisma.user.findUnique({ where: { id: targetId }, select: { id: true, firstName: true, lastName: true, username: true, avatarUrl: true, level: true } }),
      activePetFor(targetId),
    ]);
    if (!user) return notFound('Пользователь не найден');
    return ok(res, { owner: user, room: roomDto(room), pet });
  }),
);

export default router;
