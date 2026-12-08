import type { Server, Socket } from 'socket.io';
import { prisma } from '../lib/prisma.js';
import { awardRewards, trackMetric } from '../services/progress.js';
import { cosmeticsFromProfile, userCosmeticsSelect } from '../services/userCosmetics.js';
import type { CosmeticLoadout } from '../content/cosmetics.js';

const PREFIX = 'spy';
const LOCATIONS = [
  'Аэропорт', 'Больница', 'Киностудия', 'Космическая станция', 'Пиратский корабль',
  'Ресторан', 'Школа', 'Пляж', 'Библиотека', 'Метро',
  'Отель', 'Цирк', 'Полицейский участок', 'Банк', 'Стадион',
  'Театр', 'Ферма', 'Подводная лодка', 'Музей', 'Тюрьма',
];

interface SpyMember {
  participantId: string;
  userId: string;
  name: string;
  avatarUrl: string | null;
  cosmetics: CosmeticLoadout;
  score: number;
}

type SpyPhase = 'clue' | 'vote' | 'guess' | 'finished';

interface SpyRuntime {
  roomId: string;
  gameId: string;
  code: string;
  hostId: string;
  phase: SpyPhase;
  members: Map<string, SpyMember>;
  spyId: string;
  location: string;
  clues: Map<string, string>;
  votes: Map<string, string>;
  endsAt: number;
  timers: Set<NodeJS.Timeout>;
  finished: boolean;
}

const runtimes = new Map<string, SpyRuntime>();

function code() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return Array.from({ length: 6 }, () => alphabet[Math.floor(Math.random() * alphabet.length)]).join('');
}

function ackOk(ack: unknown, value: unknown) {
  if (typeof ack === 'function') (ack as (v: unknown) => void)(value);
}
function ackError(ack: unknown, message: string) {
  if (typeof ack === 'function') (ack as (v: unknown) => void)({ error: message });
}
function channel(codeValue: string) {
  return `spy:${codeValue.toUpperCase()}`;
}
function clearTimers(runtime: SpyRuntime) {
  for (const timer of runtime.timers) clearTimeout(timer);
  runtime.timers.clear();
}
function schedule(runtime: SpyRuntime, fn: () => void, ms: number) {
  const timer = setTimeout(() => {
    runtime.timers.delete(timer);
    fn();
  }, ms);
  runtime.timers.add(timer);
}
function memberList(runtime: SpyRuntime) {
  return [...runtime.members.values()].map((member) => ({
    participantId: member.participantId,
    userId: member.userId,
    name: member.name,
    avatarUrl: member.avatarUrl,
    cosmetics: member.cosmetics,
    score: member.score,
  }));
}
function publicState(runtime: SpyRuntime) {
  return {
    code: runtime.code,
    phase: runtime.phase,
    hostId: runtime.hostId,
    endsAt: runtime.endsAt,
    members: memberList(runtime),
    clues: runtime.phase === 'vote' || runtime.phase === 'guess'
      ? [...runtime.clues.entries()].map(([userId, text]) => ({
          userId,
          name: runtime.members.get([...runtime.members.values()].find((m) => m.userId === userId)?.participantId ?? '')?.name ?? 'Игрок',
          text,
        }))
      : [],
    votesCount: runtime.votes.size,
  };
}
function emitState(io: Server, runtime: SpyRuntime) {
  io.to(channel(runtime.code)).emit(`${PREFIX}:state`, publicState(runtime));
}

async function lobbyState(codeValue: string) {
  const room = await prisma.gameRoom.findUnique({
    where: { code: codeValue.toUpperCase() },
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
    gameSlug: 'spy',
    hostId: room.hostId,
    status: room.status,
    maxPlayers: room.maxPlayers,
    isPrivate: room.isPrivate,
    phase: 'lobby',
    members: room.participants.map((participant) => ({
      participantId: participant.id,
      userId: participant.userId,
      name: participant.user?.firstName ?? 'Игрок',
      avatarUrl: participant.user?.avatarUrl ?? null,
      cosmetics: cosmeticsFromProfile(participant.user?.profile),
      score: participant.score,
    })),
  };
}

async function createRoom(io: Server, socket: Socket, ack?: unknown) {
  const userId = socket.data.user.id as string;
  const game = await prisma.game.findUnique({ where: { slug: 'spy' } });
  if (!game) return ackError(ack, 'Игра недоступна');
  let roomCode = code();
  for (let i = 0; i < 5; i += 1) {
    if (!(await prisma.gameRoom.findUnique({ where: { code: roomCode } }))) break;
    roomCode = code();
  }
  const room = await prisma.gameRoom.create({
    data: {
      code: roomCode,
      gameId: game.id,
      hostId: userId,
      isPrivate: true,
      maxPlayers: 10,
      participants: { create: [{ userId }] },
    },
  });
  socket.join(channel(room.code));
  const payload = await lobbyState(room.code);
  ackOk(ack, { room: payload });
  if (payload) socket.emit(`${PREFIX}:state`, payload);
}

async function joinRoom(io: Server, socket: Socket, codeValue: string, ack?: unknown) {
  const room = await prisma.gameRoom.findUnique({
    where: { code: codeValue.toUpperCase() },
    include: { participants: true, game: true },
  });
  if (!room || room.game.slug !== 'spy') return ackError(ack, 'Комната не найдена');
  if (room.status === 'FINISHED' || room.status === 'CANCELLED') return ackError(ack, 'Комната закрыта');
  const userId = socket.data.user.id as string;
  const existing = room.participants.find((p) => p.userId === userId);
  if (!existing && room.status === 'PLAYING') return ackError(ack, 'Игра уже началась');
  if (!existing && room.participants.length >= room.maxPlayers) return ackError(ack, 'Комната заполнена');
  if (!existing) await prisma.gameParticipant.create({ data: { roomId: room.id, userId } });
  socket.join(channel(room.code));
  const runtime = runtimes.get(room.code);
  if (runtime) {
    const member = [...runtime.members.values()].find((m) => m.userId === userId);
    if (member) emitState(io, runtime);
    socket.emit('spy:role', rolePayload(runtime, userId));
  } else {
    const payload = await lobbyState(room.code);
    if (payload) {
      io.to(channel(room.code)).emit(`${PREFIX}:state`, payload);
      socket.emit(`${PREFIX}:state`, payload);
    }
  }
  ackOk(ack, { joined: true });
}

function rolePayload(runtime: SpyRuntime, userId: string) {
  return {
    isSpy: userId === runtime.spyId,
    location: userId === runtime.spyId ? null : runtime.location,
  };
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
  if (room.participants.length < 4) return ackError(ack, 'Нужно минимум 4 игрока');
  if (room.participants.length > 10) return ackError(ack, 'Слишком много игроков');

  await prisma.gameRoom.update({ where: { id: room.id }, data: { status: 'PLAYING', startedAt: new Date() } });
  const members = new Map<string, SpyMember>();
  const indexed = room.participants.map((participant, index) => ({ participant, index }));
  const spyIndex = Math.floor(Math.random() * indexed.length);
  const spyParticipant = indexed[spyIndex]?.participant;
  for (const participant of room.participants) {
    members.set(participant.id, {
      participantId: participant.id,
      userId: participant.userId ?? '',
      name: participant.user?.firstName ?? 'Игрок',
      avatarUrl: participant.user?.avatarUrl ?? null,
      cosmetics: cosmeticsFromProfile(participant.user?.profile),
      score: 0,
    });
  }
  const runtime: SpyRuntime = {
    roomId: room.id,
    gameId: room.gameId,
    code: room.code,
    hostId: userId,
    phase: 'clue',
    members,
    spyId: spyParticipant?.userId ?? '',
    location: LOCATIONS[Math.floor(Math.random() * LOCATIONS.length)],
    clues: new Map(),
    votes: new Map(),
    endsAt: Date.now() + 60_000,
    timers: new Set(),
    finished: false,
  };
  runtimes.set(room.code, runtime);
  for (const participant of room.participants) {
    if (participant.userId) {
      io.to(`user:${participant.userId}`).emit('spy:role', rolePayload(runtime, participant.userId));
    }
  }
  ackOk(ack, { started: true });
  emitState(io, runtime);
  schedule(runtime, () => beginVote(io, runtime), 60_000);
}

function beginVote(io: Server, runtime: SpyRuntime) {
  if (runtime.finished || runtime.phase !== 'clue') return;
  clearTimers(runtime);
  runtime.phase = 'vote';
  runtime.endsAt = Date.now() + 30_000;
  emitState(io, runtime);
  schedule(runtime, () => tallyVotes(io, runtime), 30_000);
}

function tallyVotes(io: Server, runtime: SpyRuntime) {
  if (runtime.finished || runtime.phase !== 'vote') return;
  clearTimers(runtime);
  const counts = new Map<string, number>();
  for (const target of runtime.votes.values()) counts.set(target, (counts.get(target) ?? 0) + 1);
  const top = Math.max(0, ...counts.values());
  const leaders = [...counts.entries()].filter(([, count]) => count === top).map(([id]) => id);
  const ejected = leaders.length === 1 ? leaders[0] : null;
  const ejectedSpy = ejected === runtime.spyId;
  if (!ejected || !ejectedSpy) {
    void finishSpy(io, runtime, 'spy', ejected);
    return;
  }
  runtime.phase = 'guess';
  runtime.endsAt = Date.now() + 20_000;
  emitState(io, runtime);
  io.to(channel(runtime.code)).emit('spy:caught', { userId: runtime.spyId });
  schedule(runtime, () => void finishSpy(io, runtime, 'civilians', ejected), 20_000);
}

async function finishSpy(io: Server, runtime: SpyRuntime, winner: 'spy' | 'civilians', ejected: string | null) {
  if (runtime.finished) return;
  runtime.finished = true;
  runtime.phase = 'finished';
  clearTimers(runtime);
  try {
    await prisma.gameRoom.update({ where: { id: runtime.roomId }, data: { status: 'FINISHED', finishedAt: new Date() } });
    const ranked = [...runtime.members.values()].sort((a, b) => b.score - a.score);
    for (const member of ranked) {
      const isSpy = member.userId === runtime.spyId;
      const isWinner = winner === 'spy' ? isSpy : !isSpy;
      await prisma.gameParticipant.updateMany({
        where: { id: member.participantId },
        data: { score: isWinner ? 1000 : 200, rank: isWinner ? 1 : 2 },
      });
      const xp = isWinner ? 100 : 35;
      const coins = isWinner ? 25 : 8;
      await prisma.gameResult.upsert({
        where: { userId_roomId: { userId: member.userId, roomId: runtime.roomId } },
        create: {
          userId: member.userId,
          gameId: runtime.gameId,
          roomId: runtime.roomId,
          outcome: isWinner ? 'WIN' : 'LOSS',
          score: isWinner ? 1000 : 200,
          xpEarned: xp,
          coinsEarned: coins,
          details: { game: 'spy', winner, location: runtime.location, spyId: runtime.spyId, ejected },
        },
        update: {
          outcome: isWinner ? 'WIN' : 'LOSS',
          score: isWinner ? 1000 : 200,
          xpEarned: xp,
          coinsEarned: coins,
        },
      });
      await awardRewards({
        userId: member.userId,
        xp,
        coins,
        type: 'GAME',
        description: `Spy · ${winner === 'spy' ? 'шпион' : 'город'}`,
        reference: `spy:${runtime.roomId}:${member.userId}`,
        metadata: { roomId: runtime.roomId },
      });
      await trackMetric(member.userId, 'GAMES_PLAYED', 1);
      if (isWinner) await trackMetric(member.userId, 'GAMES_WON', 1);
    }
    io.to(channel(runtime.code)).emit('spy:finished', {
      winner,
      location: runtime.location,
      spyId: runtime.spyId,
      members: memberList(runtime),
      votes: [...runtime.votes.entries()],
    });
  } finally {
    setTimeout(() => runtimes.delete(runtime.code), 60_000).unref();
  }
}

export function attachSpy(io: Server) {
  io.on('connection', (socket: Socket) => {
    socket.on('spy:create', (_payload: unknown, ack?: unknown) => void createRoom(io, socket, ack));
    socket.on('spy:join', (payload: unknown, ack?: unknown) => {
      const data = payload as { code?: string };
      if (!data?.code) return ackError(ack, 'Введите код');
      void joinRoom(io, socket, data.code, ack);
    });
    socket.on('spy:start', (payload: unknown, ack?: unknown) => {
      const data = payload as { code?: string };
      if (!data?.code) return ackError(ack, 'Комната не найдена');
      void startRoom(io, socket, data.code, ack);
    });
    socket.on('spy:clue', (payload: unknown, ack?: unknown) => {
      const data = payload as { code?: string; text?: string };
      const runtime = data.code ? runtimes.get(data.code.toUpperCase()) : null;
      if (!runtime || runtime.finished || runtime.phase !== 'clue') return ackError(ack, 'Сейчас нельзя отправить подсказку');
      const member = [...runtime.members.values()].find((m) => m.userId === socket.data.user.id);
      if (!member) return ackError(ack, 'Вы не в игре');
      if (!data.text?.trim()) return ackError(ack, 'Пустая подсказка');
      runtime.clues.set(member.userId, data.text.trim().slice(0, 120));
      ackOk(ack, { accepted: true });
      io.to(channel(runtime.code)).emit('spy:clueSubmitted', { userId: member.userId, count: runtime.clues.size });
      if (runtime.clues.size >= runtime.members.size) beginVote(io, runtime);
    });
    socket.on('spy:vote', (payload: unknown, ack?: unknown) => {
      const data = payload as { code?: string; targetUserId?: string };
      const runtime = data.code ? runtimes.get(data.code.toUpperCase()) : null;
      if (!runtime || runtime.finished || runtime.phase !== 'vote') return ackError(ack, 'Голосование закрыто');
      const voter = [...runtime.members.values()].find((m) => m.userId === socket.data.user.id);
      if (!voter) return ackError(ack, 'Вы не в игре');
      if (!data.targetUserId || data.targetUserId === voter.userId) return ackError(ack, 'Нельзя голосовать за себя');
      if (![...runtime.members.values()].some((m) => m.userId === data.targetUserId)) return ackError(ack, 'Игрок не найден');
      runtime.votes.set(voter.userId, data.targetUserId);
      ackOk(ack, { accepted: true });
      emitState(io, runtime);
      if (runtime.votes.size >= runtime.members.size) tallyVotes(io, runtime);
    });
    socket.on('spy:guess', (payload: unknown, ack?: unknown) => {
      const data = payload as { code?: string; location?: string };
      const runtime = data.code ? runtimes.get(data.code.toUpperCase()) : null;
      if (!runtime || runtime.phase !== 'guess') return ackError(ack, 'Сейчас нельзя угадывать');
      if (socket.data.user.id !== runtime.spyId) return ackError(ack, 'Угадывает только шпион');
      const correct = (data.location ?? '').trim().toLowerCase() === runtime.location.toLowerCase();
      ackOk(ack, { correct });
      void finishSpy(io, runtime, correct ? 'spy' : 'civilians', runtime.spyId);
    });
    socket.on('spy:sync', (payload: unknown) => {
      const data = payload as { code?: string };
      if (!data?.code) return;
      const runtime = runtimes.get(data.code.toUpperCase());
      const current = socket.data.user.id as string;
      if (runtime) {
        socket.emit('spy:role', rolePayload(runtime, current));
        emitState(io, runtime);
      } else {
        void lobbyState(data.code).then((state) => state && socket.emit(`${PREFIX}:state`, state));
      }
    });
  });
}
