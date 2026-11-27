import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Archive, ArchiveRestore, Check, ImagePlus, LogIn, Pencil, Plus, Star, Trash2, X } from 'lucide-react';
import type { User } from 'firebase/auth';
import { signInWithPopup } from 'firebase/auth';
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
import type { FrontPolaroid } from '../types/app';

const MAX_CAPTION_LEN = 60;
const MAX_IMAGE_BYTES = 240000;
const VALID_IMAGE_RE = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;
const ROTATIONS = ['-rotate-3', 'rotate-2', '-rotate-2', 'rotate-3', '-rotate-1', 'rotate-2'];
const OFFSETS = ['mt-0', 'mt-1.5', 'mt-2.5', 'mt-2', 'mt-1', 'mt-0'];
const PIN_TINTS: Array<'blush' | 'sky' | 'birch'> = ['blush', 'sky', 'birch'];

function Clothespin({ tint }: { tint: 'blush' | 'sky' | 'birch' }) {
  const palette =
    tint === 'blush'
      ? { body: '#fbcfe8', stroke: '#db2777', band: '#f472b6' }
      : tint === 'sky'
        ? { body: '#bae6fd', stroke: '#0284c7', band: '#38bdf8' }
        : { body: '#fef3c7', stroke: '#b45309', band: '#f59e0b' };

  return (
    <svg width="16" height="22" viewBox="0 0 16 22" fill="none" aria-hidden="true" className="drop-shadow-xs">
      <rect x="4" y="1" width="8" height="19" rx="2.5" fill={palette.body} stroke={palette.stroke} strokeOpacity="0.45" strokeWidth="1" />
      <rect x="3" y="9" width="10" height="3" rx="1" fill={palette.band} fillOpacity="0.7" />
    </svg>
  );
}

async function compressImageFile(file: File): Promise<string> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Could not read photo.'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Invalid image file.'));
    el.src = dataUrl;
  });

  const maxSide = 760;
  const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
  const width = Math.max(1, Math.round(img.width * scale));
  const height = Math.max(1, Math.round(img.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable.');
  ctx.drawImage(img, 0, 0, width, height);

  let quality = 0.84;
  let result = canvas.toDataURL('image/jpeg', quality);
  while (result.length > MAX_IMAGE_BYTES && quality > 0.35) {
    quality -= 0.1;
    result = canvas.toDataURL('image/jpeg', quality);
  }
  if (!VALID_IMAGE_RE.test(result) || result.length > MAX_IMAGE_BYTES) {
    throw new Error('Image is too large even after compression.');
  }
  return result;
}

export function PolaroidBoard({ user, authReady }: { user: User | null; authReady: boolean }) {
  const [items, setItems] = useState<FrontPolaroid[]>([]);
  const [filter, setFilter] = useState<'active' | 'favorites' | 'archived'>('active');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [selectedImage, setSelectedImage] = useState('');
  const [caption, setCaption] = useState('');
  const [compressing, setCompressing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);
  const [activePhoto, setActivePhoto] = useState<FrontPolaroid | null>(null);
  const [editingCaption, setEditingCaption] = useState(false);
  const [captionDraft, setCaptionDraft] = useState('');
  const [mutating, setMutating] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const isAdmin = isAdminEmail(user?.email, user?.emailVerified);
  const isVerified = Boolean(user && user.emailVerified);

  useEffect(() => {
    if (!authReady || !user) {
      setItems([]);
      return;
    }
    const q = query(collection(db, 'frontPolaroids'), where('visibility', '==', 'shared'));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const next: FrontPolaroid[] = [];
        snap.forEach((docSnap) => {
          const d = docSnap.data();
          const created = d.createdAt instanceof Timestamp ? d.createdAt.toMillis() : Date.now();
          next.push({
            id: docSnap.id,
            imageData: typeof d.imageData === 'string' ? d.imageData : '',
            caption: typeof d.caption === 'string' ? d.caption : '',
            favorited: Boolean(d.favorited),
            archived: Boolean(d.archived),
            authorUid: typeof d.authorUid === 'string' ? d.authorUid : '',
            authorName: typeof d.authorName === 'string' ? d.authorName : 'Partner',
            visibility: 'shared',
            createdAtMs: created,
          });
        });
        next.sort((a, b) => a.createdAtMs - b.createdAtMs);
        setItems(next);
        setActivePhoto((curr) => (curr ? next.find((p) => p.id === curr.id) ?? null : null));
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'frontPolaroids');
      }
    );
    return () => unsub();
  }, [authReady, user]);

  const filtered = useMemo(() => {
    if (filter === 'archived') return items.filter((p) => p.archived);
    if (filter === 'favorites') return items.filter((p) => !p.archived && p.favorited);
    return items.filter((p) => !p.archived);
  }, [filter, items]);

  const canModify = (item: FrontPolaroid) => isVerified && (isAdmin || item.authorUid === user?.uid);

  const handleSignIn = async () => {
    setModalError(null);
    setSigningIn(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch {
      setModalError('Sign-in was cancelled or blocked. Please try again.');
    } finally {
      setSigningIn(false);
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setCompressing(true);
    setModalError(null);
    try {
      const compressed = await compressImageFile(file);
      setSelectedImage(compressed);
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'Could not prepare this photo.');
    } finally {
      setCompressing(false);
    }
  };

  const handleUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isVerified || !user || !selectedImage || saving) return;
    const id =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `pol-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const authorName = (user.displayName?.trim() || user.email?.split('@')[0] || 'Partner').slice(0, 80);

    setSaving(true);
    setModalError(null);
    try {
      await setDoc(doc(db, 'frontPolaroids', id), {
        imageData: selectedImage,
        caption: caption.trim().slice(0, MAX_CAPTION_LEN),
        favorited: false,
        archived: false,
        authorUid: user.uid,
        authorName,
        visibility: 'shared',
        createdAt: serverTimestamp(),
      });
      setSelectedImage('');
      setCaption('');
      setUploadOpen(false);
    } catch (err) {
      setModalError('Could not clip photo right now. Please try again.');
      try {
        handleFirestoreError(err, OperationType.CREATE, `frontPolaroids/${id}`);
      } catch {
        // surfaced cleanly in modal
      }
    } finally {
      setSaving(false);
    }
  };

  const toggleFavorite = async (item: FrontPolaroid) => {
    if (!isVerified || mutating) return;
    setMutating(true);
    try {
      await updateDoc(doc(db, 'frontPolaroids', item.id), { favorited: !item.favorited });
    } catch (err) {
      setErrorMsg('Could not update Polaroid right now.');
      try {
        handleFirestoreError(err, OperationType.UPDATE, `frontPolaroids/${item.id}`);
      } catch {
        // logged
      }
    } finally {
      setMutating(false);
    }
  };

  const toggleArchive = async (item: FrontPolaroid) => {
    if (!canModify(item) || mutating) return;
    setMutating(true);
    try {
      await updateDoc(doc(db, 'frontPolaroids', item.id), { archived: !item.archived });
    } catch {
      setErrorMsg('Could not archive Polaroid right now.');
    } finally {
      setMutating(false);
    }
  };

  const saveCaptionEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activePhoto || !canModify(activePhoto) || mutating) return;
    setMutating(true);
    try {
      await updateDoc(doc(db, 'frontPolaroids', activePhoto.id), {
        caption: captionDraft.trim().slice(0, MAX_CAPTION_LEN),
      });
      setEditingCaption(false);
    } catch {
      setErrorMsg('Could not update caption right now.');
    } finally {
      setMutating(false);
    }
  };

  const removePhoto = async (item: FrontPolaroid) => {
    if (!canModify(item) || mutating) return;
    setMutating(true);
    try {
      await deleteDoc(doc(db, 'frontPolaroids', item.id));
      setActivePhoto(null);
    } catch {
      setErrorMsg('Could not remove Polaroid right now.');
    } finally {
      setMutating(false);
    }
  };

  return (
    <>
      <section aria-label="Shared Polaroid clothesline" className="relative z-[2] mt-6 w-full max-w-4xl">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2 px-2">
          <div className="flex items-center gap-1.5 text-xs text-[#4f4368] dark:text-[#c4b5d9]">
            <span className="silver-shimmer-text text-[11px] leading-none" aria-hidden="true">
              ✦
            </span>
            <span>Shared Polaroids</span>
            {items.length > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">{filtered.length}</span>
              </>
            )}
          </div>
          {isVerified && items.length > 0 && (
            <div className="inline-flex items-center gap-1 rounded-xl border border-[#94a3b8]/35 bg-white/55 p-0.5 text-[11px] dark:border-[#cbd5e1]/20 dark:bg-[#161126]/65">
              {(['active', 'favorites', 'archived'] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setFilter(tab)}
                  className={`cursor-pointer rounded-lg px-2.5 py-1 capitalize whitespace-nowrap transition-colors ${
                    filter === tab
                      ? 'bg-white font-medium text-[#241b35] shadow-2xs dark:bg-[#2c2148] dark:text-white'
                      : 'text-[#5d4c7a] hover:text-[#241b35] dark:text-[#c4b5d9] dark:hover:text-white'
                  }`}
                >
                  {tab}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="relative pt-4">
          <svg
            viewBox="0 0 800 32"
            preserveAspectRatio="none"
            aria-hidden="true"
            className="pointer-events-none absolute left-0 right-0 top-0 h-8 w-full"
          >
            <defs>
              <linearGradient id="polaroid-string-grad" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0%" stopColor="#94a3b8" stopOpacity="0.45" />
                <stop offset="50%" stopColor="#cbd5e1" stopOpacity="0.85" />
                <stop offset="70%" stopColor="#ffffff" stopOpacity="0.92" />
                <stop offset="100%" stopColor="#94a3b8" stopOpacity="0.55" />
              </linearGradient>
            </defs>
            <path d="M 0 6 Q 400 28 800 6" stroke="url(#polaroid-string-grad)" strokeWidth="1.6" fill="none" />
          </svg>

          <div className="relative z-[1] flex flex-wrap items-start justify-center gap-4 px-4 pt-2 sm:gap-5">
            {filtered.map((item, idx) => {
              const rot = ROTATIONS[idx % ROTATIONS.length];
              const offset = OFFSETS[idx % OFFSETS.length];
              const pin = PIN_TINTS[idx % PIN_TINTS.length];
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActivePhoto(item);
                    setEditingCaption(false);
                    setCaptionDraft(item.caption);
                  }}
                  aria-label={item.caption ? `View Polaroid: ${item.caption}` : 'View clipped Polaroid photo'}
                  className={`group relative ${offset} ${rot} w-[92px] cursor-pointer rounded-[4px] border border-[#cbd5e1]/70 bg-[#fffdf9] p-1.5 pb-2.5 text-center shadow-[0_14px_24px_-12px_rgba(71,85,105,0.48)] transition-transform duration-200 hover:z-10 hover:rotate-0 hover:-translate-y-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#64748b] dark:border-[#cbd5e1]/35 dark:bg-[#231b38] dark:shadow-[0_16px_26px_-12px_rgba(0,0,0,0.78)] dark:focus-visible:ring-[#f8fafc] sm:w-[100px] ${
                    item.archived ? 'opacity-75 grayscale-[25%]' : ''
                  }`}
                >
                  <span className="absolute -top-3.5 left-1/2 -translate-x-1/2">
                    <Clothespin tint={pin} />
                  </span>
                  {item.favorited && !item.archived && (
                    <span
                      aria-label="Favorite"
                      className="absolute right-1.5 top-1.5 z-[1] flex h-4 w-4 items-center justify-center rounded-full bg-white/90 text-[#8a641c] shadow-2xs dark:bg-[#161126]/90 dark:text-[#f5df9c]"
                    >
                      <Star className="h-2.5 w-2.5 fill-current" aria-hidden="true" />
                    </span>
                  )}
                  <div className="aspect-square w-full overflow-hidden rounded-[2px] bg-[#f8fafc] dark:bg-[#161126]">
                    {item.imageData && (
                      <img
                        src={item.imageData}
                        alt={item.caption || 'Shared Polaroid'}
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                      />
                    )}
                  </div>
                  <p className="font-display mt-1.5 truncate text-xs italic leading-tight text-[#4f4368] dark:text-[#e2d8f3]">
                    {item.caption || '✦'}
                  </p>
                </button>
              );
            })}

            {filter !== 'archived' && (
              <button
                type="button"
                onClick={() => {
                  setModalError(null);
                  setUploadOpen(true);
                }}
                aria-label="Add photo to Polaroid string"
                className="group relative mt-1 rotate-2 w-[92px] cursor-pointer rounded-[4px] border border-dashed border-[#94a3b8]/80 bg-white/75 p-1.5 pb-2.5 text-center shadow-[0_10px_20px_-12px_rgba(71,85,105,0.4)] backdrop-blur-sm transition-transform duration-200 hover:rotate-0 hover:-translate-y-1.5 hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#64748b] dark:border-[#cbd5e1]/45 dark:bg-[#1e1732]/85 dark:hover:bg-[#271e40] dark:focus-visible:ring-[#f8fafc] sm:w-[100px]"
              >
                <span className="absolute -top-3.5 left-1/2 -translate-x-1/2">
                  <Clothespin tint="birch" />
                </span>
                <div className="flex aspect-square w-full items-center justify-center rounded-[2px] border border-dashed border-[#cbd5e1]/80 bg-[#f8fafc]/65 text-[#64748b] transition-colors group-hover:text-[#334155] dark:border-[#cbd5e1]/25 dark:bg-[#140f24]/60 dark:text-[#cbd5e1] dark:group-hover:text-white">
                  <Plus className="h-5 w-5" aria-hidden="true" />
                </div>
                <p className="font-display mt-1.5 truncate text-xs italic leading-tight text-[#475569] dark:text-[#cbd5e1]">
                  {isVerified ? 'add photo' : 'sign in'}
                </p>
              </button>
            )}
          </div>
          {errorMsg && (
            <p className="mt-2 text-center text-xs italic text-[#9f1239] dark:text-[#fda4af]">{errorMsg}</p>
          )}
        </div>
      </section>

      <input
        ref={fileInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        onChange={handleFileChange}
        className="hidden"
      />

      {uploadOpen &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Clip a Polaroid photo"
            className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm"
            onClick={() => setUploadOpen(false)}
          >
            <div
              className="silver-glitter-card relative max-h-[90dvh] w-full max-w-xs overflow-y-auto rounded-[1.5rem] bg-[#fffdf9]/95 p-5 text-center shadow-2xl dark:bg-[#1b142d]/95"
              onClick={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                onClick={() => setUploadOpen(false)}
                aria-label="Close"
                className="absolute right-3.5 top-3.5 inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-[#64748b] hover:bg-black/5 dark:text-[#cbd5e1] dark:hover:bg-white/10"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
              <p className="text-xs uppercase tracking-[0.2em] text-[#64748b] dark:text-[#cbd5e1]">
                Clip a Polaroid
              </p>

              {authReady ? (
                isVerified ? (
                  <form onSubmit={handleUploadSubmit} className="mt-4 space-y-3">
                    <div className="mx-auto w-48 rounded-[4px] border border-[#cbd5e1]/80 bg-[#fffdf9] p-2 pb-3 shadow-md dark:border-[#cbd5e1]/30 dark:bg-[#231b38]">
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        disabled={compressing}
                        className="flex aspect-square w-full cursor-pointer flex-col items-center justify-center overflow-hidden rounded-[2px] border border-dashed border-[#cbd5e1] bg-[#f8fafc] text-[#64748b] transition-colors hover:border-[#94a3b8] dark:border-[#cbd5e1]/30 dark:bg-[#171128] dark:text-[#cbd5e1]"
                      >
                        {selectedImage ? (
                          <img src={selectedImage} alt="Selected Polaroid preview" className="h-full w-full object-cover" />
                        ) : (
                          <div className="flex flex-col items-center gap-1.5 px-2">
                            <ImagePlus className="h-6 w-6" aria-hidden="true" />
                            <span className="text-xs italic">{compressing ? 'Preparing…' : 'Choose a photo'}</span>
                          </div>
                        )}
                      </button>
                      <input
                        type="text"
                        value={caption}
                        onChange={(e) => setCaption(e.target.value)}
                        maxLength={MAX_CAPTION_LEN}
                        placeholder="tiny caption (optional)"
                        aria-label="Polaroid caption"
                        className="mt-2.5 w-full border-b border-[#cbd5e1]/60 bg-transparent pb-0.5 text-center text-xs italic text-[#241b35] placeholder-[#94a3b8] focus:border-[#64748b] focus:outline-none dark:border-[#cbd5e1]/25 dark:text-[#f3ecfc] dark:placeholder-[#94a3b8]/70"
                      />
                    </div>
                    {selectedImage && (
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="cursor-pointer text-xs italic text-[#475569] underline underline-offset-4 hover:text-[#241b35] dark:text-[#cbd5e1] dark:hover:text-white"
                      >
                        Pick another photo
                      </button>
                    )}
                    {modalError && (
                      <p className="text-xs italic text-[#9f1239] dark:text-[#fda4af]">{modalError}</p>
                    )}
                    <div className="flex items-center justify-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => setUploadOpen(false)}
                        className="cursor-pointer rounded-xl border border-[#94a3b8]/45 px-3.5 py-2 text-xs text-[#475569] transition-colors hover:bg-black/5 dark:border-[#cbd5e1]/30 dark:text-[#cbd5e1] dark:hover:bg-white/10 whitespace-nowrap shrink-0"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        disabled={saving || compressing || !selectedImage}
                        className="cursor-pointer rounded-xl border border-[#94a3b8]/75 bg-white px-4 py-2 text-xs text-[#241b35] shadow-sm transition-colors hover:bg-[#f8fafc] disabled:cursor-not-allowed disabled:opacity-50 dark:border-[#cbd5e1]/45 dark:bg-[#2f244c] dark:text-[#f3ecfc] dark:hover:bg-[#3a2d5d] whitespace-nowrap shrink-0"
                      >
                        {saving ? 'Clipping…' : 'Clip to string'}
                      </button>
                    </div>
                  </form>
                ) : (
                  <div className="mt-4 space-y-3">
                    <p className="text-xs italic text-[#4f4368] dark:text-[#c4b5d9]">
                      Sign in with Google so your clipped photos stay saved on the string.
                    </p>
                    {modalError && (
                      <p className="text-xs italic text-[#9f1239] dark:text-[#fda4af]">{modalError}</p>
                    )}
                    <button
                      type="button"
                      disabled={signingIn}
                      onClick={handleSignIn}
                      className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-[#94a3b8]/65 bg-white px-4 py-2 text-xs text-[#241b35] shadow-sm transition-colors hover:bg-[#f8fafc] disabled:opacity-60 dark:border-[#cbd5e1]/45 dark:bg-[#2a2044] dark:text-[#f3ecfc] dark:hover:bg-[#342854] whitespace-nowrap shrink-0"
                    >
                      <LogIn className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{signingIn ? 'Signing in…' : 'Sign in with Google'}</span>
                    </button>
                  </div>
                )
              ) : (
                <p className="mt-4 text-sm italic text-[#4f4368] dark:text-[#c4b5d9]">Checking sign-in…</p>
              )}
            </div>
          </div>,
          document.body
        )}

      {activePhoto &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Polaroid photo view"
            className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
            onClick={() => {
              setActivePhoto(null);
              setEditingCaption(false);
            }}
          >
            <div
              className="silver-glitter-card relative w-full max-w-sm rounded-[1.5rem] bg-[#fffdf9]/95 p-5 text-center shadow-2xl dark:bg-[#1b142d]/95"
              onClick={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                onClick={() => {
                  setActivePhoto(null);
                  setEditingCaption(false);
                }}
                aria-label="Close"
                className="absolute right-3.5 top-3.5 inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-[#64748b] hover:bg-black/5 dark:text-[#cbd5e1] dark:hover:bg-white/10"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>

              <div className="mx-auto mt-2 rounded-[4px] border border-[#cbd5e1]/75 bg-[#fffdf9] p-2.5 pb-4 shadow-lg dark:border-[#cbd5e1]/30 dark:bg-[#231b38]">
                <div className="aspect-square w-full overflow-hidden rounded-[2px] bg-[#f8fafc] dark:bg-[#161126]">
                  {activePhoto.imageData && (
                    <img
                      src={activePhoto.imageData}
                      alt={activePhoto.caption || 'Shared Polaroid'}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover"
                    />
                  )}
                </div>
                {editingCaption ? (
                  <form onSubmit={saveCaptionEdit} className="mt-3 flex items-center gap-1.5">
                    <input
                      type="text"
                      value={captionDraft}
                      onChange={(e) => setCaptionDraft(e.target.value)}
                      maxLength={MAX_CAPTION_LEN}
                      placeholder="Add caption…"
                      autoFocus
                      className="min-w-0 flex-1 border-b border-[#94a3b8]/60 bg-transparent pb-0.5 text-center text-sm italic text-[#241b35] focus:outline-none dark:text-[#f3ecfc]"
                    />
                    <button
                      type="submit"
                      disabled={mutating}
                      aria-label="Save caption"
                      className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border border-[#94a3b8]/50 text-[#241b35] dark:text-[#f3ecfc]"
                    >
                      <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </form>
                ) : (
                  <p className="font-display mt-3 text-lg italic text-[#241b35] dark:text-[#f3ecfc]">
                    {activePhoto.caption || '✦'}
                  </p>
                )}
                <p className="mt-1 text-[11px] text-[#64748b] dark:text-[#cbd5e1]">
                  Clipped by {activePhoto.authorName}
                </p>
              </div>

              {isVerified && (
                <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    disabled={mutating}
                    onClick={() => void toggleFavorite(activePhoto)}
                    className={`inline-flex cursor-pointer items-center gap-1 whitespace-nowrap shrink-0 rounded-lg border px-2.5 py-1 text-xs transition-colors ${
                      activePhoto.favorited
                        ? 'border-[#c6a154]/60 bg-[#fffbeb] text-[#8a641c] dark:border-[#f5df9c]/45 dark:bg-[#2a2214] dark:text-[#f5df9c]'
                        : 'border-[#94a3b8]/45 text-[#475569] hover:bg-black/5 dark:border-[#cbd5e1]/25 dark:text-[#cbd5e1] dark:hover:bg-white/10'
                    }`}
                  >
                    <Star className={`h-3 w-3 ${activePhoto.favorited ? 'fill-current' : ''}`} aria-hidden="true" />
                    <span>{activePhoto.favorited ? 'Starred' : 'Star'}</span>
                  </button>
                  {canModify(activePhoto) && (
                    <button
                      type="button"
                      disabled={mutating}
                      onClick={() => void toggleArchive(activePhoto)}
                      className="inline-flex cursor-pointer items-center gap-1 whitespace-nowrap shrink-0 rounded-lg border border-[#94a3b8]/45 px-2.5 py-1 text-xs text-[#475569] transition-colors hover:bg-black/5 dark:border-[#cbd5e1]/25 dark:text-[#cbd5e1] dark:hover:bg-white/10"
                    >
                      {activePhoto.archived ? (
                        <>
                          <ArchiveRestore className="h-3 w-3" aria-hidden="true" />
                          <span>Restore</span>
                        </>
                      ) : (
                        <>
                          <Archive className="h-3 w-3" aria-hidden="true" />
                          <span>Archive</span>
                        </>
                      )}
                    </button>
                  )}
                </div>
              )}

              {canModify(activePhoto) && (
                <div className="mt-2.5 flex items-center justify-center gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      setCaptionDraft(activePhoto.caption);
                      setEditingCaption((prev) => !prev);
                    }}
                    className="inline-flex cursor-pointer items-center gap-1 text-xs text-[#475569] hover:text-[#241b35] dark:text-[#cbd5e1] dark:hover:text-white"
                  >
                    <Pencil className="h-3 w-3" aria-hidden="true" />
                    <span>{editingCaption ? 'Cancel' : 'Edit caption'}</span>
                  </button>
                  <span aria-hidden="true" className="text-xs text-[#94a3b8]">
                    ·
                  </span>
                  <button
                    type="button"
                    disabled={mutating}
                    onClick={() => void removePhoto(activePhoto)}
                    className="inline-flex cursor-pointer items-center gap-1 text-xs text-[#9f1239] hover:underline dark:text-[#fda4af]"
                  >
                    <Trash2 className="h-3 w-3" aria-hidden="true" />
                    <span>Unclip</span>
                  </button>
                </div>
              )}
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
