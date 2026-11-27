import React, { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { ArrowRight, Sparkles } from 'lucide-react';
import type { User } from 'firebase/auth';
import { onAuthStateChanged } from 'firebase/auth';

import {
  AtmosphereControls,
  FloatingPetals,
  GlitterField,
  NightSkyDecor,
  TopNav,
} from './components/Atmosphere';

import { DualClockWeather } from './components/DualClockWeather';
import { ErrorBoundary } from './components/ErrorBoundary';
import { PinGate } from './components/PinGate';
import { PolaroidBoard } from './components/PolaroidBoard';

import {
  useAmbientSound,
  useDayMelody,
  useDualWeather,
  useNightMelody,
  usePlaylistPlayer,
} from './lib/audio';

import { auth } from './lib/firebase';
import type { ViewKey, WeatherCondition } from './types/app';

// Lazy-loaded components
const CornerStatus = lazy(() =>
  import('./components/CornerStatus').then((m) => ({
    default: m.CornerStatus,
  }))
);

const CornerNotes = lazy(() =>
  import('./components/CornerNotes').then((m) => ({
    default: m.CornerNotes,
  }))
);

const HippoGame = lazy(() =>
  import('./components/HippoGame').then((m) => ({
    default: m.HippoGame,
  }))
);

const OrcaGame = lazy(() =>
  import('./components/OrcaGame').then((m) => ({
    default: m.OrcaGame,
  }))
);

const EmanuelLetterModal = lazy(() =>
  import('./components/EmanuelLetterModal').then((m) => ({
    default: m.EmanuelLetterModal,
  }))
);

const ConstellationView = lazy(() =>
  import('./components/ConstellationView').then((m) => ({
    default: m.ConstellationView,
  }))
);

// Assets
const FRONT_BG = '/assets/front_pastel_sky-CIvj7giy.jpg';
const KAMAL_BG = '/assets/kamal_pink_damask-DIAPXUu5.jpg';
const EMANUEL_BG = '/assets/emanuel_celestial_gold-B39jF_zI.jpg';

// Storage
const UNLOCK_STORAGE_KEY = 'our_corners_unlocked_v1';

// Spotify playlist
const PLAYLIST_ID = '4vf1o48sySD4UnBgWa8oRu';

// Dark mode observer
const useIsDark = () => {
  const [dark, setDark] = useState(
    () =>
      typeof document !== 'undefined' &&
      document.documentElement.classList.contains('dark')
  );

  useEffect(() => {
    const el = document.documentElement;

    const obs = new MutationObserver(() => {
      setDark(el.classList.contains('dark'));
    });

    obs.observe(el, {
      attributes: true,
      attributeFilter: ['class'],
    });

    return () => obs.disconnect();
  }, []);

  return dark;
};

// Spotify Player
const SpotifyPlayer = (_props: Record<string, unknown>) => {
  const dark = useIsDark();

  const src = `https://open.spotify.com/embed/playlist/${PLAYLIST_ID}?theme=${dark ? 0 : 1}`;
  return (
  {/* Shared soundtrack across the whole site */}
  <SpotifyPlayer />
);
  return (
    <section className="relative z-[2] mx-auto mt-12 w-full max-w-4xl rounded-[2rem] bg-gradient-to-br from-[#f9a8d4]/60 via-[#c4b5fd]/60 to-[#93c5fd]/60 p-[1.5px] shadow-[0_24px_60px_-26px_rgba(124,92,180,0.5)] dark:from-[#f5df9c]/35 dark:via-[#8b7cc8]/30 dark:to-[#38bdf8]/25 dark:shadow-[0_24px_60px_-26px_rgba(0,0,0,0.85)]">
      <div className="rounded-[calc(2rem-1.5px)] bg-white/70 px-5 py-8 text-center backdrop-blur-md transition-colors duration-500 dark:bg-[#161126]/90 sm:px-8 sm:py-10">

        <div className="flex items-center justify-center gap-2 text-[#8b6fb8] dark:text-[#f5df9c]">
          <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
          <span className="text-[10px] uppercase tracking-[0.35em]">
            shared soundtrack
          </span>
          <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
        </div>

        <h2 className="font-display mt-3 text-4xl font-medium tracking-tight text-[#241b35] dark:text-[#f3ecfc]">
          Our playlist
        </h2>

        <p className="mt-1 text-xs italic text-[#5d4c7a] dark:text-[#cbd5e1]">
          songs that sound like us ✧
        </p>

        <div
          aria-hidden="true"
          className="silver-divider mx-auto my-5 h-px w-28"
        />

        <div className="relative overflow-hidden rounded-[22px] shadow-[0_16px_40px_-20px_rgba(124,92,180,0.55)] ring-1 ring-white/70 dark:shadow-[0_16px_40px_-20px_rgba(0,0,0,0.9)] dark:ring-white/10">

          <iframe
            key={dark ? 'night' : 'day'}
            src={src}
            title="Our Spotify playlist"
            width="100%"
            height="352"
            style={{ border: 0, display: 'block' }}
            allow="encrypted-media"
            loading="lazy"
          />

          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 rounded-[22px] bg-gradient-to-b from-[#fce7f3]/10 to-[#c4b5fd]/15 mix-blend-soft-light dark:from-[#0f172a]/20 dark:to-[#1b1430]/30"
          />
        </div>
      </div>
    </section>
  );
};

// Weather tint
function weatherTintClass(condition: WeatherCondition): string {
  switch (condition) {
    case 'clear_day':
      return 'bg-gradient-to-b from-[#fef3c7]/30 via-[#fff7ed]/10 to-transparent dark:from-[#fbbf24]/8 dark:via-transparent';

    case 'partly_cloudy':
      return 'bg-gradient-to-b from-[#e0f2fe]/28 via-[#f8fafc]/10 to-transparent dark:from-[#38bdf8]/8 dark:via-transparent';

    case 'cloudy':
    case 'fog':
      return 'bg-gradient-to-b from-[#cbd5e1]/30 via-[#e2e8f0]/14 to-transparent dark:from-[#64748b]/16 dark:via-transparent';

    case 'rain':
    case 'storm':
      return 'bg-gradient-to-b from-[#94a3b8]/32 via-[#cbd5e1]/16 to-transparent dark:from-[#1e3a8a]/25 dark:via-[#334155]/12';

    default:
      return 'bg-gradient-to-b from-[#312e81]/18 via-[#1e1b4b]/10 to-transparent dark:from-[#0f172a]/35 dark:via-transparent';
  }
}

// Loading fallback
function SectionFallback({
  label = 'Loading…',
}: {
  label?: string;
}) {
  return (
    <div className="relative z-[2] mt-6 w-full max-w-5xl rounded-[2rem] border border-white/50 bg-white/40 px-6 py-10 text-center text-xs italic text-[#5d4c7a] backdrop-blur-md dark:border-white/15 dark:bg-black/25 dark:text-[#cbd5e1]">
      {label}
    </div>
  );
}

// Main application
export default function App() {
  const [unlocked, setUnlocked] = useState<boolean>(() => {
    try {
      return (
        typeof window !== 'undefined' &&
        window.sessionStorage.getItem(UNLOCK_STORAGE_KEY) === '2611'
      );
    } catch {
      return false;
    }
  });

  const [view, setView] = useState<ViewKey>('front');
  const [isDark, setIsDark] = useState(false);
  const [imgErrors, setImgErrors] = useState<Record<string, boolean>>({});

  const [user, setUser] = useState<User | null>(auth.currentUser);
  const [authReady, setAuthReady] = useState(false);

  const weather = useDualWeather();

  const pauseDayRef = useRef<() => void>(() => {});
  const pausePlaylistRef = useRef<() => void>(() => {});

  // Night melody
  const nightMelody = useNightMelody(() => {
    pauseDayRef.current();
    pausePlaylistRef.current();
  });

  // Day melody
  const dayMelody = useDayMelody(() => {
    nightMelody.pause();
    pausePlaylistRef.current();
  });

  pauseDayRef.current = dayMelody.pause;

  // Playlist player
  const playlistPlayer = usePlaylistPlayer(() => {
    nightMelody.pause();
    dayMelody.pause();
  });

  pausePlaylistRef.current = playlistPlayer.pause;

  // Ambient sound
  const ambient = useAmbientSound({
    view,
    unlocked,
    ducked:
      nightMelody.isPlaying ||
      dayMelody.isPlaying ||
      playlistPlayer.isPlaying,
  });

  // Firebase authentication
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
    });

    return () => unsub();
  }, []);

  // Dark mode
  useEffect(() => {
    if (!unlocked) {
      document.documentElement.classList.remove('dark');
      return;
    }

    document.documentElement.classList.toggle('dark', isDark);

    return () => {
      document.documentElement.classList.remove('dark');
    };
  }, [isDark, unlocked]);

  // Scroll to top on view changes
  useEffect(() => {
    if (unlocked) {
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  }, [view, unlocked]);

  // Unlock
  const handleUnlock = () => {
    try {
      window.sessionStorage.setItem(UNLOCK_STORAGE_KEY, '2611');
    } catch {
      // Ignore storage errors
    }

    setUnlocked(true);
    ambient.startSound();
  };

  // Image error handler
  const markImgError = (key: string) => {
    setImgErrors((prev) => ({
      ...prev,
      [key]: true,
    }));
  };

  if (!unlocked) {
    return <PinGate onUnlock={handleUnlock} />;
  }

  // Page wrapper
  const wrapperCls =
    view === 'kamal'
      ? 'canvas-kamal relative flex min-h-screen flex-col items-center overflow-x-hidden px-3.5 pb-12 pt-6 sm:px-6 sm:pt-10 md:pb-24'
      : view === 'emanuel'
        ? 'canvas-emanuel relative flex min-h-screen flex-col items-center overflow-x-hidden px-3.5 pb-12 pt-6 sm:px-6 sm:pt-10 md:pb-24'
        : view === 'constellation'
          ? 'canvas-constellation relative flex min-h-screen flex-col items-center overflow-x-hidden px-3.5 pb-12 pt-6 sm:px-6 sm:pt-10 md:pb-24'
          : 'canvas-front relative flex min-h-screen flex-col items-center justify-center overflow-x-hidden px-3.5 pb-12 pt-8 sm:px-6 sm:pt-12 md:pb-24';

  const singleWeatherTint =
    view === 'kamal'
      ? weatherTintClass(weather.indonesia.condition)
      : view === 'emanuel'
        ? weatherTintClass(weather.tunisia.condition)
        : '';

  return (
    <ErrorBoundary>
      <div className={wrapperCls}>

        {/* Weather backgrounds */}
        {view === 'front' ? (
          <div
            aria-hidden="true"
            className="pointer-events-none fixed inset-0 z-0 grid grid-cols-2 transition-colors duration-1000"
          >
            <div className={weatherTintClass(weather.indonesia.condition)} />
            <div className={weatherTintClass(weather.tunisia.condition)} />
          </div>
        ) : view !== 'constellation' ? (
          <div
            aria-hidden="true"
            className={`pointer-events-none fixed inset-0 z-0 transition-colors duration-1000 ${singleWeatherTint}`}
          />
        ) : null}

        {view !== 'constellation' && <FloatingPetals />}

        {/* Constellation */}
        {view === 'constellation' && (
          <>
            <GlitterField variant="gold" density="rich" />
            <NightSkyDecor variant="gold" />

            <TopNav view={view} onSelectView={setView} />

            <AtmosphereControls
              view={view}
              isDark={isDark}
              onToggleDark={() => setIsDark((d) => !d)}
              ambientPlaying={ambient.isPlaying}
              onToggleAmbient={ambient.toggleSound}
            />

            <Suspense
              fallback={
                <SectionFallback label="Entering our shared night sky…" />
              }
            >
              <ConstellationView user={user} authReady={authReady} />
            </Suspense>
          </>
        )}

        {/* Kamal's corner */}
        {view === 'kamal' && (
          <>
            <GlitterField variant="silver" density="rich" />
            {isDark && <NightSkyDecor variant="silver" />}

            <TopNav view={view} onSelectView={setView} />

            <AtmosphereControls
              view={view}
              isDark={isDark}
              onToggleDark={() => setIsDark((d) => !d)}
              ambientPlaying={ambient.isPlaying}
              onToggleAmbient={ambient.toggleSound}
            />

            <header className="silver-glitter-card relative z-[2] mt-4 w-full max-w-5xl overflow-hidden rounded-[2rem] bg-[#fff5f9]/85 px-6 py-12 text-center backdrop-blur-md dark:bg-[#24101c]/88 sm:mt-5 sm:px-14 sm:py-16">

              {!imgErrors.kamalBg && (
                <img
                  src={KAMAL_BG}
                  alt=""
                  aria-hidden="true"
                  onError={() => markImgError('kamalBg')}
                  className="absolute inset-0 h-full w-full scale-[1.04] object-cover object-top opacity-90 transition-opacity duration-500 dark:opacity-40"
                />
              )}

              <div
                aria-hidden="true"
                className="absolute inset-0 bg-gradient-to-b from-[#fff5f9]/35 via-[#fff5f9]/25 to-[#fff5f9]/45 transition-colors duration-500 dark:from-[#24101c]/75 dark:via-[#2c1421]/65 dark:to-[#1a0b14]/80"
              />

              <div className="relative z-[1] mx-auto max-w-xl rounded-[1.5rem] border border-white/85 bg-[#fff5f9]/82 px-6 py-8 shadow-[0_18px_44px_-22px_rgba(148,163,184,0.45)] backdrop-blur-md dark:border-[#cbd5e1]/30 dark:bg-[#1e0c17]/84 dark:shadow-[0_20px_48px_-22px_rgba(0,0,0,0.75)] sm:px-10 sm:py-10">

                <h1
                  className="font-display text-5xl font-medium tracking-tight text-[#2c1421] dark:text-[#fcebf3] sm:text-6xl"
                  style={{ textWrap: 'balance' }}
                >
                  Kamal&apos;s corner
                </h1>

                <div
                  aria-hidden="true"
                  className="silver-divider mx-auto mt-4 h-px w-24"
                />

                <Suspense
                  fallback={
                    <p className="mt-4 text-xs italic opacity-70">
                      Loading status…
                    </p>
                  }
                >
                  <CornerStatus
                    corner="kamal"
                    user={user}
                    authReady={authReady}
                  />
                </Suspense>
              </div>
            </header>

            <Suspense
              fallback={
                <SectionFallback label="Loading notes & keepsakes…" />
              }
            >
              <CornerNotes
                corner="kamal"
                user={user}
                authReady={authReady}
              />
            </Suspense>

            <Suspense
              fallback={
                <SectionFallback label="Loading Orca Wave Leap…" />
              }
            >
              <OrcaGame isDark={isDark} />
            </Suspense>
          </>
        )}

        {/* Emanuel's corner */}
        {view === 'emanuel' && (
          <>
            <GlitterField variant="gold" density="rich" />
            {isDark && <NightSkyDecor variant="gold" />}

            <TopNav view={view} onSelectView={setView} />

            <AtmosphereControls
              view={view}
              isDark={isDark}
              onToggleDark={() => setIsDark((d) => !d)}
              ambientPlaying={ambient.isPlaying}
              onToggleAmbient={ambient.toggleSound}
            />

            <header className="gold-glitter-card relative z-[2] mt-4 w-full max-w-5xl overflow-hidden rounded-[2rem] bg-[#f3f9ff]/85 px-6 py-12 text-center backdrop-blur-md dark:bg-[#0d1933]/88 sm:mt-5 sm:px-14 sm:py-16">

              {!imgErrors.emanuelBg && (
                <img
                  src={EMANUEL_BG}
                  alt=""
                  aria-hidden="true"
                  onError={() => markImgError('emanuelBg')}
                  className="absolute inset-0 h-full w-full scale-[1.04] object-cover object-top opacity-90 transition-opacity duration-500 dark:opacity-40"
                />
              )}

              <div
                aria-hidden="true"
                className="absolute inset-0 bg-gradient-to-b from-[#f3f9ff]/35 via-[#f3f9ff]/25 to-[#f3f9ff]/45 transition-colors duration-500 dark:from-[#0b162e]/75 dark:via-[#0f1e3d]/65 dark:to-[#081226]/80"
              />

              <div className="relative z-[1] mx-auto max-w-xl rounded-[1.5rem] border border-[#f5df9c]/80 bg-[#f3f9ff]/82 px-6 py-8 shadow-[0_18px_44px_-22px_rgba(143,107,35,0.38)] backdrop-blur-md dark:border-[#f5df9c]/35 dark:bg-[#0b162e]/86 dark:shadow-[0_20px_48px_-22px_rgba(0,0,0,0.75)] sm:px-10 sm:py-10">

                <h1
                  className="font-display text-5xl font-medium tracking-tight text-[#131f38] dark:text-[#f8f1dc] sm:text-6xl"
                  style={{ textWrap: 'balance' }}
                >
                  Emanuel&apos;s corner
                </h1>

                <div
                  aria-hidden="true"
                  className="gold-divider mx-auto mt-4 h-px w-24"
                />

                <Suspense
                  fallback={
                    <p className="mt-4 text-xs italic opacity-70">
                      Loading status…
                    </p>
                  }
                >
                  <CornerStatus
                    corner="emanuel"
                    user={user}
                    authReady={authReady}
                  />
                </Suspense>
              </div>
            </header>

            <Suspense
              fallback={
                <SectionFallback label="Loading notes & keepsakes…" />
              }
            >
              <CornerNotes
                corner="emanuel"
                user={user}
                authReady={authReady}
              />
            </Suspense>

            <Suspense
              fallback={<SectionFallback label="Loading letter…" />}
            >
              <EmanuelLetterModal />
            </Suspense>

            <Suspense
              fallback={
                <SectionFallback label="Loading Hippo Lagoon Catch…" />
              }
            >
              <HippoGame isDark={isDark} />
            </Suspense>
          </>
        )}

        {/* Front page */}
        {view === 'front' && (
          <>
            <GlitterField variant="silver" density="rich" />
            {isDark && <NightSkyDecor variant="silver" />}

            <TopNav view={view} onSelectView={setView} />

            <div className="mb-4 md:mb-0">
              <AtmosphereControls
                view={view}
                isDark={isDark}
                onToggleDark={() => setIsDark((d) => !d)}
                ambientPlaying={ambient.isPlaying}
                onToggleAmbient={ambient.toggleSound}
              />
            </div>

            <main className="silver-glitter-card relative z-[2] w-full max-w-4xl overflow-hidden rounded-[2rem] bg-white/50 px-6 py-11 text-center backdrop-blur-md dark:bg-[#161126]/82 sm:px-14 sm:py-14">

              {imgErrors.frontSky ? (
                <div
                  aria-hidden="true"
                  className="absolute inset-0 bg-gradient-to-br from-[#fce7f3] via-[#ede9fe] to-[#e0f2fe] dark:from-[#1f1224] dark:via-[#1b1430] dark:to-[#0f1a2e]"
                />
              ) : (
                <img
                  src={FRONT_BG}
                  alt=""
                  aria-hidden="true"
                  onError={() => markImgError('frontSky')}
                  className="absolute inset-0 h-full w-full object-cover opacity-85 transition-opacity duration-500 dark:opacity-28"
                />
              )}

              <div
                aria-hidden="true"
                className="absolute inset-0 bg-gradient-to-b from-white/45 via-white/30 to-white/50 transition-colors duration-500 dark:from-[#161126]/68 dark:via-[#1b1530]/58 dark:to-[#111528]/75"
              />

              <div className="relative z-[1]">

                <h1
                  className="font-display mx-auto max-w-xl text-4xl font-medium tracking-tight text-[#241b35] dark:text-[#f3ecfc] sm:text-5xl"
                  style={{ textWrap: 'balance' }}
                >
                  Two corners, one shared sky
                </h1>

                <div
                  aria-hidden="true"
                  className="mx-auto mt-4 flex max-w-[12rem] items-center gap-3"
                >
                  <span className="silver-divider h-px flex-1" />
                  <span className="silver-shimmer-text text-[11px] leading-none">
                    ✧
                  </span>
                  <span className="silver-divider h-px flex-1" />
                </div>
                {/* Corner navigation */}
                <div className="mx-auto mt-10 grid w-full max-w-2xl grid-cols-1 gap-4 sm:grid-cols-3">
                  {[
                    {
                      title: "Kamal's corner",
                      subtitle: 'A little world of my own',
                      target: 'kamal' as ViewKey,
                      symbol: '✧',
                    },
                    {
                      title: "Emanuel's corner",
                      subtitle: 'A little world for you',
                      target: 'emanuel' as ViewKey,
                      symbol: '☾',
                    },
                    {
                      title: 'Our constellation',
                      subtitle: 'Where our skies meet',
                      target: 'constellation' as ViewKey,
                      symbol: '✦',
                    },
                  ].map((item) => (
                    <button
                      key={item.target}
                      type="button"
                      onClick={() => setView(item.target)}
                      className="group flex min-h-36 flex-col items-center justify-center rounded-2xl border border-white/70 bg-white/55 px-4 py-6 shadow-sm backdrop-blur-md transition-all duration-300 hover:-translate-y-1 hover:bg-white/80 hover:shadow-lg dark:border-white/15 dark:bg-white/5 dark:hover:bg-white/10"
                    >
                      <span className="text-2xl text-[#a78bca] transition-transform duration-300 group-hover:scale-125 dark:text-[#f5df9c]">
                        {item.symbol}
                      </span>

                      <span className="mt-3 font-display text-lg text-[#352747] dark:text-[#f3ecfc]">
                        {item.title}
                      </span>

                      <span className="mt-1 text-[11px] text-[#76658c] dark:text-[#cbd5e1]">
                        {item.subtitle}
                      </span>

                      <ArrowRight className="mt-3 h-4 w-4 text-[#a78bca] transition-transform duration-300 group-hover:translate-x-1 dark:text-[#f5df9c]" />
                    </button>
                  ))}
                </div>
              </div>
            </main>

            {/* Tunisia and Indonesia clocks and weather */}
            <DualClockWeather
              weather={weather}
              isPlaying={nightMelody.isPlaying}
              onToggleCrescent={nightMelody.togglePlay}
              isSunPlaying={dayMelody.isPlaying}
              onToggleSun={dayMelody.togglePlay}
            />

            {/* Shared memories */}
            <PolaroidBoard
              user={user}
              authReady={authReady}
            />

            {/* Shared soundtrack */}
            <SpotifyPlayer />
          </>
        )}

      </div>
    </ErrorBoundary>
  );
}
