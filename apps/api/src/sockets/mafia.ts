import type { Server, Socket } from 'socket.io';
import { prisma } from '../lib/prisma.js';
import { awardRewards, trackMetric } from '../services/progress.js';
import { cosmeticsFromProfile, userCosmeticsSelect } from '../services/userCosmetics.js';
import type { CosmeticLoadout } from '../content/cosmetics.js';

type MafiaRole = 'mafia' | 'detective' | 'doctor' | 'civilian';
type MafiaPhase = 'night' | 'day' | 'vote' | 'finished';

interface MafiaMember {
  participantId: string;
  userId: string;
  name: string;
  avatarUrl: string | null;
  cosmetics: CosmeticLoadout;
  role: MafiaRole;
  alive: boolean;
  score: number;
}

interface MafiaRuntime {
  roomId: string;
  gameId: string;
  code: string;
  hostId: string;
  phase: MafiaPhase;
  day: number;
  members: Map<string, MafiaMember>;
  actions: { kill?: string; save?: string; check?: string };
  votes: Map<string, string>;
  messages: Array<{ userId: string; name: string; text: string; at: number }>;
  log: Array<{ text: string; kind: 'night' | 'day' | 'vote' | 'system' }>;
  endsAt: number;
  timers: Set<NodeJS.Timeout>;
  finished: boolean;
}

const runtimes = new Map<string, MafiaRuntime>();

function ackOk(ack: unknown, value: unknown) {
  if (typeof ack === 'function') (ack as (v: unknown) => void)(value);
}
function ackError(ack: unknown, message: string) {
  if (typeof ack === 'function') (ack as (v: unknown) => void)({ error: message });
}
function channel(code: string) {
  return `mafia:${code}`;
}
function clearTimers(runtime: MafiaRuntime) {
  for (const timer of runtime.timers) clearTimeout(timer);
  runtime.timers.clear();
}
function schedule(runtime: MafiaRuntime, fn: () => void, ms: number) {
  const timer = setTimeout(() => {
    runtime.timers.delete(timer);
    fn();
  }, ms);
  runtime.timers.add(timer);
}
function memberList(runtime: MafiaRuntime) {
  return [...runtime.members.values()].map((member) => ({
    participantId: member.participantId,
    userId: member.userId,
    name: member.name,
    avatarUrl: member.avatarUrl,
    cosmetics: member.cosmetics,
    alive: member.alive,
    role: member.alive && !runtime.finished ? undefined : member.role,
    score: member.score,
  }));
}
function publicState(runtime: MafiaRuntime) {
  return {
    code: runtime.code,
    phase: runtime.phase,
    hostId: runtime.hostId,
    day: runtime.day,
    endsAt: runtime.endsAt,
    members: memberList(runtime),
    votesCount: runtime.votes.size,
    log: runtime.log.slice(-14),
    messages: runtime.messages.slice(-30),
  };
}
function emitState(io: Server, runtime: MafiaRuntime) {
  io.to(channel(runtime.code)).emit('mafia:state', publicState(runtime));
}
function privateRole(runtime: MafiaRuntime, userId: string) {
  const member = [...runtime.members.values()].find((entry) => entry.userId === userId);
  if (!member) return null;
  const mafiaNames = [...runtime.members.values()].filter((entry) => entry.role === 'mafia').map((entry) => entry.name);
  return { role: member.role, mafiaNames: member.role === 'mafia' ? mafiaNames : [] };
}
function mintCode() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return Array.from({ length: 6 }, () => alphabet[Math.floor(Math.random() * alphabet.length)]).join('');
}

async function lobbyState(code: string) {
  const room = await prisma.gameRoom.findUnique({
    where: { code },
    include: {
      game: true,
      participants: {
        include: { user: { select: { id: true, firstName: true, avatarUrl: true, ...userCosmeticsSelect } } },
        orderBy: { joinedAt: 'asc' },
      },
    },
  });
  if (!room) return null;
  return {
    roomId: room.id,
    code: room.code,
    gameSlug: 'mafia',
    hostId: room.hostId,
    status: room.status,
    maxPlayers: room.maxPlayers,
    phase: 'lobby',
    members: room.participants.map((participant) => ({
      participantId: participant.id,
      userId: participant.userId,
      name: participant.user?.firstName ?? 'Игрок',
      avatarUrl: participant.user?.avatarUrl ?? null,
      cosmetics: cosmeticsFromProfile(participant.user?.profile),
      alive: true,
      score: participant.score,
    })),
  };
}

async function createRoom(io: Server, socket: Socket, ack?: unknown) {
  const userId = socket.data.user.id as string;
  const game = await prisma.game.findUnique({ where: { slug: 'mafia' } });
  if (!game) return ackError(ack, 'Игра недоступна');
  let roomCode = mintCode();
  for (let i = 0; i < 5; i += 1) {
    if (!(await prisma.gameRoom.findUnique({ where: { code: roomCode } }))) break;
    roomCode = mintCode();
  }
  const room = await prisma.gameRoom.create({
    data: {
      code: roomCode,
      gameId: game.id,
      hostId: userId,
      isPrivate: true,
      maxPlayers: 12,
      participants: { create: [{ userId }] },
    },
  });
  socket.join(channel(room.code));
  const payload = await lobbyState(room.code);
  if (payload) io.to(channel(room.code)).emit('mafia:state', payload);
  ackOk(ack, { room: payload });
}

async function joinRoom(io: Server, socket: Socket, codeValue: string, ack?: unknown) {
  const room = await prisma.gameRoom.findUnique({
    where: { code: codeValue.toUpperCase() },
    include: { participants: true, game: true },
  });
  if (!room || room.game.slug !== 'mafia') return ackError(ack, 'Комната не найдена');
  if (room.status === 'FINISHED' || room.status === 'CANCELLED') return ackError(ack, 'Комната закрыта');
  const userId = socket.data.user.id as string;
  const existing = room.participants.find((p) => p.userId === userId);
  if (!existing && room.status === 'PLAYING') return ackError(ack, 'Игра уже началась');
  if (!existing && room.participants.length >= room.maxPlayers) return ackError(ack, 'Комната заполнена');
  if (!existing) await prisma.gameParticipant.create({ data: { roomId: room.id, userId } });
  socket.join(channel(room.code));
  const runtime = runtimes.get(room.code);
  if (runtime) {
    socket.emit('mafia:role', privateRole(runtime, userId));
    emitState(io, runtime);
  } else {
    const payload = await lobbyState(room.code);
    if (payload) io.to(channel(room.code)).emit('mafia:state', payload);
  }
  ackOk(ack, { joined: true });
}

function assignRoles(count: number): MafiaRole[] {
  const mafiaCount = count >= 9 ? 3 : count >= 7 ? 2 : 1;
  const roles: MafiaRole[] = Array.from({ length: mafiaCount }, () => 'mafia');
  if (count >= 6) roles.push('detective');
  if (count >= 6) roles.push('doctor');
  while (roles.length < count) roles.push('civilian');
  return roles.sort(() => Math.random() - 0.5);
}

async function startRoom(io: Server, socket: Socket, codeValue: string, ack?: unknown) {
  const userId = socket.data.user.id as string;
  const room = await prisma.gameRoom.findUnique({
    where: { code: codeValue.toUpperCase() },
    include: {
      game: true,
      participants: { include: { user: { select: { id: true, firstName: true, avatarUrl: true, ...userCosmeticsSelect } } }, orderBy: { joinedAt: 'asc' } },
    },
  });
  if (!room) return ackError(ack, 'Комната не найдена');
  if (room.hostId !== userId) return ackError(ack, 'Начать игру может только хост');
  if (room.status !== 'WAITING') return ackError(ack, 'Игра уже началась');
  if (room.participants.length < 5) return ackError(ack, 'Нужно минимум 5 игроков');
  if (room.participants.length > 12) return ackError(ack, 'Слишком много игроков');

  await prisma.gameRoom.update({ where: { id: room.id }, data: { status: 'PLAYING', startedAt: new Date() } });
  const roles = assignRoles(room.participants.length);
  const members = new Map<string, MafiaMember>();
  room.participants.forEach((participant, index) => {
    members.set(participant.id, {
      participantId: participant.id,
      userId: participant.userId ?? '',
      name: participant.user?.firstName ?? 'Игрок',
      avatarUrl: participant.user?.avatarUrl ?? null,
      cosmetics: cosmeticsFromProfile(participant.user?.profile),
      role: roles[index] ?? 'civilian',
      alive: true,
      score: 0,
    });
  });
  const runtime: MafiaRuntime = {
    roomId: room.id,
    gameId: room.gameId,
    code: room.code,
    hostId: userId,
    phase: 'night',
    day: 1,
    members,
    actions: {},
    votes: new Map(),
    messages: [],
    log: [{ text: 'Наступает ночь. Город засыпает…', kind: 'system' }],
    endsAt: Date.now() + 45_000,
    timers: new Set(),
    finished: false,
  };
  runtimes.set(room.code, runtime);
  for (const participant of room.participants) {
    if (participant.userId) io.to(`user:${participant.userId}`).emit('mafia:role', privateRole(runtime, participant.userId));
  }
  ackOk(ack, { started: true });
  emitState(io, runtime);
  schedule(runtime, () => resolveNight(io, runtime), 45_000);
}

function resolveNight(io: Server, runtime: MafiaRuntime) {
  if (runtime.finished || runtime.phase !== 'night') return;
  clearTimers(runtime);
  const victim = runtime.actions.kill ? [...runtime.members.values()].find((m) => m.userId === runtime.actions.kill) : null;
  const saved = victim && runtime.actions.save === victim.userId;
  const detective = [...runtime.members.values()].find((m) => m.role === 'detective' && m.alive);
  const checked = detective && runtime.actions.check ? [...runtime.members.values()].find((m) => m.userId === runtime.actions.check) : null;
  if (checked && detective) {
    io.to(`user:${detective.userId}`).emit('mafia:checkResult', {
      name: checked.name,
      isMafia: checked.role === 'mafia',
    });
  }
  let message = 'Ночь прошла без жертв.';
  if (victim && !saved) {
    victim.alive = false;
    message = `${victim.name} не пережил ночь. Его роль — ${roleLabel(victim.role)}.`;
  } else if (victim && saved) {
    message = 'Доктор спас жертву этой ночью.';
  }
  runtime.log.push({ text: message, kind: 'night' });
  runtime.actions = {};
  const winner = checkWinner(runtime);
  if (winner) return void finishGame(io, runtime, winner);
  runtime.phase = 'day';
  runtime.endsAt = Date.now() + 60_000;
  emitState(io, runtime);
  schedule(runtime, () => beginVote(io, runtime), 60_000);
}

function beginVote(io: Server, runtime: MafiaRuntime) {
  if (runtime.finished || runtime.phase !== 'day') return;
  clearTimers(runtime);
  runtime.phase = 'vote';
  runtime.votes = new Map();
  runtime.endsAt = Date.now() + 30_000;
  runtime.log.push({ text: 'Город просыпается. Пора голосовать.', kind: 'system' });
  emitState(io, runtime);
  schedule(runtime, () => tallyVotes(io, runtime), 30_000);
}

function tallyVotes(io: Server, runtime: MafiaRuntime) {
  if (runtime.finished || runtime.phase !== 'vote') return;
  clearTimers(runtime);
  const counts = new Map<string, number>();
  for (const target of runtime.votes.values()) counts.set(target, (counts.get(target) ?? 0) + 1);
  const top = Math.max(0, ...counts.values());
  const leaders = [...counts.entries()].filter(([, count]) => count === top).map(([id]) => id);
  if (leaders.length === 1 && top > 0) {
    const ejected = [...runtime.members.values()].find((m) => m.userId === leaders[0]);
    if (ejected) {
      ejected.alive = false;
      runtime.log.push({ text: `${ejected.name} изгнан голосованием. Роль — ${roleLabel(ejected.role)}.`, kind: 'vote' });
    }
  } else {
    runtime.log.push({ text: 'Голоса разделились. Никого не изгнали.', kind: 'vote' });
  }
  runtime.votes = new Map();
  const winner = checkWinner(runtime);
  if (winner) return void finishGame(io, runtime, winner);
  runtime.day += 1;
  runtime.phase = 'night';
  runtime.actions = {};
  runtime.endsAt = Date.now() + 45_000;
  runtime.log.push({ text: `Наступает ночь ${runtime.day}.`, kind: 'system' });
  emitState(io, runtime);
  schedule(runtime, () => resolveNight(io, runtime), 45_000);
}

function checkWinner(runtime: MafiaRuntime): 'mafia' | 'civilians' | null {
  const alive = [...runtime.members.values()].filter((m) => m.alive);
  const mafia = alive.filter((m) => m.role === 'mafia').length;
  const others = alive.length - mafia;
  if (mafia === 0) return 'civilians';
  if (mafia >= others) return 'mafia';
  return null;
}
function roleLabel(role: MafiaRole) {
  return role === 'mafia' ? 'мафия' : role === 'detective' ? 'детектив' : role === 'doctor' ? 'доктор' : 'мирный';
}

async function finishGame(io: Server, runtime: MafiaRuntime, winner: 'mafia' | 'civilians') {
  if (runtime.finished) return;
  runtime.finished = true;
  runtime.phase = 'finished';
  clearTimers(runtime);
  try {
    await prisma.gameRoom.update({ where: { id: runtime.roomId }, data: { status: 'FINISHED', finishedAt: new Date() } });
    const members = [...runtime.members.values()];
    for (const member of members) {
      const isWinner = winner === 'mafia' ? member.role === 'mafia' : member.role !== 'mafia';
      member.score = isWinner ? 1000 : 250;
      await prisma.gameParticipant.updateMany({
        where: { id: member.participantId },
        data: { score: member.score, rank: isWinner ? 1 : 2 },
      });
      const xp = isWinner ? 130 : 40;
      const coins = isWinner ? 32 : 10;
      await prisma.gameResult.upsert({
        where: { userId_roomId: { userId: member.userId, roomId: runtime.roomId } },
        create: {
          userId: member.userId,
          gameId: runtime.gameId,
          roomId: runtime.roomId,
          outcome: isWinner ? 'WIN' : 'LOSS',
          score: member.score,
          xpEarned: xp,
          coinsEarned: coins,
          details: { game: 'mafia', winner, role: member.role, days: runtime.day },
        },
        update: { outcome: isWinner ? 'WIN' : 'LOSS', score: member.score, xpEarned: xp, coinsEarned: coins },
      });
      await awardRewards({
        userId: member.userId,
        xp,
        coins,
        type: 'GAME',
        description: `Mafia · ${winner === 'mafia' ? 'мафия' : 'город'}`,
        reference: `mafia:${runtime.roomId}:${member.userId}`,
        metadata: { roomId: runtime.roomId },
      });
      await trackMetric(member.userId, 'GAMES_PLAYED', 1);
      if (isWinner) await trackMetric(member.userId, 'GAMES_WON', 1);
    }
    io.to(channel(runtime.code)).emit('mafia:finished', {
      winner,
      members: members.map((member) => ({
        ...memberList(runtime).find((entry) => entry.userId === member.userId),
        role: member.role,
      })),
      log: runtime.log,
    });
  } finally {
    setTimeout(() => runtimes.delete(runtime.code), 60_000).unref();
  }
}

export function attachMafia(io: Server) {
  io.on('connection', (socket: Socket) => {
    socket.on('mafia:create', (_payload: unknown, ack?: unknown) => void createRoom(io, socket, ack));
    socket.on('mafia:join', (payload: unknown, ack?: unknown) => {
      const data = payload as { code?: string };
      if (!data?.code) return ackError(ack, 'Введите код');
      void joinRoom(io, socket, data.code, ack);
    });
    socket.on('mafia:start', (payload: unknown, ack?: unknown) => {
      const data = payload as { code?: string };
      if (!data?.code) return ackError(ack, 'Комната не найдена');
      void startRoom(io, socket, data.code, ack);
    });
    socket.on('mafia:action', (payload: unknown, ack?: unknown) => {
      const data = payload as { code?: string; targetUserId?: string; action?: 'kill' | 'save' | 'check' };
      const runtime = data.code ? runtimes.get(data.code.toUpperCase()) : null;
      if (!runtime || runtime.finished || runtime.phase !== 'night') return ackError(ack, 'Сейчас не ночь');
      const actor = [...runtime.members.values()].find((m) => m.userId === socket.data.user.id);
      if (!actor || !actor.alive) return ackError(ack, 'Вы не можете действовать');
      if (!data.targetUserId || ![...runtime.members.values()].some((m) => m.userId === data.targetUserId && m.alive)) {
        return ackError(ack, 'Цель не найдена');
      }
      if (data.action === 'kill' && actor.role !== 'mafia') return ackError(ack, 'Убивает только мафия');
      if (data.action === 'save' && actor.role !== 'doctor') return ackError(ack, 'Спасает только доктор');
      if (data.action === 'check' && actor.role !== 'detective') return ackError(ack, 'Проверяет только детектив');
      if (!data.action) return ackError(ack, 'Выберите действие');
      runtime.actions[data.action] = data.targetUserId;
      ackOk(ack, { accepted: true });
    });
    socket.on('mafia:chat', (payload: unknown, ack?: unknown) => {
      const data = payload as { code?: string; text?: string };
      const runtime = data.code ? runtimes.get(data.code.toUpperCase()) : null;
      if (!runtime || runtime.finished || runtime.phase !== 'day') return ackError(ack, 'Обсуждение закрыто');
      const member = [...runtime.members.values()].find((m) => m.userId === socket.data.user.id && m.alive);
      if (!member) return ackError(ack, 'Мёртвые не говорят');
      const text = data.text?.trim().slice(0, 240);
      if (!text) return ackError(ack, 'Пустое сообщение');
      runtime.messages.push({ userId: member.userId, name: member.name, text, at: Date.now() });
      ackOk(ack, { accepted: true });
      emitState(io, runtime);
    });
    socket.on('mafia:vote', (payload: unknown, ack?: unknown) => {
      const data = payload as { code?: string; targetUserId?: string };
      const runtime = data.code ? runtimes.get(data.code.toUpperCase()) : null;
      if (!runtime || runtime.finished || runtime.phase !== 'vote') return ackError(ack, 'Голосование закрыто');
      const voter = [...runtime.members.values()].find((m) => m.userId === socket.data.user.id && m.alive);
      if (!voter) return ackError(ack, 'Вы не можете голосовать');
      if (!data.targetUserId || data.targetUserId === voter.userId) return ackError(ack, 'Нельзя голосовать за себя');
      if (![...runtime.members.values()].some((m) => m.userId === data.targetUserId)) return ackError(ack, 'Игрок не найден');
      runtime.votes.set(voter.userId, data.targetUserId);
      ackOk(ack, { accepted: true });
      emitState(io, runtime);
      if (runtime.votes.size >= [...runtime.members.values()].filter((m) => m.alive).length) tallyVotes(io, runtime);
    });
    socket.on('mafia:sync', (payload: unknown) => {
      const data = payload as { code?: string };
      if (!data?.code) return;
      const runtime = runtimes.get(data.code.toUpperCase());
      if (runtime) {
        socket.emit('mafia:role', privateRole(runtime, socket.data.user.id));
        emitState(io, runtime);
      } else {
        void lobbyState(data.code).then((state) => state && socket.emit('mafia:state', state));
      }
    });
  });
}
