import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Check, ShoppingBag, Sparkles } from 'lucide-react';
import { api, getErrorMessage } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { haptic } from '../lib/telegram';
import { cn, formatNumber } from '../lib/utils';
import type { CosmeticLoadout } from '../components/character/CharacterAvatar';
import { CharacterAvatar, type CharacterState } from '../components/character/CharacterAvatar';
import { Badge, Button, Card } from '../components/ui';

type Slot = 'body' | 'podium' | 'reaction';
interface CosmeticItem {
  id: string;
  slot: Slot;
  name: string;
  description: string;
  rarity: 'common' | 'rare' | 'epic';
  price: number;
  icon: string;
}
interface CosmeticsResponse {
  catalog: CosmeticItem[];
  owned: string[];
  equipped: CosmeticLoadout;
}

const SLOT_LABEL: Record<Slot, string> = { body: 'Костюмы', podium: 'Транспорт', reaction: 'Реакции' };
const RARITY: Record<string, { label: string; color: string }> = {
  common: { label: 'Common', color: '#94a3b8' },
  rare: { label: 'Rare', color: '#38bdf8' },
  epic: { label: 'Epic', color: '#c084fc' },
};

export function CosmeticsPage() {
  const navigate = useNavigate();
  const { me, refreshMe } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [slot, setSlot] = useState<Slot>('body');
  const [preview, setPreview] = useState<CosmeticLoadout>({ bodyId: 'default-hoodie', podiumId: 'default-shadow', reactionId: 'classic' });
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [state, setState] = useState<CharacterState>('idle');
  const [busy, setBusy] = useState(false);

  const { data, refetch } = useQuery({
    queryKey: ['cosmetics'],
    queryFn: async () => (await api.get('/cosmetics')).data.data as CosmeticsResponse,
  });

  useEffect(() => {
    if (data) setPreview(data.equipped);
  }, [data]);

  const items = useMemo(() => data?.catalog.filter((item) => item.slot === slot) ?? [], [data, slot]);
  const selected = data?.catalog.find((item) => item.id === selectedId) ?? null;
  const owned = new Set(data?.owned ?? []);
  const balances = me?.coins ?? 0;
  const isOwned = selected ? owned.has(selected.id) || selected.price === 0 : false;
  const equippedId = selected ? preview[slot === 'body' ? 'bodyId' : slot === 'podium' ? 'podiumId' : 'reactionId'] : null;

  function keyFor(target: Slot) {
    return target === 'body' ? 'bodyId' : target === 'podium' ? 'podiumId' : 'reactionId';
  }

  function selectItem(item: CosmeticItem) {
    setSelectedId(item.id);
    setPreview((current) => ({ ...current, [keyFor(item.slot)]: item.id }));
    haptic('selection');
  }

  async function buy() {
    if (!selected) return;
    setBusy(true);
    try {
      await api.post('/cosmetics/buy', { itemId: selected.id });
      await api.post('/cosmetics/equip', { slot: selected.slot, itemId: selected.id });
      await refetch();
      await refreshMe();
      queryClient.invalidateQueries({ queryKey: ['wallet'] });
      toast.success(`${selected.name} — теперь твой!`);
      haptic('success');
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  async function equip() {
    if (!selected) return;
    setBusy(true);
    try {
      await api.post('/cosmetics/equip', { slot: selected.slot, itemId: selected.id });
      await refetch();
      toast.success('Образ обновлён');
      haptic('success');
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="px-4 pb-8 pt-3">
      <div className="mb-4 flex items-center justify-between">
        <button type="button" onClick={() => navigate(-1)} className="flex h-9 w-9 items-center justify-center rounded-xl border border-line"><ArrowLeft size={18} /></button>
        <Badge tone="violet"><Sparkles size={11} /> Гардероб</Badge>
      </div>

      <div className="relative overflow-hidden rounded-[30px] border border-violet-400/20 bg-gradient-to-b from-violet-500/15 via-[#0d0c18] to-[#07070d] p-4">
        <div className="flex justify-center py-3">
          <CharacterAvatar user={me ?? { firstName: 'FUNBOX' }} cosmetics={preview} size="lg" state={state} />
        </div>
        <div className="mt-2 grid grid-cols-4 gap-1.5">
          {([
            ['idle', 'Обычный'],
            ['panic', 'Паника'],
            ['win', 'Победа'],
            ['lose', 'Вылет'],
          ] as Array<[CharacterState, string]>).map(([value, label]) => (
            <button
              key={value}
              type="button"
              onClick={() => { setState(value); haptic('selection'); }}
              className={cn('rounded-xl border px-1 py-2 text-[9px] font-semibold', state === value ? 'border-violet-400/50 bg-violet-500/20 text-violet-200' : 'border-line text-muted')}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="mt-3 flex items-center justify-between text-[10px]">
          <span className="text-muted">Баланс</span>
          <span className="font-bold text-amber-300">{formatNumber(balances)} FUN</span>
        </div>
      </div>

      <div className="mt-3 grid grid-cols-3 gap-1.5">
        {(['body', 'podium', 'reaction'] as Slot[]).map((value) => (
          <button
            key={value}
            type="button"
            onClick={() => { setSlot(value); setSelectedId(null); }}
            className={cn('rounded-xl border py-2 text-[10px] font-bold', slot === value ? 'border-violet-400/40 bg-violet-500/15 text-violet-200' : 'border-line text-muted')}
          >
            {SLOT_LABEL[value]}
          </button>
        ))}
      </div>

      <div className="mt-2 grid grid-cols-2 gap-2">
        {items.map((item) => {
          const isItemOwned = owned.has(item.id) || item.price === 0;
          const active = equippedId === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => selectItem(item)}
              className={cn('relative rounded-2xl border p-3 text-left transition', selectedId === item.id ? 'border-violet-400/60 bg-violet-500/10' : 'border-line bg-white/[0.03]', active && 'ring-1 ring-emerald-400/40')}
            >
              <div className="flex items-start justify-between">
                <span className="text-2xl">{item.icon}</span>
                {active ? <Check size={15} className="text-emerald-300" /> : isItemOwned ? <span className="text-[8px] text-emerald-300">куплено</span> : null}
              </div>
              <p className="mt-2 text-[11px] font-bold leading-tight">{item.name}</p>
              <p className="mt-0.5 line-clamp-2 text-[9px] text-muted">{item.description}</p>
              <div className="mt-2 flex items-center justify-between">
                <span className="text-[8px] uppercase" style={{ color: RARITY[item.rarity].color }}>{RARITY[item.rarity].label}</span>
                <span className="text-[10px] font-bold text-amber-300">{item.price === 0 ? 'free' : `${item.price} F`}</span>
              </div>
            </button>
          );
        })}
      </div>

      {selected && (
        <Card className="mt-3 p-3">
          <p className="text-[11px] font-bold">{selected.name}</p>
          <p className="mt-1 text-[10px] text-muted">{selected.description}</p>
          <div className="mt-2 flex gap-2">
            {isOwned ? (
              <Button fullWidth loading={busy} disabled={equippedId === selected.id} onClick={() => void equip()} icon={<Check size={15} />}>
                {equippedId === selected.id ? 'Надето' : 'Надеть'}
              </Button>
            ) : (
              <Button fullWidth loading={busy} disabled={balances < selected.price} onClick={() => void buy()} icon={<ShoppingBag size={15} />}>
                {balances < selected.price ? 'Недостаточно монет' : `Купить за ${selected.price} FUN`}
              </Button>
            )}
          </div>
        </Card>
      )}
    </div>
  );
}
