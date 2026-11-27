import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  ArchiveRestore,
  Bold,
  CalendarClock,
  Check,
  ImagePlus,
  Italic,
  Lock,
  LogIn,
  MessageCircle,
  Mic,
  Palette,
  Pencil,
  Pin,
  PinOff,
  Search,
  Send,
  Square,
  Star,
  Trash2,
  Underline,
  X,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import { signInWithRedirect() } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import { auth, db, googleProvider, handleFirestoreError, isAdminEmail, OperationType } from '../lib/firebase';
import type { CornerKey, CornerNote, NoteComment } from '../types/app';

const MAX_TITLE_LEN = 120;
const MAX_BODY_HTML_LEN = 12000;
const MAX_BODY_TEXT_LEN = 8000;
const MAX_COMMENT_LEN = 600;
const MAX_IMAGE_BYTES = 240000;
const MAX_AUDIO_BYTES = 320000;
const MAX_AUDIO_MS = 120000;

const VALID_IMAGE_RE = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;
const VALID_AUDIO_RE = /^data:audio\/(webm|ogg|mp4|mpeg|wav|aac);base64,[A-Za-z0-9+/=]+$/;
const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

const TULIP_STAMPS = [
  { key: 'tulip_pink', label: 'Pink', meaning: 'Blush pink tulip', outerFill: '#f472b6', midFill: '#f9a8d4', innerFill: '#fbcfe8', highlight: '#fff1f7', stroke: '#a8386b' },
  { key: 'tulip_red', label: 'Red', meaning: 'Velvet crimson tulip', outerFill: '#dc2626', midFill: '#ef4444', innerFill: '#f87171', highlight: '#fecaca', stroke: '#881337' },
  { key: 'tulip_peach', label: 'Peach', meaning: 'Warm sunset peach tulip', outerFill: '#fb923c', midFill: '#fdba74', innerFill: '#fed7aa', highlight: '#fff7ed', stroke: '#b45309' },
  { key: 'tulip_yellow', label: 'Yellow', meaning: 'Sunlit golden tulip', outerFill: '#eab308', midFill: '#facc15', innerFill: '#fef08a', highlight: '#fefce8', stroke: '#a16207' },
  { key: 'tulip_lavender', label: 'Lavender', meaning: 'Twilight lavender tulip', outerFill: '#a855f7', midFill: '#c084fc', innerFill: '#e9d5ff', highlight: '#faf5ff', stroke: '#6b21a8' },
  { key: 'tulip_blue', label: 'Blue', meaning: 'Celestial blue tulip', outerFill: '#3b82f6', midFill: '#60a5fa', innerFill: '#bfdbfe', highlight: '#eff6ff', stroke: '#1d4ed8' },
  { key: 'tulip_white', label: 'White', meaning: 'Ivory pearl tulip', outerFill: '#f1efe9', midFill: '#faf8f4', innerFill: '#ffffff', highlight: '#ffffff', stroke: '#94a3b8' },
  { key: 'tulip_burgundy', label: 'Plum', meaning: 'Midnight plum tulip', outerFill: '#881337', midFill: '#be185d', innerFill: '#f472b6', highlight: '#fce7f3', stroke: '#500724' },
] as const;

const COLOR_SWATCHES = ['#be185d', '#9333ea', '#2563eb', '#0f766e', '#b45309', '#475569', '#f472b6', '#60a5fa'];
const WHEEL_SIZE = 168;

function hsvToRgb(h: number, s: number, v: number): [number, number, number] {
  const c = v * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = v - c;
  let r = 0;
  let g = 0;
  let b = 0;
  if (h >= 0 && h < 60) [r, g, b] = [c, x, 0];
  else if (h >= 60 && h < 120) [r, g, b] = [x, c, 0];
  else if (h >= 120 && h < 180) [r, g, b] = [0, c, x];
  else if (h >= 180 && h < 240) [r, g, b] = [0, x, c];
  else if (h >= 240 && h < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];
  return [Math.round((r + m) * 255), Math.round((g + m) * 255), Math.round((b + m) * 255)];
}

function rgbToHex(r: number, g: number, b: number): string {
  const hex = (n: number) => Math.max(0, Math.min(255, n)).toString(16).padStart(2, '0');
  return `#${hex(r)}${hex(g)}${hex(b)}`;
}

function rgbStringToHex(val: string): string | null {
  if (HEX_COLOR_RE.test(val)) return val.toLowerCase();
  const match = val.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);
  if (!match) return null;
  return rgbToHex(Number(match[1]), Number(match[2]), Number(match[3]));
}

function sanitizeRichHtml(rawHtml: string): { html: string; text: string } {
  const parser = new DOMParser();
  const docNode = parser.parseFromString(`<div>${rawHtml}</div>`, 'text/html');
  const root = docNode.body.firstElementChild;
  if (!root) return { html: '', text: '' };

  const cleanNode = (node: Node): Node | null => {
    if (node.nodeType === Node.TEXT_NODE) {
      return docNode.createTextNode(node.textContent || '');
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return null;
    const el = node as HTMLElement;
    const tag = el.tagName.toLowerCase();

    if (tag === 'script' || tag === 'style' || tag === 'iframe' || tag === 'object' || tag === 'embed') {
      return null;
    }

    if (tag === 'br') {
      return docNode.createElement('br');
    }

    const allowedMap: Record<string, string> = {
      b: 'b',
      strong: 'strong',
      i: 'i',
      em: 'em',
      u: 'u',
      p: 'p',
      div: 'div',
      span: 'span',
      font: 'span',
    };

    const targetTag = allowedMap[tag];
    if (!targetTag) {
      const frag = docNode.createDocumentFragment();
      el.childNodes.forEach((child) => {
        const cleaned = cleanNode(child);
        if (cleaned) frag.appendChild(cleaned);
      });
      return frag;
    }

    const out = docNode.createElement(targetTag);
    const rawColor =
      el.style?.color || (tag === 'font' ? el.getAttribute('color') || '' : '');
    const hex = rawColor ? rgbStringToHex(rawColor.trim()) : null;
    if (hex) {
      out.style.color = hex;
    }
    el.childNodes.forEach((child) => {
      const cleaned = cleanNode(child);
      if (cleaned) out.appendChild(cleaned);
    });
    return out;
  };

  const container = docNode.createElement('div');
  root.childNodes.forEach((child) => {
    const cleaned = cleanNode(child);
    if (cleaned) container.appendChild(cleaned);
  });

  const html = container.innerHTML.slice(0, MAX_BODY_HTML_LEN);
  const text = (container.textContent || '').replace(/\u00a0/g, ' ').trim().slice(0, MAX_BODY_TEXT_LEN);
  return { html, text };
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/\n/g, '<br>');
}

function TulipStampSvg({ stamp, className = 'h-7 w-7' }: { stamp: string; className?: string }) {
  const palette = TULIP_STAMPS.find((s) => s.key === stamp) ?? TULIP_STAMPS[0];
  return (
    <svg viewBox="0 0 36 36" fill="none" className={className} aria-hidden="true">
      <path d="M18 19.5V33" stroke="#4d7c59" strokeWidth="1.4" strokeLinecap="round" />
      <path
        d="M17.5 31.5C12.5 29.5 8.5 24 9.5 18C13.5 20.5 16.5 25.5 17.5 31.5Z"
        fill="#6fa07a"
        stroke="#3e6949"
        strokeWidth="0.9"
        strokeLinejoin="round"
      />
      <path
        d="M18.5 31.5C23.5 29.5 27.5 24 26.5 18C22.5 20.5 19.5 25.5 18.5 31.5Z"
        fill="#82b38c"
        stroke="#3e6949"
        strokeWidth="0.9"
        strokeLinejoin="round"
      />
      <path
        d="M18 21.5C11.5 21 9.5 14.5 11.2 7.5C14 9 16.5 13 18 21.5Z"
        fill={palette.outerFill}
        stroke={palette.stroke}
        strokeWidth="0.95"
        strokeLinejoin="round"
      />
      <path
        d="M18 21.5C24.5 21 26.5 14.5 24.8 7.5C22 9 19.5 13 18 21.5Z"
        fill={palette.midFill}
        stroke={palette.stroke}
        strokeWidth="0.95"
        strokeLinejoin="round"
      />
      <path
        d="M18 21.5C13.2 19.5 13.5 11.5 18 5C22.5 11.5 22.8 19.5 18 21.5Z"
        fill={palette.innerFill}
        stroke={palette.stroke}
        strokeWidth="0.95"
        strokeLinejoin="round"
      />
      <path
        d="M16.5 9.2C15.7 11.8 15.8 14.8 16.6 17.2"
        stroke={palette.highlight}
        strokeOpacity="0.85"
        strokeWidth="0.9"
        strokeLinecap="round"
      />
    </svg>
  );
}

function TulipBadge({ stamp, isKamal }: { stamp: string; isKamal: boolean }) {
  const palette = TULIP_STAMPS.find((s) => s.key === stamp);
  if (!palette) return null;
  const boxCls = isKamal
    ? 'border-[#d985b1]/55 bg-[#fff8fb]/90 text-[#4a2638] shadow-[0_6px_16px_-10px_rgba(148,163,184,0.65)] dark:border-[#cbd5e1]/35 dark:bg-[#2a1220]/85 dark:text-[#f8dce9]'
    : 'border-[#c6a154]/55 bg-[#fffdf7]/90 text-[#223254] shadow-[0_6px_16px_-10px_rgba(143,107,35,0.45)] dark:border-[#f5df9c]/35 dark:bg-[#0c1a36]/85 dark:text-[#f8f1dc]';
  const dashCls = isKamal ? 'border-[#e5a6c6]/60 dark:border-[#cbd5e1]/25' : 'border-[#d6b66f]/60 dark:border-[#f5df9c]/25';

  return (
    <div
      title={palette.meaning}
      className={`inline-flex -rotate-2 select-none items-center gap-2 rounded-xl border px-2.5 py-1.5 backdrop-blur-sm ${boxCls}`}
    >
      <div className={`flex items-center gap-2 rounded-lg border border-dashed px-2 py-0.5 ${dashCls}`}>
        <TulipStampSvg stamp={palette.key} className="h-6 w-6 shrink-0" />
        <p className="font-display text-sm font-medium tracking-wide leading-tight">{palette.label} Tulip</p>
      </div>
    </div>
  );
}

function ColorWheelPopover({
  currentColor,
  onSelectColor,
  onResetColor,
  onClose,
  isKamal,
}: {
  currentColor: string;
  onSelectColor: (color: string) => void;
  onResetColor: () => void;
  onClose: () => void;
  isKamal: boolean;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const draggingRef = useRef(false);
  const [hue, setHue] = useState(330);
  const [sat, setSat] = useState(0.55);
  const [val, setVal] = useState(0.85);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const size = WHEEL_SIZE;
    const radius = size / 2;
    const img = ctx.createImageData(size, size);
    const data = img.data;
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const dx = x - radius;
        const dy = y - radius;
        const dist = Math.sqrt(dx * dx + dy * dy);
        const idx = (y * size + x) * 4;
        if (dist <= radius) {
          const angle = ((Math.atan2(dy, dx) * 180) / Math.PI + 360) % 360;
          const [r, g, b] = hsvToRgb(angle, Math.min(1, dist / radius), val);
          data[idx] = r;
          data[idx + 1] = g;
          data[idx + 2] = b;
          const alpha = dist > radius - 1.2 ? Math.max(0, (radius - dist) / 1.2) : 1;
          data[idx + 3] = Math.round(alpha * 255);
        } else {
          data[idx + 3] = 0;
        }
      }
    }
    ctx.putImageData(img, 0, 0);
  }, [val]);

  const pickAt = useCallback(
    (clientX: number, clientY: number) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const rect = canvas.getBoundingClientRect();
      const half = rect.width / 2;
      const dx = clientX - rect.left - half;
      const dy = clientY - rect.top - half;
      const clamped = Math.min(half, Math.sqrt(dx * dx + dy * dy));
      const nextHue = ((Math.atan2(dy, dx) * 180) / Math.PI + 360) % 360;
      const nextSat = Math.min(1, clamped / half);
      setHue(nextHue);
      setSat(nextSat);
      const [r, g, b] = hsvToRgb(nextHue, nextSat, val);
      onSelectColor(rgbToHex(r, g, b));
    },
    [onSelectColor, val]
  );

  const angleRad = (hue * Math.PI) / 180;
  const distPx = sat * (WHEEL_SIZE / 2 - 4);
  const knobX = WHEEL_SIZE / 2 + Math.cos(angleRad) * distPx;
  const knobY = WHEEL_SIZE / 2 + Math.sin(angleRad) * distPx;
  const [cr, cg, cb] = hsvToRgb(hue, sat, val);
  const preview = currentColor || rgbToHex(cr, cg, cb);

  const boxCls = isKamal
    ? 'border-[#94a3b8]/55 bg-[#fff9fc]/95 text-[#2c1421] dark:border-[#cbd5e1]/40 dark:bg-[#24101c]/95 dark:text-[#fcebf3]'
    : 'border-[#c6a154]/55 bg-[#f7fbff]/95 text-[#131f38] dark:border-[#f5df9c]/40 dark:bg-[#0d1933]/95 dark:text-[#f8f1dc]';
  const btnCls = isKamal
    ? 'border border-[#94a3b8]/45 bg-white/85 text-[#334155] hover:bg-[#f1f5f9] dark:border-[#cbd5e1]/35 dark:bg-[#170a12] dark:text-[#e2e8f0] dark:hover:bg-[#311726]'
    : 'border border-[#c6a154]/45 bg-white/85 text-[#6e4e12] hover:bg-[#fef9e7] dark:border-[#f5df9c]/35 dark:bg-[#071022] dark:text-[#f5df9c] dark:hover:bg-[#132547]';

  return (
    <div
      role="dialog"
      aria-label="Text color wheel"
      className={`absolute right-0 top-11 z-30 w-60 rounded-2xl border p-4 shadow-xl backdrop-blur-md ${boxCls}`}
    >
      <div className="flex items-center justify-between gap-2 pb-2">
        <span className="text-xs uppercase tracking-[0.18em] opacity-80">Color Wheel</span>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              onResetColor();
            }}
            className={`cursor-pointer rounded-md px-2 py-0.5 text-xs ${btnCls}`}
          >
            Reset
          </button>
          <button
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              onClose();
            }}
            className={`cursor-pointer rounded-md px-2 py-0.5 text-xs ${btnCls}`}
          >
            Done
          </button>
        </div>
      </div>

      <div className="relative mx-auto mt-1 h-[168px] w-[168px]">
        <canvas
          ref={canvasRef}
          width={WHEEL_SIZE}
          height={WHEEL_SIZE}
          onPointerDown={(e) => {
            e.preventDefault();
            draggingRef.current = true;
            e.currentTarget.setPointerCapture(e.pointerId);
            pickAt(e.clientX, e.clientY);
          }}
          onPointerMove={(e) => {
            if (!draggingRef.current) return;
            e.preventDefault();
            pickAt(e.clientX, e.clientY);
          }}
          onPointerUp={(e) => {
            draggingRef.current = false;
            if (e.currentTarget.hasPointerCapture(e.pointerId)) {
              e.currentTarget.releasePointerCapture(e.pointerId);
            }
          }}
          className="h-[168px] w-[168px] cursor-crosshair touch-none rounded-full shadow-[inset_0_0_0_1px_rgba(0,0,0,0.08)]"
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-[0_0_3px_rgba(0,0,0,0.65)]"
          style={{ left: `${knobX}px`, top: `${knobY}px`, backgroundColor: preview }}
        />
      </div>

      <div className="mt-3">
        <div className="flex items-center justify-between text-[11px] opacity-75">
          <span>Brightness</span>
          <span className="tabular-nums">{Math.round(val * 100)}%</span>
        </div>
        <input
          type="range"
          min={0.15}
          max={1}
          step={0.01}
          value={val}
          onChange={(e) => {
            const nextVal = Number(e.target.value);
            setVal(nextVal);
            const [r, g, b] = hsvToRgb(hue, sat, nextVal);
            onSelectColor(rgbToHex(r, g, b));
          }}
          aria-label="Color brightness"
          className="mt-1 w-full cursor-pointer accent-[#64748b]"
        />
      </div>

      <div className="mt-3 grid grid-cols-8 gap-1.5">
        {COLOR_SWATCHES.map((swatch) => (
          <button
            key={swatch}
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              onSelectColor(swatch);
            }}
            aria-label={`Select color ${swatch}`}
            className="h-5 w-5 cursor-pointer rounded-full border border-white/80 shadow-xs transition-transform hover:scale-110"
            style={{ backgroundColor: swatch }}
          />
        ))}
      </div>
    </div>
  );
}

async function compressNoteImage(file: File): Promise<string> {
  const rawUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Could not read image.'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Invalid image file.'));
    el.src = rawUrl;
  });

  const maxSide = 780;
  const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
  const width = Math.max(1, Math.round(img.width * scale));
  const height = Math.max(1, Math.round(img.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable.');
  ctx.drawImage(img, 0, 0, width, height);

  let q = 0.84;
  let result = canvas.toDataURL('image/jpeg', q);
  while (result.length > MAX_IMAGE_BYTES && q > 0.35) {
    q -= 0.1;
    result = canvas.toDataURL('image/jpeg', q);
  }
  if (!VALID_IMAGE_RE.test(result) || result.length > MAX_IMAGE_BYTES) {
    throw new Error('Image is still too large after compression.');
  }
  return result;
}

function getTodayYyyyMmDd(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatMonthKey(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function formatMonthLabel(ym: string): string {
  const [y, m] = ym.split('-');
  const d = new Date(Number(y), Number(m) - 1, 1);
  return d.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
}

function formatDuration(ms: number): string {
  const totalSec = Math.max(0, Math.round(ms / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function CornerNotes({
  corner,
  user,
  authReady,
}: {
  corner: CornerKey;
  user: User | null;
  authReady: boolean;
}) {
  const isKamal = corner === 'kamal';
  const isVerified = Boolean(user && user.emailVerified);
  const isAdmin = isAdminEmail(user?.email, user?.emailVerified);

  const [notes, setNotes] = useState<CornerNote[]>([]);
  const [comments, setComments] = useState<NoteComment[]>([]);
  const [loading, setLoading] = useState(true);
  const [signingIn, setSigningIn] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Filters & navigation
  const [filterTab, setFilterTab] = useState<'all' | 'pinned' | 'favorites' | 'voice' | 'capsules' | 'archived'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [monthFilter, setMonthFilter] = useState('all');

  // Composer state
  const [composerOpen, setComposerOpen] = useState(false);
  const [editingNote, setEditingNote] = useState<CornerNote | null>(null);
  const [title, setTitle] = useState('');
  const [imageData, setImageData] = useState('');
  const [audioData, setAudioData] = useState('');
  const [audioDurationMs, setAudioDurationMs] = useState(0);
  const [stamp, setStamp] = useState('');
  const [unlockDate, setUnlockDate] = useState('');
  const [colorWheelOpen, setColorWheelOpen] = useState(false);
  const [activeColor, setActiveColor] = useState('');
  const [saving, setSaving] = useState(false);

  // Voice recording state
  const [recording, setRecording] = useState(false);
  const [recordMs, setRecordMs] = useState(0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaChunksRef = useRef<Blob[]>([]);
  const recordTimerRef = useRef<number | null>(null);
  const recordStartRef = useRef(0);

  // Comments & active state
  const [openCommentsFor, setOpenCommentsFor] = useState<string | null>(null);
  const [commentDrafts, setCommentDrafts] = useState<Record<string, string>>({});
  const [commentSaving, setCommentSaving] = useState<string | null>(null);
  const [mutatingId, setMutatingId] = useState<string | null>(null);

  const editorRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!authReady || !user) {
      setNotes([]);
      setComments([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    const notesQ = query(collection(db, 'cornerNotes'), where('visibility', '==', 'shared'));
    const unsubNotes = onSnapshot(
      notesQ,
      (snap) => {
        const list: CornerNote[] = [];
        snap.forEach((docSnap) => {
          const d = docSnap.data();
          const noteCorner: CornerKey = d.corner === 'emanuel' ? 'emanuel' : 'kamal';
          if (noteCorner !== corner) return;
          list.push({
            id: docSnap.id,
            corner: noteCorner,
            title: typeof d.title === 'string' ? d.title : '',
            bodyHtml: typeof d.bodyHtml === 'string' ? d.bodyHtml : '',
            bodyText: typeof d.bodyText === 'string' ? d.bodyText : '',
            imageData: typeof d.imageData === 'string' && VALID_IMAGE_RE.test(d.imageData) ? d.imageData : '',
            audioData: typeof d.audioData === 'string' && VALID_AUDIO_RE.test(d.audioData) ? d.audioData : '',
            audioDurationMs:
              typeof d.audioDurationMs === 'number' && Number.isFinite(d.audioDurationMs)
                ? Math.max(0, Math.min(MAX_AUDIO_MS, d.audioDurationMs))
                : 0,
            stamp: typeof d.stamp === 'string' ? d.stamp : '',
            unlockDate: typeof d.unlockDate === 'string' ? d.unlockDate : '',
            pinned: Boolean(d.pinned),
            favorited: Boolean(d.favorited),
            archived: Boolean(d.archived),
            authorUid: typeof d.authorUid === 'string' ? d.authorUid : '',
            authorName: typeof d.authorName === 'string' ? d.authorName : 'Partner',
            visibility: 'shared',
            createdAtMs: d.createdAt instanceof Timestamp ? d.createdAt.toMillis() : Date.now(),
            updatedAtMs: d.updatedAt instanceof Timestamp ? d.updatedAt.toMillis() : Date.now(),
          });
        });
        list.sort((a, b) => {
          if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
          return b.createdAtMs - a.createdAtMs;
        });
        setNotes(list);
        setLoading(false);
      },
      (err) => {
        setLoading(false);
        handleFirestoreError(err, OperationType.LIST, 'cornerNotes');
      }
    );

    const commentsQ = query(collection(db, 'noteComments'), where('visibility', '==', 'shared'));
    const unsubComments = onSnapshot(
      commentsQ,
      (snap) => {
        const list: NoteComment[] = [];
        snap.forEach((docSnap) => {
          const d = docSnap.data();
          const cCorner: CornerKey = d.corner === 'emanuel' ? 'emanuel' : 'kamal';
          if (cCorner !== corner) return;
          list.push({
            id: docSnap.id,
            noteId: typeof d.noteId === 'string' ? d.noteId : '',
            corner: cCorner,
            body: typeof d.body === 'string' ? d.body : '',
            authorUid: typeof d.authorUid === 'string' ? d.authorUid : '',
            authorName: typeof d.authorName === 'string' ? d.authorName : 'Partner',
            visibility: 'shared',
            createdAtMs: d.createdAt instanceof Timestamp ? d.createdAt.toMillis() : Date.now(),
          });
        });
        list.sort((a, b) => a.createdAtMs - b.createdAtMs);
        setComments(list);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'noteComments');
      }
    );

    return () => {
      unsubNotes();
      unsubComments();
    };
  }, [authReady, user, corner]);

  useEffect(() => {
    return () => {
      if (recordTimerRef.current) window.clearInterval(recordTimerRef.current);
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        try {
          mediaRecorderRef.current.stop();
        } catch {
          // ignore
        }
      }
    };
  }, []);

  const stopRecordingCleanup = () => {
    if (recordTimerRef.current) {
      window.clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
    }
    setRecording(false);
  };

  const resetComposer = () => {
    setComposerOpen(false);
    setEditingNote(null);
    setTitle('');
    setImageData('');
    setAudioData('');
    setAudioDurationMs(0);
    setStamp('');
    setUnlockDate('');
    setColorWheelOpen(false);
    setActiveColor('');
    if (editorRef.current) editorRef.current.innerHTML = '';
    setErrorMsg(null);
  };

  const openNewComposer = () => {
    setEditingNote(null);
    setTitle('');
    setImageData('');
    setAudioData('');
    setAudioDurationMs(0);
    setStamp('');
    setUnlockDate('');
    setColorWheelOpen(false);
    setComposerOpen(true);
    setErrorMsg(null);
    window.setTimeout(() => {
      if (editorRef.current) {
        editorRef.current.innerHTML = '';
        editorRef.current.focus();
      }
    }, 30);
  };

  const openEditComposer = (note: CornerNote) => {
    setEditingNote(note);
    setTitle(note.title);
    setImageData(note.imageData);
    setAudioData(note.audioData);
    setAudioDurationMs(note.audioDurationMs);
    setStamp(note.stamp);
    setUnlockDate(note.unlockDate);
    setColorWheelOpen(false);
    setComposerOpen(true);
    setErrorMsg(null);
    window.setTimeout(() => {
      if (editorRef.current) {
        const clean = sanitizeRichHtml(note.bodyHtml || escapeHtml(note.bodyText));
        editorRef.current.innerHTML = clean.html;
        editorRef.current.focus();
      }
    }, 30);
  };

  const execFormat = (cmd: 'bold' | 'italic' | 'underline' | 'foreColor' | 'removeFormat', value?: string) => {
    editorRef.current?.focus();
    try {
      document.execCommand(cmd, false, value);
    } catch {
      // ignore unsupported formatting edge cases
    }
  };

  const handleImagePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setErrorMsg(null);
    try {
      const compressed = await compressNoteImage(file);
      setImageData(compressed);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not attach image.');
    }
  };

  const startVoiceRecording = async () => {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setErrorMsg('Voice recording is not supported in this browser.');
      return;
    }
    setErrorMsg(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/webm')
          ? 'audio/webm'
          : '';
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType, audioBitsPerSecond: 24000 })
        : new MediaRecorder(stream, { audioBitsPerSecond: 24000 });
      mediaChunksRef.current = [];
      mediaRecorderRef.current = recorder;
      recordStartRef.current = Date.now();
      setRecordMs(0);
      setRecording(true);

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          mediaChunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const duration = Math.min(MAX_AUDIO_MS, Date.now() - recordStartRef.current);
        stopRecordingCleanup();
        const blob = new Blob(mediaChunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        const reader = new FileReader();
        reader.onload = () => {
          const dataUrl = String(reader.result || '').replace(/;codecs=[^;]+/, '');
          if (dataUrl.length > MAX_AUDIO_BYTES) {
            setErrorMsg('Voice memo is a little too long. Keep recordings short and sweet.');
            return;
          }
          if (!VALID_AUDIO_RE.test(dataUrl)) {
            setErrorMsg('Audio format is not supported.');
            return;
          }
          setAudioData(dataUrl);
          setAudioDurationMs(duration);
        };
        reader.readAsDataURL(blob);
      };

      recorder.start(250);
      recordTimerRef.current = window.setInterval(() => {
        const elapsed = Date.now() - recordStartRef.current;
        setRecordMs(elapsed);
        if (elapsed >= 55000 && mediaRecorderRef.current?.state === 'recording') {
          mediaRecorderRef.current.stop();
        }
      }, 200);
    } catch {
      stopRecordingCleanup();
      setErrorMsg('Microphone access was blocked or unavailable.');
    }
  };

  const stopVoiceRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') {
      mediaRecorderRef.current.stop();
    }
  };

  const handleSaveNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !isVerified || saving) return;

    const rawHtml = editorRef.current?.innerHTML || '';
    const { html: bodyHtml, text: bodyText } = sanitizeRichHtml(rawHtml);
    const cleanTitle = title.trim().slice(0, MAX_TITLE_LEN);

    if (!cleanTitle && !bodyText && !imageData && !audioData) {
      setErrorMsg('Write a thought, attach a photo, or record a voice note first.');
      return;
    }

    const cleanAuthorName =
      (user.displayName?.trim() || user.email?.split('@')[0] || 'Partner').slice(0, 80) || 'Partner';
    const cleanUnlock = /^\d{4}-\d{2}-\d{2}$/.test(unlockDate) ? unlockDate : '';

    setSaving(true);
    setErrorMsg(null);
    try {
      if (editingNote) {
        await updateDoc(doc(db, 'cornerNotes', editingNote.id), {
          title: cleanTitle,
          bodyHtml,
          bodyText,
          imageData,
          audioData,
          audioDurationMs,
          stamp: stamp.slice(0, 32),
          unlockDate: cleanUnlock,
          updatedAt: serverTimestamp(),
        });
      } else {
        const id =
          typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
            ? crypto.randomUUID()
            : `note_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
        await setDoc(doc(db, 'cornerNotes', id), {
          corner,
          title: cleanTitle,
          bodyHtml,
          bodyText,
          imageData,
          audioData,
          audioDurationMs,
          stamp: stamp.slice(0, 32),
          unlockDate: cleanUnlock,
          pinned: false,
          favorited: false,
          archived: false,
          authorUid: user.uid,
          authorName: cleanAuthorName,
          visibility: 'shared',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      resetComposer();
    } catch (err) {
      if (err instanceof Error && err.message.includes('Quota exceeded')) {
        setErrorMsg('Daily database quota reached. Please try again tomorrow.');
      } else {
        setErrorMsg('Could not save your note right now.');
        try {
          handleFirestoreError(err, OperationType.WRITE, 'cornerNotes');
        } catch {
          // logged above
        }
      }
    } finally {
      setSaving(false);
    }
  };

  const canModifyNote = (note: CornerNote) => isVerified && (isAdmin || note.authorUid === user?.uid);

  const toggleFavorite = async (note: CornerNote) => {
    if (!isVerified || mutatingId) return;
    setMutatingId(note.id);
    try {
      await updateDoc(doc(db, 'cornerNotes', note.id), { favorited: !note.favorited });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `cornerNotes/${note.id}`);
    } finally {
      setMutatingId(null);
    }
  };

  const togglePinned = async (note: CornerNote) => {
    if (!isVerified || mutatingId) return;
    setMutatingId(note.id);
    try {
      await updateDoc(doc(db, 'cornerNotes', note.id), { pinned: !note.pinned });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `cornerNotes/${note.id}`);
    } finally {
      setMutatingId(null);
    }
  };

  const toggleArchived = async (note: CornerNote) => {
    if (!canModifyNote(note) || mutatingId) return;
    setMutatingId(note.id);
    try {
      await updateDoc(doc(db, 'cornerNotes', note.id), {
        archived: !note.archived,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `cornerNotes/${note.id}`);
    } finally {
      setMutatingId(null);
    }
  };

  const deleteNote = async (note: CornerNote) => {
    if (!canModifyNote(note) || mutatingId) return;
    setMutatingId(note.id);
    try {
      await deleteDoc(doc(db, 'cornerNotes', note.id));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `cornerNotes/${note.id}`);
    } finally {
      setMutatingId(null);
    }
  };

  const submitComment = async (e: React.FormEvent, noteId: string) => {
    e.preventDefault();
    if (!user || !isVerified || commentSaving) return;
    const body = (commentDrafts[noteId] || '').trim().slice(0, MAX_COMMENT_LEN);
    if (!body) return;

    const cleanAuthorName =
      (user.displayName?.trim() || user.email?.split('@')[0] || 'Partner').slice(0, 80) || 'Partner';
    const id =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `comment_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

    setCommentSaving(noteId);
    try {
      await setDoc(doc(db, 'noteComments', id), {
        noteId,
        corner,
        body,
        authorUid: user.uid,
        authorName: cleanAuthorName,
        visibility: 'shared',
        createdAt: serverTimestamp(),
      });
      setCommentDrafts((prev) => ({ ...prev, [noteId]: '' }));
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `noteComments/${id}`);
    } finally {
      setCommentSaving(null);
    }
  };

  const deleteComment = async (comment: NoteComment) => {
    if (!isVerified || (!isAdmin && comment.authorUid !== user?.uid)) return;
    try {
      await deleteDoc(doc(db, 'noteComments', comment.id));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `noteComments/${comment.id}`);
    }
  };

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

  const today = getTodayYyyyMmDd();

  const availableMonths = useMemo(() => {
    const set = new Set<string>();
    for (const n of notes) set.add(formatMonthKey(n.createdAtMs));
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [notes]);

  const commentsByNote = useMemo(() => {
    const map = new Map<string, NoteComment[]>();
    for (const c of comments) {
      const list = map.get(c.noteId) || [];
      list.push(c);
      map.set(c.noteId, list);
    }
    return map;
  }, [comments]);

  const filteredNotes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return notes.filter((note) => {
      if (filterTab === 'archived') {
        if (!note.archived) return false;
      } else {
        if (note.archived) return false;
        if (filterTab === 'pinned' && !note.pinned) return false;
        if (filterTab === 'favorites' && !note.favorited) return false;
        if (filterTab === 'voice' && !note.audioData) return false;
        if (filterTab === 'capsules' && !note.unlockDate) return false;
      }
      if (monthFilter !== 'all' && formatMonthKey(note.createdAtMs) !== monthFilter) return false;
      if (q) {
        const hay = `${note.title} ${note.bodyText} ${note.authorName}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [notes, filterTab, monthFilter, searchQuery]);

  const theme = isKamal
    ? {
        cardClass: 'silver-glitter-card bg-[#fff5fa]/82 text-[#2c1421] dark:bg-[#24101c]/86 dark:text-[#fcebf3]',
        subText: 'text-[#6b4457] dark:text-[#d1a7bc]',
        btnPrimary:
          'border border-[#94a3b8]/55 bg-white/88 text-[#2c1421] hover:bg-[#f1f5f9] dark:border-[#cbd5e1]/40 dark:bg-[#2c1421] dark:text-[#fcebf3] dark:hover:bg-[#3b1c2f]',
        btnSubtle:
          'border border-[#94a3b8]/35 bg-white/65 text-[#4a2638] hover:bg-white dark:border-[#cbd5e1]/25 dark:bg-[#170a12]/70 dark:text-[#edd5e2] dark:hover:bg-[#2b1422]',
        tabActive:
          'border-[#64748b] bg-[#fce7f3] text-[#2c1421] dark:border-[#e2e8f0] dark:bg-[#3b1c2f] dark:text-white',
        inputCls:
          'border-[#94a3b8]/45 bg-white/85 text-[#2c1421] placeholder:text-[#6b4457]/55 focus:border-[#64748b] dark:border-[#cbd5e1]/30 dark:bg-[#170a12]/80 dark:text-[#fcebf3] dark:placeholder:text-[#d1a7bc]/55',
        noteCard:
          'border-[#94a3b8]/35 bg-white/75 dark:border-[#cbd5e1]/25 dark:bg-[#1a0b14]/75',
        accentDivider: 'silver-divider',
      }
    : {
        cardClass: 'gold-glitter-card bg-[#f3f9ff]/82 text-[#131f38] dark:bg-[#0d1933]/86 dark:text-[#f8f1dc]',
        subText: 'text-[#42567a] dark:text-[#b2c2e0]',
        btnPrimary:
          'border border-[#c6a154]/55 bg-white/88 text-[#131f38] hover:bg-[#fef9e7] dark:border-[#f5df9c]/40 dark:bg-[#112244] dark:text-[#fff3cf] dark:hover:bg-[#18305e]',
        btnSubtle:
          'border border-[#c6a154]/35 bg-white/65 text-[#223254] hover:bg-white dark:border-[#f5df9c]/25 dark:bg-[#081226]/70 dark:text-[#e8dfc4] dark:hover:bg-[#132547]',
        tabActive:
          'border-[#b6892b] bg-[#fef9e7] text-[#131f38] dark:border-[#f5df9c] dark:bg-[#16294f] dark:text-[#fff3cf]',
        inputCls:
          'border-[#c6a154]/45 bg-white/85 text-[#131f38] placeholder:text-[#42567a]/55 focus:border-[#b6892b] dark:border-[#f5df9c]/30 dark:bg-[#071022]/80 dark:text-[#f8f1dc] dark:placeholder:text-[#b2c2e0]/55',
        noteCard:
          'border-[#c6a154]/35 bg-white/75 dark:border-[#f5df9c]/25 dark:bg-[#09152c]/75',
        accentDivider: 'gold-divider',
      };

  return (
    <section
      aria-label={isKamal ? "Kamal's notes and memories" : "Emanuel's notes and memories"}
      className={`perf-auto-section relative z-[2] mt-6 w-full max-w-5xl overflow-hidden rounded-[2rem] px-5 py-7 backdrop-blur-md sm:px-8 sm:py-9 ${theme.cardClass}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-3xl font-medium tracking-tight sm:text-4xl">
            {isKamal ? 'Notes & Keepsakes' : 'Notes & Keepsakes'}
          </h2>
          <p className={`mt-1 text-xs ${theme.subText}`}>
            Rich notes, pressed tulip stamps, voice memos, and time capsules shared between you two
          </p>
        </div>

        {isVerified ? (
          <button
            type="button"
            onClick={() => (composerOpen ? resetComposer() : openNewComposer())}
            className={`inline-flex cursor-pointer items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-medium shadow-xs transition-colors ${theme.btnPrimary}`}
          >
            {composerOpen ? <X className="h-3.5 w-3.5" aria-hidden="true" /> : <Pencil className="h-3.5 w-3.5" aria-hidden="true" />}
            <span>{composerOpen ? 'Close composer' : 'Write a note'}</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={() => void handleSignIn()}
            disabled={signingIn}
            className={`inline-flex cursor-pointer items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-medium shadow-xs transition-colors ${theme.btnPrimary}`}
          >
            <LogIn className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{signingIn ? 'Signing in…' : 'Sign in to write'}</span>
          </button>
        )}
      </div>

      {composerOpen && isVerified && (
        <form
          onSubmit={(e) => void handleSaveNote(e)}
          className={`mt-5 rounded-2xl border p-4 sm:p-5 ${theme.noteCard}`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3">
            <span className={`text-xs font-medium uppercase tracking-[0.16em] ${theme.subText}`}>
              {editingNote ? 'Edit note' : 'New note'}
            </span>
            <div className="relative flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  execFormat('bold');
                }}
                aria-label="Bold"
                className={`inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-xs ${theme.btnSubtle}`}
              >
                <Bold className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  execFormat('italic');
                }}
                aria-label="Italic"
                className={`inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-xs ${theme.btnSubtle}`}
              >
                <Italic className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  execFormat('underline');
                }}
                aria-label="Underline"
                className={`inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-xs ${theme.btnSubtle}`}
              >
                <Underline className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  setColorWheelOpen((o) => !o);
                }}
                aria-label="Text color"
                className={`inline-flex h-8 cursor-pointer items-center gap-1 rounded-lg px-2 text-xs ${theme.btnSubtle}`}
              >
                <Palette className="h-3.5 w-3.5" aria-hidden="true" />
                {activeColor && (
                  <span className="h-2.5 w-2.5 rounded-full border border-white/80" style={{ backgroundColor: activeColor }} />
                )}
              </button>

              {colorWheelOpen && (
                <ColorWheelPopover
                  currentColor={activeColor}
                  onSelectColor={(c) => {
                    setActiveColor(c);
                    execFormat('foreColor', c);
                  }}
                  onResetColor={() => {
                    setActiveColor('');
                    execFormat('removeFormat');
                  }}
                  onClose={() => setColorWheelOpen(false)}
                  isKamal={isKamal}
                />
              )}
            </div>
          </div>

          <input
            type="text"
            maxLength={MAX_TITLE_LEN}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Title (optional)…"
            aria-label="Note title"
            className={`w-full rounded-xl border px-3.5 py-2 text-sm focus:outline-none ${theme.inputCls}`}
          />

          <div
            ref={editorRef}
            contentEditable
            suppressContentEditableWarning
            role="textbox"
            aria-multiline="true"
            aria-label="Note body"
            data-placeholder="Write something sweet, a memory, or a letter…"
            className={`mt-2.5 min-h-[120px] w-full rounded-xl border px-3.5 py-2.5 text-sm leading-relaxed focus:outline-none empty:before:pointer-events-none empty:before:opacity-55 empty:before:content-[attr(data-placeholder)] ${theme.inputCls}`}
          />

          <div className="mt-3 flex flex-wrap items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={(e) => void handleImagePick(e)}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium ${theme.btnSubtle}`}
            >
              <ImagePlus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{imageData ? 'Replace photo' : 'Attach photo'}</span>
            </button>

            {!recording ? (
              <button
                type="button"
                onClick={() => void startVoiceRecording()}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium ${theme.btnSubtle}`}
              >
                <Mic className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{audioData ? 'Re-record voice memo' : 'Record voice memo'}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={stopVoiceRecording}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-rose-400/60 bg-rose-500/15 px-3 py-1.5 text-xs font-medium text-rose-700 dark:text-rose-200"
              >
                <Square className="h-3 w-3 fill-current" aria-hidden="true" />
                <span className="tabular-nums">Stop ({formatDuration(recordMs)})</span>
              </button>
            )}

            <label className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1 text-xs ${theme.btnSubtle}`}>
              <CalendarClock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Time capsule:</span>
              <input
                type="date"
                value={unlockDate}
                onChange={(e) => setUnlockDate(e.target.value)}
                aria-label="Time capsule unlock date"
                className="bg-transparent text-xs focus:outline-none"
              />
              {unlockDate && (
                <button
                  type="button"
                  onClick={() => setUnlockDate('')}
                  aria-label="Clear time capsule date"
                  className="cursor-pointer opacity-70 hover:opacity-100"
                >
                  <X className="h-3 w-3" />
                </button>
              )}
            </label>
          </div>

          {imageData && (
            <div className="relative mt-3 inline-block">
              <img src={imageData} alt="Attached preview" className="max-h-44 rounded-xl border border-white/60 object-cover" />
              <button
                type="button"
                onClick={() => setImageData('')}
                aria-label="Remove attached photo"
                className="absolute right-1.5 top-1.5 inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-full bg-black/65 text-white"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {audioData && (
            <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl border border-current/15 bg-black/5 px-3 py-2 dark:bg-white/5">
              <audio controls src={audioData} className="h-8 max-w-full" />
              {audioDurationMs > 0 && (
                <span className={`text-xs tabular-nums ${theme.subText}`}>{formatDuration(audioDurationMs)}</span>
              )}
              <button
                type="button"
                onClick={() => {
                  setAudioData('');
                  setAudioDurationMs(0);
                }}
                className={`ml-auto cursor-pointer text-xs underline ${theme.subText}`}
              >
                Remove audio
              </button>
            </div>
          )}

          <div
            className={`mt-3 rounded-xl border px-3 py-2.5 ${
              isKamal
                ? 'border-[#94a3b8]/25 bg-white/45 dark:border-[#cbd5e1]/20 dark:bg-black/15'
                : 'border-[#c6a154]/25 bg-white/45 dark:border-[#f5df9c]/20 dark:bg-black/15'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className={`text-xs font-medium ${theme.subText}`}>Pressed tulip stamp</span>
              <span className={`text-[11px] italic ${theme.subText}`}>
                {TULIP_STAMPS.find((s) => s.key === stamp)?.meaning || 'Choose any color'}
              </span>
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-1.5" role="group" aria-label="Choose tulip stamp color">
              {TULIP_STAMPS.map((t) => {
                const selected = stamp === t.key;
                return (
                  <button
                    key={t.key}
                    type="button"
                    onClick={() => setStamp(selected ? '' : t.key)}
                    aria-pressed={selected}
                    title={t.meaning}
                    className={`inline-flex cursor-pointer items-center gap-1.5 rounded-xl border px-2 py-1 text-[11px] font-medium transition-all ${
                      selected ? theme.tabActive : theme.btnSubtle
                    }`}
                  >
                    <TulipStampSvg stamp={t.key} className="h-5 w-5 shrink-0" />
                    <span>{t.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {errorMsg && <p className="mt-2.5 text-xs text-rose-600 dark:text-rose-300">{errorMsg}</p>}

          <div className="mt-4 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={resetComposer}
              className={`cursor-pointer rounded-xl px-3.5 py-2 text-xs font-medium ${theme.btnSubtle}`}
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || recording}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-medium disabled:opacity-50 ${theme.btnPrimary}`}
            >
              <Check className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{saving ? 'Saving…' : editingNote ? 'Save changes' : 'Post note'}</span>
            </button>
          </div>
        </form>
      )}

      {!isVerified ? (
        <div className={`mt-5 rounded-2xl border p-6 text-center ${theme.noteCard}`}>
          <p className={`text-sm ${theme.subText}`}>
            Sign in with Google to read shared notes, voice memos, and time capsules in this corner.
          </p>
        </div>
      ) : (
        <>
          <div className="mt-5 flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Filter notes">
              {(
                [
                  ['all', 'All'],
                  ['pinned', 'Pinned'],
                  ['favorites', 'Favorites'],
                  ['voice', 'Voice'],
                  ['capsules', 'Capsules'],
                  ['archived', 'Archived'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={filterTab === key}
                  onClick={() => setFilterTab(key)}
                  className={`cursor-pointer rounded-xl px-3 py-1.5 text-xs font-medium transition-colors ${
                    filterTab === key ? theme.tabActive : theme.btnSubtle
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className={`pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 ${theme.subText}`} />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search notes…"
                  aria-label="Search notes"
                  className={`w-44 rounded-xl border py-1.5 pl-8 pr-3 text-xs focus:outline-none ${theme.inputCls}`}
                />
              </div>

              {availableMonths.length > 0 && (
                <select
                  value={monthFilter}
                  onChange={(e) => setMonthFilter(e.target.value)}
                  aria-label="Jump to month"
                  className={`cursor-pointer rounded-xl border px-2.5 py-1.5 text-xs focus:outline-none ${theme.inputCls}`}
                >
                  <option value="all">All months</option>
                  {availableMonths.map((ym) => (
                    <option key={ym} value={ym}>
                      {formatMonthLabel(ym)}
                    </option>
                  ))}
                </select>
              )}
            </div>
          </div>

          {errorMsg && !composerOpen && (
            <p className="mt-3 text-xs text-rose-600 dark:text-rose-300">{errorMsg}</p>
          )}

          {loading ? (
            <p className={`mt-6 text-center text-sm italic ${theme.subText}`}>Gathering keepsakes…</p>
          ) : filteredNotes.length === 0 ? (
            <div className={`mt-5 rounded-2xl border p-8 text-center ${theme.noteCard}`}>
              <p className={`text-sm italic ${theme.subText}`}>
                {notes.length === 0
                  ? 'No notes here yet. Leave the very first keepsake above.'
                  : 'No notes match this filter right now.'}
              </p>
            </div>
          ) : (
            <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2">
              {filteredNotes.map((note) => {
                const isLockedCapsule = Boolean(note.unlockDate && note.unlockDate > today);
                const noteComments = commentsByNote.get(note.id) || [];
                const commentsExpanded = openCommentsFor === note.id;
                const cleanRich = sanitizeRichHtml(note.bodyHtml || escapeHtml(note.bodyText));

                return (
                  <article
                    key={note.id}
                    className={`flex flex-col justify-between rounded-2xl border p-4 sm:p-5 transition-shadow hover:shadow-md ${theme.noteCard}`}
                  >
                    <div>
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            {note.pinned && (
                              <span className={`inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-[10px] font-medium ${theme.tabActive}`}>
                                <Pin className="h-3 w-3" />
                                Pinned
                              </span>
                            )}
                            {note.unlockDate && (
                              <span className={`inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 text-[10px] font-medium ${theme.btnSubtle}`}>
                                <CalendarClock className="h-3 w-3" />
                                {isLockedCapsule ? `Opens ${note.unlockDate}` : `Opened ${note.unlockDate}`}
                              </span>
                            )}
                          </div>
                          {note.title && (
                            <h3 className="font-display mt-1.5 text-2xl font-medium tracking-tight">
                              {note.title}
                            </h3>
                          )}
                          <p className={`mt-0.5 text-[11px] ${theme.subText}`}>
                            {note.authorName} ·{' '}
                            {new Date(note.createdAtMs).toLocaleDateString('en-US', {
                              month: 'short',
                              day: 'numeric',
                              year: 'numeric',
                            })}
                          </p>
                        </div>

                        {note.stamp && <TulipBadge stamp={note.stamp} isKamal={isKamal} />}
                      </div>

                      {isLockedCapsule ? (
                        <div className="mt-4 flex flex-col items-center rounded-xl border border-dashed border-current/20 px-4 py-6 text-center">
                          <Lock className={`h-5 w-5 ${theme.subText}`} aria-hidden="true" />
                          <p className="font-display mt-2 text-lg font-medium">Time Capsule Sealed</p>
                          <p className={`mt-1 text-xs ${theme.subText}`}>
                            This memory unlocks on {note.unlockDate}.
                          </p>
                        </div>
                      ) : (
                        <>
                          {cleanRich.html && (
                            <div
                              className="mt-3 text-sm leading-relaxed break-words [&>p]:mb-1.5"
                              dangerouslySetInnerHTML={{ __html: cleanRich.html }}
                            />
                          )}

                          {note.imageData && (
                            <img
                              src={note.imageData}
                              alt={note.title || 'Note attachment'}
                              loading="lazy"
                              className="mt-3 max-h-64 w-full rounded-xl border border-white/50 object-cover"
                            />
                          )}

                          {note.audioData && (
                            <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl border border-current/15 bg-black/5 px-3 py-2 dark:bg-white/5">
                              <audio controls src={note.audioData} className="h-8 w-full max-w-xs" />
                              {note.audioDurationMs > 0 && (
                                <span className={`text-[11px] tabular-nums ${theme.subText}`}>
                                  {formatDuration(note.audioDurationMs)}
                                </span>
                              )}
                            </div>
                          )}
                        </>
                      )}
                    </div>

                    <div className="mt-4">
                      <div aria-hidden="true" className={`${theme.accentDivider} mb-3 h-px w-full opacity-60`} />

                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => void toggleFavorite(note)}
                            disabled={mutatingId === note.id}
                            aria-pressed={note.favorited}
                            aria-label={note.favorited ? 'Remove favorite' : 'Favorite note'}
                            className={`inline-flex h-8 cursor-pointer items-center gap-1 rounded-lg px-2 text-xs transition-colors ${
                              note.favorited ? theme.tabActive : theme.btnSubtle
                            }`}
                          >
                            <Star className={`h-3.5 w-3.5 ${note.favorited ? 'fill-current' : ''}`} />
                          </button>
                          <button
                            type="button"
                            onClick={() => void togglePinned(note)}
                            disabled={mutatingId === note.id}
                            aria-pressed={note.pinned}
                            aria-label={note.pinned ? 'Unpin note' : 'Pin note'}
                            className={`inline-flex h-8 cursor-pointer items-center gap-1 rounded-lg px-2 text-xs transition-colors ${
                              note.pinned ? theme.tabActive : theme.btnSubtle
                            }`}
                          >
                            {note.pinned ? <PinOff className="h-3.5 w-3.5" /> : <Pin className="h-3.5 w-3.5" />}
                          </button>
                          <button
                            type="button"
                            onClick={() => setOpenCommentsFor(commentsExpanded ? null : note.id)}
                            aria-expanded={commentsExpanded}
                            className={`inline-flex h-8 cursor-pointer items-center gap-1 rounded-lg px-2.5 text-xs transition-colors ${theme.btnSubtle}`}
                          >
                            <MessageCircle className="h-3.5 w-3.5" />
                            <span className="tabular-nums">{noteComments.length}</span>
                          </button>
                        </div>

                        {canModifyNote(note) && (
                          <div className="flex items-center gap-1.5">
                            {!isLockedCapsule && (
                              <button
                                type="button"
                                onClick={() => openEditComposer(note)}
                                aria-label="Edit note"
                                className={`inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg ${theme.btnSubtle}`}
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => void toggleArchived(note)}
                              disabled={mutatingId === note.id}
                              aria-label={note.archived ? 'Restore note' : 'Archive note'}
                              className={`inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg ${theme.btnSubtle}`}
                            >
                              {note.archived ? (
                                <ArchiveRestore className="h-3.5 w-3.5" />
                              ) : (
                                <Archive className="h-3.5 w-3.5" />
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => void deleteNote(note)}
                              disabled={mutatingId === note.id}
                              aria-label="Delete note"
                              className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-rose-300/60 bg-rose-50/75 text-rose-700 hover:bg-rose-100 dark:border-rose-400/30 dark:bg-rose-950/50 dark:text-rose-200"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        )}
                      </div>

                      {commentsExpanded && (
                        <div className="mt-3 space-y-2 border-t border-current/10 pt-3">
                          {noteComments.map((c) => (
                            <div
                              key={c.id}
                              className="flex items-start justify-between gap-2 rounded-xl bg-black/5 px-3 py-2 text-xs dark:bg-white/5"
                            >
                              <div className="min-w-0">
                                <span className="font-medium">{c.authorName}: </span>
                                <span className="break-words">{c.body}</span>
                              </div>
                              {(isAdmin || c.authorUid === user?.uid) && (
                                <button
                                  type="button"
                                  onClick={() => void deleteComment(c)}
                                  aria-label="Delete reply"
                                  className="shrink-0 cursor-pointer opacity-60 hover:opacity-100"
                                >
                                  <X className="h-3.5 w-3.5" />
                                </button>
                              )}
                            </div>
                          ))}

                          <form onSubmit={(e) => void submitComment(e, note.id)} className="flex items-center gap-1.5">
                            <input
                              type="text"
                              maxLength={MAX_COMMENT_LEN}
                              value={commentDrafts[note.id] || ''}
                              onChange={(e) =>
                                setCommentDrafts((prev) => ({ ...prev, [note.id]: e.target.value }))
                              }
                              placeholder="Leave a little reply…"
                              aria-label="Reply to note"
                              className={`flex-1 rounded-xl border px-3 py-1.5 text-xs focus:outline-none ${theme.inputCls}`}
                            />
                            <button
                              type="submit"
                              disabled={commentSaving === note.id || !(commentDrafts[note.id] || '').trim()}
                              aria-label="Send reply"
                              className={`inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-xl disabled:opacity-45 ${theme.btnPrimary}`}
                            >
                              <Send className="h-3.5 w-3.5" />
                            </button>
                          </form>
                        </div>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </>
      )}
    </section>
  );
}
