import React, { memo, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  ExternalLink,
  ListMusic,
  Loader2,
  Pause,
  Play,
  Repeat,
  Repeat1,
  RotateCcw,
  Search,
  Settings2,
  Shuffle,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { RepeatMode } from '../lib/audio';
import type { PlaylistData, PlaylistTrack, ViewKey } from '../types/app';

const COVER_SRC = '/assets/aistudio/7ed162154e1ef2506ed79e5381a6ba2c_04ddea81.jpg';
const COVER_SIZE = 168;
const DEFAULT_PLAYLIST_URL = 'https://open.spotify.com/playlist/4vf1o48sySD4UnBgWa8oRu';

const DUOTONE_PALETTES = {
  front: {
    light: { bg: [233, 213, 255], shadow: [109, 69, 163], highlight: [255, 255, 255], bgHex: '#e9d5ff' },
    dark: { bg: [28, 20, 51], shadow: [10, 7, 22], highlight: [233, 213, 255], bgHex: '#1c1433' },
  },
  kamal: {
    light: { bg: [252, 207, 232], shadow: [157, 56, 107], highlight: [255, 249, 252], bgHex: '#fbcfe8' },
    dark: { bg: [43, 19, 34], shadow: [16, 5, 12], highlight: [248, 215, 232], bgHex: '#2b1322' },
  },
  emanuel: {
    light: { bg: [204, 229, 255], shadow: [35, 80, 143], highlight: [248, 251, 255], bgHex: '#cce5ff' },
    dark: { bg: [15, 32, 66], shadow: [5, 12, 28], highlight: [219, 234, 254], bgHex: '#0f2042' },
  },
  constellation: {
    light: { bg: [12, 23, 54], shadow: [4, 8, 20], highlight: [245, 223, 156], bgHex: '#0c1736' },
    dark: { bg: [12, 23, 54], shadow: [4, 8, 20], highlight: [245, 223, 156], bgHex: '#0c1736' },
  },
};

let coverLumPromise: Promise<{ lums: Float32Array; peakLum: number }> | null = null;

function loadCoverLuminance() {
  if (!coverLumPromise) {
    coverLumPromise = new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        try {
          const canvas = document.createElement('canvas');
          canvas.width = COVER_SIZE;
          canvas.height = COVER_SIZE;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            reject(new Error('Canvas 2D context unavailable'));
            return;
          }
          const side = Math.min(img.width, img.height);
          const sx = (img.width - side) / 2;
          const sy = (img.height - side) / 2;
          ctx.drawImage(img, sx, sy, side, side, 0, 0, COVER_SIZE, COVER_SIZE);
          const data = ctx.getImageData(0, 0, COVER_SIZE, COVER_SIZE).data;
          const total = COVER_SIZE * COVER_SIZE;
          const lums = new Float32Array(total);
          const hist = new Int32Array(64);
          for (let i = 0; i < total; i++) {
            const p = i * 4;
            const lum = (0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2]) / 255;
            lums[i] = lum;
            if (lum >= 0.25 && lum <= 0.82) {
              const bucket = Math.min(63, Math.max(0, Math.floor(lum * 63)));
              hist[bucket]++;
            }
          }
          let peakBucket = 38;
          let maxCount = -1;
          for (let b = 0; b < 64; b++) {
            if (hist[b] > maxCount) {
              maxCount = hist[b];
              peakBucket = b;
            }
          }
          resolve({ lums, peakLum: (peakBucket + 0.5) / 64 });
        } catch (err) {
          reject(err);
        }
      };
      img.onerror = () => reject(new Error('Failed to load playlist cover image'));
      img.src = COVER_SRC;
    });
  }
  return coverLumPromise;
}

function lerpChannel(a: number, b: number, t: number) {
  return Math.round(a + (b - a) * t);
}

const DuotonePlaylistCover = memo(function DuotonePlaylistCover({
  view,
  isDark,
  alt,
  onError,
}: {
  view: ViewKey;
  isDark: boolean;
  alt: string;
  onError: () => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;
  const [ready, setReady] = useState(false);

  const palette = isDark || view === 'constellation' ? DUOTONE_PALETTES[view].dark : DUOTONE_PALETTES[view].light;

  useEffect(() => {
    let cancelled = false;
    loadCoverLuminance()
      .then(({ lums, peakLum }) => {
        if (cancelled) return;
        const canvas = canvasRef.current;
        if (!canvas) return;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        const imgData = ctx.createImageData(COVER_SIZE, COVER_SIZE);
        const out = imgData.data;
        const minLum = Math.max(0.05, peakLum - 0.36);
        const maxLum = Math.min(0.95, peakLum + 0.24);
        const lowSpan = Math.max(0.05, peakLum - minLum);
        const highSpan = Math.max(0.05, maxLum - peakLum);
        const { bg, shadow, highlight } = palette;
        for (let i = 0; i < lums.length; i++) {
          const lum = lums[i];
          const p = i * 4;
          if (lum <= peakLum) {
            const t = Math.min(1, Math.max(0, (lum - minLum) / lowSpan)) ** 0.9;
            out[p] = lerpChannel(shadow[0], bg[0], t);
            out[p + 1] = lerpChannel(shadow[1], bg[1], t);
            out[p + 2] = lerpChannel(shadow[2], bg[2], t);
          } else {
            const t = Math.min(1, Math.max(0, (lum - peakLum) / highSpan)) ** 0.85;
            out[p] = lerpChannel(bg[0], highlight[0], t);
            out[p + 1] = lerpChannel(bg[1], highlight[1], t);
            out[p + 2] = lerpChannel(bg[2], highlight[2], t);
          }
          out[p + 3] = 255;
        }
        ctx.putImageData(imgData, 0, 0);
        setReady(true);
      })
      .catch(() => {
        if (!cancelled) onErrorRef.current();
      });
    return () => {
      cancelled = true;
    };
  }, [palette]);

  return (
    <div className="relative h-full w-full transition-colors duration-300" style={{ backgroundColor: palette.bgHex }}>
      <canvas
        ref={canvasRef}
        width={COVER_SIZE}
        height={COVER_SIZE}
        role="img"
        aria-label={alt}
        className={`h-full w-full object-cover transition-opacity duration-200 ${ready ? 'opacity-100' : 'opacity-0'}`}
      />
    </div>
  );
});

function formatDuration(sec: number): string {
  const total = Math.max(0, Math.floor(sec));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function SpotifyGlyph({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
      <circle cx="12" cy="12" r="9.5" stroke="currentColor" strokeWidth="1.5" />
      <path
        d="M7.6 9.6C10.8 8.6 14.3 8.9 16.9 10.4M8.4 12.6C11 11.8 13.8 12.1 15.9 13.3M9.2 15.5C11.1 14.9 13.2 15.1 14.8 16"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </svg>
  );
}

export const SpotifyPlayer = memo(function SpotifyPlayer({
  variant = 'silver',
  view = 'front',
  isDark = false,
  forceDark = false,
  maxWidthClass = 'max-w-4xl',
  playlistId,
  isCustomPlaylist,
  playlist,
  loadingPlaylist,
  playlistError,
  currentIndex,
  currentTrack,
  isPlaying,
  isLoadingTrack,
  shuffle,
  repeatMode,
  volume,
  playbackSource,
  currentTimeSec,
  durationSec,
  onTogglePlay,
  onPlayTrack,
  onNext,
  onPrev,
  onSeek,
  onSetVolume,
  onToggleShuffle,
  onToggleRepeat,
  onChangePlaylist,
  onResetPlaylist,
}: {
  variant?: 'silver' | 'gold';
  view?: ViewKey;
  isDark?: boolean;
  forceDark?: boolean;
  maxWidthClass?: string;
  playlistId: string;
  isCustomPlaylist: boolean;
  playlist: PlaylistData | null;
  loadingPlaylist: boolean;
  playlistError: string | null;
  currentIndex: number;
  currentTrack: PlaylistTrack | null;
  isPlaying: boolean;
  isLoadingTrack: boolean;
  shuffle: boolean;
  repeatMode: RepeatMode;
  volume: number;
  playbackSource: 'youtube' | 'preview' | null;
  currentTimeSec: number;
  durationSec: number;
  onTogglePlay: () => void;
  onPlayTrack: (idx: number) => void;
  onNext: () => void;
  onPrev: () => void;
  onSeek: (sec: number) => void;
  onSetVolume: (v: number) => void;
  onToggleShuffle: () => void;
  onToggleRepeat: () => void;
  onChangePlaylist: (input: string) => boolean;
  onResetPlaylist: () => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const [setupOpen, setSetupOpen] = useState(false);
  const [embedOpen, setEmbedOpen] = useState(false);
  const [playlistInput, setPlaylistInput] = useState('');
  const [inputErr, setInputErr] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [remoteCoverFailed, setRemoteCoverFailed] = useState(false);
  const [duotoneFailed, setDuotoneFailed] = useState(false);
  const lastNonZeroVolRef = useRef(0.85);
  const progressBarRef = useRef<HTMLDivElement | null>(null);
  const draggingProgressRef = useRef(false);

  useEffect(() => {
    setRemoteCoverFailed(false);
  }, [playlist?.coverUrl]);

  const isGold = variant === 'gold';
  const cardCls = isGold
    ? 'gold-glitter-card bg-[#f3f9ff]/80 dark:bg-[#0d1933]/86'
    : 'silver-glitter-card bg-white/66 dark:bg-[#161126]/84';
  const headingCls = isGold ? 'text-[#131f38] dark:text-[#f8f1dc]' : 'text-[#241b35] dark:text-[#f3ecfc]';
  const mutedCls = isGold ? 'text-[#5b4720] dark:text-[#e7d49c]' : 'text-[#475569] dark:text-[#cbd5e1]';
  const surfaceCls = isGold
    ? 'border-[#c6a154]/30 bg-white/55 dark:border-[#f5df9c]/22 dark:bg-[#09152b]/70'
    : 'border-[#94a3b8]/30 bg-white/55 dark:border-[#cbd5e1]/20 dark:bg-[#1d1532]/70';
  const btnCls = isGold
    ? 'border-[#c6a154]/50 bg-white/75 text-[#131f38] hover:bg-white dark:border-[#f5df9c]/40 dark:bg-[#132547]/80 dark:text-[#f8f1dc] dark:hover:bg-[#19305c] focus-visible:ring-[#c6a154] dark:focus-visible:ring-[#fff3cf]'
    : 'border-[#94a3b8]/50 bg-white/75 text-[#241b35] hover:bg-white dark:border-[#cbd5e1]/35 dark:bg-[#231a3a]/80 dark:text-[#f3ecfc] dark:hover:bg-[#2d224a] focus-visible:ring-[#64748b] dark:focus-visible:ring-[#f8fafc]';
  const primaryPlayCls = isGold
    ? 'border-[#b6892b]/70 bg-gradient-to-b from-[#fef3c7] to-[#f5df9c] text-[#131f38] shadow-sm hover:brightness-105 dark:border-[#f5df9c]/65 dark:from-[#d4ab4e] dark:to-[#b6892b] dark:text-[#0c1736]'
    : 'border-[#94a3b8]/70 bg-gradient-to-b from-[#ffffff] to-[#f1e9fc] text-[#241b35] shadow-sm hover:brightness-102 dark:border-[#cbd5e1]/55 dark:from-[#e2e8f0] dark:to-[#cbd5e1] dark:text-[#161126]';
  const activeIconBtnCls = isGold
    ? 'border-[#c6a154]/75 bg-[#f5df9c]/60 text-[#131f38] dark:border-[#f5df9c]/60 dark:bg-[#c6a154]/30 dark:text-[#fff3cf]'
    : 'border-[#94a3b8]/75 bg-[#f3e8ff]/90 text-[#241b35] dark:border-[#cbd5e1]/55 dark:bg-white/20 dark:text-white';
  const activeRowCls = isGold
    ? 'bg-[#f5df9c]/35 text-[#131f38] dark:bg-[#c6a154]/22 dark:text-[#f8f1dc]'
    : 'bg-white/80 text-[#241b35] dark:bg-white/12 dark:text-[#f8fafc]';
  const rowHoverCls = isGold ? 'hover:bg-white/55 dark:hover:bg-[#132547]/65' : 'hover:bg-white/55 dark:hover:bg-white/8';
  const progressFillCls = isGold
    ? 'bg-gradient-to-r from-[#d97706] via-[#c6a154] to-[#f5df9c]'
    : 'bg-gradient-to-r from-[#f472b6] via-[#a78bfa] to-[#60a5fa]';
  const shimmerCls = isGold ? 'gold-shimmer-text' : 'silver-shimmer-text';
  const dividerCls = isGold ? 'gold-divider' : 'silver-divider';

  const totalSec = durationSec > 0 ? durationSec : currentTrack ? Math.round(currentTrack.durationMs / 1000) : 0;
  const progressPct = totalSec > 0 ? Math.min(100, Math.max(0, (currentTimeSec / totalSec) * 100)) : 0;

  const filteredTracks = useMemo(() => {
    const list = playlist?.tracks ?? [];
    const q = searchQuery.trim().toLowerCase();
    if (!q) return list.map((track, idx) => ({ track, idx }));
    return list
      .map((track, idx) => ({ track, idx }))
      .filter(({ track }) => track.title.toLowerCase().includes(q) || track.artist.toLowerCase().includes(q));
  }, [playlist?.tracks, searchQuery]);

  const seekFromClientX = (clientX: number) => {
    const el = progressBarRef.current;
    if (!el || totalSec <= 0) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return;
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    onSeek(Math.round(ratio * totalSec));
  };

  const handleApplyPlaylist = (e: React.FormEvent) => {
    e.preventDefault();
    setInputErr(null);
    const ok = onChangePlaylist(playlistInput);
    if (!ok) {
      setInputErr('Paste a valid Spotify playlist link or ID (e.g. open.spotify.com/playlist/...).');
      return;
    }
    setPlaylistInput('');
    setSetupOpen(false);
  };

  const showRemoteCover = Boolean(playlist?.coverUrl && !remoteCoverFailed);

  return (
    <div className={`${forceDark ? 'dark ' : ''}relative z-[2] mt-6 w-full ${maxWidthClass}`}>
      <section
        aria-label="Shared Spotify playlist"
        className={`${cardCls} relative w-full overflow-hidden rounded-[1.85rem] px-5 py-5 backdrop-blur-md sm:px-8 sm:py-6`}
      >
        <div className="relative z-[1]">
          {/* Header Row: Album Artwork + Vinyl Disc, Title/Metadata, Utility Actions */}
          <div className="flex flex-col gap-3.5 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
            <div className="flex min-w-0 w-full items-center gap-3.5 sm:w-auto sm:flex-1 sm:gap-4">
              {/* Album Art Sleeve with Peeking Spinning Vinyl (reserved w-20/pr-4 slot prevents overlap) */}
              <div className="relative h-16 w-20 shrink-0 pr-4 sm:h-[72px] sm:w-[88px] sm:pr-4">
                <div
                  aria-hidden="true"
                  className={`vinyl-spin ${!isPlaying ? 'vinyl-spin-paused' : ''} absolute right-0 top-1/2 h-14 w-14 -translate-y-1/2 rounded-full border border-black/30 bg-[radial-gradient(circle_at_center,#f8fafc_0%,#f8fafc_15%,#18181b_16%,#27272a_48%,#111113_72%,#27272a_100%)] shadow-md sm:h-16 sm:w-16`}
                >
                  <span
                    className={`absolute left-1/2 top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border border-white/50 ${
                      isGold ? 'bg-[#f5df9c]' : 'bg-[#e9d5ff]'
                    }`}
                  />
                </div>

                <div
                  className={`relative z-[1] h-16 w-16 overflow-hidden rounded-xl border shadow-md sm:h-[72px] sm:w-[72px] ${
                    isGold ? 'border-[#c6a154]/55 dark:border-[#f5df9c]/40' : 'border-white/85 dark:border-[#cbd5e1]/35'
                  }`}
                >
                  {showRemoteCover ? (
                    <img
                      src={playlist!.coverUrl}
                      alt={playlist?.name ?? 'Playlist cover'}
                      referrerPolicy="no-referrer"
                      onError={() => setRemoteCoverFailed(true)}
                      className="h-full w-full object-cover"
                    />
                  ) : !duotoneFailed ? (
                    <DuotonePlaylistCover
                      view={view}
                      isDark={forceDark || isDark}
                      alt={playlist?.name ?? 'Shared playlist cover'}
                      onError={() => setDuotoneFailed(true)}
                    />
                  ) : (
                    <div
                      className={`flex h-full w-full items-center justify-center ${
                        isGold ? 'bg-[#fef9e7] dark:bg-[#132547]' : 'bg-[#fce7f3] dark:bg-[#231a3a]'
                      }`}
                    >
                      <SpotifyGlyph className={`h-6 w-6 ${mutedCls}`} />
                    </div>
                  )}
                </div>
              </div>

              <div className="min-w-0 flex-1 text-left">
                <a
                  href={playlist?.url ?? DEFAULT_PLAYLIST_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={`font-display inline-flex max-w-full items-center gap-1.5 rounded-sm text-xl font-medium tracking-tight underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 sm:text-[1.65rem] ${headingCls} ${
                    isGold ? 'focus-visible:ring-[#c6a154] dark:focus-visible:ring-[#fff3cf]' : 'focus-visible:ring-[#64748b] dark:focus-visible:ring-[#f8fafc]'
                  }`}
                >
                  <span className="truncate">{playlist?.name ?? 'Our Spotify Playlist'}</span>
                  <ExternalLink className={`h-3.5 w-3.5 shrink-0 opacity-75 ${mutedCls}`} aria-hidden="true" />
                </a>
                <p className={`mt-0.5 truncate text-xs ${mutedCls}`}>
                  {playlist
                    ? `${playlist.owner ? `${playlist.owner} · ` : ''}${playlist.tracks.length} songs · Shared soundtrack`
                    : 'Shared soundtrack'}
                </p>
              </div>
            </div>

            <div className="flex shrink-0 flex-wrap items-center gap-2 sm:justify-end">
              <button
                type="button"
                onClick={() => {
                  setSetupOpen((o) => !o);
                  setInputErr(null);
                }}
                aria-expanded={setupOpen}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 ${
                  setupOpen ? activeIconBtnCls : btnCls
                }`}
              >
                <Settings2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Playlist Setup</span>
              </button>

              {playlist && playlist.tracks.length > 0 && (
                <button
                  type="button"
                  onClick={() => setExpanded((prev) => !prev)}
                  aria-expanded={expanded}
                  className={`inline-flex cursor-pointer items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 ${
                    expanded ? activeIconBtnCls : btnCls
                  }`}
                >
                  <ListMusic className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{expanded ? 'Hide Songs' : 'Tracklist'}</span>
                  {expanded ? (
                    <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                </button>
              )}
            </div>
          </div>

          {/* Playlist Setup & Spotify Widget Toggle */}
          {setupOpen && (
            <div className={`mt-4 rounded-2xl border p-4 ${surfaceCls}`}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className={`text-xs font-medium ${headingCls}`}>
                  Switch Spotify playlist or open Spotify&apos;s built-in player
                </p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setEmbedOpen((o) => !o)}
                    aria-pressed={embedOpen}
                    className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors ${
                      embedOpen ? activeIconBtnCls : btnCls
                    }`}
                  >
                    <SpotifyGlyph className="h-3.5 w-3.5" />
                    <span>{embedOpen ? 'Hide Spotify Widget' : 'Use Spotify Widget'}</span>
                  </button>
                  {isCustomPlaylist && (
                    <button
                      type="button"
                      onClick={() => {
                        onResetPlaylist();
                        setSetupOpen(false);
                      }}
                      className={`inline-flex cursor-pointer items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-medium ${btnCls}`}
                    >
                      <RotateCcw className="h-3 w-3" />
                      <span>Reset default</span>
                    </button>
                  )}
                </div>
              </div>

              <form onSubmit={handleApplyPlaylist} className="mt-3 flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={playlistInput}
                  onChange={(e) => setPlaylistInput(e.target.value)}
                  placeholder="Paste any public Spotify playlist link or ID…"
                  aria-label="Spotify playlist link or ID"
                  className={`min-w-[220px] flex-1 rounded-xl border px-3 py-2 text-xs focus:outline-none ${
                    isGold
                      ? 'border-[#c6a154]/45 bg-white/85 text-[#131f38] placeholder:text-[#5b4720]/55 dark:border-[#f5df9c]/35 dark:bg-[#071022]/85 dark:text-[#f8f1dc]'
                      : 'border-[#94a3b8]/45 bg-white/85 text-[#241b35] placeholder:text-[#475569]/55 dark:border-[#cbd5e1]/30 dark:bg-[#140e24]/85 dark:text-[#f3ecfc]'
                  }`}
                />
                <button
                  type="submit"
                  className={`cursor-pointer rounded-xl border px-4 py-2 text-xs font-medium whitespace-nowrap ${primaryPlayCls}`}
                >
                  Load Playlist
                </button>
              </form>
              {inputErr && <p className="mt-2 text-xs text-rose-600 dark:text-rose-300">{inputErr}</p>}

              {embedOpen && (
                <div className="mt-3 overflow-hidden rounded-xl border border-current/15">
                  <iframe
                    title="Spotify Playlist Embed"
                    src={`https://open.spotify.com/embed/playlist/${encodeURIComponent(playlistId)}?utm_source=generator`}
                    width="100%"
                    height="352"
                    allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
                    loading="lazy"
                    className="block w-full border-0"
                  />
                </div>
              )}
            </div>
          )}

          <div aria-hidden="true" className={`${dividerCls} my-4 h-px w-full`} />

          {loadingPlaylist ? (
            <div className={`flex items-center justify-center gap-2 py-4 text-sm italic ${mutedCls}`}>
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              <span>Loading playlist songs…</span>
            </div>
          ) : playlistError || !playlist || playlist.tracks.length === 0 ? (
            <div className="flex flex-col items-center gap-2 py-3 text-center">
              <p className={`text-sm italic ${mutedCls}`}>
                {playlistError ?? 'No songs available right now.'}
              </p>
              {isCustomPlaylist && (
                <button
                  type="button"
                  onClick={onResetPlaylist}
                  className={`inline-flex cursor-pointer items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium ${btnCls}`}
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>Return to default playlist</span>
                </button>
              )}
            </div>
          ) : (
            <div>
              {/* Now Playing Stage */}
              <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex min-w-0 items-center gap-3 text-left">
                  <div
                    aria-hidden="true"
                    className={`flex h-8 w-8 shrink-0 items-end justify-center gap-[3px] rounded-lg border px-1.5 py-2 ${surfaceCls}`}
                  >
                    {[0, 0.25, 0.5, 0.15].map((delay, i) => (
                      <span
                        key={i}
                        className={`w-[2.5px] rounded-full ${
                          isGold ? 'bg-[#b6892b] dark:bg-[#f5df9c]' : 'bg-[#7c3aed] dark:bg-[#e9d5ff]'
                        } ${isPlaying ? 'soundwave-bar h-full' : 'h-1.5 opacity-60'}`}
                        style={isPlaying ? { animationDelay: `${delay}s` } : undefined}
                      />
                    ))}
                  </div>

                  <div className="min-w-0">
                    <p className={`truncate text-base font-medium tracking-tight ${headingCls}`}>
                      {currentTrack?.title ?? playlist.tracks[0].title}
                    </p>
                    <p className={`truncate text-xs ${mutedCls}`}>
                      <span>{currentTrack?.artist ?? playlist.tracks[0].artist}</span>
                      {playbackSource && (
                        <>
                          <span aria-hidden="true"> · </span>
                          <span>{playbackSource === 'youtube' ? 'Full audio' : '30s preview'}</span>
                        </>
                      )}
                    </p>
                  </div>
                </div>

                {/* Transport & Volume Controls */}
                <div className="flex flex-wrap items-center justify-between gap-2 sm:justify-end">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={onToggleShuffle}
                      aria-label={shuffle ? 'Disable shuffle' : 'Enable shuffle'}
                      aria-pressed={shuffle}
                      title="Shuffle"
                      className={`inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-xl border transition-colors focus-visible:outline-none focus-visible:ring-2 ${
                        shuffle ? activeIconBtnCls : btnCls
                      }`}
                    >
                      <Shuffle className="h-4 w-4" aria-hidden="true" />
                    </button>

                    <button
                      type="button"
                      onClick={onPrev}
                      aria-label="Previous song"
                      className={`inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-xl border transition-colors focus-visible:outline-none focus-visible:ring-2 ${btnCls}`}
                    >
                      <SkipBack className="h-4 w-4" aria-hidden="true" />
                    </button>

                    <button
                      type="button"
                      onClick={onTogglePlay}
                      aria-label={isPlaying ? 'Pause song' : 'Play song'}
                      aria-pressed={isPlaying}
                      className={`inline-flex h-10 min-w-[96px] cursor-pointer items-center justify-center gap-1.5 rounded-xl border px-4 text-xs font-semibold whitespace-nowrap shrink-0 transition-transform active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 ${primaryPlayCls}`}
                    >
                      {isLoadingTrack ? (
                        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      ) : isPlaying ? (
                        <Pause className="h-4 w-4 fill-current" aria-hidden="true" />
                      ) : (
                        <Play className="h-4 w-4 fill-current" aria-hidden="true" />
                      )}
                      <span>{isLoadingTrack ? 'Loading' : isPlaying ? 'Pause' : 'Play'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={onNext}
                      aria-label="Next song"
                      className={`inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-xl border transition-colors focus-visible:outline-none focus-visible:ring-2 ${btnCls}`}
                    >
                      <SkipForward className="h-4 w-4" aria-hidden="true" />
                    </button>

                    <button
                      type="button"
                      onClick={onToggleRepeat}
                      aria-label={`Repeat mode: ${repeatMode}`}
                      title={`Repeat: ${repeatMode}`}
                      className={`inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-xl border transition-colors focus-visible:outline-none focus-visible:ring-2 ${
                        repeatMode !== 'off' ? activeIconBtnCls : btnCls
                      }`}
                    >
                      {repeatMode === 'one' ? (
                        <Repeat1 className="h-4 w-4" aria-hidden="true" />
                      ) : (
                        <Repeat className="h-4 w-4" aria-hidden="true" />
                      )}
                    </button>
                  </div>

                  {/* Compact Volume Control */}
                  <div className="hidden items-center gap-1.5 pl-1 md:flex">
                    <button
                      type="button"
                      onClick={() => {
                        if (volume > 0) {
                          lastNonZeroVolRef.current = volume;
                          onSetVolume(0);
                        } else {
                          onSetVolume(lastNonZeroVolRef.current || 0.85);
                        }
                      }}
                      aria-label={volume === 0 ? 'Unmute volume' : 'Mute volume'}
                      className={`inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border transition-colors ${btnCls}`}
                    >
                      {volume === 0 ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
                    </button>
                    <input
                      type="range"
                      aria-label="Volume"
                      min={0}
                      max={1}
                      step={0.02}
                      value={volume}
                      onChange={(e) => onSetVolume(Number(e.target.value))}
                      className={`h-1 w-16 cursor-pointer rounded-full ${
                        isGold ? 'accent-[#b6892b] dark:accent-[#f5df9c]' : 'accent-[#64748b] dark:accent-[#e2e8f0]'
                      }`}
                    />
                  </div>
                </div>
              </div>

              {/* Sleek Custom Progress Scrubber */}
              <div className="mt-4 flex items-center gap-3">
                <span className={`w-10 text-right text-xs tabular-nums ${mutedCls}`}>
                  {formatDuration(currentTimeSec)}
                </span>

                <div
                  ref={progressBarRef}
                  role="slider"
                  tabIndex={0}
                  aria-label="Song progress"
                  aria-valuemin={0}
                  aria-valuemax={Math.max(1, Math.floor(totalSec))}
                  aria-valuenow={Math.min(Math.floor(currentTimeSec), Math.max(1, Math.floor(totalSec)))}
                  onPointerDown={(e) => {
                    draggingProgressRef.current = true;
                    e.currentTarget.setPointerCapture(e.pointerId);
                    seekFromClientX(e.clientX);
                  }}
                  onPointerMove={(e) => {
                    if (draggingProgressRef.current) seekFromClientX(e.clientX);
                  }}
                  onPointerUp={(e) => {
                    draggingProgressRef.current = false;
                    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                      e.currentTarget.releasePointerCapture(e.pointerId);
                    }
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'ArrowRight') onSeek(Math.min(totalSec, currentTimeSec + 5));
                    if (e.key === 'ArrowLeft') onSeek(Math.max(0, currentTimeSec - 5));
                  }}
                  className="group relative flex h-5 flex-1 cursor-pointer touch-none items-center focus:outline-none"
                >
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-black/10 dark:bg-white/12">
                    <div
                      className={`h-full rounded-full transition-[width] duration-150 ${progressFillCls}`}
                      style={{ width: `${progressPct}%` }}
                    />
                  </div>
                  <span
                    aria-hidden="true"
                    className={`pointer-events-none absolute h-3.5 w-3.5 -translate-x-1/2 rounded-full border-2 border-white shadow-sm transition-transform group-hover:scale-110 ${
                      isGold ? 'bg-[#b6892b] dark:bg-[#f5df9c]' : 'bg-[#64748b] dark:bg-[#e2e8f0]'
                    }`}
                    style={{ left: `${progressPct}%` }}
                  />
                </div>

                <span className={`w-10 text-left text-xs tabular-nums ${mutedCls}`}>
                  {formatDuration(totalSec)}
                </span>
              </div>

              {/* Searchable Tracklist Drawer */}
              {expanded && (
                <div className="mt-4">
                  <div className="relative mb-2.5">
                    <Search className={`pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 ${mutedCls}`} />
                    <input
                      type="search"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Filter songs or artists…"
                      aria-label="Filter playlist songs"
                      className={`w-full rounded-xl border py-1.5 pl-8 pr-3 text-xs focus:outline-none ${
                        isGold
                          ? 'border-[#c6a154]/35 bg-white/75 text-[#131f38] placeholder:text-[#5b4720]/55 dark:border-[#f5df9c]/25 dark:bg-[#081226]/75 dark:text-[#f8f1dc]'
                          : 'border-[#94a3b8]/35 bg-white/75 text-[#241b35] placeholder:text-[#475569]/55 dark:border-[#cbd5e1]/25 dark:bg-[#171128]/75 dark:text-[#f3ecfc]'
                      }`}
                    />
                  </div>

                  <div role="list" aria-label="Playlist songs" className="max-h-64 space-y-1 overflow-y-auto pr-1">
                    {filteredTracks.length === 0 ? (
                      <p className={`py-4 text-center text-xs italic ${mutedCls}`}>
                        No tracks match &ldquo;{searchQuery}&rdquo;.
                      </p>
                    ) : (
                      filteredTracks.map(({ track, idx }) => {
                        const active = idx === currentIndex;
                        return (
                          <button
                            key={`${track.id}-${idx}`}
                            type="button"
                            role="listitem"
                            onClick={() => onPlayTrack(idx)}
                            className={`flex w-full cursor-pointer items-center justify-between gap-3 rounded-xl px-3 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 ${
                              active ? activeRowCls : `${headingCls} ${rowHoverCls}`
                            } ${
                              isGold
                                ? 'focus-visible:ring-[#c6a154] dark:focus-visible:ring-[#fff3cf]'
                                : 'focus-visible:ring-[#64748b] dark:focus-visible:ring-[#f8fafc]'
                            }`}
                          >
                            <div className="flex min-w-0 items-center gap-3">
                              <span className={`w-6 shrink-0 text-right text-xs tabular-nums ${active ? shimmerCls : mutedCls}`}>
                                {active && isPlaying ? '✦' : String(idx + 1).padStart(2, '0')}
                              </span>
                              <div className="min-w-0">
                                <p className="truncate text-sm font-normal">{track.title}</p>
                                <p className={`truncate text-xs italic ${mutedCls}`}>{track.artist}</p>
                              </div>
                            </div>
                            <span className={`shrink-0 text-xs tabular-nums ${mutedCls}`}>
                              {formatDuration(track.durationMs / 1000)}
                            </span>
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </section>
    </div>
  );
});
