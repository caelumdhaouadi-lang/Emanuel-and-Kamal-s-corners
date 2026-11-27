import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { ExternalLink, Loader2, X } from 'lucide-react';

const LETTER_URL = 'https://the-past-the-present-and-the-future-for-emanuel.ai.studio';

export function EmanuelLetterModal() {
  const [open, setOpen] = useState(false);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    if (!open) return;
    setLoaded(false);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open]);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="gold-glitter-card group relative z-[2] mt-6 flex w-full max-w-5xl cursor-pointer items-center justify-between gap-4 overflow-hidden rounded-[1.75rem] bg-[#f3f9ff]/85 px-6 py-5 text-left transition-transform duration-200 hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#c6a154] dark:bg-[#0d1933]/88 dark:focus-visible:ring-[#f5df9c] sm:px-8"
      >
        <div className="relative z-[1] flex items-center gap-3.5">
          <span
            aria-hidden="true"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#c6a154]/45 bg-white/75 text-[#8a641c] dark:border-[#f5df9c]/40 dark:bg-[#132547]/80 dark:text-[#f5df9c]"
          >
            <span className="gold-shimmer-text text-sm leading-none">✦</span>
          </span>
          <div>
            <p className="font-display text-2xl font-medium tracking-tight text-[#131f38] dark:text-[#f8f1dc]">
              The past, the present and the future
            </p>
            <p className="text-xs text-[#42567a] dark:text-[#b2c2e0]">A letter for Emanuel</p>
          </div>
        </div>
        <span className="relative z-[1] inline-flex items-center gap-1.5 rounded-xl border border-[#b6892b]/65 bg-gradient-to-r from-[#fff7dc] via-[#f4dc96] to-[#fef3c7] px-4 py-2 text-xs font-medium text-[#4c3508] shadow-xs transition-colors group-hover:from-[#f4dc96] group-hover:to-[#ebd081] dark:border-[#f5df9c]/50 dark:from-[#8a641c] dark:via-[#b6892b] dark:to-[#8a641c] dark:text-[#fff7dc] whitespace-nowrap shrink-0">
          Open
        </span>
      </button>

      {open &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label="The past, the present and the future for Emanuel"
            className="fixed inset-0 z-[100] flex items-center justify-center bg-black/70 p-3 backdrop-blur-sm sm:p-6"
            onClick={() => setOpen(false)}
          >
            <div
              className="gold-glitter-card relative flex h-[86vh] max-h-[880px] w-full max-w-5xl flex-col overflow-hidden rounded-[1.75rem] bg-[#f3f9ff]/95 shadow-2xl dark:bg-[#0d1933]/95"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="relative z-[1] flex items-center justify-between gap-3 border-b border-[#c6a154]/30 px-5 py-3.5 dark:border-[#f5df9c]/20">
                <div className="flex min-w-0 items-center gap-2">
                  <span aria-hidden="true" className="gold-shimmer-text text-xs leading-none">
                    ✦
                  </span>
                  <h2 className="font-display truncate text-xl font-medium tracking-tight text-[#131f38] dark:text-[#f8f1dc] sm:text-2xl">
                    The past, the present and the future
                  </h2>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <a
                    href={LETTER_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label="Open in a new tab"
                    title="Open in a new tab"
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#c6a154]/45 bg-white/75 text-[#6e4e12] transition-colors hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#c6a154] dark:border-[#f5df9c]/35 dark:bg-[#132547]/85 dark:text-[#f5df9c] dark:hover:bg-[#19305c]"
                  >
                    <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                  </a>
                  <button
                    type="button"
                    onClick={() => setOpen(false)}
                    aria-label="Close"
                    className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-[#c6a154]/45 bg-white/75 text-[#6e4e12] transition-colors hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#c6a154] dark:border-[#f5df9c]/35 dark:bg-[#132547]/85 dark:text-[#f5df9c] dark:hover:bg-[#19305c]"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              </div>
              <div className="relative flex-1 bg-[#fdfbf7]">
                {!loaded && (
                  <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-2.5 bg-[#f3f9ff] text-[#42567a] dark:bg-[#0b162e] dark:text-[#e7d49c]">
                    <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
                    <p className="text-xs italic">Opening…</p>
                  </div>
                )}
                <iframe
                  src={LETTER_URL}
                  title="The past, the present and the future · For Emanuel"
                  onLoad={() => setLoaded(true)}
                  allow="autoplay; fullscreen"
                  className="h-full w-full border-0"
                />
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
