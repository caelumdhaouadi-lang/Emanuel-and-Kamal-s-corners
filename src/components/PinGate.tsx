import React, { useRef, useState } from 'react';
import { ArrowRight, Delete, Lock } from 'lucide-react';
import { GlitterField } from './Atmosphere';

const PASSCODE = '2611';
const KEYPAD = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];

export function PinGate({ onUnlock }: { onUnlock: () => void }) {
  const [pin, setPin] = useState('');
  const [shaking, setShaking] = useState(false);
  const [exiting, setExiting] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const triggerShake = () => {
    setShaking(true);
    window.setTimeout(() => {
      setShaking(false);
      setPin('');
    }, 380);
  };

  const tryVerify = (nextPin: string) => {
    if (nextPin.length !== 4) return;
    if (nextPin === PASSCODE) {
      setExiting(true);
      window.setTimeout(() => onUnlock(), 180);
    } else {
      triggerShake();
    }
  };

  const appendDigit = (digit: string) => {
    if (exiting || shaking || pin.length >= 4) return;
    const next = pin + digit;
    setPin(next);
    tryVerify(next);
  };

  return (
    <div className="canvas-lavender relative flex min-h-screen items-center justify-center overflow-hidden px-4 py-10">
      <GlitterField variant="silver" density="rich" />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute left-1/2 top-1/2 h-96 w-96 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white/45 blur-3xl"
      />
      <main
        className={`relative z-10 w-full max-w-sm rounded-[2.25rem] border border-[#c4a7f5]/65 bg-white/75 px-7 py-9 text-center shadow-[0_28px_70px_-24px_rgba(109,68,184,0.3)] backdrop-blur-lg transition-all duration-200 sm:px-9 sm:py-10 ${
          exiting ? 'scale-[0.98] opacity-0' : 'scale-100 opacity-100'
        } ${shaking ? 'animate-pin-shake border-[#e11d48]/45' : ''}`}
      >
        <div
          aria-hidden="true"
          className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-[#c4a7f5]/65 bg-gradient-to-br from-white via-[#f5efff] to-[#e9dbff] text-[#6d45b5] shadow-xs"
        >
          <Lock className="h-5 w-5" />
        </div>
        <h1 className="font-display mt-5 text-3xl font-medium tracking-tight text-[#362157] sm:text-4xl">
          Enter password
        </h1>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (exiting || shaking) return;
            if (pin === PASSCODE) {
              setExiting(true);
              window.setTimeout(() => onUnlock(), 180);
            } else {
              triggerShake();
            }
          }}
          className="mt-6"
        >
          <div
            onClick={() => inputRef.current?.focus()}
            className="relative mx-auto flex max-w-[230px] cursor-text items-center justify-center gap-3"
          >
            <input
              ref={inputRef}
              type="password"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={4}
              value={pin}
              onChange={(e) => {
                if (exiting || shaking) return;
                const clean = e.target.value.replace(/\D/g, '').slice(0, 4);
                setPin(clean);
                tryVerify(clean);
              }}
              aria-label="Enter password"
              className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
            />
            {[0, 1, 2, 3].map((idx) => {
              const filled = idx < pin.length;
              const active = idx === pin.length && !shaking;
              return (
                <div
                  key={idx}
                  className={`flex h-12 w-12 items-center justify-center rounded-2xl border transition-all duration-150 ${
                    shaking
                      ? 'border-[#e11d48]/55 bg-[#fff1f2]/85'
                      : filled
                        ? 'border-[#8b5cf6]/70 bg-[#f5efff] shadow-[0_6px_16px_-10px_rgba(109,68,184,0.45)]'
                        : active
                          ? 'border-[#8b5cf6]/80 bg-white ring-2 ring-[#c4b5fd]/55'
                          : 'border-[#d4c0fa]/70 bg-white/80'
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className={`h-2.5 w-2.5 rounded-full transition-transform duration-150 ${
                      filled ? 'scale-100 bg-[#5b349e]' : 'scale-50 bg-[#c4b5fd]/45'
                    }`}
                  />
                </div>
              );
            })}
          </div>
          <div className="mx-auto mt-6 grid max-w-[230px] grid-cols-3 gap-2.5">
            {KEYPAD.map((digit) => (
              <button
                key={digit}
                type="button"
                onClick={() => appendDigit(digit)}
                className="font-display flex h-12 cursor-pointer items-center justify-center rounded-2xl border border-[#d6c4fb]/65 bg-white/80 text-xl font-medium text-[#3b2263] tabular-nums shadow-2xs transition-all duration-150 hover:border-[#a78bfa]/80 hover:bg-[#f6f0ff] active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8b5cf6]"
              >
                {digit}
              </button>
            ))}
            <button
              type="button"
              onClick={() => {
                if (!exiting && !shaking && pin.length > 0) {
                  setPin((prev) => prev.slice(0, -1));
                }
              }}
              aria-label="Delete"
              className="flex h-12 cursor-pointer items-center justify-center rounded-2xl border border-[#d6c4fb]/55 bg-white/60 text-[#6d45b5] transition-all duration-150 hover:bg-[#f6f0ff] active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8b5cf6]"
            >
              <Delete className="h-4 w-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => appendDigit('0')}
              className="font-display flex h-12 cursor-pointer items-center justify-center rounded-2xl border border-[#d6c4fb]/65 bg-white/80 text-xl font-medium text-[#3b2263] tabular-nums shadow-2xs transition-all duration-150 hover:border-[#a78bfa]/80 hover:bg-[#f6f0ff] active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8b5cf6]"
            >
              0
            </button>
            <button
              type="submit"
              aria-label="Submit"
              className="flex h-12 cursor-pointer items-center justify-center rounded-2xl border border-[#9f7aea]/70 bg-gradient-to-br from-[#ede2ff] to-[#dcc6ff] text-[#3b2263] shadow-xs transition-all duration-150 hover:from-[#e6d6ff] hover:to-[#d0b4ff] active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8b5cf6]"
            >
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </form>
      </main>
    </div>
  );
}
