import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, RotateCcw, Search, ShieldAlert } from 'lucide-react';
import { api, getErrorMessage } from '../lib/api';
import { useToast } from '../context/ToastContext';
import { haptic } from '../lib/telegram';
import { cn } from '../lib/utils';
import { Badge, Button, Card } from '../components/ui';

interface CaseData {
  id: string;
  title: string;
  victim: string;
  summary: string;
  messages: Array<{ from: string; text: string }>;
  clues: string[];
  suspects: Array<{ id: string; name: string; role: string }>;
  culprit: string;
}

const CASES: CaseData[] = [
  {
    id: 'phone-1',
    title: 'Пропавший телефон',
    victim: 'Алиса',
    summary: 'Телефон Алисы исчез со стола в коворкинге. В мессенджере осталась переписка.',
    messages: [
      { from: 'Алиса', text: 'Я оставила телефон на столе и ушла за кофе.' },
      { from: 'Марк', text: 'Я видел, как кто-то крутился у твоего стола. Но не запомнил лицо.' },
      { from: 'Лена', text: 'Я сидела рядом, но была в наушниках.' },
      { from: 'Охранник', text: 'В 14:12 камера у входа зафиксировала человека с твоим чехлом.' },
    ],
    clues: ['На экране было уведомление от Марка в 14:10.', 'Лена сидела ближе всех.', 'Камера видела чехол у входа в 14:12.'],
    suspects: [
      { id: 'mark', name: 'Марк', role: 'коллега' },
      { id: 'lena', name: 'Лена', role: 'соседка по столу' },
      { id: 'guard', name: 'Охранник', role: 'смена 14:00' },
    ],
    culprit: 'mark',
  },
  {
    id: 'phone-2',
    title: 'Ночное сообщение',
    victim: 'Игорь',
    summary: 'В 2:13 Игорю пришло сообщение с его же аккаунта. Кто-то получил доступ.',
    messages: [
      { from: 'Игорь', text: 'Я спал. Сообщение не отправлял.' },
      { from: 'Соня', text: 'В 2:10 я видела уведомление на его телефоне.' },
      { from: 'Кирилл', text: 'Мы вместе чинили его ноутбук вчера.' },
      { from: 'Поддержка', text: 'Вход был с нового устройства, пароль не меняли.' },
    ],
    clues: ['Пароль не менялся.', 'Кирилл имел доступ к ноутбуку.', 'Вход был с нового устройства.'],
    suspects: [
      { id: 'sonya', name: 'Соня', role: 'подруга' },
      { id: 'kirill', name: 'Кирилл', role: 'мастер' },
      { id: 'support', name: 'Поддержка', role: 'бот' },
    ],
    culprit: 'kirill',
  },
  {
    id: 'phone-3',
    title: 'Фейковый чат',
    victim: 'Даша',
    summary: 'Кто-то создал копию аккаунта Даши и просит у друзей деньги.',
    messages: [
      { from: 'Даша', text: 'Я не просила деньги. Это не мой аккаунт.' },
      { from: 'Оля', text: 'Копия написала мне с просьбой перевести 5000.' },
      { from: 'Артём', text: 'У копии был старый аватар Даши.' },
      { from: 'Даша', text: 'Старый аватар был только у моего бывшего.' },
    ],
    clues: ['Копия использовала старый аватар.', 'Старый аватар был у бывшего.', 'Просьба о деньгах пришла Оле.'],
    suspects: [
      { id: 'olya', name: 'Оля', role: 'подруга' },
      { id: 'artem', name: 'Артём', role: 'друг' },
      { id: 'ex', name: 'Бывший', role: 'подозреваемый' },
    ],
    culprit: 'ex',
  },
  {
    id: 'phone-4',
    title: 'Удалённый черновик',
    victim: 'Максим',
    summary: 'Из общего чата пропал важный черновик проекта. Участники отрицают всё.',
    messages: [
      { from: 'Максим', text: 'Черновик был в закреплённых. Утром его уже не было.' },
      { from: 'Ника', text: 'Я видела, как кто-то открывал закреплённые ночью.' },
      { from: 'Стас', text: 'Я вообще не захожу в этот чат после работы.' },
      { from: 'Логи', text: 'Файл удалён в 03:14 с устройства Ники.' },
    ],
    clues: ['Удаление было ночью.', 'Устройство Ники в сети.', 'Стас утверждает, что не заходил.'],
    suspects: [
      { id: 'nika', name: 'Ника', role: 'дизайнер' },
      { id: 'stas', name: 'Стас', role: 'разработчик' },
      { id: 'bot', name: 'Бот', role: 'автоматизация' },
    ],
    culprit: 'nika',
  },
  {
    id: 'phone-5',
    title: 'Кто слил фото',
    victim: 'Полина',
    summary: 'Личное фото появилось в общем чате. Нужно понять, через кого оно утекло.',
    messages: [
      { from: 'Полина', text: 'Я отправляла фото только в личку Кате.' },
      { from: 'Катя', text: 'Я никому не пересылала. Может, телефон синхронизировался?' },
      { from: 'Денис', text: 'Фото появилось в чате с моего аккаунта, но я не отправлял.' },
      { from: 'Система', text: 'Вход в аккаунт Дениса был с нового браузера.' },
    ],
    clues: ['Фото было только у Кати.', 'У Дениса был новый вход.', 'Сообщение ушло из его аккаунта.'],
    suspects: [
      { id: 'katya', name: 'Катя', role: 'подруга' },
      { id: 'denis', name: 'Денис', role: 'друг' },
      { id: 'browser', name: 'Новый браузер', role: 'устройство' },
    ],
    culprit: 'denis',
  },
  {
    id: 'phone-6',
    title: 'Пропавший заказ',
    victim: 'Курьер',
    summary: 'Заказ доставили не туда. В чате остались подсказки, кто изменил адрес.',
    messages: [
      { from: 'Курьер', text: 'Адрес в приложении был другой. Я ехал по нему.' },
      { from: 'Клиент', text: 'Я не менял адрес. Только старый был в профиле.' },
      { from: 'Поддержка', text: 'Изменение сделано из аккаунта клиента.' },
      { from: 'Сосед', text: 'Кто-то приходил к двери с телефоном клиента.' },
    ],
    clues: ['Изменение из аккаунта клиента.', 'Сосед видел человека с телефоном.', 'Старый адрес остался в профиле.'],
    suspects: [
      { id: 'client', name: 'Клиент', role: 'заказчик' },
      { id: 'courier', name: 'Курьер', role: 'доставка' },
      { id: 'neighbor', name: 'Сосед', role: 'свидетель' },
    ],
    culprit: 'client',
  },
  {
    id: 'phone-7',
    title: 'Игра в поддавки',
    victim: 'Аня',
    summary: 'Кто-то слил ответы на турнир. Подозреваются все участники команды.',
    messages: [
      { from: 'Аня', text: 'Ответы были только у капитана.' },
      { from: 'Капитан', text: 'Я хранил файл в облаке с общим доступом.' },
      { from: 'Тимур', text: 'Я видел ссылку в чате, но не открывал.' },
      { from: 'Логи', text: 'Файл скачали за час до турнира.' },
    ],
    clues: ['Файл был в общем облаке.', 'Скачивание за час до турнира.', 'Тимур видел ссылку.'],
    suspects: [
      { id: 'captain', name: 'Капитан', role: 'капитан' },
      { id: 'timur', name: 'Тимур', role: 'участник' },
      { id: 'coach', name: 'Тренер', role: 'тренер' },
    ],
    culprit: 'timur',
  },
];

export function StrangersPhonePage() {
  const navigate = useNavigate();
  const toast = useToast();
  const [caseIndex, setCaseIndex] = useState(0);
  const [selected, setSelected] = useState<string | null>(null);
  const [phase, setPhase] = useState<'read' | 'accuse' | 'done'>('read');
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [result, setResult] = useState<{ correct: boolean; xp: number; coins: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const item = CASES[caseIndex];

  useEffect(() => {
    void (async () => {
      try {
        const data = (await api.post('/solo/quick/start', { game: 'strangers-phone' })).data.data as { sessionId: string };
        setSessionId(data.sessionId);
      } catch (error) {
        toast.error(getErrorMessage(error));
      }
    })();
  }, [toast]);

  async function accuse() {
    if (!selected || busy) return;
    setBusy(true);
    const correct = selected === item.culprit;
    try {
      if (sessionId) {
        const data = (await api.post('/solo/quick/finish', {
          sessionId,
          score: correct ? 1200 : 200,
          details: { caseId: item.id, correct },
        })).data.data as { xp: number; coins: number };
        setResult({ correct, xp: data.xp, coins: data.coins });
      }
      setPhase('done');
      haptic(correct ? 'success' : 'error');
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  function nextCase() {
    const next = (caseIndex + 1) % CASES.length;
    setCaseIndex(next);
    setSelected(null);
    setPhase('read');
    setResult(null);
    void (async () => {
      try {
        const data = (await api.post('/solo/quick/start', { game: 'strangers-phone' })).data.data as { sessionId: string };
        setSessionId(data.sessionId);
      } catch (error) {
        toast.error(getErrorMessage(error));
      }
    })();
  }

  return (
    <div className="px-4 pb-6 pt-3">
      <div className="mb-3 flex items-center justify-between">
        <button type="button" onClick={() => navigate('/games')} className="flex h-9 w-9 items-center justify-center rounded-xl border border-line"><ArrowLeft size={18} /></button>
        <Badge tone="sky">Дело {caseIndex + 1}/{CASES.length}</Badge>
      </div>
      <Card className="p-4">
        <div className="flex items-center gap-2">
          <span className="text-xl">📱</span>
          <div><p className="text-sm font-bold">{item.title}</p><p className="text-[9px] text-muted">{item.victim} · чужой телефон</p></div>
        </div>
        <p className="mt-2 text-[11px] leading-relaxed text-muted">{item.summary}</p>
      </Card>

      {phase === 'read' && (
        <>
          <div className="mt-3 space-y-2">
            {item.messages.map((message, index) => (
              <div key={index} className={cn('rounded-2xl border p-3', message.from === item.victim ? 'ml-6 border-cyan-400/20 bg-cyan-500/10' : 'mr-6 border-line bg-white/[0.03]')}>
                <p className="text-[9px] font-bold text-violet-300">{message.from}</p>
                <p className="mt-0.5 text-[11px] text-primary">{message.text}</p>
              </div>
            ))}
          </div>
          <Card className="mt-3 p-3">
            <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-amber-300"><Search size={12} /> Улики</p>
            <ul className="mt-2 space-y-1">
              {item.clues.map((clue) => <li key={clue} className="text-[10px] text-muted">• {clue}</li>)}
            </ul>
          </Card>
          <Button className="mt-3" fullWidth onClick={() => setPhase('accuse')} icon={<ShieldAlert size={15} />}>Выбрать подозреваемого</Button>
        </>
      )}

      {phase === 'accuse' && (
        <>
          <p className="mt-3 text-center text-xs font-semibold">Кто это сделал?</p>
          <div className="mt-2 space-y-2">
            {item.suspects.map((suspect) => (
              <button key={suspect.id} type="button" onClick={() => setSelected(suspect.id)} className={cn('flex w-full items-center gap-3 rounded-2xl border p-3 text-left', selected === suspect.id ? 'border-violet-400/50 bg-violet-500/15' : 'border-line bg-white/[0.03]')}>
                <span className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10">{suspect.name[0]}</span>
                <span><span className="block text-xs font-semibold">{suspect.name}</span><span className="text-[9px] text-muted">{suspect.role}</span></span>
              </button>
            ))}
          </div>
          <Button className="mt-3" fullWidth loading={busy} disabled={!selected} onClick={() => void accuse()}>Обвинить</Button>
        </>
      )}

      {phase === 'done' && result && (
        <Card className="mt-3 p-4 text-center">
          <p className="text-3xl">{result.correct ? '🕵️' : '❌'}</p>
          <p className="mt-1 text-sm font-bold">{result.correct ? 'Верно! Дело раскрыто' : 'Не тот подозреваемый'}</p>
          <p className="mt-1 text-[10px] text-muted">Виноват: {item.suspects.find((s) => s.id === item.culprit)?.name}</p>
          <p className="mt-1 text-[10px] text-muted">+{result.xp} XP · +{result.coins} FUN</p>
          <Button className="mt-3" fullWidth onClick={nextCase} icon={<RotateCcw size={15} />}>Следующее дело</Button>
        </Card>
      )}
    </div>
  );
}
