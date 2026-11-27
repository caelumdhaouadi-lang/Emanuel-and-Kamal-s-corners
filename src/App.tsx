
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

// Background images
const FRONT_BG = '/assets/front_pastel_sky-CIvj7giy.jpg';
const KAMAL_BG = '/assets/kamal_pink_damask-DIAPXUu5.jpg';
const EMANUEL_BG = '/assets/emanuel_celestial_gold-B39jF_zI.jpg';

// Spotify playlist
const PLAYLIST_ID = '4vf1o48sySD4UnBgWa8oRu';

const UNLOCK_STORAGE_KEY = 'our_corners_unlocked_v1';

// Detect dark mode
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

  // Dark mode management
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

  // Scroll to top when changing views
  useEffect(() => {
    if (unlocked) {
      window.scrollTo({
        top: 0,
        behavior: 'auto',
      });
    }
  }, [view, unlocked]);

  // Unlock handler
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

  // PIN gate
  if (!unlocked) {
    return <PinGate onUnlock={handleUnlock} />;
  }

  // Main wrapper styling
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

        {/* Constellation view */}
        {view === 'constellation' && (
          <>
            <GlitterField variant="gold" density="rich" />
            <NightSkyDecor variant="gold" />

            <TopNav
              view={view}
              onSelectView={setView}
            />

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
              <ConstellationView
                user={user}
                authReady={authReady}
              />
            </Suspense>
          </>
        )}

        {/* Kamal's corner */}
        {view === 'kamal' && (
          <>
            <GlitterField variant="silver" density="rich" />

            {isDark && <NightSkyDecor variant="silver" />}

            <TopNav
              view={view}
              onSelectView={setView}
            />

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

            <TopNav
              view={view}
              onSelectView={setView}
            />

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

            <TopNav
              view={view}
              onSelectView={setView}
            />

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
                <div className="mx-auto mt-8 grid max-w-2xl grid-cols-1 gap-5 sm:grid-cols-2">

                  <button
                    type="button"
                    onClick={() => setView('kamal')}
                    className="btn-kamal-corner group relative cursor-pointer rounded-2xl px-7 py-10 text-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#64748b] focus-visible:ring-offset-2 dark:focus-visible:ring-[#f8fafc]"
                  >

                    {!imgErrors.kamalPreview && (
                      <img
                        src={KAMAL_BG}
                        alt=""
                        aria-hidden="true"
                        onError={() => markImgError('kamalPreview')}
                        className="pointer-events-none absolute inset-0 h-full w-full scale-[1.08] object-cover object-top opacity-42 transition-transform duration-500 group-hover:scale-[1.14] dark:opacity-25"
                      />
                    )}

                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0 bg-gradient-to-b from-[#fff5fa]/72 via-[#fce7f3]/62 to-[#fbcfe8]/76 dark:from-[#2b1523]/78 dark:via-[#3b1c2f]/72 dark:to-[#281320]/82"
                    />

                    <div className="relative z-[1] flex flex-col items-center">
                      <span
                        className="silver-shimmer-text text-sm leading-none"
                        aria-hidden="true"
                      >
                        ✦
                      </span>

                      <span className="font-display mt-3 inline-flex items-center gap-2 whitespace-nowrap text-3xl font-medium tracking-tight text-[#2c1421] dark:text-[#fcebf3]">
                        <span>Kamal&apos;s corner</span>

                        <ArrowRight
                          className="h-4 w-4 text-[#64748b] transition-transform duration-200 group-hover:translate-x-1 dark:text-[#e2e8f0]"
                          aria-hidden="true"
                        />
                      </span>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setView('emanuel')}
                    className="btn-emanuel-corner group relative cursor-pointer rounded-2xl px-7 py-10 text-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#c6a154] focus-visible:ring-offset-2 dark:focus-visible:ring-[#fff3cf]"
                  >

                    {!imgErrors.emanuelPreview && (
                      <img
                        src={EMANUEL_BG}
                        alt=""
                        aria-hidden="true"
                        onError={() => markImgError('emanuelPreview')}
                        className="pointer-events-none absolute inset-0 h-full w-full scale-[1.08] object-cover object-top opacity-42 transition-transform duration-500 group-hover:scale-[1.14] dark:opacity-25"
                      />
                    )}

                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0 bg-gradient-to-b from-[#f3f9ff]/72 via-[#e0f2fe]/62 to-[#dbeafe]/76 dark:from-[#0d1a33]/78 dark:via-[#132547]/72 dark:to-[#0a1529]/82"
                    />

                    <div className="relative z-[1] flex flex-col items-center">
                      <span
                        className="gold-shimmer-text text-sm leading-none"
                        aria-hidden="true"
                      >
                        ✦
                      </span>

                      <span className="font-display mt-3 inline-flex items-center gap-2 whitespace-nowrap text-3xl font-medium tracking-tight text-[#131f38] dark:text-[#f8f1dc]">
                        <span>Emanuel&apos;s corner</span>

                        <ArrowRight
                          className="h-4 w-4 text-[#8a641c] transition-transform duration-200 group-hover:translate-x-1 dark:text-[#f5df9c]"
                          aria-hidden="true"
                        />
                      </span>
                    </div>
                  </button>
                </div>
              </div>
            </main>

            {/* Polaroid board */}
            <PolaroidBoard
              user={user}
              authReady={authReady}
            />

            {/* Dual clock and weather */}
            <DualClockWeather
              weather={weather}
              isPlaying={nightMelody.isPlaying}
              onToggleCrescent={nightMelody.togglePlay}
              isSunPlaying={dayMelody.isPlaying}
              onToggleSun={dayMelody.togglePlay}
            />

            {/* Constellation navigation */}
            <button
              type="button"
              onClick={() => setView('constellation')}
              className="silver-glitter-card group relative z-[2] mt-6 flex w-full max-w-4xl cursor-pointer items-center justify-between gap-4 overflow-hidden rounded-[1.75rem] bg-gradient-to-r from-[#fff5fa]/85 via-[#f3e8ff]/82 to-[#e0f2fe]/85 px-6 py-5 text-left text-[#241b35] backdrop-blur-md transition-all duration-300 hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#64748b] dark:from-[#080e24]/92 dark:via-[#111938]/90 dark:to-[#171030]/92 dark:text-[#f8f5ff] dark:focus-visible:ring-[#f5df9c] sm:px-8"
            >

              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 bg-[radial-gradient(24rem_12rem_at_18%_40%,rgba(244,114,182,0.16),transparent_65%),radial-gradient(24rem_12rem_at_82%_50%,rgba(96,165,250,0.2),transparent_65%)] dark:bg-[radial-gradient(28rem_14rem_at_18%_40%,rgba(147,51,134,0.34),transparent_65%),radial-gradient(26rem_14rem_at_82%_50%,rgba(37,99,185,0.36),transparent_65%)]"
              />

              <div className="relative z-[1] flex items-center gap-3.5">

                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#94a3b8]/55 bg-white/80 text-[#64748b] shadow-[inset_0_1px_0_rgba(255,255,255,0.95)] dark:border-[#f5df9c]/40 dark:bg-white/10 dark:text-[#f5df9c] dark:shadow-none">
                  <Sparkles
                    className="h-4 w-4"
                    aria-hidden="true"
                  />
                </span>

                <div>
                  <p className="font-display text-2xl font-medium tracking-tight text-[#241b35] dark:text-white">
                    Constellation connect
                  </p>

                  <p className="text-xs text-[#5d4c7a] dark:text-[#cbd5e1]">
                    Open our shared night sky canvas
                  </p>
                </div>
              </div>

              <span className="relative z-[1] inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap text-xs font-medium text-[#475569] transition-colors group-hover:text-[#241b35] dark:text-[#f5df9c] dark:group-hover:text-[#fff3cf]">
                <span>Enter sky</span>

                <ArrowRight
                  className="h-3.5 w-3.5 transition-transform duration-200 group-hover:translate-x-1"
                  aria-hidden="true"
                />
              </span>
            </button>
          </>
        )}

        {/* Shared Spotify playlist */}
        <Suspense
          fallback={<SectionFallback label="Loading playlist…" />}
        >
          <SpotifyPlayer
            variant={
              view === 'emanuel' || view === 'constellation'
                ? 'gold'
                : 'silver'
            }
            view={view}
            isDark={isDark}
            forceDark={view === 'constellation'}
            maxWidthClass={
              view === 'front' ? 'max-w-4xl' : 'max-w-5xl'
            }
            playlistId={playlistPlayer.playlistId}
            isCustomPlaylist={playlistPlayer.isCustomPlaylist}
            playlist={playlistPlayer.playlist}
            loadingPlaylist={playlistPlayer.loadingPlaylist}
            playlistError={playlistPlayer.playlistError}
            currentIndex={playlistPlayer.currentIndex}
            currentTrack={playlistPlayer.currentTrack}
            isPlaying={playlistPlayer.isPlaying}
            isLoadingTrack={playlistPlayer.isLoadingTrack}
            shuffle={playlistPlayer.shuffle}
            repeatMode={playlistPlayer.repeatMode}
            volume={playlistPlayer.volume}
            playbackSource={playlistPlayer.playbackSource}
            currentTimeSec={playlistPlayer.currentTimeSec}
            durationSec={playlistPlayer.durationSec}
            onTogglePlay={playlistPlayer.togglePlay}
            onPlayTrack={playlistPlayer.playTrack}
            onNext={playlistPlayer.nextTrack}
            onPrev={playlistPlayer.prevTrack}
            onSeek={playlistPlayer.seekTo}
            onSetVolume={playlistPlayer.setVolume}
            onToggleShuffle={playlistPlayer.toggleShuffle}
            onToggleRepeat={playlistPlayer.toggleRepeat}
            onChangePlaylist={playlistPlayer.changePlaylist}
            onResetPlaylist={playlistPlayer.resetPlaylist}
          />
        </Suspense>
      </div>

      {/* Persistent hidden YouTube iframe containers */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed -bottom-[240px] right-0 h-[200px] w-[200px] opacity-[0.001]"
      >
        <div ref={nightMelody.ytHostRef} />
      </div>

      <div
        aria-hidden="true"
        className="pointer-events-none fixed -bottom-[240px] right-[220px] h-[200px] w-[200px] opacity-[0.001]"
      >
        <div ref={dayMelody.ytHostRef} />
      </div>

      <div
        aria-hidden="true"
        className="pointer-events-none fixed -bottom-[240px] left-0 h-[200px] w-[200px] opacity-[0.001]"
      >
        <div ref={playlistPlayer.ytHostRef} />
      </div>
    </ErrorBoundary>
  );
}
