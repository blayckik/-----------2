import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { asyncHandler, badRequest, conflict, forbidden, notFound, ok } from '../lib/http.js';
import { requireAuth } from '../middleware/auth.js';
import { spendCoins } from '../services/economy.js';

const router = Router();
router.use(requireAuth);

const CLAN_COST = 500;
const MAX_MEMBERS = 30;

const userSelect = {
  select: { id: true, firstName: true, lastName: true, username: true, avatarUrl: true, level: true },
} as const;

function clanDto(clan: {
  id: string;
  name: string;
  tag: string;
  description: string;
  emblem: string;
  level: number;
  xp: number;
  isPublic: boolean;
  ownerId: string;
  createdAt: Date;
  members?: Array<{
    id: string;
    userId: string;
    role: string;
    contribution: number;
    joinedAt: Date;
    user: { id: string; firstName: string; lastName: string | null; username: string | null; avatarUrl: string | null; level: number };
  }>;
}) {
  return {
    id: clan.id,
    name: clan.name,
    tag: clan.tag,
    description: clan.description,
    emblem: clan.emblem,
    level: clan.level,
    xp: clan.xp,
    isPublic: clan.isPublic,
    ownerId: clan.ownerId,
    createdAt: clan.createdAt,
    memberCount: clan.members?.length ?? 0,
    members: clan.members,
  };
}

async function membership(userId: string) {
  return prisma.clanMember.findUnique({ where: { userId }, include: { clan: true } });
}

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const q = String(req.query.q ?? '').trim();
    const [clans, mine] = await Promise.all([
      prisma.clan.findMany({
        where: {
          isPublic: true,
          ...(q ? { OR: [{ name: { contains: q, mode: 'insensitive' } }, { tag: { contains: q, mode: 'insensitive' } }] } : {}),
        },
        include: { members: { select: { id: true } } },
        orderBy: [{ level: 'desc' }, { createdAt: 'asc' }],
        take: 30,
      }),
      prisma.clanMember.findUnique({ where: { userId: req.auth!.id }, include: { clan: { include: { members: { include: { user: userSelect } } } } } }),
    ]);
    return ok(res, {
      clans: clans.map((clan) => clanDto({ ...clan, members: undefined })),
      myClan: mine ? clanDto(mine.clan) : null,
      cost: CLAN_COST,
      maxMembers: MAX_MEMBERS,
    });
  }),
);

router.get(
  '/my',
  asyncHandler(async (req, res) => {
    const mine = await prisma.clanMember.findUnique({
      where: { userId: req.auth!.id },
      include: { clan: { include: { members: { include: { user: userSelect }, orderBy: { joinedAt: 'asc' } } } } },
    });
    if (!mine) return ok(res, { clan: null, applications: [] });
    const canManage = mine.role === 'OWNER' || mine.role === 'OFFICER';
    const applications = canManage
      ? await prisma.clanApplication.findMany({
          where: { clanId: mine.clanId, status: 'PENDING' },
          include: { user: userSelect },
          orderBy: { createdAt: 'asc' },
        })
      : [];
    return ok(res, { clan: clanDto(mine.clan), role: mine.role, applications });
  }),
);

router.post(
  '/',
  asyncHandler(async (req, res) => {
    const body = z
      .object({
        name: z.string().trim().min(2).max(24),
        tag: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{2,5}$/),
        description: z.string().trim().max(200).optional(),
        emblem: z.string().max(8).optional(),
        isPublic: z.boolean().optional(),
      })
      .parse(req.body);
    const userId = req.auth!.id;
    const existing = await membership(userId);
    if (existing) throw conflict('Вы уже состоите в клане');
    const [nameTaken, tagTaken] = await Promise.all([
      prisma.clan.findUnique({ where: { name: body.name } }),
      prisma.clan.findUnique({ where: { tag: body.tag } }),
    ]);
    if (nameTaken) throw conflict('Клан с таким названием уже существует');
    if (tagTaken) throw conflict('Такой тег уже занят');
    try {
      await spendCoins({
        userId,
        amount: CLAN_COST,
        type: 'SHOP',
        description: 'Создание клана',
        reference: `clan-create:${userId}:${Date.now()}`,
      });
    } catch (error) {
      if (error instanceof Error && error.message === 'INSUFFICIENT_COINS') throw badRequest(`Нужно ${CLAN_COST} FUN Coins`);
      throw error;
    }
    const clan = await prisma.clan.create({
      data: {
        name: body.name,
        tag: body.tag,
        description: body.description ?? '',
        emblem: body.emblem || '🛡️',
        isPublic: body.isPublic ?? true,
        ownerId: userId,
        members: { create: { userId, role: 'OWNER' } },
      },
      include: { members: { include: { user: userSelect } } },
    });
    return ok(res, { clan: clanDto(clan) });
  }),
);

router.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const clan = await prisma.clan.findUnique({
      where: { id: req.params.id },
      include: { members: { include: { user: userSelect }, orderBy: { joinedAt: 'asc' } } },
    });
    if (!clan) return notFound('Клан не найден');
    if (!clan.isPublic && !clan.members.some((member) => member.userId === req.auth!.id)) throw forbidden('Клан закрыт');
    return ok(res, { clan: clanDto(clan) });
  }),
);

router.post(
  '/:id/apply',
  asyncHandler(async (req, res) => {
    const body = z.object({ message: z.string().trim().max(160).optional() }).parse(req.body ?? {});
    const userId = req.auth!.id;
    if (await membership(userId)) throw conflict('Вы уже состоите в клане');
    const clan = await prisma.clan.findUnique({ where: { id: req.params.id }, include: { members: { select: { id: true } } } });
    if (!clan) return notFound('Клан не найден');
    if (clan.members.length >= MAX_MEMBERS) throw badRequest('Клан заполнен');
    const existing = await prisma.clanApplication.findUnique({ where: { clanId_userId: { clanId: clan.id, userId } } });
    if (existing?.status === 'PENDING') throw conflict('Заявка уже отправлена');
    const application = await prisma.clanApplication.upsert({
      where: { clanId_userId: { clanId: clan.id, userId } },
      update: { message: body.message, status: 'PENDING', respondedAt: null, createdAt: new Date() },
      create: { clanId: clan.id, userId, message: body.message },
    });
    return ok(res, { application });
  }),
);

router.get(
  '/requests/:id',
  asyncHandler(async (req, res) => {
    const application = await prisma.clanApplication.findUnique({
      where: { id: req.params.id },
      include: { user: userSelect, clan: true },
    });
    if (!application) return notFound('Заявка не найдена');
    return ok(res, { application });
  }),
);

async function manageClan(userId: string, clanId: string, roles: Array<'OWNER' | 'OFFICER'>) {
  const member = await prisma.clanMember.findUnique({ where: { userId } });
  if (!member || member.clanId !== clanId) throw forbidden('Вы не в этом клане');
  if (!roles.includes(member.role as 'OWNER' | 'OFFICER')) throw forbidden('Недостаточно прав');
  return member;
}

router.post(
  '/applications/:id/accept',
  asyncHandler(async (req, res) => {
    const application = await prisma.clanApplication.findUnique({ where: { id: req.params.id }, include: { clan: { include: { members: { select: { id: true } } } } } });
    if (!application || application.status !== 'PENDING') return notFound('Заявка не найдена');
    await manageClan(req.auth!.id, application.clanId, ['OWNER', 'OFFICER']);
    if (application.clan.members.length >= MAX_MEMBERS) throw badRequest('Клан заполнен');
    if (await membership(application.userId)) throw conflict('Пользователь уже в клане');
    await prisma.$transaction([
      prisma.clanMember.create({ data: { clanId: application.clanId, userId: application.userId, role: 'MEMBER' } }),
      prisma.clanApplication.update({ where: { id: application.id }, data: { status: 'ACCEPTED', respondedAt: new Date() } }),
    ]);
    return ok(res, { accepted: true });
  }),
);

router.post(
  '/applications/:id/reject',
  asyncHandler(async (req, res) => {
    const application = await prisma.clanApplication.findUnique({ where: { id: req.params.id } });
    if (!application || application.status !== 'PENDING') return notFound('Заявка не найдена');
    await manageClan(req.auth!.id, application.clanId, ['OWNER', 'OFFICER']);
    await prisma.clanApplication.update({ where: { id: application.id }, data: { status: 'REJECTED', respondedAt: new Date() } });
    return ok(res, { rejected: true });
  }),
);

router.post(
  '/:id/leave',
  asyncHandler(async (req, res) => {
    const member = await membership(req.auth!.id);
    if (!member || member.clanId !== req.params.id) throw notFound('Вы не в этом клане');
    if (member.role === 'OWNER') throw badRequest('Владелец не может выйти. Передайте клан или удалите его');
    await prisma.clanMember.delete({ where: { id: member.id } });
    return ok(res, { left: true });
  }),
);

router.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    const clan = await prisma.clan.findUnique({ where: { id: req.params.id } });
    if (!clan) return notFound('Клан не найден');
    if (clan.ownerId !== req.auth!.id) throw forbidden('Удалить клан может только владелец');
    await prisma.clan.delete({ where: { id: clan.id } });
    return ok(res, { deleted: true });
  }),
);

router.post(
  '/:id/kick',
  asyncHandler(async (req, res) => {
    const body = z.object({ userId: z.string() }).parse(req.body);
    await manageClan(req.auth!.id, req.params.id, ['OWNER', 'OFFICER']);
    const target = await prisma.clanMember.findUnique({ where: { userId: body.userId } });
    if (!target || target.clanId !== req.params.id) return notFound('Участник не найден');
    if (target.role === 'OWNER') throw forbidden('Нельзя исключить владельца');
    await prisma.clanMember.delete({ where: { id: target.id } });
    return ok(res, { kicked: true });
  }),
);

router.post(
  '/:id/role',
  asyncHandler(async (req, res) => {
    const body = z.object({ userId: z.string(), role: z.enum(['OFFICER', 'MEMBER']) }).parse(req.body);
    const actor = await manageClan(req.auth!.id, req.params.id, ['OWNER']);
    const target = await prisma.clanMember.findUnique({ where: { userId: body.userId } });
    if (!target || target.clanId !== actor.clanId) return notFound('Участник не найден');
    if (target.userId === actor.userId) throw badRequest('Нельзя изменить свою роль');
    const updated = await prisma.clanMember.update({ where: { id: target.id }, data: { role: body.role } });
    return ok(res, { member: updated });
  }),
);

router.patch(
  '/:id',
  asyncHandler(async (req, res) => {
    const body = z
      .object({ description: z.string().trim().max(200).optional(), emblem: z.string().max(8).optional(), isPublic: z.boolean().optional() })
      .parse(req.body);
    await manageClan(req.auth!.id, req.params.id, ['OWNER', 'OFFICER']);
    const clan = await prisma.clan.update({ where: { id: req.params.id }, data: body });
    return ok(res, { clan: clanDto(clan) });
  }),
);

export default router;
