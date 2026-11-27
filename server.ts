import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DEFAULT_PLAYLIST_ID = '4vf1o48sySD4UnBgWa8oRu';
const VALID_PLAYLIST_ID_RE = /^[a-zA-Z0-9]{16,32}$/;
const CACHE_TTL_MS = 15 * 60 * 1000;

interface PlaylistTrack {
  id: string;
  uri: string;
  title: string;
  artist: string;
  durationMs: number;
  previewUrl: string | null;
}

interface PlaylistData {
  id: string;
  name: string;
  owner: string;
  coverUrl: string;
  url: string;
  tracks: PlaylistTrack[];
}

interface TrackLookupResult {
  trackId: string;
  videoIds: string[];
  previewUrl: string | null;
}

function cleanText(val: unknown, fallback = ''): string {
  return String(val ?? fallback).replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
}

function extractPlaylistId(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (VALID_PLAYLIST_ID_RE.test(trimmed)) return trimmed;
  const match = trimmed.match(/open\.spotify\.com\/playlist\/([a-zA-Z0-9]{16,32})/);
  if (match?.[1]) return match[1];
  const uriMatch = trimmed.match(/spotify:playlist:([a-zA-Z0-9]{16,32})/);
  if (uriMatch?.[1]) return uriMatch[1];
  return null;
}

function loadFallbackPlaylist(): PlaylistData {
  try {
    const raw = fs.readFileSync(
      path.resolve(__dirname, 'src', 'data', 'fallbackPlaylist.json'),
      'utf8'
    );
    const parsed = JSON.parse(raw) as PlaylistData;
    return {
      ...parsed,
      tracks: (parsed.tracks || []).map((t) => ({
        ...t,
        title: cleanText(t.title, 'Untitled'),
        artist: cleanText(t.artist),
      })),
    };
  } catch {
    return {
      id: DEFAULT_PLAYLIST_ID,
      name: 'The Website Playlist',
      owner: 'K.',
      coverUrl: '',
      url: `https://open.spotify.com/playlist/${DEFAULT_PLAYLIST_ID}`,
      tracks: [],
    };
  }
}

const fallbackPlaylist = loadFallbackPlaylist();

const playlistCache = new Map<string, { data: PlaylistData; expiresAt: number }>();
const trackVideoCache = new Map<string, { data: TrackLookupResult; expiresAt: number }>();

async function fetchLiveSpotifyPlaylist(playlistId: string): Promise<PlaylistData | null> {
  const now = Date.now();
  const cached = playlistCache.get(playlistId);
  if (cached && cached.expiresAt > now) {
    return cached.data;
  }

  const playlistUrl = `https://open.spotify.com/playlist/${playlistId}`;
  const embedUrl = `https://open.spotify.com/embed/playlist/${playlistId}`;

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    const res = await fetch(embedUrl, {
      signal: controller.signal,
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
      },
    });
    clearTimeout(timer);

    if (res.ok) {
      const html = await res.text();
      const match = html.match(/<script id="__NEXT_DATA__" type="application\/json">([\s\S]*?)<\/script>/);
      if (match?.[1]) {
        const parsed = JSON.parse(match[1]);
        const entity = parsed?.props?.pageProps?.state?.data?.entity;
        if (entity && Array.isArray(entity.trackList) && entity.trackList.length > 0) {
          const tracks: PlaylistTrack[] = entity.trackList.map((item: Record<string, unknown>) => {
            const uri = String(item.uri ?? '');
            const id = uri.split(':').pop() || '';
            return {
              id,
              uri,
              title: cleanText(item.title, 'Untitled'),
              artist: cleanText(item.subtitle),
              durationMs: Number(item.duration ?? 180000),
              previewUrl:
                typeof (item.audioPreview as { url?: string } | undefined)?.url === 'string'
                  ? (item.audioPreview as { url: string }).url
                  : null,
            };
          });

          const coverSources = entity?.visualIdentity?.image;
          const coverUrl =
            Array.isArray(coverSources) && coverSources[0]?.url
              ? String(coverSources[0].url)
              : playlistId === DEFAULT_PLAYLIST_ID
                ? fallbackPlaylist.coverUrl
                : '';

          const data: PlaylistData = {
            id: playlistId,
            name: cleanText(entity.name, playlistId === DEFAULT_PLAYLIST_ID ? fallbackPlaylist.name : 'Spotify Playlist'),
            owner: cleanText(entity.subtitle, playlistId === DEFAULT_PLAYLIST_ID ? fallbackPlaylist.owner : ''),
            coverUrl,
            url: playlistUrl,
            tracks,
          };
          if (playlistCache.size > 25) {
            const firstKey = playlistCache.keys().next().value;
            if (firstKey) playlistCache.delete(firstKey);
          }
          playlistCache.set(playlistId, { data, expiresAt: now + CACHE_TTL_MS });
          return data;
        }
      }
    }
  } catch {
    // Fall back gracefully
  }

  if (playlistId === DEFAULT_PLAYLIST_ID) {
    playlistCache.set(playlistId, { data: fallbackPlaylist, expiresAt: now + 60 * 1000 });
    return fallbackPlaylist;
  }

  return null;
}

async function lookupYouTubeVideoIds(title: string, artist: string): Promise<string[]> {
  const cleanQ = `${cleanText(title)} ${cleanText(artist)} official audio`;
  const query = encodeURIComponent(cleanQ.slice(0, 140));
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6000);
    const res = await fetch(`https://www.youtube.com/results?search_query=${query}`, {
      signal: controller.signal,
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
        'Accept-Language': 'en-US,en;q=0.9',
      },
    });
    clearTimeout(timer);
    if (!res.ok) return [];
    const html = await res.text();
    const matches = html.matchAll(/"videoId":"([a-zA-Z0-9_-]{11})"/g);
    const ids: string[] = [];
    const seen = new Set<string>();
    for (const m of matches) {
      const id = m[1];
      if (!seen.has(id)) {
        seen.add(id);
        ids.push(id);
        if (ids.length >= 6) break;
      }
    }
    return ids;
  } catch {
    return [];
  }
}

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT) || 3000;
  const isProd = process.env.NODE_ENV === 'production';

  app.get('/api/playlist', async (req, res) => {
    const rawId = typeof req.query.id === 'string' ? req.query.id : '';
    const playlistId = rawId ? extractPlaylistId(rawId) : DEFAULT_PLAYLIST_ID;
    if (!playlistId) {
      res.status(400).json({ error: 'Invalid Spotify playlist link or ID.' });
      return;
    }

    const playlist = await fetchLiveSpotifyPlaylist(playlistId);
    if (!playlist) {
      res.status(404).json({ error: 'Could not load that Spotify playlist. Make sure it is public.' });
      return;
    }
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.json(playlist);
  });

  app.get('/api/playlist/track/:id', async (req, res) => {
    const trackId = String(req.params.id || '').trim();
    if (!trackId || trackId.length > 64) {
      res.status(400).json({ error: 'Invalid track ID' });
      return;
    }

    const qTitle = typeof req.query.title === 'string' ? cleanText(req.query.title).slice(0, 120) : '';
    const qArtist = typeof req.query.artist === 'string' ? cleanText(req.query.artist).slice(0, 120) : '';
    const cacheKey = `${trackId}::${qTitle}`;

    const now = Date.now();
    const cached = trackVideoCache.get(cacheKey);
    if (cached && cached.expiresAt > now) {
      res.setHeader('Cache-Control', 'public, max-age=3600');
      res.json(cached.data);
      return;
    }

    let matchedTrack: PlaylistTrack | undefined;
    for (const entry of playlistCache.values()) {
      matchedTrack = entry.data.tracks.find((t) => t.id === trackId);
      if (matchedTrack) break;
    }
    if (!matchedTrack) {
      const defPlaylist = await fetchLiveSpotifyPlaylist(DEFAULT_PLAYLIST_ID);
      matchedTrack =
        defPlaylist?.tracks.find((t) => t.id === trackId) ??
        fallbackPlaylist.tracks.find((t) => t.id === trackId);
    }

    const title = matchedTrack?.title || qTitle;
    const artist = matchedTrack?.artist || qArtist;
    if (!title) {
      res.status(404).json({ error: 'Track not found' });
      return;
    }

    const videoIds = await lookupYouTubeVideoIds(title, artist);
    const result: TrackLookupResult = {
      trackId,
      videoIds,
      previewUrl: matchedTrack?.previewUrl ?? null,
    };
    if (trackVideoCache.size > 300) {
      const firstKey = trackVideoCache.keys().next().value;
      if (firstKey) trackVideoCache.delete(firstKey);
    }
    trackVideoCache.set(cacheKey, { data: result, expiresAt: now + 60 * 60 * 1000 });
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.json(result);
  });

  if (!isProd) {
    const { createServer } = await import('vite');
    const vite = await createServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(
      express.static(distDir, {
        maxAge: '1y',
        immutable: true,
        setHeaders(res, filePath) {
          if (filePath.endsWith('.html')) {
            res.setHeader('Cache-Control', 'no-cache');
          }
        },
      })
    );
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://localhost:${PORT}`);
  });
}

startServer();
