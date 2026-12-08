import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, Check, Globe, Lock, ShoppingBag, Sparkles } from 'lucide-react';
import { api, getErrorMessage } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { haptic } from '../lib/telegram';
import { cn } from '../lib/utils';
import { Badge, Button, Card } from '../components/ui';

type SlotType = 'wall' | 'floor' | 'table';
interface RoomSlot { id: string; type: SlotType; label: string }
interface RoomItem { id: string; name: string; description: string; slot: SlotType; price: number; rarity: string; emoji: string; glow: string }
interface Theme { id: string; name: string; gradient: string }
interface RoomData {
  theme: string;
  background: string;
  isPublic: boolean;
  ownedItems: string[];
  items: Record<string, string>;
}
interface RoomResponse {
  room: RoomData;
  catalog: RoomItem[];
  slots: RoomSlot[];
  themes: Theme[];
  pet?: { nickname: string; emoji: string; stage: string } | null;
}
interface VisitResponse {
  owner: { firstName: string; lastName?: string | null; avatarUrl?: string | null; level: number };
  room: RoomData;
  pet?: { nickname: string; emoji: string; stage: string } | null;
}

const RARITY: Record<string, string> = { common: '#94a3b8', rare: '#38bdf8', epic: '#c084fc' };

export function RoomPage() {
  const { userId } = useParams();
  const isVisit = Boolean(userId);
  const navigate = useNavigate();
  const { me } = useAuth();
  const toast = useToast();
  const [room, setRoom] = useState<RoomData | null>(null);
  const [selectedSlot, setSelectedSlot] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<SlotType>('wall');
  const [busy, setBusy] = useState(false);

  const { data, refetch } = useQuery({
    queryKey: ['room', userId ?? 'me'],
    queryFn: async () => {
      if (isVisit) {
        const response = await api.get(`/rooms/${userId}`);
        return { visit: response.data.data as VisitResponse, edit: null as RoomResponse | null };
      }
      const response = await api.get('/rooms/me');
      return { visit: null as VisitResponse | null, edit: response.data.data as RoomResponse };
    },
  });

  useEffect(() => {
    if (data?.edit) setRoom(data.edit.room);
    else if (data?.visit) setRoom(data.visit.room);
  }, [data]);

  const themes = data?.edit?.themes ?? [];
  const catalog = data?.edit?.catalog ?? [];
  const slots = data?.edit?.slots ?? [];
  const items = useMemo(() => catalog.filter((item) => item.slot === activeTab), [catalog, activeTab]);
  const owned = new Set(room?.ownedItems ?? []);
  const currentTheme = themes.find((theme) => theme.id === room?.theme) ?? themes[0];
  const selectedItemId = selectedSlot ? room?.items[selectedSlot] : null;
  const selectedItem = catalog.find((item) => item.id === selectedItemId) ?? null;
  const ownerName = data?.visit?.owner.firstName ?? me?.firstName ?? 'Моя комната';
  const pet = data?.edit?.pet ?? data?.visit?.pet;

  async function save(patch: Record<string, unknown>) {
    setBusy(true);
    try {
      await api.patch('/rooms/me', patch);
      await refetch();
      haptic('success');
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  async function buy(item: RoomItem) {
    setBusy(true);
    try {
      await api.post('/rooms/me/buy', { itemId: item.id });
      await refetch();
      toast.success(`${item.name} куплен`);
      haptic('success');
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  async function place(item: RoomItem) {
    if (!selectedSlot) {
      toast.info('Сначала выбери слот в комнате');
      return;
    }
    setBusy(true);
    try {
      await api.post('/rooms/me/place', { slot: selectedSlot, itemId: item.id });
      await refetch();
      toast.success('Предмет установлен');
      haptic('success');
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!selectedSlot) return;
    setBusy(true);
    try {
      await api.post('/rooms/me/place', { slot: selectedSlot, itemId: null });
      await refetch();
      setSelectedSlot(null);
      toast.success('Слот освобождён');
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  if (!room) return <div className="p-6 text-center text-sm text-muted">Загружаем комнату…</div>;

  return (
    <div className="px-4 pb-8 pt-3">
      <div className="mb-3 flex items-center justify-between">
        <button type="button" onClick={() => navigate(-1)} className="flex h-9 w-9 items-center justify-center rounded-xl border border-line"><ArrowLeft size={18} /></button>
        <Badge tone="violet"><Sparkles size={11} /> {isVisit ? `Комната · ${ownerName}` : 'FUNBOX WORLD'}</Badge>
      </div>

      <div className="relative overflow-hidden rounded-[28px] border border-white/10 p-3" style={{ background: currentTheme?.gradient }}>
        <div className="relative mx-auto h-[260px] w-full max-w-[340px]">
          <div className="absolute inset-x-4 top-0 h-[62%] rounded-t-[26px] border-x border-t border-white/10 bg-white/[0.04]" />
          <div className="absolute inset-x-0 bottom-0 h-[38%] rounded-b-[20px] bg-black/25" />
          {slots.map((slot) => {
            const itemId = room.items[slot.id];
            const item = catalog.find((entry) => entry.id === itemId);
            const position: Record<string, string> = {
              'wall-left': 'left-[9%] top-[9%]',
              'wall-right': 'right-[9%] top-[9%]',
              'floor-left': 'left-[8%] bottom-[14%]',
              'floor-center': 'left-1/2 bottom-[10%] -translate-x-1/2',
              'floor-right': 'right-[8%] bottom-[14%]',
              table: 'left-1/2 top-[56%] -translate-x-1/2',
            };
            return (
              <button
                key={slot.id}
                type="button"
                disabled={isVisit}
                onClick={() => { setSelectedSlot(slot.id); haptic('selection'); }}
                className={cn(
                  'absolute flex flex-col items-center justify-center rounded-2xl border border-dashed transition',
                  !item && 'h-14 w-14 border-white/20 bg-black/20 text-[9px] text-white/45',
                  selectedSlot === slot.id && 'ring-2 ring-violet-300',
                  position[slot.id],
                )}
                style={item ? { filter: `drop-shadow(0 0 16px ${item.glow}80)` } : undefined}
              >
                {item ? <span className="text-[42px] leading-none">{item.emoji}</span> : <span>+</span>}
              </button>
            );
          })}
          <div className="absolute left-1/2 top-[57%] z-10 flex -translate-x-1/2 flex-col items-center">
            <div className="flex h-16 w-16 items-center justify-center rounded-full border-2 border-white/50 bg-gradient-to-br from-violet-500 to-cyan-500 text-xl font-bold text-white shadow-xl">
              {ownerName.slice(0, 2).toUpperCase()}
            </div>
            <span className="mt-1 rounded-full bg-black/40 px-2 py-0.5 text-[9px] text-white/80">{ownerName}</span>
          </div>
          {pet && (
            <div className="absolute bottom-3 left-4 rounded-xl bg-black/35 px-2 py-1 text-[11px] text-white/80">
              {pet.emoji} {pet.nickname}
            </div>
          )}
        </div>
        <div className="mt-2 flex items-center justify-between px-1 text-[10px] text-white/65">
          <span>{currentTheme?.name ?? 'Комната'}</span>
          <span>{isVisit ? 'Гостевая комната' : room.isPublic ? 'Публичная' : 'Приватная'}</span>
        </div>
      </div>

      {!isVisit && selectedSlot && (
        <Card className="mt-3 p-3">
          <p className="text-[11px] font-bold">Слот: {slots.find((slot) => slot.id === selectedSlot)?.label}</p>
          <p className="mt-0.5 text-[10px] text-muted">{selectedItem ? selectedItem.name : 'Пусто — выбери предмет ниже'}</p>
          {selectedItem && <Button className="mt-2" size="sm" variant="secondary" onClick={() => void remove()}>Убрать</Button>}
        </Card>
      )}

      {!isVisit && (
        <>
          <div className="mt-3 flex gap-1.5">
            {themes.map((theme) => (
              <button key={theme.id} type="button" onClick={() => void save({ theme: theme.id, background: theme.id })} className={cn('h-9 flex-1 rounded-xl border text-[9px] font-semibold', room.theme === theme.id ? 'border-violet-400/60 text-white' : 'border-line text-muted')} style={{ background: theme.gradient }}>
                {theme.name}
              </button>
            ))}
          </div>
          <div className="mt-2 flex items-center justify-between rounded-xl border border-line p-2.5">
            <div className="flex items-center gap-1.5 text-[10px] text-muted">{room.isPublic ? <Globe size={13} /> : <Lock size={13} />} {room.isPublic ? 'Комната открыта для гостей' : 'Только для друзей'}</div>
            <Button size="sm" variant="secondary" loading={busy} onClick={() => void save({ isPublic: !room.isPublic })}>{room.isPublic ? 'Скрыть' : 'Открыть'}</Button>
          </div>

          <div className="mt-3 flex gap-1.5">
            {(['wall', 'floor', 'table'] as SlotType[]).map((tab) => (
              <button key={tab} type="button" onClick={() => setActiveTab(tab)} className={cn('flex-1 rounded-xl border py-2 text-[10px] font-bold', activeTab === tab ? 'border-violet-400/50 bg-violet-500/15 text-violet-200' : 'border-line text-muted')}>
                {tab === 'wall' ? 'Стены' : tab === 'floor' ? 'Пол' : 'Стол'}
              </button>
            ))}
          </div>

          <div className="mt-2 grid grid-cols-2 gap-2">
            {items.map((item) => (
              <div
                key={item.id}
                role="button"
                tabIndex={0}
                onClick={() => { setSelectedSlot((slot) => (slot && slots.find((entry) => entry.id === slot)?.type === item.slot ? slot : slots.find((entry) => entry.type === item.slot)?.id ?? null)); haptic('selection'); }}
                onKeyDown={(event) => { if (event.key === 'Enter') event.currentTarget.click(); }}
                className="rounded-2xl border border-line p-3 text-left"
              >
                <div className="flex items-start justify-between">
                  <span className="text-2xl">{item.emoji}</span>
                  {owned.has(item.id) && <Check size={13} className="text-emerald-300" />}
                </div>
                <p className="mt-1 text-[11px] font-bold">{item.name}</p>
                <p className="line-clamp-2 text-[9px] text-muted">{item.description}</p>
                <div className="mt-1 flex items-center justify-between">
                  <span className="text-[8px] uppercase" style={{ color: RARITY[item.rarity] }}>{item.rarity}</span>
                  <span className="text-[10px] font-bold text-amber-300">{item.price} F</span>
                </div>
                <div className="mt-2 flex gap-1">
                  {owned.has(item.id) ? (
                    <Button size="sm" fullWidth loading={busy} onClick={(event) => { event.stopPropagation(); void place(item); }}>Поставить</Button>
                  ) : (
                    <Button size="sm" fullWidth variant="secondary" loading={busy} onClick={(event) => { event.stopPropagation(); void buy(item); }} icon={<ShoppingBag size={12} />}>Купить</Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
