import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Eye, Play, Send, Shield, Users } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useSocket } from '../context/SocketContext';
import { useToast } from '../context/ToastContext';
import { haptic } from '../lib/telegram';
import { getErrorMessage } from '../lib/api';
import { cn } from '../lib/utils';
import { CharacterAvatar } from '../components/character/CharacterAvatar';
import { Badge, Button, Card, Input } from '../components/ui';

interface SpyMember {
  participantId: string;
  userId: string;
  name: string;
  avatarUrl: string | null;
  cosmetics?: { bodyId: string; podiumId: string; reactionId: string };
  score: number;
}
interface SpyRoom {
  roomId?: string;
  code: string;
  hostId: string;
  phase: string;
  members: SpyMember[];
  clues?: Array<{ userId: string; name: string; text: string }>;
  votesCount?: number;
  endsAt?: number;
}
interface Role {
  isSpy: boolean;
  location: string | null;
}

export function SpyPage() {
  const navigate = useNavigate();
  const { me } = useAuth();
  const { socket, connected, emitAck } = useSocket();
  const toast = useToast();
  const [room, setRoom] = useState<SpyRoom | null>(null);
  const [role, setRole] = useState<Role | null>(null);
  const [joinCode, setJoinCode] = useState('');
  const [clue, setClue] = useState('');
  const [guess, setGuess] = useState('');
  const [finished, setFinished] = useState<{ winner: 'spy' | 'civilians'; location: string; spyId: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!socket) return;
    const onState = (state: SpyRoom) => setRoom(state);
    const onRole = (next: Role) => setRole(next);
    const onFinished = (payload: { winner: 'spy' | 'civilians'; location: string; spyId: string }) => {
      setFinished(payload);
      haptic(payload.winner === 'spy' ? 'error' : 'success');
    };
    socket.on('spy:state', onState);
    socket.on('spy:role', onRole);
    socket.on('spy:finished', onFinished);
    return () => {
      socket.off('spy:state', onState);
      socket.off('spy:role', onRole);
      socket.off('spy:finished', onFinished);
    };
  }, [socket]);

  async function create() {
    setBusy(true);
    try {
      const result = await emitAck<{ room?: SpyRoom; error?: string }>('spy:create', {});
      if (result?.error) toast.error(result.error);
      else if (result?.room) setRoom(result.room);
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setBusy(false);
    }
  }
  async function join() {
    if (joinCode.trim().length < 4) return;
    setBusy(true);
    try {
      const result = await emitAck<{ error?: string }>('spy:join', { code: joinCode.trim().toUpperCase() });
      if (result?.error) toast.error(result.error);
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setBusy(false);
    }
  }
  async function start() {
    if (!room) return;
    setBusy(true);
    try {
      const result = await emitAck<{ error?: string }>('spy:start', { code: room.code });
      if (result?.error) toast.error(result.error);
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setBusy(false);
    }
  }
  async function submitClue() {
    if (!room || !clue.trim()) return;
    setBusy(true);
    try {
      const result = await emitAck<{ error?: string }>('spy:clue', { code: room.code, text: clue });
      if (result?.error) toast.error(result.error);
      else { setClue(''); haptic('success'); }
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setBusy(false);
    }
  }
  async function vote(targetUserId: string) {
    if (!room) return;
    try {
      const result = await emitAck<{ error?: string }>('spy:vote', { code: room.code, targetUserId });
      if (result?.error) toast.error(result.error);
      else haptic('selection');
    } catch (error) {
      toast.error(getErrorMessage(error));
    }
  }
  async function submitGuess() {
    if (!room || !guess.trim()) return;
    try {
      const result = await emitAck<{ correct?: boolean; error?: string }>('spy:guess', { code: room.code, location: guess });
      if (result?.error) toast.error(result.error);
      else haptic(result.correct ? 'success' : 'error');
    } catch (error) {
      toast.error(getErrorMessage(error));
    }
  }

  if (!connected) return <div className="p-6 text-center text-sm text-muted">Подключаемся…</div>;

  if (!room) {
    return (
      <div className="px-4 pb-8 pt-4">
        <button type="button" onClick={() => navigate('/games')} className="mb-4 flex h-9 w-9 items-center justify-center rounded-xl border border-line"><ArrowLeft size={18} /></button>
        <div className="rounded-[28px] border border-white/10 p-6" style={{ background: 'linear-gradient(135deg,#0f172a,#0f766e 55%,#0891b2)' }}>
          <span className="text-4xl">🕵️</span>
          <h1 className="mt-3 font-display text-2xl font-semibold text-white">Spy</h1>
          <p className="mt-1 text-sm text-white/65">4–10 игроков. Один не знает локацию.</p>
          <p className="mt-3 text-[12px] text-white/70">Пишите подсказки, ищите шпиона и голосуйте. Если поймаете — у него будет шанс угадать локацию.</p>
        </div>
        <Button className="mt-4" fullWidth size="lg" loading={busy} onClick={() => void create()}>Создать комнату</Button>
        <Card className="mt-3 p-4">
          <p className="text-[11px] font-bold text-muted">Войти по коду</p>
          <div className="mt-2 flex gap-2">
            <Input value={joinCode} onChange={(event) => setJoinCode(event.target.value.toUpperCase())} placeholder="ABC123" className="h-10 text-center font-mono uppercase" maxLength={6} />
            <Button className="shrink-0" loading={busy} onClick={() => void join()}>Войти</Button>
          </div>
        </Card>
      </div>
    );
  }

  if (finished) {
    const spy = room.members.find((member) => member.userId === finished.spyId);
    return (
      <div className="px-4 pb-8 pt-4">
        <button type="button" onClick={() => navigate('/games')} className="mb-4 flex h-9 w-9 items-center justify-center rounded-xl border border-line"><ArrowLeft size={18} /></button>
        <Card className="p-6 text-center" glow>
          <span className="text-5xl">{finished.winner === 'spy' ? '🕵️' : '🏆'}</span>
          <h1 className="mt-3 font-display text-2xl font-semibold">{finished.winner === 'spy' ? 'Шпион победил' : 'Город победил'}</h1>
          <p className="mt-2 text-sm text-muted">Локация: <span className="font-bold text-primary">{finished.location}</span></p>
          <p className="mt-1 text-sm text-muted">Шпион: <span className="font-bold text-primary">{spy?.name ?? '—'}</span></p>
          <Button className="mt-5" fullWidth onClick={() => navigate('/games')}>К играм</Button>
        </Card>
      </div>
    );
  }

  if (room.phase === 'lobby') {
    const isHost = room.hostId === me?.id;
    return (
      <div className="px-4 pb-8 pt-4">
        <div className="mb-4 flex items-center justify-between">
          <button type="button" onClick={() => navigate('/games')} className="flex h-9 w-9 items-center justify-center rounded-xl border border-line"><ArrowLeft size={18} /></button>
          <Badge tone="sky">Spy · {room.members.length}/10</Badge>
        </div>
        <div className="text-center">
          <span className="text-4xl">🕵️</span>
          <h1 className="mt-2 font-display text-2xl font-semibold">Лобби готово</h1>
          <p className="mt-1 text-xs text-muted">Нужно минимум 4 игрока</p>
        </div>
        <Card className="mt-4 p-4">
          <div className="flex items-center justify-between">
            <p className="text-[11px] font-bold uppercase tracking-wider text-muted">Код комнаты</p>
            <span className="font-mono text-xl font-black tracking-[0.25em] text-primary">{room.code}</span>
          </div>
          <div className="mt-3 space-y-2">
            {room.members.map((member) => (
              <div key={member.participantId} className="flex items-center gap-2 rounded-xl border border-line bg-white/[0.03] p-2">
                <CharacterAvatar user={{ firstName: member.name, avatarUrl: member.avatarUrl }} cosmetics={member.cosmetics} size="sm" />
                <p className="flex-1 truncate text-xs font-semibold">{member.name}{member.userId === me?.id ? ' · вы' : ''}</p>
              </div>
            ))}
          </div>
        </Card>
        <Button className="mt-4" fullWidth disabled={!isHost || room.members.length < 4} loading={busy} onClick={() => void start()} icon={<Play size={15} />}>
          {isHost ? 'Начать игру' : 'Ждём хоста'}
        </Button>
      </div>
    );
  }

  const seconds = room.endsAt ? Math.max(0, Math.ceil((room.endsAt - now) / 1000)) : 0;
  return (
    <div className="px-4 pb-8 pt-4">
      <div className="mb-3 flex items-center justify-between">
        <Badge tone="sky">Spy · {room.code}</Badge>
        <Badge tone={seconds <= 10 ? 'rose' : 'neutral'}>{seconds} сек</Badge>
      </div>

      {role && (
        <Card className="p-4 text-center">
          {role.isSpy ? (
            <>
              <Shield size={30} className="mx-auto text-rose-400" />
              <p className="mt-1 text-sm font-bold text-rose-300">Ты шпион</p>
              <p className="mt-1 text-[10px] text-muted">Не знаешь локацию. Придумай правдоподобную подсказку.</p>
            </>
          ) : (
            <>
              <Eye size={30} className="mx-auto text-emerald-400" />
              <p className="mt-1 text-[10px] uppercase tracking-wider text-muted">Локация</p>
              <p className="text-lg font-bold text-primary">{role.location}</p>
            </>
          )}
        </Card>
      )}

      {room.phase === 'clue' && (
        <Card className="mt-3 p-4">
          <p className="text-xs font-semibold">Твоя подсказка</p>
          <p className="mt-1 text-[10px] text-muted">Одно слово или короткая фраза, связанная с локацией.</p>
          <div className="mt-2 flex gap-2">
            <Input value={clue} onChange={(event) => setClue(event.target.value)} onKeyDown={(event) => event.key === 'Enter' && void submitClue()} placeholder="Подсказка…" maxLength={120} className="h-10" />
            <Button className="shrink-0" loading={busy} onClick={() => void submitClue()} icon={<Send size={14} />}>Send</Button>
          </div>
          <p className="mt-2 text-center text-[10px] text-muted">Подсказок: {room.clues?.length ?? 0}/{room.members.length}</p>
        </Card>
      )}

      {(room.phase === 'vote' || room.phase === 'guess') && (
        <>
          <Card className="mt-3 p-4">
            <p className="text-xs font-bold">Подсказки игроков</p>
            <div className="mt-2 space-y-1.5">
              {(room.clues ?? []).map((entry) => (
                <div key={entry.userId} className="rounded-lg border border-line p-2">
                  <p className="text-[9px] font-bold text-violet-300">{entry.name}</p>
                  <p className="text-[11px]">{entry.text}</p>
                </div>
              ))}
            </div>
          </Card>
          {room.phase === 'vote' ? (
            <div className="mt-3 space-y-2">
              <p className="text-center text-xs font-semibold">Кто шпион?</p>
              {room.members.map((member) => member.userId !== me?.id && (
                <button key={member.participantId} type="button" onClick={() => void vote(member.userId)} className="flex w-full items-center gap-2 rounded-xl border border-line bg-white/[0.03] p-2.5 text-left">
                  <CharacterAvatar user={{ firstName: member.name, avatarUrl: member.avatarUrl }} cosmetics={member.cosmetics} size="sm" />
                  <span className="text-xs font-semibold">{member.name}</span>
                </button>
              ))}
            </div>
          ) : role?.isSpy ? (
            <Card className="mt-3 p-4">
              <p className="text-xs font-bold">Тебя поймали. Угадай локацию!</p>
              <div className="mt-2 flex gap-2">
                <Input value={guess} onChange={(event) => setGuess(event.target.value)} placeholder="Локация…" className="h-10" />
                <Button className="shrink-0" onClick={() => void submitGuess()}>Ответ</Button>
              </div>
            </Card>
          ) : (
            <p className="mt-3 text-center text-xs text-muted">Шпион пытается угадать локацию…</p>
          )}
        </>
      )}
    </div>
  );
}
