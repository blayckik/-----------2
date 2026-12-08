import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, Calendar, Plus, Trophy, Users } from 'lucide-react';
import { api, getErrorMessage } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { haptic } from '../lib/telegram';
import { Badge, Button, Card, Input, Modal } from '../components/ui';

interface Tournament {
  id: string;
  title: string;
  description: string;
  gameSlug: string;
  status: string;
  startsAt: string;
  endsAt: string;
  maxPlayers: number;
  rewardXp: number;
  rewardCoins: number;
  entryCount: number;
  myEntry?: { place?: number | null; finalScore?: number | null } | null;
}
interface Detail extends Tournament {
  leaderboard: Array<{ userId: string; score: number; place?: number | null; user: { firstName: string; avatarUrl?: string | null; level: number } }>;
}

const STATUS: Record<string, { label: string; tone: 'violet' | 'emerald' | 'amber' | 'neutral' }> = {
  DRAFT: { label: 'Черновик', tone: 'neutral' },
  REGISTRATION: { label: 'Регистрация', tone: 'emerald' },
  ACTIVE: { label: 'Идёт', tone: 'amber' },
  FINISHED: { label: 'Завершён', tone: 'violet' },
  CANCELLED: { label: 'Отменён', tone: 'neutral' },
};

export function TournamentsPage() {
  const navigate = useNavigate();
  const { me } = useAuth();
  const toast = useToast();
  const [selected, setSelected] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [form, setForm] = useState({ title: '', gameSlug: 'quiz-battle', startsAt: '', endsAt: '', rewardXp: 300, rewardCoins: 150 });
  const [busy, setBusy] = useState(false);

  const { data, refetch } = useQuery({
    queryKey: ['tournaments'],
    queryFn: async () => (await api.get('/tournaments')).data.data as { tournaments: Tournament[] },
  });
  const { data: detail, refetch: refetchDetail } = useQuery({
    queryKey: ['tournament', selected],
    enabled: Boolean(selected),
    queryFn: async () => (await api.get(`/tournaments/${selected}`)).data.data as { tournament: Detail },
  });

  async function register(tournament: Tournament) {
    setBusy(true);
    try {
      await api.post(`/tournaments/${tournament.id}/register`);
      await refetch();
      if (selected) await refetchDetail();
      toast.success('Ты зарегистрирован');
      haptic('success');
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  async function create() {
    if (!form.title.trim() || !form.startsAt || !form.endsAt) {
      toast.error('Заполни название и даты');
      return;
    }
    setBusy(true);
    try {
      await api.post('/tournaments', {
        title: form.title,
        gameSlug: form.gameSlug,
        startsAt: new Date(form.startsAt).toISOString(),
        endsAt: new Date(form.endsAt).toISOString(),
        rewardXp: Number(form.rewardXp),
        rewardCoins: Number(form.rewardCoins),
      });
      await refetch();
      setCreateOpen(false);
      toast.success('Турнир создан');
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  async function finalize(tournament: Tournament) {
    setBusy(true);
    try {
      await api.post(`/tournaments/${tournament.id}/finalize`);
      await refetch();
      await refetchDetail();
      toast.success('Турнир завершён, награды выданы');
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="px-4 pb-8 pt-3">
      <div className="mb-3 flex items-center justify-between">
        <button type="button" onClick={() => navigate(-1)} className="flex h-9 w-9 items-center justify-center rounded-xl border border-line"><ArrowLeft size={18} /></button>
        <Badge tone="amber"><Trophy size={11} /> Турниры</Badge>
        {me?.role === 'ADMIN' && <button type="button" onClick={() => setCreateOpen(true)} className="flex h-9 w-9 items-center justify-center rounded-xl border border-line"><Plus size={16} /></button>}
      </div>

      <div className="rounded-[26px] border border-amber-300/20 p-5" style={{ background: 'linear-gradient(135deg,#1e1b4b,#7c2d12 60%,#b45309)' }}>
        <span className="text-4xl">🏆</span>
        <h1 className="mt-2 font-display text-2xl font-semibold text-white">Турниры FUNBOX</h1>
        <p className="mt-1 text-[11px] text-white/65">Играй в свой режим, набирай лучший результат и попадай в топ.</p>
      </div>

      <div className="mt-3 space-y-2">
        {(data?.tournaments ?? []).length === 0 && <Card className="p-6 text-center"><p className="text-xs text-muted">Пока нет турниров. Админ может создать первый.</p></Card>}
        {(data?.tournaments ?? []).map((tournament) => (
          <Card key={tournament.id} className="p-3">
            <button type="button" onClick={() => setSelected(selected === tournament.id ? null : tournament.id)} className="w-full text-left">
              <div className="flex items-center justify-between">
                <p className="text-xs font-bold">{tournament.title}</p>
                <Badge tone={STATUS[tournament.status]?.tone ?? 'neutral'}>{STATUS[tournament.status]?.label ?? tournament.status}</Badge>
              </div>
              <div className="mt-1 flex items-center gap-2 text-[9px] text-muted">
                <Calendar size={10} /> {new Date(tournament.startsAt).toLocaleDateString('ru-RU')}–{new Date(tournament.endsAt).toLocaleDateString('ru-RU')}
                <Users size={10} /> {tournament.entryCount}/{tournament.maxPlayers}
                <span>🎮 {tournament.gameSlug}</span>
              </div>
            </button>
            <div className="mt-2 flex items-center justify-between">
              <span className="text-[10px] text-amber-300">+{tournament.rewardCoins} FUN · +{tournament.rewardXp} XP</span>
              {tournament.myEntry ? (
                <span className="text-[10px] text-emerald-300">Вы участвуете</span>
              ) : tournament.status === 'REGISTRATION' ? (
                <Button size="sm" loading={busy} onClick={() => void register(tournament)}>Участвовать</Button>
              ) : null}
            </div>
            {me?.role === 'ADMIN' && tournament.status !== 'FINISHED' && (
              <Button className="mt-2" size="sm" fullWidth variant="secondary" loading={busy} onClick={() => void finalize(tournament)}>Завершить и выдать награды</Button>
            )}
            {selected === tournament.id && detail?.tournament && (
              <div className="mt-3 border-t border-line pt-2">
                <p className="text-[10px] font-bold uppercase text-muted">Таблица</p>
                {detail.tournament.leaderboard.length === 0 && <p className="py-2 text-[10px] text-muted">Пока нет результатов.</p>}
                {detail.tournament.leaderboard.slice(0, 10).map((entry, index) => (
                  <div key={entry.userId} className="flex items-center gap-2 py-1.5">
                    <span className="w-4 text-[9px] text-muted">{entry.place ?? index + 1}</span>
                    <p className="flex-1 truncate text-[11px]">{entry.user.firstName}</p>
                    <span className="font-mono text-[11px] font-bold">{entry.score}</span>
                  </div>
                ))}
              </div>
            )}
          </Card>
        ))}
      </div>

      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Новый турнир">
        <div className="space-y-2">
          <Input value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} placeholder="Название" maxLength={80} />
          <select value={form.gameSlug} onChange={(event) => setForm({ ...form, gameSlug: event.target.value })} className="h-10 w-full rounded-xl border border-line bg-surface px-3 text-xs">
            {['quiz-battle', 'word-duel', 'word-bomb', 'spy', 'mafia', 'bluff-trivia', 'converge', 'auction', 'minefield'].map((slug) => <option key={slug} value={slug}>{slug}</option>)}
          </select>
          <Input type="datetime-local" value={form.startsAt} onChange={(event) => setForm({ ...form, startsAt: event.target.value })} />
          <Input type="datetime-local" value={form.endsAt} onChange={(event) => setForm({ ...form, endsAt: event.target.value })} />
          <div className="flex gap-2">
            <Input type="number" value={form.rewardXp} onChange={(event) => setForm({ ...form, rewardXp: Number(event.target.value) })} placeholder="XP" />
            <Input type="number" value={form.rewardCoins} onChange={(event) => setForm({ ...form, rewardCoins: Number(event.target.value) })} placeholder="Coins" />
          </div>
          <Button className="mt-1" fullWidth loading={busy} onClick={() => void create()}>Создать</Button>
        </div>
      </Modal>
    </div>
  );
}
