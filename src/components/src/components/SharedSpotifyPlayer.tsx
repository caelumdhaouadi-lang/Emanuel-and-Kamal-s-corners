interface SharedSpotifyPlayerProps {
  playlistId: string;
}

export function SharedSpotifyPlayer({ playlistId }: SharedSpotifyPlayerProps) {
  return (
    <aside
      aria-label="Shared Spotify Playlist"
      className="fixed bottom-4 right-4 z-40 w-80 max-w-[calc(100vw-2rem)] rounded-xl shadow-lg bg-neutral-900/95 backdrop-blur border border-white/10 overflow-hidden"
    >
      <iframe
        title="Shared Spotify Playlist"
        src={`https://open.spotify.com/embed/playlist/${playlistId}?utm_source=generator&theme=0`}
        width="100%"
        height="152"
        allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
        loading="lazy"
        className="block border-0"
      />
    </aside>
  );
}
