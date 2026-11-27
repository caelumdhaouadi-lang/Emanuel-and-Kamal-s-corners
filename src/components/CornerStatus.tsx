import React, { useEffect, useState } from 'react';
import {
  BedDouble,
  BookOpen,
  Check,
  Coffee,
  Footprints,
  Headphones,
  Heart,
  LogIn,
  Moon,
  Pencil,
  Sparkles,
  X,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import { signInWithRedirect() } from 'firebase/auth';
import { doc, onSnapshot, serverTimestamp, setDoc } from 'firebase/firestore';
import { auth, db, googleProvider, handleFirestoreError, OperationType } from '../lib/firebase';
import type { CornerKey } from '../types/app';

const MAX_STATUS_LEN = 140;

const MOOD_PRESETS = [
  { key: 'calm', label: 'Calm', Icon: Sparkles },
  { key: 'missing_you', label: 'Missing you', Icon: Heart },
  { key: 'cozy', label: 'Cozy', Icon: Coffee },
  { key: 'studying', label: 'Studying', Icon: BookOpen },
  { key: 'listening', label: 'Listening', Icon: Headphones },
  { key: 'resting', label: 'Resting', Icon: Moon },
  { key: 'out_walking', label: 'Out walking', Icon: Footprints },
  { key: 'asleep', label: 'Asleep', Icon: BedDouble },
] as const;

const VALID_MOODS = new Set<string>(['', ...MOOD_PRESETS.map((m) => m.key)]);

export function CornerStatus({
  corner,
  user,
  authReady,
}: {
  corner: CornerKey;
  user: User | null;
  authReady: boolean;
}) {
  const isKamal = corner === 'kamal';
  const [text, setText] = useState('');
  const [mood, setMood] = useState('');
  const [editing, setEditing] = useState(false);
  const [moodOpen, setMoodOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const [saving, setSaving] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const isVerified = Boolean(user && user.emailVerified);

  useEffect(() => {
    setEditing(false);
    setMoodOpen(false);
    setErrorMsg(null);
    if (!authReady || !user) {
      setText('');
      setMood('');
      return;
    }

    const ref = doc(db, 'cornerStatuses', corner);
    const unsub = onSnapshot(
      ref,
      (snap) => {
        if (snap.exists()) {
          const data = snap.data();
          setText(typeof data.text === 'string' ? data.text : '');
          const nextMood = typeof data.mood === 'string' && VALID_MOODS.has(data.mood) ? data.mood : '';
          setMood(nextMood);
        } else {
          setText('');
          setMood('');
        }
      },
      (err) => {
        handleFirestoreError(err, OperationType.GET, `cornerStatuses/${corner}`);
      }
    );
    return () => unsub();
  }, [corner, authReady, user]);

  const handleSignIn = async () => {
    setErrorMsg(null);
    setSigningIn(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch {
      setErrorMsg('Sign-in was cancelled or blocked. Please try again.');
    } finally {
      setSigningIn(false);
    }
  };

  const persistStatus = async (nextText: string, nextMood: string): Promise<boolean> => {
    if (!user || !isVerified || saving) return false;
    const cleanText = nextText.trim().slice(0, MAX_STATUS_LEN);
    const cleanAuthorName =
      (user.displayName?.trim() || user.email?.split('@')[0] || 'Partner').slice(0, 80) || 'Partner';

    setSaving(true);
    setErrorMsg(null);
    try {
      await setDoc(doc(db, 'cornerStatuses', corner), {
        corner,
        text: cleanText,
        mood: VALID_MOODS.has(nextMood) ? nextMood : '',
        authorUid: user.uid,
        authorName: cleanAuthorName,
        visibility: 'shared',
        updatedAt: serverTimestamp(),
      });
      return true;
    } catch (err) {
      if (err instanceof Error && err.message.includes('Quota exceeded')) {
        setErrorMsg('Daily database quota exceeded. Please try again tomorrow.');
      } else {
        setErrorMsg('Could not update status right now.');
        try {
          handleFirestoreError(err, OperationType.WRITE, `cornerStatuses/${corner}`);
        } catch {
          // error logged above
        }
      }
      return false;
    } finally {
      setSaving(false);
    }
  };

  const handleSaveText = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const ok = await persistStatus(draft, mood);
    if (ok) setEditing(false);
  };

  const handleSelectMood = async (key: string) => {
    const nextMood = mood === key ? '' : key;
    const ok = await persistStatus(text, nextMood);
    if (ok) setMoodOpen(false);
  };

  const activeMood = MOOD_PRESETS.find((m) => m.key === mood) ?? null;

  const theme = isKamal
    ? {
        text: 'text-[#5b3549] dark:text-[#edd5e2]',
        placeholder: 'text-[#6b4457]/75 dark:text-[#d1a7bc]/70',
        input:
          'border-[#94a3b8]/55 bg-white/85 text-[#2c1421] placeholder:text-[#6b4457]/55 focus:border-[#64748b] dark:border-[#cbd5e1]/40 dark:bg-[#170a12]/85 dark:text-[#fcebf3] dark:placeholder:text-[#d1a7bc]/55 dark:focus:border-[#e2e8f0]',
        btn:
          'border-[#94a3b8]/50 bg-white/80 text-[#334155] hover:bg-[#f1f5f9] dark:border-[#cbd5e1]/35 dark:bg-[#2c1421]/85 dark:text-[#e2e8f0] dark:hover:bg-[#3b1c2f]',
        pill:
          'border-[#94a3b8]/45 bg-white/75 text-[#4a2638] hover:border-[#64748b]/70 hover:bg-white dark:border-[#cbd5e1]/30 dark:bg-[#24101c]/80 dark:text-[#f8dce9] dark:hover:border-[#e2e8f0]/60',
        pillActive:
          'border-[#64748b] bg-[#fce7f3] text-[#2c1421] ring-1 ring-[#94a3b8]/50 dark:border-[#e2e8f0] dark:bg-[#3b1c2f] dark:text-white',
        panel:
          'border-[#94a3b8]/45 bg-[#fff9fc]/92 dark:border-[#cbd5e1]/30 dark:bg-[#1f0d18]/92',
      }
    : {
        text: 'text-[#283c63] dark:text-[#d6e0f5]',
        placeholder: 'text-[#42567a]/75 dark:text-[#b2c2e0]/70',
        input:
          'border-[#c6a154]/55 bg-white/85 text-[#131f38] placeholder:text-[#42567a]/55 focus:border-[#b6892b] dark:border-[#f5df9c]/40 dark:bg-[#071022]/85 dark:text-[#f8f1dc] dark:placeholder:text-[#b2c2e0]/55 dark:focus:border-[#f5df9c]',
        btn:
          'border-[#c6a154]/50 bg-white/80 text-[#6e4e12] hover:bg-[#fef9e7] dark:border-[#f5df9c]/35 dark:bg-[#112244]/85 dark:text-[#f5df9c] dark:hover:bg-[#18305e]',
        pill:
          'border-[#c6a154]/45 bg-white/75 text-[#223254] hover:border-[#b6892b]/70 hover:bg-white dark:border-[#f5df9c]/30 dark:bg-[#0b162e]/80 dark:text-[#f8f1dc] dark:hover:border-[#f5df9c]/60',
        pillActive:
          'border-[#b6892b] bg-[#fef9e7] text-[#131f38] ring-1 ring-[#c6a154]/50 dark:border-[#f5df9c] dark:bg-[#16294f] dark:text-[#fff3cf]',
        panel:
          'border-[#c6a154]/45 bg-[#f7fbff]/92 dark:border-[#f5df9c]/30 dark:bg-[#0b162e]/92',
      };

  if (!authReady) {
    return <p className={`mt-4 text-sm italic ${theme.placeholder}`}>Connecting to your shared corner…</p>;
  }

  if (!isVerified) {
    return (
      <div className="mt-4 flex flex-col items-center gap-2.5">
        <p className={`text-xs ${theme.placeholder}`}>
          Sign in with Google to view or leave a quiet status here.
        </p>
        <button
          type="button"
          onClick={() => void handleSignIn()}
          disabled={signingIn}
          className={`inline-flex cursor-pointer items-center gap-1.5 rounded-xl border px-3.5 py-1.5 text-xs font-medium transition-colors ${theme.btn}`}
        >
          <LogIn className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{signingIn ? 'Signing in…' : 'Sign in with Google'}</span>
        </button>
        {errorMsg && <p className="text-xs text-rose-600 dark:text-rose-300">{errorMsg}</p>}
      </div>
    );
  }

  return (
    <div className="mt-4 flex flex-col items-center">
      {!editing ? (
        <div className="flex flex-wrap items-center justify-center gap-2">
          {activeMood && (
            <button
              type="button"
              onClick={() => setMoodOpen((o) => !o)}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-xl border px-2.5 py-1 text-xs font-medium transition-colors ${theme.pillActive}`}
              title="Change mood"
            >
              <activeMood.Icon className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{activeMood.label}</span>
            </button>
          )}
          <p className={`text-sm sm:text-base ${text ? theme.text : `italic ${theme.placeholder}`}`}>
            {text || 'Leave a quiet thought or mood…'}
          </p>
          <div className="inline-flex items-center gap-1">
            <button
              type="button"
              onClick={() => {
                setDraft(text);
                setErrorMsg(null);
                setEditing(true);
              }}
              aria-label="Edit corner status"
              title="Edit status"
              className={`inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border transition-colors ${theme.btn}`}
            >
              <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            {!activeMood && (
              <button
                type="button"
                onClick={() => setMoodOpen((o) => !o)}
                aria-expanded={moodOpen}
                aria-label="Choose mood"
                title="Choose mood"
                className={`inline-flex h-7 cursor-pointer items-center gap-1 rounded-lg border px-2 text-xs font-medium transition-colors ${theme.btn}`}
              >
                <Sparkles className="h-3 w-3" aria-hidden="true" />
                <span>Mood</span>
              </button>
            )}
          </div>
        </div>
      ) : (
        <form onSubmit={(e) => void handleSaveText(e)} className="mt-1 flex w-full max-w-md items-center gap-2">
          <input
            type="text"
            maxLength={MAX_STATUS_LEN}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="A quiet note for right now…"
            aria-label="Corner status text"
            autoFocus
            className={`flex-1 rounded-xl border px-3 py-1.5 text-sm focus:outline-none ${theme.input}`}
          />
          <button
            type="submit"
            disabled={saving}
            aria-label="Save status"
            className={`inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-xl border transition-colors disabled:opacity-50 ${theme.btn}`}
          >
            <Check className="h-4 w-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => {
              setEditing(false);
              setErrorMsg(null);
            }}
            aria-label="Cancel status edit"
            className={`inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-xl border transition-colors ${theme.btn}`}
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </form>
      )}

      {moodOpen && (
        <div
          className={`mt-3 flex flex-wrap items-center justify-center gap-1.5 rounded-2xl border px-3 py-2.5 backdrop-blur-md ${theme.panel}`}
          role="group"
          aria-label="Select mood"
        >
          {MOOD_PRESETS.map(({ key, label, Icon }) => {
            const selected = mood === key;
            return (
              <button
                key={key}
                type="button"
                disabled={saving}
                onClick={() => void handleSelectMood(key)}
                aria-pressed={selected}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-xl border px-2.5 py-1 text-xs font-medium transition-colors disabled:opacity-50 ${
                  selected ? theme.pillActive : theme.pill
                }`}
              >
                <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{label}</span>
              </button>
            );
          })}
        </div>
      )}

      {errorMsg && <p className="mt-2 text-xs text-rose-600 dark:text-rose-300">{errorMsg}</p>}
    </div>
  );
}
