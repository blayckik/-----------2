import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { asyncHandler, badRequest, conflict, forbidden, notFound, ok } from '../lib/http.js';
import { requireAuth, requireAdmin } from '../middleware/auth.js';
import { awardRewards } from '../services/progress.js';

const router = Router();
router.use(requireAuth);

const entryUser = { select: { id: true, firstName: true, username: true, avatarUrl: true, level: true } } as const;

function tournamentDto(t: {
  id: string;
  title: string;
  description: string;
  gameSlug: string;
  status: string;
  startsAt: Date;
  endsAt: Date;
  maxPlayers: number;
  rewardXp: number;
  rewardCoins: number;
  _count?: { entries: number };
}) {
  return {
    id: t.id,
    title: t.title,
    description: t.description,
    gameSlug: t.gameSlug,
    status: t.status,
    startsAt: t.startsAt,
    endsAt: t.endsAt,
    maxPlayers: t.maxPlayers,
    rewardXp: t.rewardXp,
    rewardCoins: t.rewardCoins,
    entryCount: t._count?.entries ?? 0,
  };
}

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const userId = req.auth!.id;
    const [tournaments, myEntries] = await Promise.all([
      prisma.tournament.findMany({
        include: { _count: { select: { entries: true } } },
        orderBy: [{ startsAt: 'desc' }],
        take: 50,
      }),
      prisma.tournamentEntry.findMany({ where: { userId }, select: { tournamentId: true, place: true, finalScore: true } }),
    ]);
    const entries = new Map(myEntries.map((entry) => [entry.tournamentId, entry]));
    return ok(res, {
      tournaments: tournaments.map((tournament) => ({ ...tournamentDto(tournament), myEntry: entries.get(tournament.id) ?? null })),
    });
  }),
);

router.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const tournament = await prisma.tournament.findUnique({
      where: { id: req.params.id },
      include: {
        _count: { select: { entries: true } },
        entries: { include: { user: entryUser }, orderBy: [{ place: 'asc' }, { registeredAt: 'asc' }] },
      },
    });
    if (!tournament) return notFound('Турнир не найден');
    const game = await prisma.game.findUnique({ where: { slug: tournament.gameSlug }, select: { id: true } });
    let live: Array<{ userId: string; score: number; user: unknown }> = [];
    if (game) {
      const grouped = await prisma.gameResult.groupBy({
        by: ['userId'],
        where: { gameId: game.id, createdAt: { gte: tournament.startsAt, lte: tournament.endsAt } },
        _max: { score: true },
      });
      const users = await prisma.user.findMany({ where: { id: { in: grouped.map((row) => row.userId) } }, select: { id: true, firstName: true, avatarUrl: true, level: true } });
      const userMap = new Map(users.map((user) => [user.id, user]));
      live = grouped
        .map((row) => ({ userId: row.userId, score: row._max.score ?? 0, user: userMap.get(row.userId) }))
        .sort((a, b) => b.score - a.score);
    }
    return ok(res, {
      tournament: {
        ...tournamentDto(tournament),
        entries: tournament.entries,
        leaderboard: tournament.status === 'FINISHED'
          ? tournament.entries.map((entry) => ({ userId: entry.userId, score: entry.finalScore ?? 0, place: entry.place, user: entry.user }))
          : live,
        myEntry: tournament.entries.find((entry) => entry.userId === req.auth!.id) ?? null,
      },
    });
  }),
);

router.post(
  '/',
  requireAdmin,
  asyncHandler(async (req, res) => {
    const body = z
      .object({
        title: z.string().trim().min(3).max(80),
        description: z.string().trim().max(300).optional(),
        gameSlug: z.string(),
        startsAt: z.string().datetime(),
        endsAt: z.string().datetime(),
        maxPlayers: z.number().int().min(2).max(256).optional(),
        rewardXp: z.number().int().min(0).max(10000).optional(),
        rewardCoins: z.number().int().min(0).max(10000).optional(),
      })
      .parse(req.body);
    const game = await prisma.game.findUnique({ where: { slug: body.gameSlug } });
    if (!game) throw badRequest('Игра не найдена');
    const tournament = await prisma.tournament.create({
      data: {
        title: body.title,
        description: body.description ?? '',
        gameSlug: body.gameSlug,
        status: 'REGISTRATION',
        startsAt: new Date(body.startsAt),
        endsAt: new Date(body.endsAt),
        maxPlayers: body.maxPlayers ?? 64,
        rewardXp: body.rewardXp ?? 300,
        rewardCoins: body.rewardCoins ?? 150,
        createdById: req.auth!.id,
      },
    });
    return ok(res, { tournament: tournamentDto(tournament) });
  }),
);

router.patch(
  '/:id',
  requireAdmin,
  asyncHandler(async (req, res) => {
    const body = z
      .object({ status: z.enum(['DRAFT', 'REGISTRATION', 'ACTIVE', 'FINISHED', 'CANCELLED']).optional(), title: z.string().trim().min(3).max(80).optional(), description: z.string().trim().max(300).optional() })
      .parse(req.body);
    const tournament = await prisma.tournament.update({ where: { id: req.params.id }, data: body });
    return ok(res, { tournament: tournamentDto(tournament) });
  }),
);

router.post(
  '/:id/register',
  asyncHandler(async (req, res) => {
    const userId = req.auth!.id;
    const tournament = await prisma.tournament.findUnique({ where: { id: req.params.id }, include: { _count: { select: { entries: true } } } });
    if (!tournament) return notFound('Турнир не найден');
    if (tournament.status !== 'REGISTRATION') throw badRequest('Регистрация закрыта');
    if (tournament._count.entries >= tournament.maxPlayers) throw conflict('Турнир заполнен');
    const existing = await prisma.tournamentEntry.findUnique({ where: { tournamentId_userId: { tournamentId: tournament.id, userId } } });
    if (existing) throw conflict('Вы уже зарегистрированы');
    const entry = await prisma.tournamentEntry.create({ data: { tournamentId: tournament.id, userId } });
    return ok(res, { entry });
  }),
);

router.post(
  '/:id/finalize',
  requireAdmin,
  asyncHandler(async (req, res) => {
    const tournament = await prisma.tournament.findUnique({ where: { id: req.params.id }, include: { entries: true } });
    if (!tournament) return notFound('Турнир не найден');
    if (tournament.status === 'FINISHED') throw badRequest('Турнир уже завершён');
    const game = await prisma.game.findUnique({ where: { slug: tournament.gameSlug }, select: { id: true } });
    if (!game) throw badRequest('Игра не найдена');
    const grouped = await prisma.gameResult.groupBy({
      by: ['userId'],
      where: { gameId: game.id, createdAt: { gte: tournament.startsAt, lte: tournament.endsAt } },
      _max: { score: true },
    });
    const scores = new Map(grouped.map((row) => [row.userId, row._max.score ?? 0]));
    const ranked = [...tournament.entries]
      .map((entry) => ({ entry, score: scores.get(entry.userId) ?? 0 }))
      .sort((a, b) => b.score - a.score);
    for (let index = 0; index < ranked.length; index += 1) {
      await prisma.tournamentEntry.update({
        where: { id: ranked[index].entry.id },
        data: { finalScore: ranked[index].score, place: index + 1 },
      });
    }
    const top = ranked.slice(0, 3);
    for (let index = 0; index < top.length; index += 1) {
      const multiplier = index === 0 ? 1 : index === 1 ? 0.6 : 0.4;
      await awardRewards({
        userId: top[index].entry.userId,
        xp: Math.round(tournament.rewardXp * multiplier),
        coins: Math.round(tournament.rewardCoins * multiplier),
        type: 'GAME',
        description: `Турнир: ${tournament.title} · ${index + 1} место`,
        reference: `tournament:${tournament.id}:${top[index].entry.userId}`,
        metadata: { tournamentId: tournament.id, place: index + 1 },
      });
    }
    await prisma.tournament.update({ where: { id: tournament.id }, data: { status: 'FINISHED' } });
    return ok(res, { finalized: true, top: top.map((row, index) => ({ userId: row.entry.userId, score: row.score, place: index + 1 })) });
  }),
);

export default router;
