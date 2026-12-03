import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, RotateCcw } from 'lucide-react';
import { api, getErrorMessage } from '../lib/api';
import { useToast } from '../context/ToastContext';
import { haptic } from '../lib/telegram';
import { cn } from '../lib/utils';
import { Badge, Button, Card } from '../components/ui';

interface Point { x: number; y: number }

function polygonArea(points: Point[]) {
  let area = 0;
  for (let i = 0; i < points.length; i += 1) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    area += a.x * b.y - b.x * a.y;
  }
  return Math.abs(area) / 2;
}

function clipPolygon(points: Point[], line: [Point, Point], keep: 1 | -1) {
  const [a, b] = line;
  const side = (p: Point) => (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
  const output: Point[] = [];
  for (let i = 0; i < points.length; i += 1) {
    const current = points[i];
    const next = points[(i + 1) % points.length];
    const dc = side(current) * keep;
    const dn = side(next) * keep;
    if (dc >= 0) output.push(current);
    if ((dc >= 0) !== (dn >= 0)) {
      const t = dc / (dc - dn);
      output.push({ x: current.x + (next.x - current.x) * t, y: current.y + (next.y - current.y) * t });
    }
  }
  return output;
}

export function EyeTestPage() {
  const navigate = useNavigate();
  const toast = useToast();
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [round, setRound] = useState(0);
  const [scores, setScores] = useState<number[]>([]);
  const [result, setResult] = useState<{ average: number; xp: number; coins: number } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const tg = (window as unknown as { Telegram?: { WebApp?: { disableVerticalSwipes?: () => void; enableVerticalSwipes?: () => void } } }).Telegram?.WebApp;
    tg?.disableVerticalSwipes?.();
    void (async () => {
      try {
        const data = (await api.post('/solo/quick/start', { game: 'eye-test' })).data.data as { sessionId: string };
        setSessionId(data.sessionId);
      } catch (error) {
        toast.error(getErrorMessage(error));
      }
    })();
    return () => tg?.enableVerticalSwipes?.();
  }, [toast]);

  async function finishRound(accuracy: number) {
    const next = [...scores, accuracy];
    setScores(next);
    if (next.length < 3) {
      setRound((value) => value + 1);
      return;
    }
    const average = next.reduce((sum, value) => sum + value, 0) / next.length;
    setRound(3);
    if (!sessionId) return;
    setBusy(true);
    try {
      const data = (await api.post('/solo/quick/finish', {
        sessionId,
        score: Math.round(average * 10),
        details: { rounds: next.map((value) => Number(value.toFixed(1))) },
      })).data.data as { xp: number; coins: number };
      setResult({ average, xp: data.xp, coins: data.coins });
      haptic(average >= 90 ? 'success' : 'light');
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  function restart() {
    setScores([]);
    setRound(0);
    setResult(null);
    void (async () => {
      try {
        const data = (await api.post('/solo/quick/start', { game: 'eye-test' })).data.data as { sessionId: string };
        setSessionId(data.sessionId);
      } catch (error) {
        toast.error(getErrorMessage(error));
      }
    })();
  }

  if (result) {
    return (
      <div className="px-4 pb-8 pt-4">
        <button type="button" onClick={() => navigate('/games')} className="mb-4 flex h-9 w-9 items-center justify-center rounded-xl border border-line"><ArrowLeft size={18} /></button>
        <Card className="p-6 text-center" glow>
          <span className="text-5xl">👁️</span>
          <h1 className="mt-3 font-display text-2xl font-semibold">Средняя точность</h1>
          <p className="mt-1 font-display text-4xl font-bold text-cyan-300">{result.average.toFixed(1)}%</p>
          <p className="mt-2 text-[11px] text-muted">+{result.xp} XP · +{result.coins} FUN Coins</p>
          <Button className="mt-5" fullWidth loading={busy} onClick={restart} icon={<RotateCcw size={15} />}>Пройти ещё раз</Button>
        </Card>
      </div>
    );
  }

  return (
    <div className="px-4 pb-6 pt-3">
      <div className="mb-3 flex items-center justify-between">
        <button type="button" onClick={() => navigate('/games')} className="flex h-9 w-9 items-center justify-center rounded-xl border border-line"><ArrowLeft size={18} /></button>
        <Badge tone="sky">{round < 3 ? `${round + 1} / 3` : 'Результат'}</Badge>
      </div>
      {round === 0 && <CircleRound onDone={finishRound} />}
      {round === 1 && <BisectRound onDone={finishRound} />}
      {round === 2 && <BlindTimerRound onDone={finishRound} />}
      {scores.length > 0 && (
        <div className="mt-3 flex justify-center gap-2">
          {scores.map((value, index) => (
            <span key={index} className="rounded-full border border-line px-2 py-1 text-[10px] text-muted">{value.toFixed(1)}%</span>
          ))}
        </div>
      )}
    </div>
  );
}

function CircleRound({ onDone }: { onDone: (accuracy: number) => void }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const pointsRef = useRef<Point[]>([]);
  const [drawing, setDrawing] = useState(false);
  const [accuracy, setAccuracy] = useState<number | null>(null);

  function point(event: React.PointerEvent<HTMLCanvasElement>) {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    return { x: ((event.clientX - rect.left) / rect.width) * 320, y: ((event.clientY - rect.top) / rect.height) * 320 };
  }

  function redraw(ideal?: { cx: number; cy: number; radius: number }) {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    ctx.clearRect(0, 0, 320, 320);
    ctx.strokeStyle = 'rgba(148,163,184,.25)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(160, 160, 120, 0, Math.PI * 2);
    ctx.stroke();
    const points = pointsRef.current;
    if (points.length > 1) {
      ctx.strokeStyle = '#22d3ee';
      ctx.lineWidth = 3;
      ctx.beginPath();
      points.forEach((p, index) => (index === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
      ctx.stroke();
    }
    if (ideal) {
      ctx.setLineDash([6, 6]);
      ctx.strokeStyle = '#a78bfa';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(ideal.cx, ideal.cy, ideal.radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }

  function release() {
    if (!drawing) return;
    setDrawing(false);
    const points = pointsRef.current;
    if (points.length < 12) {
      setAccuracy(null);
      return;
    }
    const cx = points.reduce((sum, p) => sum + p.x, 0) / points.length;
    const cy = points.reduce((sum, p) => sum + p.y, 0) / points.length;
    const radii = points.map((p) => Math.hypot(p.x - cx, p.y - cy));
    const radius = radii.reduce((sum, value) => sum + value, 0) / radii.length;
    const variance = radii.reduce((sum, value) => sum + (value - radius) ** 2, 0) / radii.length;
    const std = Math.sqrt(variance);
    const closure = Math.hypot(points[0].x - points[points.length - 1].x, points[0].y - points[points.length - 1].y);
    const score = Math.max(0, Math.min(100, 100 - (std / Math.max(1, radius)) * 100 - (closure / Math.max(1, radius)) * 18));
    setAccuracy(score);
    redraw({ cx, cy, radius });
    haptic(score >= 85 ? 'success' : 'light');
  }

  return (
    <div>
      <div className="text-center">
        <p className="text-sm font-semibold">Идеальный круг</p>
        <p className="mt-1 text-[11px] text-muted">Нарисуй круг одним движением. Не отрывай палец.</p>
      </div>
      <canvas
        ref={canvasRef}
        width={320}
        height={320}
        className="mx-auto mt-4 aspect-square w-full max-w-[320px] touch-none rounded-[28px] border border-cyan-400/20 bg-[#07111d]"
        style={{ touchAction: 'none' }}
        onPointerDown={(event) => {
          event.currentTarget.setPointerCapture(event.pointerId);
          const p = point(event);
          if (!p) return;
          pointsRef.current = [p];
          setDrawing(true);
          setAccuracy(null);
          redraw();
        }}
        onPointerMove={(event) => {
          if (!drawing) return;
          const p = point(event);
          if (!p) return;
          pointsRef.current.push(p);
          redraw();
        }}
        onPointerUp={release}
        onPointerCancel={release}
      />
      {accuracy !== null ? (
        <div className="mt-4 text-center">
          <p className="font-display text-2xl font-bold text-cyan-300">{accuracy.toFixed(1)}%</p>
          <p className="text-[10px] text-muted">Пунктир — идеальная окружность</p>
          <Button className="mt-3" fullWidth onClick={() => onDone(accuracy)}>Следующий раунд</Button>
        </div>
      ) : (
        <p className="mt-4 text-center text-[10px] text-muted">Обведи круг по пунктирной подсказке</p>
      )}
    </div>
  );
}

function BisectRound({ onDone }: { onDone: (accuracy: number) => void }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const lineRef = useRef<[Point, Point] | null>(null);
  const [drawing, setDrawing] = useState(false);
  const [accuracy, setAccuracy] = useState<number | null>(null);
  const polygon = useRef<Point[]>(
    Array.from({ length: 6 }, (_, index) => {
      const angle = (Math.PI * 2 * index) / 6;
      const radius = 105 + (index % 2) * 22;
      return { x: 160 + Math.cos(angle) * radius, y: 160 + Math.sin(angle) * radius };
    }),
  );

  useEffect(() => {
    draw();
  });

  function point(event: React.PointerEvent<HTMLCanvasElement>) {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    return { x: ((event.clientX - rect.left) / rect.width) * 320, y: ((event.clientY - rect.top) / rect.height) * 320 };
  }

  function draw() {
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, 320, 320);
    ctx.beginPath();
    polygon.current.forEach((p, index) => (index === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
    ctx.closePath();
    ctx.fillStyle = 'rgba(34,211,238,.12)';
    ctx.fill();
    ctx.strokeStyle = '#22d3ee';
    ctx.lineWidth = 2;
    ctx.stroke();
    const line = lineRef.current;
    if (line) {
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(line[0].x, line[0].y);
      ctx.lineTo(line[1].x, line[1].y);
      ctx.stroke();
    }
  }

  function finish() {
    const line = lineRef.current;
    if (!line || !drawing) return;
    setDrawing(false);
    const left = clipPolygon(polygon.current, line, 1);
    const right = clipPolygon(polygon.current, line, -1);
    const total = polygonArea(polygon.current);
    const a = polygonArea(left);
    const b = polygonArea(right);
    if (total === 0) return;
    const accuracyValue = Math.max(0, 100 - (Math.abs(a - b) / total) * 100);
    setAccuracy(accuracyValue);
    draw();
    haptic(accuracyValue >= 90 ? 'success' : 'light');
  }

  return (
    <div>
      <div className="text-center">
        <p className="text-sm font-semibold">Ровно пополам</p>
        <p className="mt-1 text-[11px] text-muted">Проведи линию, которая делит фигуру на две равные части.</p>
      </div>
      <canvas
        ref={canvasRef}
        width={320}
        height={320}
        className="mx-auto mt-4 aspect-square w-full max-w-[320px] touch-none rounded-[28px] border border-cyan-400/20 bg-[#07111d]"
        style={{ touchAction: 'none' }}
        onPointerDown={(event) => {
          event.currentTarget.setPointerCapture(event.pointerId);
          const p = point(event);
          if (!p) return;
          lineRef.current = [p, p];
          setDrawing(true);
          setAccuracy(null);
          draw();
        }}
        onPointerMove={(event) => {
          if (!drawing) return;
          const p = point(event);
          if (!p || !lineRef.current) return;
          lineRef.current = [lineRef.current[0], p];
          draw();
        }}
        onPointerUp={finish}
        onPointerCancel={finish}
      />
      {accuracy !== null ? (
        <div className="mt-4 text-center">
          <p className="font-display text-2xl font-bold text-cyan-300">{accuracy.toFixed(1)}%</p>
          <Button className="mt-3" fullWidth onClick={() => onDone(accuracy)}>Следующий раунд</Button>
        </div>
      ) : (
        <p className="mt-4 text-center text-[10px] text-muted">Линия может выходить за фигуру</p>
      )}
    </div>
  );
}

function BlindTimerRound({ onDone }: { onDone: (accuracy: number) => void }) {
  const [running, setRunning] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [result, setResult] = useState<{ elapsed: number; accuracy: number } | null>(null);
  const startedRef = useRef(0);

  useEffect(() => {
    if (!running) return;
    const update = () => setElapsed(Date.now() - startedRef.current);
    update();
    const timer = window.setInterval(update, 40);
    const hideTimer = window.setTimeout(() => setHidden(true), 3000);
    return () => {
      window.clearInterval(timer);
      window.clearTimeout(hideTimer);
    };
  }, [running]);

  function stop() {
    if (!running || result) return;
    const value = Date.now() - startedRef.current;
    const accuracy = Math.max(0, 100 - Math.abs(value - 10_000) / 100);
    setElapsed(value);
    setResult({ elapsed: value, accuracy });
    setRunning(false);
    haptic(accuracy >= 98 ? 'success' : 'light');
  }

  return (
    <div>
      <div className="text-center">
        <p className="text-sm font-semibold">Слепой секундомер</p>
        <p className="mt-1 text-[11px] text-muted">Цифры исчезнут через 3 секунды. Нажми «Стоп» ровно на 10.00.</p>
      </div>
      <div className={cn('mt-5 rounded-[30px] border border-cyan-400/25 bg-gradient-to-b from-cyan-500/15 to-indigo-950/20 p-8 text-center', hidden && !result && 'bg-black/30')}>
        <p className="font-display text-5xl font-bold tabular-nums text-white">
          {running && !hidden ? (elapsed / 1000).toFixed(2) : result ? (result.elapsed / 1000).toFixed(2) : '0.00'}
        </p>
        <p className="mt-2 text-[10px] text-muted">{hidden && !result ? 'Отсчёт продолжается…' : 'секунд'}</p>
      </div>
      {result ? (
        <div className="mt-4 text-center">
          <p className="text-sm font-semibold">Отклонение: {(Math.abs(result.elapsed - 10_000) / 1000).toFixed(2)} сек</p>
          <p className="font-display text-2xl font-bold text-cyan-300">{result.accuracy.toFixed(1)}%</p>
          <Button className="mt-3" fullWidth onClick={() => onDone(result.accuracy)}>Показать результат</Button>
        </div>
      ) : (
        <Button
          className="mt-4"
          fullWidth
          size="lg"
          variant={running ? 'danger' : 'primary'}
          onClick={() => {
            if (!running) {
              startedRef.current = Date.now();
              setElapsed(0);
              setHidden(false);
              setRunning(true);
              setResult(null);
            } else stop();
          }}
        >
          {running ? 'Стоп' : 'Запустить таймер'}
        </Button>
      )}
    </div>
  );
}
