import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Moon, Play, Send, Sun, Vote } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useSocket } from '../context/SocketContext';
import { useToast } from '../context/ToastContext';
import { getErrorMessage } from '../lib/api';
import { haptic } from '../lib/telegram';
import { CharacterAvatar } from '../components/character/CharacterAvatar';
import { Badge, Button, Card, Input } from '../components/ui';

type Role = 'mafia' | 'detective' | 'doctor' | 'civilian';
interface MafiaMember {
  participantId: string;
  userId: string;
  name: string;
  avatarUrl: string | null;
  alive: boolean;
  role?: Role;
  cosmetics?: { bodyId: string; podiumId: string; reactionId: string };
}
interface MafiaRoom {
  code: string;
  hostId: string;
  phase: string;
  day: number;
  endsAt: number;
  members: MafiaMember[];
  votesCount: number;
  messages: Array<{ userId: string; name: string; text: string; at: number }>;
  log: Array<{ text: string; kind: string }>;
}
interface MafiaRole {
  role: Role;
  mafiaNames: string[];
}

const ROLE_LABEL: Record<Role, string> = {
  mafia: 'Мафия',
  detective: 'Детектив',
  doctor: 'Доктор',
  civilian: 'Мирный житель',
};
const ROLE_ICON: Record<Role, string> = { mafia: '🔪', detective: '🔎', doctor: '💉', civilian: '👤' };

export function MafiaPage() {
  const navigate = useNavigate();
  const { me } = useAuth();
  const { socket, connected, emitAck } = useSocket();
  const toast = useToast();
  const [room, setRoom] = useState<MafiaRoom | null>(null);
  const [role, setRole] = useState<MafiaRole | null>(null);
  const [joinCode, setJoinCode] = useState('');
  const [message, setMessage] = useState('');
  const [guess, setGuess] = useState('');
  const [finished, setFinished] = useState<{ winner: 'mafia' | 'civilians'; members: MafiaMember[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!socket) return;
    const onState = (next: MafiaRoom) => setRoom(next);
    const onRole = (next: MafiaRole | null) => setRole(next);
    const onFinished = (payload: { winner: 'mafia' | 'civilians'; members: MafiaMember[] }) => {
      setFinished(payload);
      haptic(payload.winner === 'mafia' ? 'error' : 'success');
    };
    const onCheck = (payload: { name: string; isMafia: boolean }) => {
      toast.info(`${payload.name}: ${payload.isMafia ? 'мафия' : 'не мафия'}`);
    };
    socket.on('mafia:state', onState);
    socket.on('mafia:role', onRole);
    socket.on('mafia:finished', onFinished);
    socket.on('mafia:checkResult', onCheck);
    return () => {
      socket.off('mafia:state', onState);
      socket.off('mafia:role', onRole);
      socket.off('mafia:finished', onFinished);
      socket.off('mafia:checkResult', onCheck);
    };
  }, [socket, toast]);

  async function emit(event: string, payload: Record<string, unknown>) {
    setBusy(true);
    try {
      const result = await emitAck<{ error?: string }>(event, payload);
      if (result?.error) toast.error(result.error);
      return result;
    } catch (error) {
      toast.error(getErrorMessage(error));
      return null;
    } finally {
      setBusy(false);
    }
  }

  if (!connected) return <div className="p-6 text-center text-sm text-muted">Подключаемся…</div>;

  if (!room) {
    return (
      <div className="px-4 pb-8 pt-4">
        <button type="button" onClick={() => navigate('/games')} className="mb-4 flex h-9 w-9 items-center justify-center rounded-xl border border-line"><ArrowLeft size={18} /></button>
        <div className="rounded-[28px] border border-red-400/20 p-6" style={{ background: 'linear-gradient(135deg,#1e1b4b,#7f1d1d 60%,#b91c1c)' }}>
          <span className="text-4xl">🎭</span>
          <h1 className="mt-3 font-display text-2xl font-semibold text-white">Mafia</h1>
          <p className="mt-1 text-sm text-white/65">5–12 игроков. Ночь, обсуждение, голосование.</p>
          <p className="mt-3 text-[12px] text-white/70">Мафия убивает, доктор спасает, детектив проверяет. Город побеждает, если найдёт всех мафиози.</p>
        </div>
        <Button className="mt-4" fullWidth size="lg" loading={busy} onClick={() => void emit('mafia:create', {})}>Создать комнату</Button>
        <Card className="mt-3 p-4">
          <p className="text-[11px] font-bold text-muted">Войти по коду</p>
          <div className="mt-2 flex gap-2">
            <Input value={joinCode} onChange={(event) => setJoinCode(event.target.value.toUpperCase())} placeholder="ABC123" className="h-10 text-center font-mono uppercase" maxLength={6} />
            <Button className="shrink-0" loading={busy} onClick={() => void emit('mafia:join', { code: joinCode })}>Войти</Button>
          </div>
        </Card>
      </div>
    );
  }

  if (finished) {
    return (
      <div className="px-4 pb-8 pt-4">
        <button type="button" onClick={() => navigate('/games')} className="mb-4 flex h-9 w-9 items-center justify-center rounded-xl border border-line"><ArrowLeft size={18} /></button>
        <Card className="p-5 text-center" glow>
          <span className="text-5xl">{finished.winner === 'mafia' ? '🔪' : '🏆'}</span>
          <h1 className="mt-3 font-display text-2xl font-semibold">{finished.winner === 'mafia' ? 'Мафия победила' : 'Город победил'}</h1>
          <div className="mt-4 space-y-2 text-left">
            {finished.members.map((member) => (
              <div key={member.participantId} className="flex items-center gap-2 rounded-xl border border-line p-2">
                <CharacterAvatar user={{ firstName: member.name, avatarUrl: member.avatarUrl }} cosmetics={member.cosmetics} size="sm" />
                <p className="flex-1 text-xs font-semibold">{member.name}</p>
                <span className={member.role === 'mafia' ? 'text-rose-300' : 'text-emerald-300'}>{member.role ? ROLE_LABEL[member.role] : ''}</span>
              </div>
            ))}
          </div>
          <Button className="mt-4" fullWidth onClick={() => navigate('/games')}>К играм</Button>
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
          <Badge tone="rose">Mafia · {room.members.length}/12</Badge>
        </div>
        <div className="text-center">
          <span className="text-4xl">🎭</span>
          <h1 className="mt-2 font-display text-2xl font-semibold">Собираем город</h1>
          <p className="mt-1 text-xs text-muted">Минимум 5 игроков</p>
        </div>
        <Card className="mt-4 p-4">
          <div className="flex items-center justify-between">
            <p className="text-[11px] font-bold uppercase tracking-wider text-muted">Код</p>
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
        <Button className="mt-4" fullWidth disabled={!isHost || room.members.length < 5} loading={busy} onClick={() => void emit('mafia:start', { code: room.code })} icon={<Play size={15} />}>
          {isHost ? 'Начать игру' : 'Ждём хоста'}
        </Button>
      </div>
    );
  }

  const seconds = Math.max(0, Math.ceil((room.endsAt - now) / 1000));
  const alive = room.members.filter((member) => member.alive);
  const others = alive.filter((member) => member.userId !== me?.id);
  const isNight = room.phase === 'night';

  return (
    <div className="px-4 pb-8 pt-4">
      <div className="mb-3 flex items-center justify-between">
        <Badge tone={isNight ? 'violet' : 'amber'}>{isNight ? <Moon size={11} /> : <Sun size={11} />} {isNight ? 'Ночь' : 'День'} {room.day} · {room.code}</Badge>
        <Badge tone={seconds <= 10 ? 'rose' : 'neutral'}>{seconds} сек</Badge>
      </div>

      {role && (
        <Card className="p-3 text-center">
          <p className="text-[10px] uppercase tracking-wider text-muted">Твоя роль</p>
          <p className="mt-1 font-display text-lg font-bold">{ROLE_ICON[role.role]} {ROLE_LABEL[role.role]}</p>
          {role.role === 'mafia' && role.mafiaNames.length > 0 && <p className="mt-1 text-[10px] text-rose-300">Мафия: {role.mafiaNames.join(', ')}</p>}
          {role.role === 'doctor' && <p className="mt-1 text-[10px] text-emerald-300">Спасай одного игрока за ночь</p>}
          {role.role === 'detective' && <p className="mt-1 text-[10px] text-cyan-300">Проверяй одного игрока за ночь</p>}
        </Card>
      )}

      {isNight && (role?.role === 'mafia' || role?.role === 'doctor' || role?.role === 'detective') && (
        <Card className="mt-3 p-4">
          <p className="text-xs font-bold">
            {role.role === 'mafia' ? 'Выбери жертву' : role.role === 'doctor' ? 'Кого спасти?' : 'Кого проверить?'}
          </p>
          <div className="mt-2 space-y-2">
            {others.filter((member) => member.alive).map((member) => (
              <button key={member.participantId} type="button" onClick={() => void emit('mafia:action', { code: room.code, action: role.role === 'mafia' ? 'kill' : role.role === 'doctor' ? 'save' : 'check', targetUserId: member.userId })} className="flex w-full items-center gap-2 rounded-xl border border-line bg-white/[0.03] p-2 text-left">
                <CharacterAvatar user={{ firstName: member.name, avatarUrl: member.avatarUrl }} cosmetics={member.cosmetics} size="sm" />
                <span className="text-xs font-semibold">{member.name}</span>
              </button>
            ))}
          </div>
        </Card>
      )}

      {room.phase === 'day' && (
        <>
          <Card className="mt-3 p-3">
            <p className="text-xs font-bold">Обсуждение</p>
            <div className="mt-2 max-h-48 space-y-1 overflow-y-auto">
              {room.messages.map((entry, index) => (
                <div key={`${entry.userId}-${entry.at}-${index}`} className="rounded-lg border border-line p-2">
                  <p className="text-[9px] font-bold text-violet-300">{entry.name}</p>
                  <p className="text-[11px]">{entry.text}</p>
                </div>
              ))}
              {room.messages.length === 0 && <p className="text-[10px] text-muted">Напиши первым.</p>}
            </div>
            <div className="mt-2 flex gap-2">
              <Input value={message} onChange={(event) => setMessage(event.target.value)} onKeyDown={(event) => event.key === 'Enter' && void emit('mafia:chat', { code: room.code, text: message }).then(() => setMessage(''))} placeholder="Сообщение…" maxLength={240} className="h-10" />
              <Button className="shrink-0" onClick={() => void emit('mafia:chat', { code: room.code, text: message }).then(() => setMessage(''))} icon={<Send size={14} />}>Send</Button>
            </div>
          </Card>
          <Card className="mt-3 p-3">
            <p className="text-xs font-bold">Голосование</p>
            <div className="mt-2 space-y-2">
              {others.filter((member) => member.alive).map((member) => (
                <button key={member.participantId} type="button" onClick={() => void emit('mafia:vote', { code: room.code, targetUserId: member.userId })} className="flex w-full items-center gap-2 rounded-xl border border-line bg-white/[0.03] p-2 text-left">
                  <CharacterAvatar user={{ firstName: member.name, avatarUrl: member.avatarUrl }} cosmetics={member.cosmetics} size="sm" />
                  <span className="text-xs font-semibold">{member.name}</span>
                  <Vote size={13} className="ml-auto text-muted" />
                </button>
              ))}
            </div>
          </Card>
        </>
      )}

      {room.phase === 'vote' && (
        <Card className="mt-3 p-3">
          <p className="text-xs font-bold">Кто мафия? Голосуй</p>
          <div className="mt-2 space-y-2">
            {others.map((member) => (
              <button key={member.participantId} type="button" disabled={!member.alive} onClick={() => void emit('mafia:vote', { code: room.code, targetUserId: member.userId })} className="flex w-full items-center gap-2 rounded-xl border border-line bg-white/[0.03] p-2 text-left disabled:opacity-40">
                <CharacterAvatar user={{ firstName: member.name, avatarUrl: member.avatarUrl }} cosmetics={member.cosmetics} size="sm" />
                <span className="text-xs font-semibold">{member.name}</span>
              </button>
            ))}
          </div>
          <p className="mt-2 text-center text-[10px] text-muted">Проголосовали: {room.votesCount}/{alive.length}</p>
        </Card>
      )}

      <Card className="mt-3 p-3">
        <p className="text-xs font-bold">Хроника</p>
        <div className="mt-1 max-h-32 space-y-1 overflow-y-auto">
          {room.log.map((entry, index) => <p key={index} className="text-[10px] text-muted">{entry.text}</p>)}
        </div>
      </Card>
    </div>
  );
}
