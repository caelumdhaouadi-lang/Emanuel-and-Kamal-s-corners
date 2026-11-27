import { useCallback, useEffect, useRef, useState } from 'react';
import type { DualWeatherState, PlaylistData, ViewKey, WeatherCondition, WeatherLocationInfo } from '../types/app';

declare global {
  interface Window {
    YT?: {
      Player: new (
        el: HTMLElement | string,
        opts: {
          videoId?: string;
          width?: number;
          height?: number;
          playerVars?: Record<string, string | number>;
          events?: {
            onReady?: () => void;
            onStateChange?: (e: { data: number }) => void;
            onError?: () => void;
          };
        }
      ) => {
        playVideo?: () => void;
        pauseVideo?: () => void;
        loadVideoById?: (id: string) => void;
        seekTo?: (sec: number, allowSeekAhead?: boolean) => void;
        setVolume?: (volume: number) => void;
        getCurrentTime?: () => number;
        getDuration?: () => number;
        destroy?: () => void;
      };
      PlayerState?: { ENDED: number; PLAYING: number; PAUSED: number };
    };
    onYouTubeIframeAPIReady?: () => void;
  }
}

const ytWaiters = new Set<() => void>();
let ytHooked = false;

export function loadYouTubeIframeAPI(onReady: () => void, onError?: () => void): () => void {
  if (window.YT?.Player) {
    onReady();
    return () => {};
  }
  ytWaiters.add(onReady);
  if (!ytHooked) {
    ytHooked = true;
    const prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      prev?.();
      ytWaiters.forEach((cb) => cb());
      ytWaiters.clear();
    };
  }
  const existingScript = document.querySelector<HTMLScriptElement>(
    'script[src="https://www.youtube.com/iframe_api"]'
  );
  if (existingScript) {
    if (onError) existingScript.addEventListener('error', onError);
  } else {
    const script = document.createElement('script');
    script.src = 'https://www.youtube.com/iframe_api';
    script.async = true;
    if (onError) script.addEventListener('error', onError);
    document.head.appendChild(script);
  }
  return () => {
    ytWaiters.delete(onReady);
  };
}

export function useYouTubeOrPreviewSong({
  ytVideoId,
  fallbackAudioUrl,
  onBeforePlay,
}: {
  ytVideoId: string;
  fallbackAudioUrl: string;
  onBeforePlay?: () => void;
}) {
  const [isPlaying, setIsPlaying] = useState(false);
  const ytHostRef = useRef<HTMLDivElement | null>(null);
  const ytPlayerRef = useRef<InstanceType<NonNullable<Window['YT']>['Player']> | null>(null);
  const ytReadyRef = useRef(false);
  const ytFailedRef = useRef(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const wantPlayRef = useRef(false);
  const usingFallbackRef = useRef(false);
  const onBeforePlayRef = useRef(onBeforePlay);
  onBeforePlayRef.current = onBeforePlay;

  const playFallback = useCallback(() => {
    usingFallbackRef.current = true;
    try {
      ytPlayerRef.current?.pauseVideo?.();
    } catch {
      // ignore
    }
    const audio = audioRef.current;
    if (audio) {
      audio
        .play()
        .then(() => setIsPlaying(true))
        .catch(() => {
          wantPlayRef.current = false;
          setIsPlaying(false);
        });
    }
  }, []);

  useEffect(() => {
    const audio = new Audio(fallbackAudioUrl);
    audio.preload = 'none';
    audio.onended = () => {
      wantPlayRef.current = false;
      setIsPlaying(false);
    };
    audio.onpause = () => {
      if (usingFallbackRef.current) setIsPlaying(false);
    };
    audio.onplay = () => {
      if (usingFallbackRef.current) setIsPlaying(true);
    };
    audioRef.current = audio;

    let disposed = false;
    const cancelLoad = loadYouTubeIframeAPI(
      () => {
        if (!disposed && ytHostRef.current && window.YT?.Player && !ytPlayerRef.current) {
          try {
            ytPlayerRef.current = new window.YT.Player(ytHostRef.current, {
              videoId: ytVideoId,
              width: 200,
              height: 200,
              playerVars: {
                autoplay: 0,
                controls: 0,
                disablekb: 1,
                fs: 0,
                modestbranding: 1,
                playsinline: 1,
                rel: 0,
                origin: window.location.origin,
              },
              events: {
                onReady: () => {
                  if (disposed) return;
                  ytReadyRef.current = true;
                  if (wantPlayRef.current && !usingFallbackRef.current && !ytFailedRef.current) {
                    audioRef.current?.pause();
                    ytPlayerRef.current?.playVideo?.();
                  }
                },
                onStateChange: (e) => {
                  if (disposed || usingFallbackRef.current) return;
                  const ended = window.YT?.PlayerState?.ENDED ?? 0;
                  const playing = window.YT?.PlayerState?.PLAYING ?? 1;
                  const paused = window.YT?.PlayerState?.PAUSED ?? 2;
                  if (e.data === playing) setIsPlaying(true);
                  else if (e.data === paused) setIsPlaying(false);
                  else if (e.data === ended) {
                    wantPlayRef.current = false;
                    setIsPlaying(false);
                  }
                },
                onError: () => {
                  if (disposed) return;
                  ytFailedRef.current = true;
                  if (wantPlayRef.current && !usingFallbackRef.current) playFallback();
                },
              },
            });
          } catch {
            ytFailedRef.current = true;
          }
        }
      },
      () => {
        ytFailedRef.current = true;
      }
    );

    return () => {
      disposed = true;
      cancelLoad();
      audio.pause();
      audio.src = '';
      audioRef.current = null;
      try {
        ytPlayerRef.current?.destroy?.();
      } catch {
        // ignore
      }
      ytPlayerRef.current = null;
    };
  }, [fallbackAudioUrl, playFallback, ytVideoId]);

  const pause = useCallback(() => {
    wantPlayRef.current = false;
    setIsPlaying(false);
    audioRef.current?.pause();
    if (ytReadyRef.current && !ytFailedRef.current) {
      try {
        ytPlayerRef.current?.pauseVideo?.();
      } catch {
        // ignore
      }
    }
  }, []);

  const togglePlay = useCallback(() => {
    if (isPlaying || wantPlayRef.current) {
      pause();
    } else {
      onBeforePlayRef.current?.();
      wantPlayRef.current = true;
      setIsPlaying(true);
      if (ytReadyRef.current && !ytFailedRef.current && ytPlayerRef.current) {
        usingFallbackRef.current = false;
        audioRef.current?.pause();
        try {
          ytPlayerRef.current.playVideo?.();
        } catch {
          ytFailedRef.current = true;
          playFallback();
        }
      } else {
        playFallback();
      }
    }
  }, [isPlaying, pause, playFallback]);

  return { isPlaying, togglePlay, pause, ytHostRef };
}

export function useNightMelody(onBeforePlay?: () => void) {
  return useYouTubeOrPreviewSong({
    ytVideoId: 'kuBZXuRvuqE',
    fallbackAudioUrl:
      'https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview221/v4/7e/b2/c3/7eb2c3d7-b35c-d643-9108-a42127aae4ba/mzaf_1553514803208451435.plus.aac.p.m4a',
    onBeforePlay,
  });
}

export function useDayMelody(onBeforePlay?: () => void) {
  return useYouTubeOrPreviewSong({
    ytVideoId: '6Q2UITMeKpM',
    fallbackAudioUrl:
      'https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview211/v4/85/72/66/8572665a-d35f-ce5d-43c5-9ae4b69b4b46/mzaf_2317272666428796662.plus.aac.p.m4a',
    onBeforePlay,
  });
}

const DEFAULT_PLAYLIST_ID = '4vf1o48sySD4UnBgWa8oRu';
const CUSTOM_PLAYLIST_STORAGE_KEY = 'our_corners_playlist_id_v1';
const PLAYLIST_VOLUME_STORAGE_KEY = 'our_corners_playlist_vol_v1';

export type RepeatMode = 'off' | 'all' | 'one';

function readStoredPlaylistId(): string {
  try {
    const val = window.localStorage.getItem(CUSTOM_PLAYLIST_STORAGE_KEY);
    return val && /^[a-zA-Z0-9]{16,32}$/.test(val) ? val : DEFAULT_PLAYLIST_ID;
  } catch {
    return DEFAULT_PLAYLIST_ID;
  }
}

function readStoredVolume(): number {
  try {
    const raw = window.localStorage.getItem(PLAYLIST_VOLUME_STORAGE_KEY);
    const n = raw ? Number(raw) : 0.85;
    return Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 0.85;
  } catch {
    return 0.85;
  }
}

export function extractSpotifyPlaylistId(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  if (/^[a-zA-Z0-9]{16,32}$/.test(trimmed)) return trimmed;
  const match = trimmed.match(/open\.spotify\.com\/playlist\/([a-zA-Z0-9]{16,32})/);
  if (match?.[1]) return match[1];
  const uriMatch = trimmed.match(/spotify:playlist:([a-zA-Z0-9]{16,32})/);
  if (uriMatch?.[1]) return uriMatch[1];
  return null;
}

export function usePlaylistPlayer(onBeforePlay?: () => void) {
  const [playlistId, setPlaylistId] = useState<string>(() => readStoredPlaylistId());
  const [playlist, setPlaylist] = useState<PlaylistData | null>(null);
  const [loadingPlaylist, setLoadingPlaylist] = useState(true);
  const [playlistError, setPlaylistError] = useState<string | null>(null);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isLoadingTrack, setIsLoadingTrack] = useState(false);
  const [shuffle, setShuffle] = useState(false);
  const [repeatMode, setRepeatMode] = useState<RepeatMode>('all');
  const [volume, setVolumeState] = useState<number>(() => readStoredVolume());
  const [playbackSource, setPlaybackSource] = useState<'youtube' | 'preview' | null>(null);
  const [currentTimeSec, setCurrentTimeSec] = useState(0);
  const [durationSec, setDurationSec] = useState(0);

  const ytHostRef = useRef<HTMLDivElement | null>(null);
  const ytPlayerRef = useRef<InstanceType<NonNullable<Window['YT']>['Player']> | null>(null);
  const ytReadyRef = useRef(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const usingFallbackRef = useRef(false);

  const playlistRef = useRef<PlaylistData | null>(null);
  playlistRef.current = playlist;
  const indexRef = useRef(currentIndex);
  indexRef.current = currentIndex;
  const shuffleRef = useRef(shuffle);
  shuffleRef.current = shuffle;
  const repeatRef = useRef<RepeatMode>(repeatMode);
  repeatRef.current = repeatMode;
  const volumeRef = useRef(volume);
  volumeRef.current = volume;
  const currentTimeRef = useRef(currentTimeSec);
  currentTimeRef.current = currentTimeSec;
  const onBeforePlayRef = useRef(onBeforePlay);
  onBeforePlayRef.current = onBeforePlay;

  const sessionRef = useRef(0);
  const lookupCacheRef = useRef<Map<string, { videoIds: string[]; previewUrl: string | null }>>(
    new Map()
  );
  const timeoutRef = useRef<number | null>(null);
  const activeCandidateRef = useRef<{
    session: number;
    videoIds: string[];
    candidateIndex: number;
    previewUrl: string | null;
  }>({ session: 0, videoIds: [], candidateIndex: 0, previewUrl: null });
  const playTrackRef = useRef<(idx: number) => void>(() => {});

  const clearFallbackTimer = useCallback(() => {
    if (timeoutRef.current !== null) {
      window.clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
    }
  }, []);

  const pickNextIndex = useCallback((len: number, idx: number, isShuffle: boolean) => {
    if (len <= 1) return 0;
    if (!isShuffle) return (idx + 1) % len;
    let next = Math.floor(Math.random() * len);
    if (next === idx) next = (idx + 1) % len;
    return next;
  }, []);

  useEffect(() => {
    let active = true;
    setLoadingPlaylist(true);
    setPlaylistError(null);
    const qs = playlistId !== DEFAULT_PLAYLIST_ID ? `?id=${encodeURIComponent(playlistId)}` : '';
    fetch(`/api/playlist${qs}`)
      .then(async (res) => {
        const body = (await res.json()) as PlaylistData & { error?: string };
        if (!res.ok) throw new Error(body?.error || 'Could not load playlist');
        return body;
      })
      .then((data) => {
        if (!active) return;
        setPlaylist(data);
        setCurrentIndex(0);
        setCurrentTimeSec(0);
        setDurationSec(data.tracks[0] ? Math.round(data.tracks[0].durationMs / 1000) : 0);
        setPlaylistError(null);
      })
      .catch((err) => {
        if (active) {
          setPlaylistError(err instanceof Error ? err.message : 'Unable to load the playlist right now.');
        }
      })
      .finally(() => {
        if (active) setLoadingPlaylist(false);
      });
    return () => {
      active = false;
    };
  }, [playlistId]);

  const handleTrackEnded = useCallback(() => {
    const tracks = playlistRef.current?.tracks ?? [];
    if (tracks.length === 0) {
      setIsPlaying(false);
      return;
    }
    const mode = repeatRef.current;
    if (mode === 'one') {
      playTrackRef.current(indexRef.current);
      return;
    }
    if (mode === 'off' && !shuffleRef.current && indexRef.current >= tracks.length - 1) {
      setIsPlaying(false);
      return;
    }
    playTrackRef.current(pickNextIndex(tracks.length, indexRef.current, shuffleRef.current));
  }, [pickNextIndex]);

  useEffect(() => {
    const audio = new Audio();
    audio.preload = 'metadata';
    audio.volume = volumeRef.current;
    audio.onplay = () => {
      if (usingFallbackRef.current) setIsPlaying(true);
    };
    audio.onpause = () => {
      if (usingFallbackRef.current) setIsPlaying(false);
    };
    audio.onended = () => {
      if (usingFallbackRef.current) handleTrackEnded();
    };
    audioRef.current = audio;

    return () => {
      clearFallbackTimer();
      audio.pause();
      audio.src = '';
      audioRef.current = null;
      try {
        ytPlayerRef.current?.destroy?.();
      } catch {
        // ignore
      }
      ytPlayerRef.current = null;
    };
  }, [clearFallbackTimer, handleTrackEnded]);

  useEffect(() => {
    if (!isPlaying) return;
    const id = window.setInterval(() => {
      if (usingFallbackRef.current && audioRef.current) {
        setCurrentTimeSec(audioRef.current.currentTime || 0);
        if (Number.isFinite(audioRef.current.duration) && audioRef.current.duration > 0) {
          setDurationSec(audioRef.current.duration);
        }
      } else if (ytReadyRef.current && ytPlayerRef.current) {
        const cur = ytPlayerRef.current.getCurrentTime?.() ?? 0;
        const dur = ytPlayerRef.current.getDuration?.() ?? 0;
        if (Number.isFinite(cur)) setCurrentTimeSec(cur);
        if (Number.isFinite(dur) && dur > 0) setDurationSec(dur);
      }
    }, 450);
    return () => window.clearInterval(id);
  }, [isPlaying]);

  const playAudioPreview = useCallback(
    (url: string | null) => {
      clearFallbackTimer();
      if (!url || !audioRef.current) {
        setIsLoadingTrack(false);
        setIsPlaying(false);
        setPlaybackSource(null);
        return;
      }
      usingFallbackRef.current = true;
      setPlaybackSource('preview');
      try {
        ytPlayerRef.current?.pauseVideo?.();
      } catch {
        // ignore
      }
      setIsLoadingTrack(false);
      audioRef.current.volume = volumeRef.current;
      audioRef.current.src = url;
      audioRef.current
        .play()
        .then(() => setIsPlaying(true))
        .catch(() => setIsPlaying(false));
    },
    [clearFallbackTimer]
  );

  const armWatchdog = useCallback(
    (session: number) => {
      clearFallbackTimer();
      timeoutRef.current = window.setTimeout(() => {
        if (activeCandidateRef.current.session === session && !usingFallbackRef.current) {
          const c = activeCandidateRef.current;
          const nextCand = c.candidateIndex + 1;
          if (nextCand < c.videoIds.length && ytReadyRef.current && ytPlayerRef.current) {
            c.candidateIndex = nextCand;
            armWatchdog(session);
            ytPlayerRef.current.loadVideoById?.(c.videoIds[nextCand]);
          } else {
            playAudioPreview(c.previewUrl);
          }
        }
      }, 4500);
    },
    [clearFallbackTimer, playAudioPreview]
  );

  const playYouTubeCandidate = useCallback(
    (videoId: string) => {
      if (!ytHostRef.current || !window.YT?.Player) {
        playAudioPreview(activeCandidateRef.current.previewUrl);
        return;
      }
      const session = activeCandidateRef.current.session;
      armWatchdog(session);
      usingFallbackRef.current = false;
      setPlaybackSource('youtube');
      audioRef.current?.pause();
      if (ytPlayerRef.current && ytReadyRef.current) {
        ytPlayerRef.current.setVolume?.(Math.round(volumeRef.current * 100));
        ytPlayerRef.current.loadVideoById?.(videoId);
      } else {
        if (ytPlayerRef.current) {
          try {
            ytPlayerRef.current.destroy?.();
          } catch {
            // ignore
          }
          ytPlayerRef.current = null;
          ytReadyRef.current = false;
        }
        ytPlayerRef.current = new window.YT.Player(ytHostRef.current, {
          videoId,
          width: 200,
          height: 200,
          playerVars: {
            autoplay: 1,
            controls: 0,
            disablekb: 1,
            fs: 0,
            modestbranding: 1,
            playsinline: 1,
            rel: 0,
            origin: window.location.origin,
          },
          events: {
            onReady: () => {
              ytReadyRef.current = true;
              ytPlayerRef.current?.setVolume?.(Math.round(volumeRef.current * 100));
              ytPlayerRef.current?.playVideo?.();
            },
            onStateChange: (e) => {
              if (usingFallbackRef.current) return;
              const ended = window.YT?.PlayerState?.ENDED ?? 0;
              const playing = window.YT?.PlayerState?.PLAYING ?? 1;
              const paused = window.YT?.PlayerState?.PAUSED ?? 2;
              if (e.data === playing) {
                clearFallbackTimer();
                setIsLoadingTrack(false);
                setIsPlaying(true);
                const dur = ytPlayerRef.current?.getDuration?.() ?? 0;
                if (Number.isFinite(dur) && dur > 0) setDurationSec(dur);
              } else if (e.data === paused) {
                setIsPlaying(false);
              } else if (e.data === ended) {
                handleTrackEnded();
              }
            },
            onError: () => {
              const c = activeCandidateRef.current;
              if (c.session !== sessionRef.current) return;
              const nextCand = c.candidateIndex + 1;
              if (nextCand < c.videoIds.length) {
                c.candidateIndex = nextCand;
                armWatchdog(c.session);
                ytPlayerRef.current?.loadVideoById?.(c.videoIds[nextCand]);
              } else {
                playAudioPreview(c.previewUrl);
              }
            },
          },
        });
      }
    },
    [armWatchdog, clearFallbackTimer, handleTrackEnded, playAudioPreview]
  );

  const playTrack = useCallback(
    async (idx: number) => {
      const track = playlistRef.current?.tracks[idx];
      if (!track) return;
      onBeforePlayRef.current?.();
      clearFallbackTimer();
      const session = ++sessionRef.current;
      setCurrentIndex(idx);
      setCurrentTimeSec(0);
      setDurationSec(Math.round(track.durationMs / 1000));
      setIsLoadingTrack(true);
      setIsPlaying(false);

      try {
        let info = lookupCacheRef.current.get(track.id);
        if (!info) {
          const qs = new URLSearchParams({
            title: track.title,
            artist: track.artist,
          });
          const res = await fetch(`/api/playlist/track/${encodeURIComponent(track.id)}?${qs.toString()}`);
          if (!res.ok) throw new Error('Track lookup failed');
          info = (await res.json()) as { videoIds: string[]; previewUrl: string | null };
          lookupCacheRef.current.set(track.id, info);
        }
        if (session !== sessionRef.current) return;
        const previewUrl = info.previewUrl ?? track.previewUrl;
        activeCandidateRef.current = {
          session,
          videoIds: info.videoIds,
          candidateIndex: 0,
          previewUrl,
        };
        if (info.videoIds.length > 0 && window.YT?.Player) {
          playYouTubeCandidate(info.videoIds[0]);
        } else if (info.videoIds.length > 0) {
          timeoutRef.current = window.setTimeout(() => {
            if (session === sessionRef.current && !usingFallbackRef.current) {
              playAudioPreview(previewUrl);
            }
          }, 4500);
          loadYouTubeIframeAPI(
            () => {
              if (session === sessionRef.current) playYouTubeCandidate(info!.videoIds[0]);
            },
            () => {
              if (session === sessionRef.current) playAudioPreview(previewUrl);
            }
          );
        } else {
          playAudioPreview(previewUrl);
        }
      } catch {
        if (session === sessionRef.current) playAudioPreview(track.previewUrl);
      }
    },
    [clearFallbackTimer, playAudioPreview, playYouTubeCandidate]
  );
  playTrackRef.current = playTrack;

  const pause = useCallback(() => {
    clearFallbackTimer();
    sessionRef.current += 1;
    setIsPlaying(false);
    setIsLoadingTrack(false);
    audioRef.current?.pause();
    if (ytReadyRef.current && ytPlayerRef.current) {
      try {
        ytPlayerRef.current.pauseVideo?.();
      } catch {
        // ignore
      }
    }
  }, [clearFallbackTimer]);

  const togglePlay = useCallback(() => {
    if (isPlaying || isLoadingTrack) {
      pause();
      return;
    }
    onBeforePlayRef.current?.();
    if (usingFallbackRef.current && audioRef.current?.src) {
      audioRef.current.volume = volumeRef.current;
      audioRef.current
        .play()
        .then(() => setIsPlaying(true))
        .catch(() => void playTrack(indexRef.current));
    } else if (ytReadyRef.current && ytPlayerRef.current && activeCandidateRef.current.videoIds.length > 0) {
      ytPlayerRef.current.setVolume?.(Math.round(volumeRef.current * 100));
      ytPlayerRef.current.playVideo?.();
    } else {
      void playTrack(indexRef.current);
    }
  }, [isLoadingTrack, isPlaying, pause, playTrack]);

  const nextTrack = useCallback(() => {
    const tracks = playlistRef.current?.tracks ?? [];
    if (tracks.length === 0) return;
    void playTrack(pickNextIndex(tracks.length, indexRef.current, shuffleRef.current));
  }, [pickNextIndex, playTrack]);

  const prevTrack = useCallback(() => {
    const tracks = playlistRef.current?.tracks ?? [];
    if (tracks.length === 0) return;
    if (currentTimeRef.current > 4) {
      if (usingFallbackRef.current && audioRef.current) {
        audioRef.current.currentTime = 0;
      } else {
        ytPlayerRef.current?.seekTo?.(0, true);
      }
      setCurrentTimeSec(0);
      return;
    }
    void playTrack((indexRef.current - 1 + tracks.length) % tracks.length);
  }, [playTrack]);

  const seekTo = useCallback((sec: number) => {
    setCurrentTimeSec(sec);
    if (usingFallbackRef.current && audioRef.current) {
      audioRef.current.currentTime = sec;
    } else {
      ytPlayerRef.current?.seekTo?.(sec, true);
    }
  }, []);

  const setVolume = useCallback((nextVol: number) => {
    const clamped = Math.min(1, Math.max(0, nextVol));
    setVolumeState(clamped);
    try {
      window.localStorage.setItem(PLAYLIST_VOLUME_STORAGE_KEY, String(clamped));
    } catch {
      // ignore
    }
    if (audioRef.current) audioRef.current.volume = clamped;
    ytPlayerRef.current?.setVolume?.(Math.round(clamped * 100));
  }, []);

  const toggleShuffle = useCallback(() => {
    setShuffle((prev) => !prev);
  }, []);

  const toggleRepeat = useCallback(() => {
    setRepeatMode((prev) => (prev === 'all' ? 'one' : prev === 'one' ? 'off' : 'all'));
  }, []);

  const changePlaylist = useCallback(
    (input: string): boolean => {
      const nextId = extractSpotifyPlaylistId(input);
      if (!nextId) return false;
      pause();
      activeCandidateRef.current = { session: ++sessionRef.current, videoIds: [], candidateIndex: 0, previewUrl: null };
      try {
        window.localStorage.setItem(CUSTOM_PLAYLIST_STORAGE_KEY, nextId);
      } catch {
        // ignore
      }
      setPlaylistId(nextId);
      return true;
    },
    [pause]
  );

  const resetPlaylist = useCallback(() => {
    pause();
    activeCandidateRef.current = { session: ++sessionRef.current, videoIds: [], candidateIndex: 0, previewUrl: null };
    try {
      window.localStorage.removeItem(CUSTOM_PLAYLIST_STORAGE_KEY);
    } catch {
      // ignore
    }
    setPlaylistId(DEFAULT_PLAYLIST_ID);
  }, [pause]);

  return {
    playlistId,
    isCustomPlaylist: playlistId !== DEFAULT_PLAYLIST_ID,
    playlist,
    loadingPlaylist,
    playlistError,
    currentIndex,
    currentTrack: playlist?.tracks[currentIndex] ?? null,
    isPlaying,
    isLoadingTrack,
    shuffle,
    repeatMode,
    volume,
    playbackSource,
    currentTimeSec,
    durationSec,
    togglePlay,
    pause,
    playTrack,
    nextTrack,
    prevTrack,
    seekTo,
    setVolume,
    toggleShuffle,
    toggleRepeat,
    changePlaylist,
    resetPlaylist,
    ytHostRef,
  };
}

interface ViewSoundConfig {
  chords: [number[], number[]];
  chordCycleMs: number;
  padCutoff: number;
  padVolume: number;
  melodyScale: number[];
  phraseIntervalMs: [number, number];
  noiseCutoff: number;
  noiseGain: number;
  swellHz: number;
}

const SOUND_CONFIGS: Record<ViewKey, ViewSoundConfig> = {
  front: {
    chords: [
      [174.61, 261.63, 329.63, 392, 440],
      [146.83, 220, 293.66, 329.63, 349.23],
    ],
    chordCycleMs: 12000,
    padCutoff: 420,
    padVolume: 0.036,
    melodyScale: [349.23, 392, 440, 523.25, 587.33, 659.25, 783.99],
    phraseIntervalMs: [3400, 5600],
    noiseCutoff: 360,
    noiseGain: 0.022,
    swellHz: 0.075,
  },
  kamal: {
    chords: [
      [146.83, 220, 277.18, 329.63, 369.99],
      [196, 246.94, 293.66, 369.99, 440],
    ],
    chordCycleMs: 11500,
    padCutoff: 400,
    padVolume: 0.034,
    melodyScale: [440, 493.88, 554.37, 659.25, 739.99, 880],
    phraseIntervalMs: [3100, 5200],
    noiseCutoff: 880,
    noiseGain: 0.044,
    swellHz: 0.095,
  },
  emanuel: {
    chords: [
      [155.56, 233.08, 293.66, 349.23, 392],
      [130.81, 196, 233.08, 293.66, 349.23],
    ],
    chordCycleMs: 13000,
    padCutoff: 390,
    padVolume: 0.036,
    melodyScale: [311.13, 349.23, 392, 466.16, 523.25, 587.33],
    phraseIntervalMs: [3600, 6000],
    noiseCutoff: 460,
    noiseGain: 0.056,
    swellHz: 0.1,
  },
  constellation: {
    chords: [
      [110, 164.81, 220, 246.94, 277.18],
      [92.5, 138.59, 185, 220, 246.94],
    ],
    chordCycleMs: 14500,
    padCutoff: 360,
    padVolume: 0.034,
    melodyScale: [440, 493.88, 554.37, 659.25, 830.61, 880, 987.77],
    phraseIntervalMs: [3000, 5100],
    noiseCutoff: 240,
    noiseGain: 0.02,
    swellHz: 0.055,
  },
};

function createPinkNoiseBuffer(ctx: AudioContext) {
  const len = ctx.sampleRate * 5;
  const buf = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const data = buf.getChannelData(ch);
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.969 * b2 + white * 0.153852;
      b3 = 0.8665 * b3 + white * 0.3104856;
      b4 = 0.55 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.016898;
      data[i] = Math.max(-1, Math.min(1, (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.075));
      b6 = white * 0.115926;
    }
    const fade = Math.min(1024, Math.floor(len / 8));
    for (let i = 0; i < fade; i++) {
      const f = i / fade;
      data[i] *= f;
      data[len - 1 - i] *= f;
    }
  }
  return buf;
}

export function useAmbientSound({
  view,
  unlocked,
  ducked,
}: {
  view: ViewKey;
  unlocked: boolean;
  ducked: boolean;
}) {
  const [isPlaying, setIsPlaying] = useState(false);
  const ctxRef = useRef<AudioContext | null>(null);
  const masterRef = useRef<GainNode | null>(null);
  const padGainRef = useRef<GainNode | null>(null);
  const padFilterRef = useRef<BiquadFilterNode | null>(null);
  const noiseFilterRef = useRef<BiquadFilterNode | null>(null);
  const noiseGainRef = useRef<GainNode | null>(null);
  const oscsRef = useRef<OscillatorNode[]>([]);
  const chordTimerRef = useRef<number | null>(null);
  const phraseTimerRef = useRef<number | null>(null);
  const viewRef = useRef(view);
  viewRef.current = view;
  const playingRef = useRef(isPlaying);
  playingRef.current = isPlaying;

  const stopAll = useCallback(() => {
    if (chordTimerRef.current !== null) window.clearInterval(chordTimerRef.current);
    if (phraseTimerRef.current !== null) window.clearTimeout(phraseTimerRef.current);
    chordTimerRef.current = null;
    phraseTimerRef.current = null;
    oscsRef.current.forEach((o) => {
      try {
        o.stop();
      } catch {
        // ignore
      }
    });
    oscsRef.current = [];
    if (ctxRef.current && ctxRef.current.state !== 'closed') {
      ctxRef.current.close().catch(() => {});
    }
    ctxRef.current = null;
    masterRef.current = null;
    setIsPlaying(false);
  }, []);

  const startSound = useCallback(() => {
    if (playingRef.current) return;
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    try {
      const ctx = new AudioCtx();
      if (ctx.state === 'suspended') void ctx.resume();
      ctxRef.current = ctx;

      const master = ctx.createGain();
      master.gain.setValueAtTime(ducked ? 0.15 : 0.75, ctx.currentTime);
      master.connect(ctx.destination);
      masterRef.current = master;

      const cfg = SOUND_CONFIGS[viewRef.current];

      const padFilter = ctx.createBiquadFilter();
      padFilter.type = 'lowpass';
      padFilter.frequency.setValueAtTime(cfg.padCutoff, ctx.currentTime);
      padFilterRef.current = padFilter;

      const padGain = ctx.createGain();
      padGain.gain.setValueAtTime(cfg.padVolume, ctx.currentTime);
      padGainRef.current = padGain;

      padFilter.connect(padGain);
      padGain.connect(master);

      let chordIdx = 0;
      const activeOscs: OscillatorNode[] = [];
      cfg.chords[0].forEach((freq, i) => {
        const osc = ctx.createOscillator();
        osc.type = i % 2 === 0 ? 'sine' : 'triangle';
        osc.frequency.setValueAtTime(freq, ctx.currentTime);
        const voiceGain = ctx.createGain();
        voiceGain.gain.setValueAtTime(0.18, ctx.currentTime);
        osc.connect(voiceGain);
        voiceGain.connect(padFilter);
        osc.start();
        activeOscs.push(osc);
      });
      oscsRef.current = activeOscs;

      const noiseSrc = ctx.createBufferSource();
      noiseSrc.buffer = createPinkNoiseBuffer(ctx);
      noiseSrc.loop = true;

      const noiseFilter = ctx.createBiquadFilter();
      noiseFilter.type = 'lowpass';
      noiseFilter.frequency.setValueAtTime(cfg.noiseCutoff, ctx.currentTime);
      noiseFilterRef.current = noiseFilter;

      const noiseGain = ctx.createGain();
      noiseGain.gain.setValueAtTime(cfg.noiseGain, ctx.currentTime);
      noiseGainRef.current = noiseGain;

      noiseSrc.connect(noiseFilter);
      noiseFilter.connect(noiseGain);
      noiseGain.connect(master);
      noiseSrc.start();

      chordTimerRef.current = window.setInterval(() => {
        if (!ctxRef.current) return;
        const c = SOUND_CONFIGS[viewRef.current];
        chordIdx = (chordIdx + 1) % c.chords.length;
        const freqs = c.chords[chordIdx];
        const t = ctxRef.current.currentTime;
        oscsRef.current.forEach((osc, idx) => {
          const target = freqs[idx % freqs.length];
          osc.frequency.exponentialRampToValueAtTime(target, t + 3.2);
        });
      }, cfg.chordCycleMs);

      const scheduleNote = () => {
        if (!ctxRef.current) return;
        const c = SOUND_CONFIGS[viewRef.current];
        const [minMs, maxMs] = c.phraseIntervalMs;
        const delay = minMs + Math.random() * (maxMs - minMs);
        phraseTimerRef.current = window.setTimeout(() => {
          if (!ctxRef.current || !masterRef.current) return;
          const now = ctxRef.current.currentTime;
          const freq = c.melodyScale[Math.floor(Math.random() * c.melodyScale.length)];
          const osc = ctxRef.current.createOscillator();
          const gain = ctxRef.current.createGain();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(freq, now);
          gain.gain.setValueAtTime(0.0001, now);
          gain.gain.linearRampToValueAtTime(0.032, now + 0.08);
          gain.gain.exponentialRampToValueAtTime(0.0001, now + 2.4);
          osc.connect(gain);
          gain.connect(masterRef.current);
          osc.start(now);
          osc.stop(now + 2.5);
          scheduleNote();
        }, delay);
      };
      scheduleNote();

      setIsPlaying(true);
    } catch {
      setIsPlaying(false);
    }
  }, [ducked]);

  const toggleSound = useCallback(() => {
    if (playingRef.current) stopAll();
    else startSound();
  }, [startSound, stopAll]);

  useEffect(() => {
    if (!ctxRef.current || !masterRef.current) return;
    const now = ctxRef.current.currentTime;
    masterRef.current.gain.setTargetAtTime(ducked ? 0.12 : 0.75, now, 0.25);
  }, [ducked]);

  useEffect(() => {
    if (!ctxRef.current || !padFilterRef.current || !padGainRef.current || !noiseFilterRef.current || !noiseGainRef.current) {
      return;
    }
    const cfg = SOUND_CONFIGS[view];
    const now = ctxRef.current.currentTime;
    padFilterRef.current.frequency.setTargetAtTime(cfg.padCutoff, now, 0.6);
    padGainRef.current.gain.setTargetAtTime(cfg.padVolume, now, 0.6);
    noiseFilterRef.current.frequency.setTargetAtTime(cfg.noiseCutoff, now, 0.6);
    noiseGainRef.current.gain.setTargetAtTime(cfg.noiseGain, now, 0.6);
  }, [view]);

  useEffect(() => {
    if (!unlocked) stopAll();
    return () => stopAll();
  }, [unlocked, stopAll]);

  return { isPlaying, startSound, toggleSound };
}

function mapWeatherCode(code: number, isDay: number): { condition: WeatherCondition; label: string } {
  if (code === 0) {
    return isDay
      ? { condition: 'clear_day', label: 'Clear sky' }
      : { condition: 'clear_night', label: 'Clear night' };
  }
  if (code === 1 || code === 2) return { condition: 'partly_cloudy', label: 'Partly cloudy' };
  if (code === 3) return { condition: 'cloudy', label: 'Overcast' };
  if (code === 45 || code === 48) return { condition: 'fog', label: 'Misty' };
  if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82)) {
    return { condition: 'rain', label: 'Gentle rain' };
  }
  if (code >= 95) return { condition: 'storm', label: 'Thunderstorm' };
  return isDay
    ? { condition: 'clear_day', label: 'Calm sky' }
    : { condition: 'clear_night', label: 'Starry night' };
}

async function fetchLocationWeather(
  lat: number,
  lon: number,
  tz: string
): Promise<WeatherLocationInfo> {
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,weather_code,is_day&timezone=${encodeURIComponent(
    tz
  )}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error('Weather fetch failed');
  const json = (await res.json()) as {
    current?: { temperature_2m?: number; weather_code?: number; is_day?: number };
  };
  const temp = typeof json.current?.temperature_2m === 'number' ? Math.round(json.current.temperature_2m) : null;
  const code = Number(json.current?.weather_code ?? 0);
  const isDay = Number(json.current?.is_day ?? 1);
  const mapped = mapWeatherCode(code, isDay);
  return {
    condition: mapped.condition,
    label: mapped.label,
    temperatureC: temp,
  };
}

export function useDualWeather(): DualWeatherState {
  const [weather, setWeather] = useState<DualWeatherState>({
    indonesia: { condition: 'clear_day', label: 'Calm sky', temperatureC: null },
    tunisia: { condition: 'clear_day', label: 'Calm sky', temperatureC: null },
  });

  useEffect(() => {
    let active = true;
    const refresh = () => {
      Promise.allSettled([
        fetchLocationWeather(-6.2088, 106.8456, 'Asia/Jakarta'),
        fetchLocationWeather(36.8065, 10.1815, 'Africa/Tunis'),
      ]).then(([indo, tun]) => {
        if (!active) return;
        setWeather((prev) => ({
          indonesia: indo.status === 'fulfilled' ? indo.value : prev.indonesia,
          tunisia: tun.status === 'fulfilled' ? tun.value : prev.tunisia,
        }));
      });
    };
    refresh();
    const timer = window.setInterval(refresh, 900000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, []);

  return weather;
}
