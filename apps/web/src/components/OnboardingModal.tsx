import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, Gamepad2, Sparkles, UserRound } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { api } from '../lib/api';
import { Button } from './ui';

const STEPS = [
  {
    icon: <Sparkles size={34} />,
    title: 'Р”РѕР±СЂРѕ РїРѕР¶Р°Р»РѕРІР°С‚СЊ РІ FUNBOX',
    text: 'РРіСЂС‹, РґСЂСѓР·СЊСЏ, РєР»Р°РЅ, РїРёС‚РѕРјРµС† Рё СЃРІРѕСЏ РєРѕРјРЅР°С‚Р° вЂ” РІСЃС‘ РІРЅСѓС‚СЂРё Telegram.',
    action: 'РџРѕРµС…Р°Р»Рё',
  },
  {
    icon: <Gamepad2 size={34} />,
    title: 'РЎС‹РіСЂР°Р№ РїРµСЂРІС‹Р№ РјР°С‚С‡',
    text: '16 РёРіСЂ: РІРёРєС‚РѕСЂРёРЅС‹, РњР°С„РёСЏ, Spy, Word Bomb Рё СЃРѕР»Рѕ-СЂРµР¶РёРјС‹. Р—Р° РїРѕР±РµРґС‹ РґР°СЋС‚ XP Рё FUN Coins.',
    action: 'Р’С‹Р±СЂР°С‚СЊ РёРіСЂСѓ',
  },
  {
    icon: <UserRound size={34} />,
    title: 'РЎРѕР·РґР°Р№ СЃРІРѕР№ РѕР±СЂР°Р·',
    text: 'РљРѕСЃС‚СЋРјС‹, СЂРµР°РєС†РёРё, РїРёС‚РѕРјС†С‹ Рё РєРѕРјРЅР°С‚Р°. Р’СЃС‘ РїРѕРєСѓРїР°РµС‚СЃСЏ Р·Р° РёРіСЂРѕРІС‹Рµ FUN Coins.',
    action: 'Р’ FUNBOX',
  },
];

export function OnboardingModal() {
  const { me, refreshMe } = useAuth();
  const navigate = useNavigate();
  const [step, setStep] = useState(0);
  const [busy, setBusy] = useState(false);
  const [closed, setClosed] = useState(false);

  if (!me || !me.profile || me.profile.onboardingCompleted || closed) return null;

  async function finish(target?: string) {
    setBusy(true);
    try {
      await api.post('/me/onboarding');
      await refreshMe();
      setClosed(true);
      if (target) navigate(target);
    } finally {
      setBusy(false);
    }
  }

  const current = STEPS[step];
  return (
    <div className="fixed inset-0 z-[90] flex items-end justify-center bg-black/70 p-4 backdrop-blur-sm">
      <div className="w-full max-w-md overflow-hidden rounded-[30px] border border-violet-400/25 bg-[#0d0b17] p-6 shadow-2xl">
        <div className="flex justify-center gap-1.5">
          {STEPS.map((_, index) => (
            <span key={index} className={index === step ? 'h-1.5 w-6 rounded-full bg-violet-400' : 'h-1.5 w-1.5 rounded-full bg-white/20'} />
          ))}
        </div>
        <div className="mt-6 flex justify-center text-violet-300">{current.icon}</div>
        <h2 className="mt-3 text-center font-display text-xl font-semibold text-white">{current.title}</h2>
        <p className="mt-2 text-center text-xs leading-relaxed text-muted">{current.text}</p>
        <Button
          className="mt-6"
          fullWidth
          size="lg"
          loading={busy}
          onClick={() => {
            if (step === 1) {
              void finish('/games');
              return;
            }
            if (step === 2) {
              void finish('/');
              return;
            }
            setStep(1);
          }}
          icon={<ArrowRight size={16} />}
        >
          {current.action}
        </Button>
        <button type="button" onClick={() => void finish('/')} className="mt-3 w-full text-center text-[10px] text-muted">
          РџСЂРѕРїСѓСЃС‚РёС‚СЊ
        </button>
      </div>
    </div>
  );
}

