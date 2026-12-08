import { prisma } from '../lib/prisma.js';

export const SEASON_REWARDS = [
  { level: 1, coins: 50, title: 'Новичок сезона', icon: '🌱' },
  { level: 2, coins: 75, title: 'Разогрев', icon: '⚡' },
  { level: 3, coins: 100, title: 'В ритме', icon: '🎵' },
  { level: 5, coins: 200, title: 'Боец', icon: '🥊' },
  { level: 7, coins: 300, title: 'Ветеран', icon: '🎖️' },
  { level: 10, coins: 500, title: 'Легенда', icon: '🏆' },
  { level: 15, coins: 750, title: 'Мастер', icon: '💎' },
  { level: 20, coins: 1200, title: 'Хранитель FUNBOX', icon: '👑' },
] as const;

export function seasonLevel(xp: number) {
  return Math.floor(Math.max(0, xp) / 100) + 1;
}

export function seasonXpForLevel(level: number) {
  return Math.max(0, level - 1) * 100;
}

export async function ensureSeason() {
  const now = new Date();
  const active = await prisma.season.findFirst({
    where: { isActive: true, startsAt: { lte: now }, endsAt: { gte: now } },
    orderBy: { startsAt: 'desc' },
  });
  if (active) return active;
  const end = new Date(now);
  end.setDate(end.getDate() + 60);
  return prisma.season.create({
    data: { name: 'Сезон 1 · Первый свет', startsAt: now, endsAt: end, isActive: true },
  });
}
