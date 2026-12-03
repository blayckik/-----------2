import { Router } from 'express';
import { z } from 'zod';
import { randomUUID } from 'node:crypto';
import { prisma } from '../lib/prisma.js';
import { asyncHandler, badRequest, notFound, ok } from '../lib/http.js';
import { requireAuth } from '../middleware/auth.js';
import { awardRewards, trackMetric } from '../services/progress.js';

const router = Router();
router.use(requireAuth);

interface MathQuestion {
  id: string;
  prompt: string;
  answer: number;
}

interface MathSession {
  id: string;
  userId: string;
  questions: MathQuestion[];
  answers: Map<string, { value: number; correct: boolean }>;
  startedAt: number;
  endsAt: number;
  finished: boolean;
}

const mathSessions = new Map<string, MathSession>();

interface NumberSession {
  id: string;
  userId: string;
  target: number;
  attempts: number;
  maxAttempts: number;
  finished: boolean;
}

const numberSessions = new Map<string, NumberSession>();

interface QuickSession {
  id: string;
  userId: string;
  game: string;
  startedAt: number;
}

const quickSessions = new Map<string, QuickSession>();

function randomInt(min: number, max: number) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function makeQuestion(): MathQuestion {
  const mode = randomInt(0, 2);
  if (mode === 0) {
    const a = randomInt(12, 89);
    const b = randomInt(11, 79);
    return { id: randomUUID(), prompt: `${a} + ${b}`, answer: a + b };
  }
  if (mode === 1) {
    const a = randomInt(30, 120);
    const b = randomInt(5, 29);
    return { id: randomUUID(), prompt: `${a} − ${b}`, answer: a - b };
  }
  const a = randomInt(3, 12);
  const b = randomInt(3, 9);
  return { id: randomUUID(), prompt: `${a} × ${b}`, answer: a * b };
}

function publicSession(session: MathSession) {
  return {
    sessionId: session.id,
    endsAt: session.endsAt,
    total: session.questions.length,
    questions: session.questions.map((question) => ({ id: question.id, prompt: question.prompt })),
  };
}

router.post(
  '/math/start',
  asyncHandler(async (req, res) => {
    const userId = req.auth!.id;
    const now = Date.now();
    for (const [id, session] of mathSessions) {
      if (session.endsAt < now - 5 * 60_000) mathSessions.delete(id);
    }
    const session: MathSession = {
      id: randomUUID(),
      userId,
      questions: Array.from({ length: 12 }, () => makeQuestion()),
      answers: new Map(),
      startedAt: now,
      endsAt: now + 60_000,
      finished: false,
    };
    mathSessions.set(session.id, session);
    return ok(res, publicSession(session));
  }),
);

router.post(
  '/math/answer',
  asyncHandler(async (req, res) => {
    const body = z.object({ sessionId: z.string(), questionId: z.string(), value: z.number().finite() }).parse(req.body);
    const session = mathSessions.get(body.sessionId);
    if (!session || session.userId !== req.auth!.id) return notFound('Игровая сессия не найдена');
    if (session.finished) throw badRequest('Игра уже завершена');
    if (Date.now() > session.endsAt) throw badRequest('Время вышло');
    const question = session.questions.find((entry) => entry.id === body.questionId);
    if (!question) return notFound('Вопрос не найден');
    if (session.answers.has(question.id)) throw badRequest('Ответ уже получен');
    const correct = Math.round(body.value) === question.answer;
    session.answers.set(question.id, { value: Math.round(body.value), correct });
    return ok(res, {
      correct,
      score: [...session.answers.values()].filter((entry) => entry.correct).length * 100,
      answered: session.answers.size,
      total: session.questions.length,
    });
  }),
);

router.post(
  '/math/finish',
  asyncHandler(async (req, res) => {
    const body = z.object({ sessionId: z.string() }).parse(req.body);
    const session = mathSessions.get(body.sessionId);
    if (!session || session.userId !== req.auth!.id) return notFound('Игровая сессия не найдена');
    if (session.finished) throw badRequest('Игра уже завершена');
    session.finished = true;
    const correct = [...session.answers.values()].filter((entry) => entry.correct).length;
    const score = correct * 100;
    const game = await prisma.game.findUnique({ where: { slug: 'math-sprint' } });
    if (!game) throw badRequest('Игра временно недоступна');
    const xp = 30 + correct * 8;
    const coins = 8 + correct * 3;
    await prisma.gameResult.create({
      data: {
        userId: req.auth!.id,
        gameId: game.id,
        outcome: correct >= 9 ? 'WIN' : correct >= 5 ? 'DRAW' : 'LOSS',
        score,
        xpEarned: xp,
        coinsEarned: coins,
        details: {
          game: 'math-sprint',
          correct,
          total: session.questions.length,
          durationMs: Date.now() - session.startedAt,
        },
      },
    });
    await awardRewards({
      userId: req.auth!.id,
      xp,
      coins,
      type: 'GAME',
      description: 'Математический спринт',
      reference: `solo:math:${session.id}`,
      metadata: { score, correct },
    });
    await trackMetric(req.auth!.id, 'GAMES_PLAYED', 1);
    if (correct >= 9) await trackMetric(req.auth!.id, 'GAMES_WON', 1);
    setTimeout(() => mathSessions.delete(session.id), 5 * 60_000).unref();
    return ok(res, { score, correct, total: session.questions.length, xp, coins });
  }),
);

router.post(
  '/number/start',
  asyncHandler(async (req, res) => {
    const session: NumberSession = {
      id: randomUUID(),
      userId: req.auth!.id,
      target: randomInt(1, 100),
      attempts: 0,
      maxAttempts: 8,
      finished: false,
    };
    numberSessions.set(session.id, session);
    return ok(res, { sessionId: session.id, attempts: 0, maxAttempts: session.maxAttempts, range: [1, 100] });
  }),
);

router.post(
  '/number/guess',
  asyncHandler(async (req, res) => {
    const body = z.object({ sessionId: z.string(), value: z.number().int().min(1).max(100) }).parse(req.body);
    const session = numberSessions.get(body.sessionId);
    if (!session || session.userId !== req.auth!.id) return notFound('Игровая сессия не найдена');
    if (session.finished) throw badRequest('Игра уже завершена');
    session.attempts += 1;
    const won = body.value === session.target;
    const exhausted = !won && session.attempts >= session.maxAttempts;
    if (!won && !exhausted) {
      return ok(res, {
        won: false,
        hint: body.value < session.target ? 'higher' : 'lower',
        attempts: session.attempts,
        maxAttempts: session.maxAttempts,
        finished: false,
      });
    }

    session.finished = true;
    const game = await prisma.game.findUnique({ where: { slug: 'number-guess' } });
    if (!game) throw badRequest('Игра временно недоступна');
    const score = won ? Math.max(100, 900 - session.attempts * 100) : 0;
    const xp = won ? 35 + Math.max(0, 8 - session.attempts) * 5 : 10;
    const coins = won ? 12 + Math.max(0, 8 - session.attempts) * 2 : 4;
    await prisma.gameResult.create({
      data: {
        userId: req.auth!.id,
        gameId: game.id,
        outcome: won ? 'WIN' : 'LOSS',
        score,
        xpEarned: xp,
        coinsEarned: coins,
        details: { game: 'number-guess', attempts: session.attempts, target: session.target },
      },
    });
    await awardRewards({
      userId: req.auth!.id,
      xp,
      coins,
      type: 'GAME',
      description: 'Угадай число',
      reference: `solo:number:${session.id}`,
      metadata: { score, attempts: session.attempts },
    });
    await trackMetric(req.auth!.id, 'GAMES_PLAYED', 1);
    if (won) await trackMetric(req.auth!.id, 'GAMES_WON', 1);
    setTimeout(() => numberSessions.delete(session.id), 5 * 60_000).unref();
    return ok(res, {
      won,
      target: session.target,
      attempts: session.attempts,
      maxAttempts: session.maxAttempts,
      finished: true,
      score,
      xp,
      coins,
    });
  }),
);

router.post(
  '/quick/start',
  asyncHandler(async (req, res) => {
    const body = z.object({ game: z.enum(['memory', 'eye-test', 'strangers-phone']) }).parse(req.body);
    const session: QuickSession = {
      id: randomUUID(),
      userId: req.auth!.id,
      game: body.game,
      startedAt: Date.now(),
    };
    quickSessions.set(session.id, session);
    return ok(res, { sessionId: session.id, game: session.game });
  }),
);

router.post(
  '/quick/finish',
  asyncHandler(async (req, res) => {
    const body = z
      .object({
        sessionId: z.string(),
        score: z.number().int().min(0).max(3000),
        details: z.record(z.unknown()).optional(),
      })
      .parse(req.body);
    const session = quickSessions.get(body.sessionId);
    if (!session || session.userId !== req.auth!.id) return notFound('Игровая сессия не найдена');
    quickSessions.delete(session.id);
    const game = await prisma.game.findUnique({ where: { slug: session.game } });
    if (!game) throw badRequest('Игра временно недоступна');
    const xp = 15 + Math.round(body.score / 20);
    const coins = 5 + Math.round(body.score / 50);
    await prisma.gameResult.create({
      data: {
        userId: req.auth!.id,
        gameId: game.id,
        outcome: body.score >= 1000 ? 'WIN' : body.score >= 400 ? 'DRAW' : 'LOSS',
        score: body.score,
        xpEarned: xp,
        coinsEarned: coins,
        details: { game: session.game, ...body.details } as never,
      },
    });
    await awardRewards({
      userId: req.auth!.id,
      xp,
      coins,
      type: 'GAME',
      description: game.title,
      reference: `solo:quick:${session.id}`,
      metadata: { score: body.score, game: session.game },
    });
    await trackMetric(req.auth!.id, 'GAMES_PLAYED', 1);
    if (body.score >= 1000) await trackMetric(req.auth!.id, 'GAMES_WON', 1);
    return ok(res, { score: body.score, xp, coins });
  }),
);

interface ConvinceScenario {
  id: string;
  title: string;
  persona: string;
  situation: string;
  opening: string;
  replies: string[];
}

const CONVINCE_SCENARIOS: ConvinceScenario[] = [
  {
    id: 'librarian',
    title: 'Библиотекарь из 3024 года',
    persona: 'Строгий хранитель библиотеки будущего, который ненавидит шум и селфи.',
    situation: 'Тебе нужно срочно получить книгу, которую он выдаёт только по письменному разрешению. Разрешения нет.',
    opening: 'Ещё один посетитель. Если ты сейчас скажешь «пожалуйста», я всё равно не поверю. Говори по делу.',
    replies: [
      'Хм. Аргумент слабый, но ты хотя бы не кричишь.',
      'Я всё ещё не понимаю, почему должен рисковать своей картой доступа.',
      'Ладно. Ты меня почти убедил. Почти.',
    ],
  },
  {
    id: 'bouncer',
    title: 'Охранник закрытого клуба',
    persona: 'Огромный охранник, который видел все отговорки мира и не верит ни одной.',
    situation: 'Твой друг внутри, а тебя не пускают. Нужно попасть на важный разговор.',
    opening: 'Стоять. Список гостей закрыт. Придумай что-нибудь получше «я с ним».',
    replies: [
      'Допустим. Но у меня инструкция, и она важнее твоих глаз.',
      'Ты не первый, кто обещает мне проблемы. Чем ты отличаешься?',
      'Хорошо. Один шанс. Но если что — выйдешь сам.',
    ],
  },
  {
    id: 'robot',
    title: 'Робот-охранник офиса',
    persona: 'Формальный робот, который обожает протоколы и не понимает сарказм.',
    situation: 'Ты забыл пропуск, а на этаже остался включённый утюг. Нужно срочно войти.',
    opening: 'ПРОТОКОЛ 7.12: без пропуска вход запрещён. Причина обращения не является пропуском.',
    replies: [
      'ПРИНЯТО К РАССМОТРЕНИЮ. Но протокол не разрешает эмоциональные аргументы.',
      'Вероятность пожара: 12%. Вероятность нарушения протокола: 100%.',
      'ПРОТОКОЛ ОБНОВЛЁН. Вход разрешён на 90 секунд.',
    ],
  },
  {
    id: 'barista',
    title: 'Бариста последней кофейни',
    persona: 'Уставший бариста, который закрывает смену и терпеть не может просьбы «на минуточку».',
    situation: 'Тебе нужен кофе, чтобы не уснуть на важном экзамене. Кофейня уже закрыта.',
    opening: 'Мы закрыты. Табличка на двери — не декорация. Что тебе нужно?',
    replies: [
      'Экзамен — это твоя проблема, не моя. Но продолжай.',
      'Я уже выключил машину. Ты правда думаешь, что я включу её ради одного стакана?',
      'Ладно. Один эспрессо. Но ты вымоешь чашку.',
    ],
  },
  {
    id: 'landlord',
    title: 'Хозяин квартиры',
    persona: 'Подозрительный хозяин, который уверен, что все жильцы что-то ломают.',
    situation: 'Ты потерял ключ и стоишь под дверью. Нужно убедить его открыть.',
    opening: 'Ключ потерял? Классика. Может, ты вообще не жилец.',
    replies: [
      'Документы у тебя, допустим, есть. Но почему я должен верить именно тебе?',
      'В прошлый раз мне уже обещали «всё будет аккуратно».',
      'Хорошо. Открою. Но замена ключа — за твой счёт.',
    ],
  },
  {
    id: 'professor',
    title: 'Профессор с дедлайном',
    persona: 'Строгий профессор, который ненавидит опоздания, но уважает честность.',
    situation: 'Ты не сдал работу вовремя. Нужно получить ещё один шанс.',
    opening: 'Дедлайн был вчера. У тебя есть ровно одна попытка объяснить.',
    replies: [
      'Причина уважительная, но это не отменяет дедлайн.',
      'Ты не просишь скидку, и это уже неплохо. Что предлагаешь?',
      'Сдашь через три дня. Без скидки за качество.',
    ],
  },
  {
    id: 'customs',
    title: 'Таможенник',
    persona: 'Скучающий таможенник, который видел слишком много хитрых туристов.',
    situation: 'В твоём чемодане нашли сувенир, который нельзя провозить. Нужно объяснить.',
    opening: 'Этот предмет запрещён. У тебя есть три предложения, чтобы я поверил.',
    replies: [
      'Красивая история. Но правила одинаковы для всех.',
      'Ты не первый, кто говорит «я не знал». Чем ты отличаешься?',
      'Изымем предмет, но штраф выпишу минимальный. Договорились.',
    ],
  },
  {
    id: 'director',
    title: 'Директор театра',
    persona: 'Эксцентричный директор, который любит драму и не любит скучные презентации.',
    situation: 'Ты хочешь поставить пьесу, но директор считает её слишком скучной.',
    opening: 'У тебя 30 секунд. Если мне станет скучно — ты свободен.',
    replies: [
      'Неплохо. Но где конфликт? Где страсть?',
      'Ты продаёшь идею, а не историю. Покажи мне людей.',
      'Хорошо. Даю тебе маленькую сцену. Не подведи.',
    ],
  },
  {
    id: 'editor',
    title: 'Редактор медиа',
    persona: 'Циничный редактор, который устал от кликбейта и пустых заголовков.',
    situation: 'Твой материал отклонили. Нужно убедить редактора дать ему второй шанс.',
    opening: 'Текст сырой. Тема нормальная, но подача — нет. Что скажешь?',
    replies: [
      'Ты защищаешь текст, а не объясняешь, зачем он читателю.',
      'Конкретика появилась. Уже лучше.',
      'Перепишешь первый абзац — поставим в завтрашний выпуск.',
    ],
  },
];

interface ConvinceSession {
  id: string;
  userId: string;
  scenario: ConvinceScenario;
  messages: Array<{ role: 'user' | 'ai'; text: string }>;
  score: number;
  finished: boolean;
}

const convinceSessions = new Map<string, ConvinceSession>();

function persuasionDelta(message: string) {
  const text = message.toLowerCase();
  let delta = 4 + Math.min(10, Math.floor(message.trim().length / 20));
  const good = ['пожалуйста', 'прошу', 'понимаю', 'важно', 'помоги', 'обещаю', 'извини', 'безопасность', 'срочно', 'друг'];
  const bad = ['дурак', 'заткнись', 'ненавижу', 'глупый', 'идиот', 'плевать'];
  for (const word of good) if (text.includes(word)) delta += 6;
  for (const word of bad) if (text.includes(word)) delta -= 12;
  if (text.includes('?') && !text.includes('!')) delta += 2;
  return Math.max(-10, Math.min(24, delta));
}

async function llmConvinceReply(session: ConvinceSession, message: string): Promise<string | null> {
  const apiKey = process.env.LLM_API_KEY;
  const baseUrl = process.env.LLM_BASE_URL;
  const model = process.env.LLM_MODEL;
  if (!apiKey || !baseUrl || !model) return null;
  try {
    const response = await fetch(`${baseUrl.replace(/\/$/, '')}/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
      signal: AbortSignal.timeout(8000),
      body: JSON.stringify({
        model,
        response_format: { type: 'json_object' },
        messages: [
          {
            role: 'system',
            content: `Ты ${session.scenario.persona}. Не сдавайся легко, отвечай 1–3 предложениями, в характере и с юмором. Верни JSON {"reply":"..."} без markdown.`,
          },
          ...session.messages.map((entry) => ({ role: entry.role === 'user' ? 'user' : 'assistant', content: entry.text })),
          { role: 'user', content: message },
        ],
      }),
    });
    if (!response.ok) return null;
    const data = (await response.json()) as { choices?: Array<{ message?: { content?: string } }> };
    const content = data.choices?.[0]?.message?.content;
    if (!content) return null;
    const parsed = JSON.parse(content) as { reply?: string };
    return typeof parsed.reply === 'string' ? parsed.reply.slice(0, 500) : null;
  } catch {
    return null;
  }
}

router.post(
  '/convince-ai/start',
  asyncHandler(async (req, res) => {
    const body = z.object({ scenarioId: z.string().optional() }).parse(req.body ?? {});
    const scenario =
      CONVINCE_SCENARIOS.find((entry) => entry.id === body.scenarioId) ??
      CONVINCE_SCENARIOS[Math.floor(Math.random() * CONVINCE_SCENARIOS.length)];
    const session: ConvinceSession = {
      id: randomUUID(),
      userId: req.auth!.id,
      scenario,
      messages: [{ role: 'ai', text: scenario.opening }],
      score: 0,
      finished: false,
    };
    convinceSessions.set(session.id, session);
    return ok(res, {
      sessionId: session.id,
      scenario: {
        id: scenario.id,
        title: scenario.title,
        persona: scenario.persona,
        situation: scenario.situation,
      },
      opening: scenario.opening,
      maxTurns: 3,
    });
  }),
);

router.post(
  '/convince-ai/turn',
  asyncHandler(async (req, res) => {
    const body = z
      .object({ sessionId: z.string(), message: z.string().trim().min(1).max(400) })
      .parse(req.body);
    const session = convinceSessions.get(body.sessionId);
    if (!session || session.userId !== req.auth!.id) return notFound('Диалог не найден');
    if (session.finished) throw badRequest('Диалог уже завершён');
    const userTurns = session.messages.filter((entry) => entry.role === 'user').length;
    if (userTurns >= 3) throw badRequest('Лимит сообщений исчерпан');
    session.messages.push({ role: 'user', text: body.message });
    session.score = Math.max(0, Math.min(100, session.score + persuasionDelta(body.message)));
    const llmReply = await llmConvinceReply(session, body.message);
    const fallbackReply = session.scenario.replies[Math.min(userTurns, session.scenario.replies.length - 1)];
    const reply = llmReply ?? fallbackReply;
    session.messages.push({ role: 'ai', text: reply });
    const turn = userTurns + 1;
    const finished = turn >= 3 || session.score >= 92;

    if (finished) {
      session.finished = true;
      const success = session.score >= 55;
      const game = await prisma.game.findUnique({ where: { slug: 'convince-ai' } });
      if (game) {
        const xp = success ? 45 : 18;
        const coins = success ? 18 : 6;
        await prisma.gameResult.create({
          data: {
            userId: session.userId,
            gameId: game.id,
            outcome: success ? 'WIN' : 'LOSS',
            score: session.score * 10,
            xpEarned: xp,
            coinsEarned: coins,
            details: {
              game: 'convince-ai',
              scenarioId: session.scenario.id,
              turns: turn,
              score: session.score,
            },
          },
        });
        await awardRewards({
          userId: session.userId,
          xp,
          coins,
          type: 'GAME',
          description: 'Уговори ИИ',
          reference: `solo:convince:${session.id}`,
          metadata: { scenarioId: session.scenario.id, score: session.score },
        });
        await trackMetric(session.userId, 'GAMES_PLAYED', 1);
        if (success) await trackMetric(session.userId, 'GAMES_WON', 1);
        setTimeout(() => convinceSessions.delete(session.id), 5 * 60_000).unref();
        return ok(res, {
          reply,
          persuasionScore: session.score,
          turn,
          maxTurns: 3,
          finished: true,
          success,
          xp,
          coins,
        });
      }
    }

    return ok(res, {
      reply,
      persuasionScore: session.score,
      turn,
      maxTurns: 3,
      finished: false,
      success: false,
    });
  }),
);

export default router;
