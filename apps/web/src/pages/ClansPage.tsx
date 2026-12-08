import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, Check, Crown, Plus, Search, Shield, UserMinus, X } from 'lucide-react';
import { api, getErrorMessage } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { haptic } from '../lib/telegram';
import { cn } from '../lib/utils';
import { Badge, Button, Card, Input, Modal } from '../components/ui';

interface ClanMember {
  id: string;
  userId: string;
  role: 'OWNER' | 'OFFICER' | 'MEMBER';
  contribution: number;
  user: { id: string; firstName: string; lastName?: string | null; username?: string | null; avatarUrl?: string | null; level: number };
}
interface Clan {
  id: string;
  name: string;
  tag: string;
  description: string;
  emblem: string;
  level: number;
  xp: number;
  isPublic: boolean;
  ownerId: string;
  memberCount: number;
  members?: ClanMember[];
}
interface ClanApplication {
  id: string;
  message?: string | null;
  user: { id: string; firstName: string; username?: string | null; avatarUrl?: string | null; level: number };
}

export function ClansPage() {
  const navigate = useNavigate();
  const { me } = useAuth();
  const toast = useToast();
  const [search, setSearch] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [name, setName] = useState('');
  const [tag, setTag] = useState('');
  const [description, setDescription] = useState('');
  const [emblem, setEmblem] = useState('🛡️');
  const [busy, setBusy] = useState(false);

  const { data, refetch } = useQuery({
    queryKey: ['clans', search],
    queryFn: async () => {
      const response = await api.get('/clans', { params: { q: search || undefined } });
      return response.data.data as { clans: Clan[]; myClan: Clan | null; cost: number; maxMembers: number };
    },
  });
  const { data: my, refetch: refetchMy } = useQuery({
    queryKey: ['clan-my'],
    queryFn: async () => (await api.get('/clans/my')).data.data as { clan: Clan | null; role?: string; applications: ClanApplication[] },
  });
  const clan = my?.clan ?? null;
  const applications = my?.applications ?? [];

  useEffect(() => {
    if (!createOpen) return;
    setBusy(false);
  }, [createOpen]);

  async function run(fn: () => Promise<unknown>, success?: string) {
    setBusy(true);
    try {
      await fn();
      await Promise.all([refetch(), refetchMy()]);
      if (success) toast.success(success);
      haptic('success');
      return true;
    } catch (error) {
      toast.error(getErrorMessage(error));
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function create() {
    if (name.trim().length < 2 || !/^[A-Za-z0-9]{2,5}$/.test(tag.trim())) {
      toast.error('Название от 2 символов, тег 2–5 латинских букв/цифр');
      return;
    }
    const ok = await run(() => api.post('/clans', { name, tag: tag.toUpperCase(), description, emblem }), 'Клан создан');
    if (ok) setCreateOpen(false);
  }

  async function apply(target: Clan) {
    await run(() => api.post(`/clans/${target.id}/apply`, {}), 'Заявка отправлена');
  }
  async function accept(application: ClanApplication) {
    await run(() => api.post(`/clans/applications/${application.id}/accept`), 'Участник принят');
  }
  async function reject(application: ClanApplication) {
    await run(() => api.post(`/clans/applications/${application.id}/reject`), 'Заявка отклонена');
  }
  async function leave() {
    if (!clan) return;
    await run(() => api.post(`/clans/${clan.id}/leave`), 'Вы вышли из клана');
  }
  async function remove() {
    if (!clan) return;
    await run(() => api.delete(`/clans/${clan.id}`), 'Клан удалён');
  }
  async function kick(member: ClanMember) {
    if (!clan) return;
    await run(() => api.post(`/clans/${clan.id}/kick`, { userId: member.userId }), 'Участник исключён');
  }

  return (
    <div className="px-4 pb-8 pt-3">
      <div className="mb-3 flex items-center justify-between">
        <button type="button" onClick={() => navigate(-1)} className="flex h-9 w-9 items-center justify-center rounded-xl border border-line"><ArrowLeft size={18} /></button>
        <Badge tone="violet"><Shield size={11} /> Клан</Badge>
      </div>

      {clan ? (
        <>
          <Card className="relative overflow-hidden p-5" glow>
            <div className="flex items-center gap-3">
              <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-violet-500/15 text-3xl">{clan.emblem}</span>
              <div className="min-w-0 flex-1">
                <h1 className="truncate font-display text-xl font-semibold">{clan.name}</h1>
                <p className="text-[10px] text-muted">[{clan.tag}] · ур. {clan.level} · {clan.memberCount}/30</p>
              </div>
              <Badge tone={clan.isPublic ? 'emerald' : 'neutral'}>{clan.isPublic ? 'Открыт' : 'Закрыт'}</Badge>
            </div>
            <p className="mt-3 text-[11px] text-muted">{clan.description || 'Без описания'}</p>
            <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-white/10">
              <div className="h-full rounded-full bg-gradient-to-r from-violet-500 to-cyan-400" style={{ width: `${Math.min(100, (clan.xp % 500) / 5)}%` }} />
            </div>
            <p className="mt-1 text-[9px] text-muted">XP клана: {clan.xp}</p>
          </Card>

          <div className="mt-3 flex gap-2">
            {my?.role !== 'OWNER' && <Button variant="secondary" fullWidth loading={busy} onClick={() => void leave()}>Выйти</Button>}
            {my?.role === 'OWNER' && <Button variant="danger" fullWidth loading={busy} onClick={() => void remove()}>Удалить клан</Button>}
          </div>

          {applications.length > 0 && (
            <Card className="mt-3 p-3">
              <p className="text-xs font-bold">Заявки · {applications.length}</p>
              <div className="mt-2 space-y-2">
                {applications.map((application) => (
                  <div key={application.id} className="flex items-center gap-2 rounded-xl border border-line p-2">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[11px] font-semibold">{application.user.firstName}</p>
                      <p className="text-[9px] text-muted">ур. {application.user.level}{application.message ? ` · ${application.message}` : ''}</p>
                    </div>
                    <button type="button" onClick={() => void accept(application)} className="rounded-lg bg-emerald-500/15 p-2 text-emerald-300"><Check size={14} /></button>
                    <button type="button" onClick={() => void reject(application)} className="rounded-lg bg-rose-500/15 p-2 text-rose-300"><X size={14} /></button>
                  </div>
                ))}
              </div>
            </Card>
          )}

          <Card className="mt-3 p-3">
            <p className="text-xs font-bold">Участники · {clan.members?.length ?? 0}</p>
            <div className="mt-2 space-y-1.5">
              {(clan.members ?? []).map((member) => (
                <div key={member.id} className="flex items-center gap-2 rounded-xl border border-line p-2">
                  <span className="flex h-8 w-8 items-center justify-center rounded-full bg-violet-500/20 text-[10px] font-bold">{member.user.firstName.slice(0, 2).toUpperCase()}</span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[11px] font-semibold">{member.user.firstName}{member.userId === me?.id ? ' · вы' : ''}</p>
                    <p className="text-[9px] text-muted">ур. {member.user.level}</p>
                  </div>
                  {member.role === 'OWNER' ? <Crown size={14} className="text-amber-300" /> : member.role === 'OFFICER' ? <Shield size={13} className="text-cyan-300" /> : null}
                  {my?.role === 'OWNER' && member.role !== 'OWNER' && (
                    <button type="button" onClick={() => void kick(member)} className="text-muted"><UserMinus size={13} /></button>
                  )}
                </div>
              ))}
            </div>
          </Card>
        </>
      ) : (
        <>
          <div className="rounded-[26px] border border-violet-400/20 p-5" style={{ background: 'linear-gradient(135deg,#1e1b4b,#4c1d95 60%,#0e7490)' }}>
            <span className="text-4xl">🛡️</span>
            <h1 className="mt-2 font-display text-2xl font-semibold text-white">Клан FUNBOX</h1>
            <p className="mt-1 text-[11px] text-white/65">Собери команду, общайся и расти в общем рейтинге.</p>
            <p className="mt-3 text-[10px] text-white/50">Создание клана — {data?.cost ?? 500} FUN Coins</p>
          </div>
          <Button className="mt-3" fullWidth size="lg" onClick={() => setCreateOpen(true)} icon={<Plus size={16} />}>Создать клан</Button>

          <div className="mt-4 flex gap-2">
            <Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Поиск клана" className="h-10" />
            <Button className="shrink-0" variant="secondary" icon={<Search size={14} />} onClick={() => void refetch()}>Найти</Button>
          </div>

          <div className="mt-3 space-y-2">
            {(data?.clans ?? []).length === 0 && <p className="py-6 text-center text-xs text-muted">Кланов пока нет. Создай первый.</p>}
            {(data?.clans ?? []).map((item) => (
              <Card key={item.id} className="flex items-center gap-3 p-3">
                <span className="text-2xl">{item.emblem}</span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-bold">{item.name} <span className="text-muted">[{item.tag}]</span></p>
                  <p className="text-[9px] text-muted">ур. {item.level} · {item.memberCount}/30</p>
                </div>
                <Button size="sm" loading={busy} onClick={() => void apply(item)}>Заявка</Button>
              </Card>
            ))}
          </div>
        </>
      )}

      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Создать клан">
        <div className="space-y-2">
          <Input value={name} onChange={(event) => setName(event.target.value)} placeholder="Название" maxLength={24} />
          <Input value={tag} onChange={(event) => setTag(event.target.value.toUpperCase())} placeholder="ТЕГ (2–5)" maxLength={5} className="font-mono uppercase" />
          <Input value={description} onChange={(event) => setDescription(event.target.value)} placeholder="Описание" maxLength={200} />
          <div className="flex flex-wrap gap-1.5">
            {['🛡️', '⚔️', '🔥', '🐺', '👑', '🚀', '🎮', '💎'].map((value) => (
              <button key={value} type="button" onClick={() => setEmblem(value)} className={cn('flex h-9 w-9 items-center justify-center rounded-lg border text-lg', emblem === value ? 'border-violet-400 bg-violet-500/20' : 'border-line')}>{value}</button>
            ))}
          </div>
          <Button className="mt-2" fullWidth loading={busy} onClick={() => void create()}>Создать за {data?.cost ?? 500} FUN</Button>
        </div>
      </Modal>
    </div>
  );
}
