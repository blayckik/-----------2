import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Bot, RotateCcw, Send, User } from 'lucide-react';
import { api, getErrorMessage } from '../lib/api';
import { useToast } from '../context/ToastContext';
import { haptic } from '../lib/telegram';
import { cn } from '../lib/utils';
import { Badge, Button, Card, Input } from '../components/ui';

interface Scenario {
  id: string;
  title: string;
  persona: string;
  situation: string;
}

interface TurnResult {
  reply: string;
  persuasionScore: number;
  turn: number;
  maxTurns: number;
  finished: boolean;
  success: boolean;
  xp?: number;
  coins?: number;
}

export function ConvinceAiPage() {
  const navigate = useNavigate();
  const toast = useToast();
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [scenario, setScenario] = useState<Scenario | null>(null);
  const [messages, setMessages] = useState<Array<{ role: 'user' | 'ai'; text: string }>>([]);
  const [text, setText] = useState('');
  const [score, setScore] = useState(0);
  const [turn, setTurn] = useState(0);
  const [finished, setFinished] = useState<TurnResult | null>(null);
  const [busy, setBusy] = useState(false);
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  async function start() {
    setBusy(true);
    try {
      const data = (await api.post('/solo/convince-ai/start', {})).data.data as {
        sessionId: string;
        scenario: Scenario;
        opening: string;
        maxTurns: number;
      };
      setSessionId(data.sessionId);
      setScenario(data.scenario);
      setMessages([{ role: 'ai', text: data.opening }]);
      setScore(0);
      setTurn(0);
      setFinished(null);
      setText('');
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  async function send() {
    if (!sessionId || !text.trim() || busy || finished) return;
    const message = text.trim();
    setText('');
    setMessages((current) => [...current, { role: 'user', text: message }]);
    setBusy(true);
    try {
      const data = (await api.post('/solo/convince-ai/turn', { sessionId, message })).data.data as TurnResult;
      setMessages((current) => [...current, { role: 'ai', text: data.reply }]);
      setScore(data.persuasionScore);
      setTurn(data.turn);
      if (data.finished) {
        setFinished(data);
        haptic(data.success ? 'success' : 'error');
      } else {
        haptic('light');
      }
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  if (!sessionId) {
    return (
      <div className="px-4 pb-8 pt-4">
        <button type="button" onClick={() => navigate('/games')} className="mb-4 flex h-9 w-9 items-center justify-center rounded-xl border border-line"><ArrowLeft size={18} /></button>
        <div className="rounded-[28px] border border-white/10 p-6" style={{ background: 'linear-gradient(135deg,#4338ca,#7c3aed 55%,#db2777)' }}>
          <span className="text-4xl">🤖</span>
          <h1 className="mt-3 font-display text-2xl font-semibold text-white">Уговори ИИ</h1>
          <p className="mt-1 text-sm text-white/65">Жесткий персонаж. Абсурдная ситуация. Три сообщения.</p>
          <p className="mt-3 text-[12px] text-white/70">Пиши коротко, по делу и с empathy. Если перегнёшь — он ответит жёстче.</p>
        </div>
        <Button className="mt-5" fullWidth size="lg" loading={busy} onClick={() => void start()}>Начать диалог</Button>
      </div>
    );
  }

  return (
    <div className="flex min-h-[calc(100dvh-128px)] flex-col px-4 pb-4 pt-3">
      <div className="mb-2 flex items-center justify-between">
        <button type="button" onClick={() => navigate('/games')} className="flex h-9 w-9 items-center justify-center rounded-xl border border-line"><ArrowLeft size={18} /></button>
        <Badge tone={score >= 55 ? 'emerald' : 'violet'}>{score}% убеждения</Badge>
      </div>
      <Card className="p-3">
        <p className="text-[10px] font-bold uppercase tracking-wider text-violet-300">{scenario?.title}</p>
        <p className="mt-1 text-[11px] leading-relaxed text-muted">{scenario?.situation}</p>
        <p className="mt-1 text-[9px] text-muted/70">{scenario?.persona}</p>
      </Card>
      <div className="mt-2 space-y-2">
        <div className="h-1.5 overflow-hidden rounded-full bg-white/10">
          <div className="h-full rounded-full bg-gradient-to-r from-violet-500 to-fuchsia-500 transition-all" style={{ width: `${score}%` }} />
        </div>
        <p className="text-center text-[9px] text-muted">Сообщений: {turn}/3</p>
      </div>
      <div className="no-scrollbar mt-2 flex-1 space-y-2 overflow-y-auto pb-1">
        {messages.map((message, index) => (
          <div key={index} className={cn('flex gap-2', message.role === 'user' ? 'justify-end' : 'justify-start')}>
            {message.role === 'ai' && <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-violet-500/15 text-violet-300"><Bot size={14} /></span>}
            <div className={cn('max-w-[82%] rounded-2xl px-3 py-2 text-[12px] leading-relaxed', message.role === 'user' ? 'bg-violet-500 text-white' : 'border border-line bg-white/[0.04] text-primary')}>
              {message.text}
            </div>
            {message.role === 'user' && <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-cyan-500/15 text-cyan-300"><User size={14} /></span>}
          </div>
        ))}
        <div ref={endRef} />
      </div>
      {finished ? (
        <Card className="mt-2 p-4 text-center">
          <p className="text-3xl">{finished.success ? '🎉' : '🤖'}</p>
          <p className="mt-1 text-sm font-bold">{finished.success ? 'Ты его переубедил!' : 'Он остался при своём'}</p>
          <p className="mt-1 text-[10px] text-muted">Убеждение: {finished.persuasionScore}% · +{finished.xp} XP · +{finished.coins} FUN</p>
          <Button className="mt-3" fullWidth onClick={() => void start()} loading={busy} icon={<RotateCcw size={15} />}>Новый диалог</Button>
        </Card>
      ) : (
        <div className="mt-2 flex gap-2">
          <Input
            value={text}
            onChange={(event) => setText(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') void send();
            }}
            placeholder="Твой аргумент…"
            maxLength={400}
            className="h-11"
          />
          <Button className="shrink-0" loading={busy} onClick={() => void send()} icon={<Send size={15} />}>Send</Button>
        </div>
      )}
    </div>
  );
}
