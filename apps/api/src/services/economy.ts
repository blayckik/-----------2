import type { Prisma, TransactionType } from '@prisma/client';
import { prisma } from '../lib/prisma.js';

export interface LedgerEntry {
  userId: string;
  amount: number;
  type: TransactionType;
  description: string;
  reference: string;
  metadata?: Prisma.InputJsonValue;
}

export async function grantCoins(entry: LedgerEntry) {
  if (entry.amount <= 0) throw new Error('grantCoins amount must be positive');
  return prisma.$transaction(async (tx) => {
    const existing = await tx.transaction.findUnique({ where: { reference: entry.reference } });
    if (existing) {
      const user = await tx.user.findUniqueOrThrow({ where: { id: entry.userId }, select: { coins: true } });
      return { duplicate: true, balance: user.coins };
    }
    const user = await tx.user.update({
      where: { id: entry.userId },
      data: { coins: { increment: entry.amount } },
      select: { coins: true },
    });
    await tx.wallet.upsert({
      where: { userId: entry.userId },
      update: { totalEarned: { increment: entry.amount } },
      create: { userId: entry.userId, totalEarned: entry.amount },
    });
    await tx.transaction.create({ data: { ...entry, status: 'COMPLETED' } });
    return { duplicate: false, balance: user.coins };
  });
}

export async function spendCoins(entry: LedgerEntry) {
  if (entry.amount <= 0) throw new Error('spendCoins amount must be positive');
  return prisma.$transaction(async (tx) => {
    const existing = await tx.transaction.findUnique({ where: { reference: entry.reference } });
    if (existing) {
      const user = await tx.user.findUniqueOrThrow({ where: { id: entry.userId }, select: { coins: true } });
      return { duplicate: true, balance: user.coins };
    }
    const updated = await tx.user.updateMany({
      where: { id: entry.userId, coins: { gte: entry.amount } },
      data: { coins: { decrement: entry.amount } },
    });
    if (updated.count === 0) throw new Error('INSUFFICIENT_COINS');
    const user = await tx.user.findUniqueOrThrow({ where: { id: entry.userId }, select: { coins: true } });
    await tx.wallet.upsert({
      where: { userId: entry.userId },
      update: { totalSpent: { increment: entry.amount } },
      create: { userId: entry.userId, totalSpent: entry.amount },
    });
    await tx.transaction.create({
      data: { ...entry, amount: -entry.amount, status: 'COMPLETED' },
    });
    return { duplicate: false, balance: user.coins };
  });
}
