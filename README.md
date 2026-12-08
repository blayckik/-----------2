# FUNBOX — Telegram Entertainment Ecosystem

[![CI](https://github.com/blayckik/-----------2/actions/workflows/ci.yml/badge.svg)](https://github.com/blayckik/-----------2/actions/workflows/ci.yml)

**FUNBOX** — полноценная развлекательная экосистема в Telegram: Mini App, Telegram-бот, real-time игры, соцсеть, чат, экономика, гардероб персонажа и админ-панель.

> FUN Coins — виртуальная игровая валюта. Она не имеет денежной стоимости, не продаётся за реальные деньги и не подлежит выводу.

| Home | Games |
|---|---|
| ![FUNBOX Home](docs/screenshots/home.png) | ![FUNBOX Games](docs/screenshots/games.png) |

| Quiz Battle | Word Bomb |
|---|---|
| ![Quiz Battle](docs/screenshots/quiz-setup.png) | ![Word Bomb](docs/screenshots/word-bomb.png) |

| Wallet / Shop | Profile |
|---|---|
| ![Wallet](docs/screenshots/wallet.png) | ![Profile](docs/screenshots/profile.png) |

---

## Актуальный релиз

```text
v1.13.0-complete
```

Основные изменения:

- 16 игр: **9 онлайн + 7 одиночных**;
- **Spy** и **Mafia**;
- живой персонаж `CharacterAvatar` и гардероб;
- 8 питомцев с эволюцией;
- FUNBOX WORLD: личные комнаты, 12 предметов мебели;
- кланы с ролями и заявками;
- турниры;
- бесплатный сезонный Battle Pass;
- онбординг, рефералы и карточки результатов;
- покупка и экипировка косметики;
- косметика синхронизируется в составах онлайн-лобби;
- расширенные пулы вопросов и сценариев;
- админское управление наградами и сброс профиля;
- кейсы и эксклюзивные предметы магазина.

## Игры

### Онлайн

| Игра | Игроки | Режим |
|---|---:|---|
| Quiz Battle | 2–8 | викторина на скорость |
| Word Duel | 2 | слова из букв |
| Word Bomb | 2–8 | слова на таймере |
| Bluff Trivia | 3–8 | блеф и голосование |
| Converge | 2 | ассоциации |
| Auction | 2–10 | числовые ставки |
| Minefield | 2–6 | скрытые мины |
| Spy | 4–10 | поиск шпиона и локация |
| Mafia | 5–12 | роли, ночь и голосование |

### Одиночные

| Игра | Механика |
|---|---|
| Would You Rather | дилеммы и статистика |
| Guess the Image | угадывание изображений |
| Math Sprint | 12 примеров за 60 секунд |
| Eye Test | круг, разрез и слепой секундомер на Canvas |
| Memory | поиск пар |
| Convince AI | 3 реплики против персонажа |
| Strangers Phone | детектив в интерфейсе мессенджера |

---

## Стек

**Frontend**

- React 18
- TypeScript
- Vite
- Tailwind CSS
- Framer Motion
- Socket.IO Client

**Backend**

- Node.js
- Express
- Socket.IO
- Prisma ORM
- PostgreSQL 17
- JWT + Telegram initData HMAC

**Bot**

- Telegraf
- Telegram WebApp API

**Infrastructure**

- pnpm monorepo
- Docker
- Amvera Cloud
- GitHub Actions CI

---

## Структура

```text
apps/
  api/
    prisma/
      schema.prisma
      migrations/
      seed.ts
    src/
      routes/       REST API
      sockets/      quiz, duel, minigames, chat
      services/     rewards, notifications, cosmetics, content
      content/      игровой контент и косметика
      middleware/   auth, upload, rate limit
    tests/          Vitest
  bot/              Telegraf-бот
  web/
    src/
      pages/        все экраны Mini App
      components/   UI-кит и CharacterAvatar
      context/      auth, socket, toast
      lib/          API, Telegram, утилиты
    public/
      images/       игровые изображения
docs/
  screenshots/
```

---

## Что реализовано

### Telegram Mini App

- тёмная и светлая темы;
- нижняя навигация, safe-area, haptic feedback;
- Telegram `initData` → JWT;
- профиль, уровень, XP, FUN Coins, достижения;
- соцсеть: посты, фото, лайки, комментарии, репосты, подписки;
- друзья, заявки, личные сообщения;
- чат в реальном времени;
- рейтинги, квесты, события, уведомления;
- админ-панель.

### Игровая система

- лобби по коду и открытые комнаты;
- приглашения только выбранным друзьям;
- уведомления о приглашении;
- серверные таймеры и подсчёт очков;
- авторитарная проверка ответов;
- AFK/таймауты и восстановление состояния;
- награды XP/Coins и история результатов;
- публичные Quiz-комнаты;
- серверный словарь Word Duel/Word Bomb.

### Живой персонаж и гардероб

`CharacterAvatar` собирается из четырёх слоёв:

1. подиум/транспорт;
2. костюм/тело;
3. голова — Telegram `photo_url` с fallback на инициалы;
4. эффекты реакции.

Размеры: `sm`, `md`, `lg`.

Состояния анимации:

```text
idle | panic | win | lose
```

Каталог: **15 предметов**:

- 7 костюмов;
- 5 подиумов;
- 3 набора реакций.

Косметика покупается за FUN Coins, экипируется и передаётся в `roomState` онлайн-игр.

### Экономика

- ежедневный бонус;
- награды за игры и квесты;
- магазин обычных предметов;
- эксклюзивные предметы;
- кейсы FUN;
- транзакции и история;
- атомарная покупка косметики.

### Администрирование

- статистика платформы;
- пользователи, роли, блокировки;
- редактирование профиля: имя, username, уровень, XP, монеты, био, акцент, баннер;
- выдача/снятие достижений;
- выдача/снятие покупок;
- полный сброс профиля;
- модерация постов и жалоб;
- управление квестами, достижениями, событиями, магазином.

---

## API

Основные группы:

```text
/api/auth
/api/me
/api/dashboard
/api/social
/api/friends
/api/chat
/api/games
/api/solo
/api/cosmetics
/api/wallet
/api/notifications
/api/admin
/api/bot
```

Косметика:

```text
GET  /api/cosmetics
POST /api/cosmetics/buy
POST /api/cosmetics/equip
POST /api/cosmetics/reset

POST /api/shop/buy
POST /api/shop/equip
```

Сокеты:

```text
quiz:*
duel:*
bomb:*
bluff:*
converge:*
auction:*
mine:*
game:reaction
```

---

## Локальный запуск

Требования: Node.js 22+, pnpm 11+, PostgreSQL 15+.

```bash
pnpm install
cp .env.example .env
```

Заполните `.env`:

```text
DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:5432/funbox
JWT_SECRET=change-me
BOT_TOKEN=...
BOT_USERNAME=...
ADMIN_TELEGRAM_IDS=...
```

Миграции и контент:

```bash
pnpm --filter @funbox/api prisma generate
pnpm --filter @funbox/api prisma migrate deploy
pnpm --filter @funbox/api db:seed
```

Запуск:

```bash
pnpm --filter @funbox/api dev
pnpm --filter @funbox/web dev
pnpm --filter @funbox/bot dev
```

Для локального теста без Telegram:

```text
DEMO_AUTH_ENABLED=true
```

---

## Production / Amvera

Публичный адрес:

```text
https://funbox-cyxarikgoose.msk1.amvera.tech
```

Бот:

```text
@funboxktk_bot
```

Docker-контейнер запускает API, раздачу web и бота.

Обязательные переменные:

```text
NODE_ENV=production
PORT=4000
DATABASE_URL=...
JWT_SECRET=...
APP_URL=https://funbox-cyxarikgoose.msk1.amvera.tech
PUBLIC_API_URL=https://funbox-cyxarikgoose.msk1.amvera.tech
CORS_ORIGINS=https://funbox-cyxarikgoose.msk1.amvera.tech
TELEGRAM_WEBAPP_URL=https://funbox-cyxarikgoose.msk1.amvera.tech
BOT_TOKEN=...
BOT_USERNAME=funboxktk_bot
ADMIN_TELEGRAM_IDS=...
RUN_MIGRATIONS=true
RUN_BOT=true
SEED_ON_START=true
```

Защита данных:

- `SEED_RESET=true` игнорируется без `ALLOW_DESTRUCTIVE_SEED=true`;
- обычный рестарт не очищает PostgreSQL;
- ручной destructive seed выполняется только через `db:reset:prod`.

---

## Проверки

```bash
pnpm --filter @funbox/api test
pnpm --filter @funbox/api typecheck
pnpm --filter @funbox/web typecheck
pnpm --filter @funbox/api build
pnpm --filter @funbox/web build
```

Текущее состояние:

```text
API tests: 17 passed
CI: success
Amvera health endpoint: /api/health
```

---

## Бэкапы версий

```text
v1.0.0-before-minigames
v1.1.0-minigames
v1.1.1-lobby-fixes
v1.1.2-lobby-invites
v1.1.3-unified-ui
v1.2.0-more-features
v1.3.0-balanced
v1.4.0-replaced
v1.5.0-variety
v1.5.2-before-character-cosmetics
v1.7.0-before-funbox-2.0
v1.8.0-spy-pilot
v1.8.1-before-mafia
v1.9.0-mafia
v1.10.0-world
v1.11.0-clans
v1.12.0-season
v1.13.0-complete
v1.6.0-character-cosmetics
```

ZIP-архивы:

```text
C:\Users\1\Desktop\funbox-backups\
```

Откат:

```bash
git checkout v1.5.2-before-character-cosmetics
```

---

## Ограничения

- активные игровые комнаты хранятся в памяти процесса; при рестарте контейнера незавершённые матчи теряются, профили и результаты сохраняются;
- для нескольких реплик API нужен Redis-адаптер Socket.IO;
- реакции персонажа в бою сейчас отображаются в гардеробе; события `game:reaction` подготовлены для следующего этапа полной синхронизации;
- изображения Guess the Image требуют наличия файлов в `apps/web/public/images/guess`.

---

## Лицензия

Учебный проект. Все игровые ассеты и контент используются в демонстрационных целях.
