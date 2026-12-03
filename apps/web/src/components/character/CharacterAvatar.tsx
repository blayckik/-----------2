import { useState } from 'react';
import { cn } from '../../lib/utils';

export type CharacterState = 'idle' | 'panic' | 'win' | 'lose';
export type CharacterSize = 'sm' | 'md' | 'lg';

export interface CharacterCosmetics {
  bodyId: string;
  podiumId: string;
  reactionId: string;
}

export type CosmeticLoadout = CharacterCosmetics;

const SIZES: Record<CharacterSize, { width: number; height: number; head: number }> = {
  sm: { width: 54, height: 76, head: 28 },
  md: { width: 82, height: 114, head: 42 },
  lg: { width: 132, height: 184, head: 68 },
};

export function CharacterAvatar({
  user,
  cosmetics,
  size = 'md',
  state = 'idle',
  className,
  onClick,
}: {
  user: { firstName: string; avatarUrl?: string | null };
  cosmetics?: Partial<CharacterCosmetics> | null;
  size?: CharacterSize;
  state?: CharacterState;
  className?: string;
  onClick?: () => void;
}) {
  const [imageFailed, setImageFailed] = useState(false);
  const dims = SIZES[size];
  const bodyId = cosmetics?.bodyId ?? 'default-hoodie';
  const podiumId = cosmetics?.podiumId ?? 'default-shadow';
  const reactionId = cosmetics?.reactionId ?? 'classic';
  const initial = user.firstName.trim().slice(0, 2).toUpperCase() || '?';

  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'relative inline-flex shrink-0 items-end justify-center outline-none',
        state === 'idle' && 'character-idle',
        state === 'panic' && 'character-panic',
        state === 'win' && 'character-win',
        state === 'lose' && 'character-lose',
        className,
      )}
      style={{ width: dims.width, height: dims.height }}
      aria-label={user.firstName}
    >
      <Podium id={podiumId} width={dims.width} height={dims.height} />
      <div className="absolute bottom-[14%] left-1/2 -translate-x-1/2" style={{ width: dims.width * 0.82, height: dims.height * 0.56 }}>
        <Body id={bodyId} />
      </div>
      <div
        className="absolute left-1/2 z-20 -translate-x-1/2 overflow-hidden rounded-full border-2 border-white/80 bg-gradient-to-br from-violet-500 to-cyan-500 shadow-lg"
        style={{ width: dims.head, height: dims.head, bottom: dims.height * 0.48 }}
      >
        {user.avatarUrl && !imageFailed ? (
          <img
            src={user.avatarUrl}
            alt=""
            className="h-full w-full object-cover"
            onError={() => setImageFailed(true)}
          />
        ) : (
          <span className="flex h-full w-full items-center justify-center font-bold text-white" style={{ fontSize: dims.head * 0.36 }}>
            {initial}
          </span>
        )}
      </div>
      {state === 'win' && <WinEffect reactionId={reactionId} headSize={dims.head} />}
      {state === 'panic' && <PanicEffect reactionId={reactionId} />}
      {state === 'lose' && <LoseEffect reactionId={reactionId} />}
    </button>
  );
}

function Podium({ id, width, height }: { id: string; width: number; height: number }) {
  if (id === 'ufo') {
    return (
      <svg className="absolute bottom-0 left-0 z-0" width={width} height={height * 0.4} viewBox="0 0 100 50">
        <ellipse cx="50" cy="38" rx="38" ry="9" fill="#67e8f9" opacity=".25" />
        <ellipse cx="50" cy="30" rx="34" ry="9" fill="#a5f3fc" />
        <ellipse cx="50" cy="26" rx="20" ry="8" fill="#e0f2fe" opacity=".8" />
        <path d="M30 32 L20 50 H80 L70 32" fill="#67e8f9" opacity=".18" />
      </svg>
    );
  }
  if (id === 'hoverboard') {
    return (
      <svg className="absolute bottom-0 left-0 z-0" width={width} height={height * 0.25} viewBox="0 0 100 25">
        <rect x="15" y="10" width="70" height="8" rx="4" fill="#94a3b8" />
        <circle cx="30" cy="19" r="5" fill="#22d3ee" opacity=".7" />
        <circle cx="70" cy="19" r="5" fill="#22d3ee" opacity=".7" />
      </svg>
    );
  }
  if (id === 'cardboard-tank') {
    return (
      <svg className="absolute bottom-0 left-0 z-0" width={width} height={height * 0.3} viewBox="0 0 100 35">
        <rect x="18" y="15" width="60" height="16" rx="2" fill="#b45309" />
        <rect x="28" y="6" width="35" height="12" rx="2" fill="#d97706" />
        <rect x="65" y="8" width="28" height="5" rx="2" fill="#92400e" />
        <circle cx="30" cy="31" r="5" fill="#451a03" /><circle cx="65" cy="31" r="5" fill="#451a03" />
      </svg>
    );
  }
  if (id === 'storm-cloud') {
    return (
      <svg className="absolute bottom-0 left-0 z-0" width={width} height={height * 0.4} viewBox="0 0 100 50">
        <ellipse cx="50" cy="38" rx="35" ry="9" fill="#334155" />
        <circle cx="30" cy="26" r="12" fill="#475569" /><circle cx="50" cy="20" r="16" fill="#64748b" /><circle cx="72" cy="27" r="11" fill="#475569" />
        <path d="M55 30 L45 42 H53 L48 50 L62 36 H54 L60 30Z" fill="#facc15" />
      </svg>
    );
  }
  if (id === 'golden-throne') {
    return (
      <svg className="absolute bottom-0 left-0 z-0" width={width} height={height * 0.35} viewBox="0 0 100 40">
        <rect x="20" y="14" width="60" height="20" rx="3" fill="#eab308" />
        <rect x="16" y="8" width="12" height="26" rx="2" fill="#facc15" />
        <rect x="72" y="8" width="12" height="26" rx="2" fill="#facc15" />
        <circle cx="50" cy="24" r="4" fill="#fef9c3" />
      </svg>
    );
  }
  return (
    <svg className="absolute bottom-0 left-0 z-0" width={width} height={height * 0.2} viewBox="0 0 100 20">
      <ellipse cx="50" cy="13" rx="30" ry="6" fill="#020617" opacity=".55" />
    </svg>
  );
}

function Body({ id }: { id: string }) {
  const colors: Record<string, [string, string]> = {
    'default-hoodie': ['#7c3aed', '#4c1d95'],
    'business-muscle': ['#1e293b', '#0f172a'],
    astronaut: ['#e2e8f0', '#94a3b8'],
    knight: ['#94a3b8', '#475569'],
    hotdog: ['#f59e0b', '#b45309'],
    'cyber-robot': ['#06b6d4', '#1e3a8a'],
    ninja: ['#1f2937', '#0f172a'],
  };
  const [main, dark] = colors[id] ?? colors['default-hoodie'];
  return (
    <svg viewBox="0 0 100 110" className="h-full w-full overflow-visible">
      {id === 'astronaut' && <circle cx="50" cy="38" r="31" fill="#e2e8f0" opacity=".35" />}
      {id === 'knight' && <path d="M24 30 L50 12 L76 30 L70 64 L50 74 L30 64Z" fill="#cbd5e1" opacity=".8" />}
      {id === 'ninja' && <path d="M22 28 Q50 5 78 28 L74 56 Q50 68 26 56Z" fill="#111827" />}
      <path d="M25 34 Q50 22 75 34 L80 88 Q50 100 20 88Z" fill={main} />
      <path d="M25 34 Q50 22 75 34 L74 52 Q50 60 26 52Z" fill={dark} opacity=".7" />
      <path d="M18 44 Q10 68 22 84" stroke={main} strokeWidth="12" strokeLinecap="round" fill="none" />
      <path d="M82 44 Q90 68 78 84" stroke={main} strokeWidth="12" strokeLinecap="round" fill="none" />
      <path d="M38 88 L36 108 M62 88 L64 108" stroke={dark} strokeWidth="14" strokeLinecap="round" />
      {id === 'business-muscle' && <path d="M50 50 L42 78 L58 78Z" fill="#f43f5e" />}
      {id === 'hotdog' && <path d="M35 45 Q50 33 65 45 Q70 70 50 78 Q30 70 35 45Z" fill="#fef3c7" />}
      {id === 'cyber-robot' && <><circle cx="50" cy="60" r="10" fill="#22d3ee" opacity=".6" /><path d="M34 70 H66" stroke="#22d3ee" strokeWidth="4" /></>}
      {id === 'ninja' && <rect x="40" y="60" width="20" height="4" rx="2" fill="#dc2626" />}
    </svg>
  );
}

function WinEffect({ reactionId, headSize }: { reactionId: string; headSize: number }) {
  if (reactionId === 'anime-drama') {
    return <span className="absolute -top-2 left-1/2 z-30 -translate-x-1/2 text-2xl animate-pulse">⚡</span>;
  }
  if (reactionId === 'pixel-art') {
    return <span className="absolute -top-1 left-1/2 z-30 -translate-x-1/2 font-mono text-xl text-yellow-300">+100</span>;
  }
  return (
    <svg className="absolute left-1/2 z-30 -translate-x-1/2" style={{ bottom: headSize * 1.05, width: headSize * 1.15 }} viewBox="0 0 100 30">
      <path d="M8 10 H92 L84 22 Q50 30 16 22Z" fill="#020617" />
      <path d="M16 10 H42 L36 22 H18Z" fill="#111827" opacity=".8" />
    </svg>
  );
}

function PanicEffect({ reactionId }: { reactionId: string }) {
  return (
    <>
      <span className="absolute -right-1 top-1 z-30 text-sm animate-bounce">💧</span>
      <span className="absolute -left-1 top-3 z-30 text-xs animate-pulse">💧</span>
      {reactionId === 'anime-drama' && <span className="absolute -top-2 left-1/2 -translate-x-1/2 text-lg">⚡</span>}
    </>
  );
}

function LoseEffect({ reactionId }: { reactionId: string }) {
  return (
    <span className="absolute bottom-2 left-1/2 z-30 -translate-x-1/2 text-xl">
      {reactionId === 'pixel-art' ? '💀' : reactionId === 'anime-drama' ? '😭' : '🪦'}
    </span>
  );
}
