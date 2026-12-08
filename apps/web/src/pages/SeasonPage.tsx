import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, Crown, Gift, Trophy } from 'lucide-react';
import { api, getErrorMessage } from '../lib/api';
import { useToast } from '../context/ToastContext';
import { useAuth } from '../context/AuthContext';
import { haptic } from '../lib/telegram';
import { Badge, Button, Card } from '../components/ui';

interface SeasonData {
  season: { id: string; name: string; startsAt: string; endsAt: string };
  progress: { xp: number; level: number; claimedLevels: number[] };
  nextLevelXp: number;
  rewards: Array<{ level: number; coins: number; title: string; icon: string; unlocked: boolean; claimed: boolean }>;
  leaderboard: Array<{ userId: string; xp: number; level: number; place: number; user: { firstName: string; avatarUrl?: string | null } }>;
}

export function SeasonPage() {
  const navigate = useNavigate();
  const toast = useToast();
  const { refreshMe } = useAuth();
  const { data, refetch } = useQuery({
    queryKey: ['season'],
    queryFn: async () => (await api.get('/season')).data.data as SeasonData,
  });

  async function claim(level: number) {
    try {
      await api.post(`/season/claim/${level}`);
      await refetch();
      await refreshMe();
      toast.success('Награда получена');
      haptic('success');
    } catch (error) {
      toast.error(getErrorMessage(error));
    }
  }

  if (!data) return <div className="p-6 text-center text-sm text-muted">Загружаем сезон…</div>;
  const nextXp = data.nextLevelXp || (data.progress.level * 100);
  const progressPercent = Math.min(100, ((data.progress.xp % 100) / 100) * 100);

  return (
    <div className="px-4 pb-8 pt-3">
      <div className="mb-3 flex items-center justify-between">
        <button type="button" onClick={() => navigate(-1)} className="flex h-9 w-9 items-center justify-center rounded-xl border border-line"><ArrowLeft size={18} /></button>
        <Badge tone="amber"><Crown size={11} /> Сезон</Badge>
      </div>

      <div className="relative overflow-hidden rounded-[28px] border border-amber-300/20 p-5" style={{ background: 'linear-gradient(135deg,#2b1055 0%,#7c2d12 60%,#b45309)' }}>
        <span className="text-4xl">👑</span>
        <h1 className="mt-2 font-display text-2xl font-semibold text-white">{data.season.name}</h1>
        <p className="text-[10px] text-white/60">До {new Date(data.season.endsAt).toLocaleDateString('ru-RU')} · бесплатная дорожка</p>
        <div className="mt-4 flex items-end justify-between">
          <div>
            <p className="text-[9px] uppercase text-white/50">Уровень</p>
            <p className="text-3xl font-black text-white">{data.progress.level}</p>
          </div>
          <p className="text-[10px] text-white/70">{data.progress.xp} XP</p>
        </div>
        <div className="mt-2 h-2 overflow-hidden rounded-full bg-black/30">
          <div className="h-full rounded-full bg-gradient-to-r from-amber-300 to-orange-500" style={{ width: `${progressPercent}%` }} />
        </div>
        <p className="mt-1 text-[9px] text-white/50">До следующего уровня: {nextXp - data.progress.xp} XP</p>
      </div>

      <div className="mt-4 flex items-center gap-1.5">
        <Gift size={14} className="text-amber-300" />
        <p className="text-xs font-bold uppercase tracking-wider text-muted">Награды сезона</p>
      </div>
      <div className="no-scrollbar mt-2 flex gap-2 overflow-x-auto pb-1">
        {data.rewards.map((reward) => (
          <div key={reward.level} className="w-32 shrink-0 rounded-2xl border border-line bg-white/[0.03] p-3">
            <div className="flex items-center justify-between">
              <span className="text-2xl">{reward.icon}</span>
              <span className="text-[9px] text-muted">ур. {reward.level}</span>
            </div>
            <p className="mt-1 line-clamp-2 text-[10px] font-bold">{reward.title}</p>
            <p className="text-[10px] text-amber-300">+{reward.coins} FUN</p>
            <Button
              className="mt-2"
              size="sm"
              fullWidth
              variant={reward.claimed ? 'secondary' : 'primary'}
              disabled={!reward.unlocked || reward.claimed}
              onClick={() => void claim(reward.level)}
            >
              {reward.claimed ? 'Получено' : reward.unlocked ? 'Забрать' : 'Закрыто'}
            </Button>
          </div>
        ))}
      </div>

      <div className="mt-4 flex items-center gap-1.5">
        <Trophy size={14} className="text-amber-300" />
        <p className="text-xs font-bold uppercase tracking-wider text-muted">Топ сезона</p>
      </div>
      <Card className="mt-2 divide-y divide-line/60 overflow-hidden">
        {data.leaderboard.length === 0 && <p className="p-4 text-center text-xs text-muted">Пока нет участников.</p>}
        {data.leaderboard.map((entry) => (
          <div key={entry.userId} className="flex items-center gap-2 px-3 py-2.5">
            <span className="w-5 text-center font-mono text-[10px] text-muted">{entry.place}</span>
            <div className="flex h-8 w-8 items-center justify-center overflow-hidden rounded-full bg-violet-500/20 text-[10px] font-bold">
              {entry.user.avatarUrl ? <img src={entry.user.avatarUrl} alt="" className="h-full w-full object-cover" /> : entry.user.firstName.slice(0, 2).toUpperCase()}
            </div>
            <p className="flex-1 truncate text-xs font-semibold">{entry.user.firstName}</p>
            <span className="text-[10px] text-muted">ур. {entry.level}</span>
            <span className="font-mono text-xs font-bold">{entry.xp}</span>
          </div>
        ))}
      </Card>
    </div>
  );
}
