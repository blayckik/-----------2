import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Heart, Pencil, ShoppingBag, Star } from 'lucide-react';
import { api, getErrorMessage } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { haptic } from '../lib/telegram';
import { cn, formatNumber } from '../lib/utils';
import { Badge, Button, Card, Input, Modal } from '../components/ui';

interface PetStage { level: number; name: string; emoji: string }
interface Pet {
  slug: string;
  name: string;
  description: string;
  price: number;
  rarity: 'common' | 'rare' | 'epic';
  color: string;
  accent: string;
  stages: PetStage[];
  stage: PetStage;
  owned: boolean;
  nickname: string | null;
  level: number;
  xp: number;
  mood: number;
  lastFedAt: string | null;
  nextLevelXp: number;
}
interface PetsResponse {
  catalog: Pet[];
  owned: number;
  activeSlug: string | null;
  feedPrice: number;
}

const RARITY: Record<string, string> = { common: '#94a3b8', rare: '#38bdf8', epic: '#c084fc' };

export function PetsPage() {
  const navigate = useNavigate();
  const { me, refreshMe } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [selected, setSelected] = useState<string | null>(null);
  const [renaming, setRenaming] = useState(false);
  const [nickname, setNickname] = useState('');
  const [busy, setBusy] = useState(false);

  const { data, refetch } = useQuery({
    queryKey: ['pets'],
    queryFn: async () => (await api.get('/pets')).data.data as PetsResponse,
  });

  const catalog = data?.catalog ?? [];
  const active = catalog.find((pet) => pet.slug === data?.activeSlug) ?? catalog.find((pet) => pet.owned) ?? null;
  const selectedPet = useMemo(() => catalog.find((pet) => pet.slug === selected) ?? null, [catalog, selected]);

  useEffect(() => {
    if (active && !nickname) setNickname(active.nickname ?? active.name);
  }, [active, nickname]);

  async function adopt(pet: Pet) {
    setBusy(true);
    try {
      await api.post(`/pets/${pet.slug}/adopt`);
      await refetch();
      await refreshMe();
      toast.success(`${pet.name} теперь с тобой!`);
      haptic('success');
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  async function activate(pet: Pet) {
    setBusy(true);
    try {
      await api.post(`/pets/${pet.slug}/activate`);
      await refetch();
      toast.success('Активный питомец обновлён');
      haptic('success');
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  async function feed() {
    if (!active) return;
    setBusy(true);
    try {
      await api.post(`/pets/${active.slug}/feed`);
      await refetch();
      await refreshMe();
      toast.success(`${active.nickname ?? active.name} покормлен`);
      haptic('success');
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  async function rename() {
    if (!active || nickname.trim().length < 2) return;
    setBusy(true);
    try {
      await api.patch(`/pets/${active.slug}/name`, { nickname: nickname.trim() });
      await refetch();
      setRenaming(false);
      toast.success('Имя изменено');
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
        <Badge tone="violet">🐾 Питомцы</Badge>
      </div>

      {active ? (
        <Card className="relative overflow-hidden p-5" glow>
          <div className="pointer-events-none absolute -right-10 -top-10 h-36 w-36 rounded-full blur-3xl" style={{ background: active.color, opacity: 0.25 }} />
          <div className="flex items-start justify-between">
            <div>
              <p className="text-[10px] uppercase tracking-[0.2em] text-muted">Активный питомец</p>
              <h1 className="mt-1 font-display text-2xl font-semibold">{active.nickname ?? active.name}</h1>
              <p className="text-[10px] text-muted">{active.stage.name} · ур. {active.level}</p>
            </div>
            <button type="button" onClick={() => setRenaming(true)} className="flex h-8 w-8 items-center justify-center rounded-lg border border-line"><Pencil size={13} /></button>
          </div>
          <div className="flex items-center justify-center py-4">
            <span className="text-[92px] leading-none" style={{ filter: `drop-shadow(0 12px 24px ${active.color}70)` }}>{active.stage.emoji}</span>
          </div>
          <div className="space-y-2">
            <div className="flex items-center justify-between text-[10px]">
              <span className="text-muted">XP {active.xp}/{active.nextLevelXp}</span>
              <span className="text-violet-300">{Math.round((active.xp / active.nextLevelXp) * 100)}%</span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-white/10">
              <div className="h-full rounded-full" style={{ width: `${Math.min(100, (active.xp / active.nextLevelXp) * 100)}%`, background: `linear-gradient(90deg,${active.color},${active.accent})` }} />
            </div>
            <div className="flex items-center gap-2 text-[10px] text-muted"><Heart size={12} className="text-rose-400" /> Настроение {active.mood}%</div>
          </div>
          <Button className="mt-4" fullWidth loading={busy} disabled={(me?.coins ?? 0) < (data?.feedPrice ?? 25)} onClick={() => void feed()} icon={<Heart size={15} />}>
            Покормить · {data?.feedPrice ?? 25} FUN
          </Button>
        </Card>
      ) : (
        <Card className="p-6 text-center">
          <span className="text-5xl">🥚</span>
          <p className="mt-2 text-sm font-bold">Пока никого нет</p>
          <p className="mt-1 text-[11px] text-muted">Выбери первого питомца из каталога ниже.</p>
        </Card>
      )}

      <div className="mt-4 flex items-center justify-between">
        <p className="text-xs font-bold uppercase tracking-wider text-muted">Каталог</p>
        <span className="text-[10px] text-muted">В коллекции: {data?.owned ?? 0}</span>
      </div>

      <div className="mt-2 grid grid-cols-2 gap-2">
        {catalog.map((pet) => (
          <button
            key={pet.slug}
            type="button"
            onClick={() => { setSelected(pet.slug); haptic('selection'); }}
            className={cn('relative overflow-hidden rounded-2xl border p-3 text-left', selected === pet.slug ? 'border-violet-400/60 bg-violet-500/10' : 'border-line bg-white/[0.03]')}
          >
            <div className="absolute -right-5 -top-5 h-16 w-16 rounded-full blur-2xl" style={{ background: pet.color, opacity: 0.3 }} />
            <span className="text-3xl">{pet.stage.emoji}</span>
            <p className="mt-2 text-[11px] font-bold">{pet.name}</p>
            <p className="line-clamp-2 text-[9px] text-muted">{pet.description}</p>
            <div className="mt-2 flex items-center justify-between">
              <span className="text-[8px] uppercase" style={{ color: RARITY[pet.rarity] }}>{pet.rarity}</span>
              <span className="text-[10px] font-bold text-amber-300">{pet.owned ? 'есть' : pet.price === 0 ? 'free' : `${pet.price} F`}</span>
            </div>
          </button>
        ))}
      </div>

      {selectedPet && (
        <Card className="mt-3 p-4">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-sm font-bold">{selectedPet.name}</p>
              <p className="text-[10px] text-muted">{selectedPet.description}</p>
            </div>
            <span className="text-3xl">{selectedPet.stage.emoji}</span>
          </div>
          <div className="mt-3 flex gap-2">
            {selectedPet.owned ? (
              <Button fullWidth disabled={busy || active?.slug === selectedPet.slug} onClick={() => void activate(selectedPet)} icon={<Star size={14} />}>
                {active?.slug === selectedPet.slug ? 'Активный' : 'Сделать активным'}
              </Button>
            ) : (
              <Button fullWidth loading={busy} disabled={(me?.coins ?? 0) < selectedPet.price} onClick={() => void adopt(selectedPet)} icon={<ShoppingBag size={14} />}>
                {selectedPet.price === 0 ? 'Забрать бесплатно' : `Забрать за ${formatNumber(selectedPet.price)} FUN`}
              </Button>
            )}
          </div>
        </Card>
      )}

      <Modal open={renaming} onClose={() => setRenaming(false)} title="Имя питомца">
        <Input value={nickname} onChange={(event) => setNickname(event.target.value)} maxLength={20} placeholder="Имя" />
        <Button className="mt-3" fullWidth loading={busy} onClick={() => void rename()}>Сохранить</Button>
      </Modal>
    </div>
  );
}
