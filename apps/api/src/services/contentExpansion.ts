import { prisma } from '../lib/prisma.js';
import type { Prisma } from '@prisma/client';
import quizExtra from '../content/quiz-extra.json';
import wyrExtra from '../content/wyr-extra.json';

type QuizExtra = {
  category: string;
  prompt: string;
  options: string[];
  correct: number;
  difficulty?: 'EASY' | 'MEDIUM' | 'HARD';
};

export async function ensureContentExpansion() {
  const [quizGame, wyrGame] = await Promise.all([
    prisma.game.findUnique({ where: { slug: 'quiz-battle' } }),
    prisma.game.findUnique({ where: { slug: 'would-you-rather' } }),
  ]);

  if (quizGame) {
    const [categories, existing] = await Promise.all([
      prisma.category.findMany({ select: { id: true, slug: true } }),
      prisma.gameQuestion.findMany({ where: { gameId: quizGame.id }, select: { prompt: true } }),
    ]);
    const prompts = new Set(existing.map((question) => question.prompt));
    const categoryMap = new Map(categories.map((category) => [category.slug, category.id]));
    for (const question of quizExtra as QuizExtra[]) {
      if (prompts.has(question.prompt)) continue;
      await prisma.gameQuestion.create({
        data: {
          gameId: quizGame.id,
          categoryId: categoryMap.get(question.category),
          prompt: question.prompt,
          options: question.options as Prisma.InputJsonValue,
          correctOption: question.correct,
          difficulty: question.difficulty ?? 'MEDIUM',
        },
      });
    }
  }

  if (wyrGame) {
    const existing = await prisma.gameQuestion.findMany({
      where: { gameId: wyrGame.id },
      select: { options: true },
    });
    const keys = new Set(existing.map((question) => JSON.stringify(question.options)));
    for (const pair of wyrExtra as string[][]) {
      if (keys.has(JSON.stringify(pair))) continue;
      await prisma.gameQuestion.create({
        data: {
          gameId: wyrGame.id,
          prompt: 'Что вы выберете?',
          options: pair as Prisma.InputJsonValue,
          difficulty: 'EASY',
        },
      });
    }
  }
}
