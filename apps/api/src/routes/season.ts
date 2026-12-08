import { Router } from 'express';
import { prisma } from '../lib/prisma.js';
import { asyncHandler, badRequest, ok } from '../lib/http.js';
import { requireAuth } from '../middleware/auth.js';
import { SEASON_REWARDS, ensureSeason, seasonLevel, seasonXpForLevel } from '../services/season.js';

const router = Router();
router.use(requireAuth);

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const season = await ensureSeason();
    const userId = req.auth!.id;
    const [progress, leaderboard] = await Promise.all([
      prisma.seasonProgress.upsert({
        where: { seasonId_userId: { seasonId: season.id, userId } },
        update: {},
        create: { seasonId: season.id, userId },
      }),
      prisma.seasonProgress.findMany({
        where: { seasonId: season.id },
        include: { user: { select: { id: true, firstName: true, avatarUrl: true, level: true } } },
        orderBy: { xp: 'desc' },
        take: 20,
      }),
    ]);
    const level = seasonLevel(progress.xp);
    return ok(res, {
      season,
      progress: { ...progress, level },
      nextLevelXp: seasonXpForLevel(level + 1),
      rewards: SEASON_REWARDS.map((reward) => ({
        ...reward,
        unlocked: level >= reward.level,
        claimed: progress.claimedLevels.includes(reward.level),
      })),
      leaderboard: leaderboard.map((entry, index) => ({ ...entry, place: index + 1 })),
    });
  }),
);

router.post(
  '/claim/:level',
  asyncHandler(async (req, res) => {
    const level = Number(req.params.level);
    const reward = SEASON_REWARDS.find((entry) => entry.level === level);
    if (!reward) throw badRequest('Награда не найдена');
    const season = await ensureSeason();
    const userId = req.auth!.id;
    const progress = await prisma.seasonProgress.upsert({
      where: { seasonId_userId: { seasonId: season.id, userId } },
      update: {},
      create: { seasonId: season.id, userId },
    });
    if (progress.claimedLevels.includes(level)) throw badRequest('Награда уже получена');
    if (seasonLevel(progress.xp) < level) throw badRequest('Уровень ещё не достигнут');
    await prisma.$transaction(async (tx) => {
      await tx.seasonProgress.update({
        where: { id: progress.id },
        data: { claimedLevels: { push: level } },
      });
      await tx.user.update({ where: { id: userId }, data: { coins: { increment: reward.coins } } });
      await tx.wallet.upsert({
        where: { userId },
        update: { totalEarned: { increment: reward.coins } },
        create: { userId, totalEarned: reward.coins },
      });
      await tx.transaction.create({
        data: {
          userId,
          amount: reward.coins,
          type: 'BONUS',
          description: `Сезон: ${reward.title}`,
          reference: `season:${season.id}:${userId}:${level}`,
          metadata: { seasonId: season.id, level },
        },
      });
    });
    return ok(res, { claimed: true, coins: reward.coins });
  }),
);

export default router;
