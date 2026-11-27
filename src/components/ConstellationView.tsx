import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Bookmark,
  Eraser,
  Eye,
  EyeOff,
  GitBranch,
  LogIn,
  MousePointer,
  RotateCcw,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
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
  writeBatch,
} from 'firebase/firestore';
import { auth, db, googleProvider, handleFirestoreError, isAdminEmail, OperationType } from '../lib/firebase';
import type { SavedConstellation, StarLine, StarNode } from '../types/app';

const MAX_STAR_LABEL = 40;
const MAX_AUTHOR_NAME = 80;
const MAX_TITLE_LEN = 60;
const MAX_CAPTION_LEN = 160;

function clampCoord(val: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, Math.round(val * 100) / 100));
}

function getCleanAuthorName(user: User | null): string {
  return (user?.displayName?.trim() || user?.email?.split('@')[0] || 'Partner').slice(0, MAX_AUTHOR_NAME) || 'Partner';
}

export function ConstellationView({ user, authReady }: { user: User | null; authReady: boolean }) {
  const [signingIn, setSigningIn] = useState(false);
  const [stars, setStars] = useState<StarNode[]>([]);
  const [lines, setLines] = useState<StarLine[]>([]);
  const [savedList, setSavedList] = useState<SavedConstellation[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);

  const [mode, setMode] = useState<'place' | 'connect' | 'inspect' | 'remove'>('place');
  const [tone, setTone] = useState<'silver' | 'gold'>('silver');
  const [nextStarLabel, setNextStarLabel] = useState('');
  const [showLabels, setShowLabels] = useState(true);

  const [connectStartId, setConnectStartId] = useState<string | null>(null);
  const [selectedStar, setSelectedStar] = useState<StarNode | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [busy, setBusy] = useState(false);

  const [saveFormOpen, setSaveFormOpen] = useState(false);
  const [saveTitle, setSaveTitle] = useState('');
  const [saveCaption, setSaveCaption] = useState('');
  const [clearAfterSave, setClearAfterSave] = useState(false);
  const [savingGallery, setSavingGallery] = useState(false);

  const [confirmClearOpen, setConfirmClearOpen] = useState(false);
  const [previewItem, setPreviewItem] = useState<SavedConstellation | null>(null);

  const skyRef = useRef<HTMLDivElement | null>(null);

  const isAdmin = isAdminEmail(user?.email, user?.emailVerified);
  const isVerified = Boolean(user && user.emailVerified);

  useEffect(() => {
    if (!authReady || !user) {
      setStars([]);
      setLines([]);
      setSavedList([]);
      return;
    }

    const starsQ = query(collection(db, 'constellationStars'), where('visibility', '==', 'shared'));
    const unsubStars = onSnapshot(
      starsQ,
      (snap) => {
        const next: StarNode[] = [];
        snap.forEach((docSnap) => {
          const d = docSnap.data();
          next.push({
            id: docSnap.id,
            x: typeof d.x === 'number' ? d.x : 50,
            y: typeof d.y === 'number' ? d.y : 50,
            label: typeof d.label === 'string' ? d.label : '',
            tone: d.tone === 'gold' ? 'gold' : 'silver',
            authorUid: typeof d.authorUid === 'string' ? d.authorUid : '',
            authorName: typeof d.authorName === 'string' ? d.authorName : 'Partner',
            visibility: 'shared',
            createdAtMs: d.createdAt instanceof Timestamp ? d.createdAt.toMillis() : Date.now(),
          });
        });
        next.sort((a, b) => a.createdAtMs - b.createdAtMs);
        setStars(next);
        setSelectedStar((curr) => (curr ? next.find((s) => s.id === curr.id) ?? null : null));
        setConnectStartId((curr) => (curr && next.some((s) => s.id === curr) ? curr : null));
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'constellationStars');
      }
    );

    const linesQ = query(collection(db, 'constellationLines'), where('visibility', '==', 'shared'));
    const unsubLines = onSnapshot(
      linesQ,
      (snap) => {
        const next: StarLine[] = [];
        snap.forEach((docSnap) => {
          const d = docSnap.data();
          next.push({
            id: docSnap.id,
            fromStarId: typeof d.fromStarId === 'string' ? d.fromStarId : '',
            toStarId: typeof d.toStarId === 'string' ? d.toStarId : '',
            authorUid: typeof d.authorUid === 'string' ? d.authorUid : '',
            authorName: typeof d.authorName === 'string' ? d.authorName : 'Partner',
            visibility: 'shared',
            createdAtMs: d.createdAt instanceof Timestamp ? d.createdAt.toMillis() : Date.now(),
          });
        });
        next.sort((a, b) => a.createdAtMs - b.createdAtMs);
        setLines(next);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'constellationLines');
      }
    );

    const savedQ = query(collection(db, 'savedConstellations'), where('visibility', '==', 'shared'));
    const unsubSaved = onSnapshot(
      savedQ,
      (snap) => {
        const next: SavedConstellation[] = [];
        snap.forEach((docSnap) => {
          const d = docSnap.data();
          const rawStars = Array.isArray(d.stars) ? d.stars : [];
          const rawLines = Array.isArray(d.lines) ? d.lines : [];
          next.push({
            id: docSnap.id,
            title: typeof d.title === 'string' ? d.title : 'Untitled',
            caption: typeof d.caption === 'string' ? d.caption : '',
            stars: rawStars.map((st: Record<string, unknown>, idx: number) => ({
              id: typeof st.id === 'string' ? st.id : `s-${idx}`,
              x: typeof st.x === 'number' ? st.x : 50,
              y: typeof st.y === 'number' ? st.y : 50,
              label: typeof st.label === 'string' ? st.label : '',
              tone: st.tone === 'gold' ? 'gold' : 'silver',
            })),
            lines: rawLines.map((ln: Record<string, unknown>) => ({
              fromX: typeof ln.fromX === 'number' ? ln.fromX : 0,
              fromY: typeof ln.fromY === 'number' ? ln.fromY : 0,
              toX: typeof ln.toX === 'number' ? ln.toX : 0,
              toY: typeof ln.toY === 'number' ? ln.toY : 0,
            })),
            starCount: typeof d.starCount === 'number' ? d.starCount : rawStars.length,
            lineCount: typeof d.lineCount === 'number' ? d.lineCount : rawLines.length,
            authorUid: typeof d.authorUid === 'string' ? d.authorUid : '',
            authorName: typeof d.authorName === 'string' ? d.authorName : 'Partner',
            visibility: 'shared',
            createdAtMs: d.createdAt instanceof Timestamp ? d.createdAt.toMillis() : Date.now(),
          });
        });
        next.sort((a, b) => b.createdAtMs - a.createdAtMs);
        setSavedList(next);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'savedConstellations');
      }
    );

    return () => {
      unsubStars();
      unsubLines();
      unsubSaved();
    };
  }, [authReady, user]);

  const starMap = useMemo(() => {
    const map = new Map<string, StarNode>();
    for (const s of stars) map.set(s.id, s);
    return map;
  }, [stars]);

  const activeLines = useMemo(
    () => lines.filter((ln) => starMap.has(ln.fromStarId) && starMap.has(ln.toStarId)),
    [lines, starMap]
  );

  const canModifyStar = (s: StarNode) => isVerified && (isAdmin || s.authorUid === user?.uid);
  const canModifyLine = (l: StarLine) => isVerified && (isAdmin || l.authorUid === user?.uid);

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

  const handleSkyClick = async (e: React.MouseEvent<HTMLDivElement>) => {
    if (mode !== 'place') {
      setConnectStartId(null);
      setSelectedStar(null);
      return;
    }
    if (!isVerified || !user) {
      setErrorMsg('Sign in with Google to place and connect stars.');
      return;
    }
    if (busy || !skyRef.current) return;
    if (stars.length >= 60) {
      setErrorMsg('This sky holds up to 60 stars at once — save it to the gallery or clear some first.');
      return;
    }

    const rect = skyRef.current.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const x = clampCoord(((e.clientX - rect.left) / rect.width) * 100, 2, 98);
    const y = clampCoord(((e.clientY - rect.top) / rect.height) * 100, 4, 96);
    const label = nextStarLabel.trim().slice(0, MAX_STAR_LABEL);
    const id =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `star_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

    setBusy(true);
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      await setDoc(doc(db, 'constellationStars', id), {
        x,
        y,
        label,
        tone,
        authorUid: user.uid,
        authorName: getCleanAuthorName(user),
        visibility: 'shared',
        createdAt: serverTimestamp(),
      });
      setNextStarLabel('');
      setSelectedStar(null);
    } catch (err) {
      if (err instanceof Error && err.message.includes('Quota exceeded')) {
        setErrorMsg('Daily database quota reached. Please try again tomorrow.');
      } else {
        setErrorMsg('Could not place star right now. Please try again.');
        try {
          handleFirestoreError(err, OperationType.CREATE, `constellationStars/${id}`);
        } catch {
          // logged
        }
      }
    } finally {
      setBusy(false);
    }
  };

  const handleStarClick = async (e: React.MouseEvent, star: StarNode) => {
    e.stopPropagation();
    setErrorMsg(null);
    setNoticeMsg(null);

    if (mode === 'remove') {
      if (!canModifyStar(star) || busy) {
        setErrorMsg(isVerified ? 'You can only remove stars you placed.' : 'Sign in with Google to remove stars.');
        return;
      }
      setBusy(true);
      try {
        const batch = writeBatch(db);
        batch.delete(doc(db, 'constellationStars', star.id));
        for (const ln of lines) {
          if ((ln.fromStarId === star.id || ln.toStarId === star.id) && canModifyLine(ln)) {
            batch.delete(doc(db, 'constellationLines', ln.id));
          }
        }
        await batch.commit();
        if (selectedStar?.id === star.id) setSelectedStar(null);
        if (connectStartId === star.id) setConnectStartId(null);
      } catch (err) {
        setErrorMsg('Could not remove star right now.');
        try {
          handleFirestoreError(err, OperationType.DELETE, `constellationStars/${star.id}`);
        } catch {
          // logged
        }
      } finally {
        setBusy(false);
      }
      return;
    }

    if (mode === 'connect') {
      if (!isVerified || !user) {
        setErrorMsg('Sign in with Google to connect stars.');
        return;
      }
      if (!connectStartId) {
        setConnectStartId(star.id);
        return;
      }
      if (connectStartId === star.id) {
        setConnectStartId(null);
        return;
      }
      const alreadyConnected = activeLines.some(
        (ln) =>
          (ln.fromStarId === connectStartId && ln.toStarId === star.id) ||
          (ln.fromStarId === star.id && ln.toStarId === connectStartId)
      );
      if (alreadyConnected) {
        setConnectStartId(star.id);
        return;
      }
      if (busy) return;

      const lineId =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `line_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

      setBusy(true);
      try {
        await setDoc(doc(db, 'constellationLines', lineId), {
          fromStarId: connectStartId,
          toStarId: star.id,
          authorUid: user.uid,
          authorName: getCleanAuthorName(user),
          visibility: 'shared',
          createdAt: serverTimestamp(),
        });
        setConnectStartId(star.id);
      } catch (err) {
        if (err instanceof Error && err.message.includes('Quota exceeded')) {
          setErrorMsg('Daily database quota reached. Please try again tomorrow.');
        } else {
          setErrorMsg('Could not connect stars right now.');
          try {
            handleFirestoreError(err, OperationType.CREATE, `constellationLines/${lineId}`);
          } catch {
            // logged
          }
        }
      } finally {
        setBusy(false);
      }
      return;
    }

    setSelectedStar(star);
    setRenameDraft(star.label);
  };

  const handleLineClick = async (e: React.MouseEvent, line: StarLine) => {
    e.stopPropagation();
    if (mode !== 'remove') return;
    if (!canModifyLine(line) || busy) {
      setErrorMsg(isVerified ? 'You can only remove lines you drew.' : 'Sign in with Google to remove lines.');
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    try {
      await deleteDoc(doc(db, 'constellationLines', line.id));
    } catch (err) {
      setErrorMsg('Could not remove line right now.');
      try {
        handleFirestoreError(err, OperationType.DELETE, `constellationLines/${line.id}`);
      } catch {
        // logged
      }
    } finally {
      setBusy(false);
    }
  };

  const handleRenameStar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedStar || !canModifyStar(selectedStar) || busy) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      await updateDoc(doc(db, 'constellationStars', selectedStar.id), {
        label: renameDraft.trim().slice(0, MAX_STAR_LABEL),
      });
      setSelectedStar(null);
    } catch (err) {
      setErrorMsg('Could not rename star right now.');
      try {
        handleFirestoreError(err, OperationType.UPDATE, `constellationStars/${selectedStar.id}`);
      } catch {
        // logged
      }
    } finally {
      setBusy(false);
    }
  };

  const handleSaveToGallery = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isVerified || !user || savingGallery || stars.length === 0) return;
    const cleanTitle = saveTitle.trim().slice(0, MAX_TITLE_LEN);
    if (!cleanTitle) {
      setErrorMsg('Please name your constellation before saving it to the gallery.');
      return;
    }
    const cleanCaption = saveCaption.trim().slice(0, MAX_CAPTION_LEN);

    const packedStars = stars.slice(0, 60).map((s, idx) => ({
      id: /^[a-zA-Z0-9_-]+$/.test(s.id) ? s.id.slice(0, 128) : `star-${idx}`,
      x: clampCoord(s.x, 2, 98),
      y: clampCoord(s.y, 4, 96),
      label: s.label.slice(0, MAX_STAR_LABEL),
      tone: s.tone,
    }));
    const includedIds = new Set(stars.slice(0, 60).map((s) => s.id));
    const packedLines = activeLines
      .filter((ln) => includedIds.has(ln.fromStarId) && includedIds.has(ln.toStarId))
      .slice(0, 120)
      .map((ln) => {
        const a = starMap.get(ln.fromStarId)!;
        const b = starMap.get(ln.toStarId)!;
        return {
          fromX: clampCoord(a.x, 0, 100),
          fromY: clampCoord(a.y, 0, 100),
          toX: clampCoord(b.x, 0, 100),
          toY: clampCoord(b.y, 0, 100),
          fromTone: a.tone,
          toTone: b.tone,
        };
      });

    const id = `const_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    setSavingGallery(true);
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      await setDoc(doc(db, 'savedConstellations', id), {
        title: cleanTitle,
        caption: cleanCaption,
        stars: packedStars,
        lines: packedLines,
        starCount: packedStars.length,
        lineCount: packedLines.length,
        authorUid: user.uid,
        authorName: getCleanAuthorName(user),
        visibility: 'shared',
        createdAt: serverTimestamp(),
      });

      if (clearAfterSave) {
        const batch = writeBatch(db);
        let ops = 0;
        for (const ln of lines) {
          if (canModifyLine(ln)) {
            batch.delete(doc(db, 'constellationLines', ln.id));
            ops++;
          }
        }
        for (const st of stars) {
          if (canModifyStar(st)) {
            batch.delete(doc(db, 'constellationStars', st.id));
            ops++;
          }
        }
        if (ops > 0) await batch.commit();
        setSelectedStar(null);
        setConnectStartId(null);
      }

      setSaveTitle('');
      setSaveCaption('');
      setClearAfterSave(false);
      setSaveFormOpen(false);
      setNoticeMsg(`Saved "${cleanTitle}" to the constellation gallery.`);
    } catch (err) {
      if (err instanceof Error && err.message.includes('Quota exceeded')) {
        setErrorMsg('Daily database quota reached. Please try again tomorrow.');
      } else {
        setErrorMsg('Could not save constellation right now.');
        try {
          handleFirestoreError(err, OperationType.CREATE, `savedConstellations/${id}`);
        } catch {
          // logged
        }
      }
    } finally {
      setSavingGallery(false);
    }
  };

  const handleClearSky = async () => {
    if (!isVerified || !user || busy) return;
    const myLines = lines.filter(canModifyLine);
    const myStars = stars.filter(canModifyStar);
    if (myLines.length === 0 && myStars.length === 0) {
      setConfirmClearOpen(false);
      setErrorMsg('Only stars and lines you placed can be cleared here.');
      return;
    }

    setBusy(true);
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      const batch = writeBatch(db);
      for (const ln of myLines) batch.delete(doc(db, 'constellationLines', ln.id));
      for (const st of myStars) batch.delete(doc(db, 'constellationStars', st.id));
      await batch.commit();
      setSelectedStar(null);
      setConnectStartId(null);
      setConfirmClearOpen(false);
      const remaining = stars.length - myStars.length;
      setNoticeMsg(remaining > 0 ? 'Cleared your stars from the sky.' : 'Night sky cleared.');
    } catch (err) {
      setErrorMsg('Could not clear your stars right now.');
      try {
        handleFirestoreError(err, OperationType.DELETE, 'constellationStars');
      } catch {
        // logged
      }
    } finally {
      setBusy(false);
    }
  };

  const handleLoadSaved = async (saved: SavedConstellation) => {
    if (!isVerified || !user || busy) return;
    setBusy(true);
    setErrorMsg(null);
    setNoticeMsg(null);
    const authorName = getCleanAuthorName(user);
    try {
      const delBatch = writeBatch(db);
      let delCount = 0;
      for (const ln of lines) {
        if (canModifyLine(ln)) {
          delBatch.delete(doc(db, 'constellationLines', ln.id));
          delCount++;
        }
      }
      for (const st of stars) {
        if (canModifyStar(st)) {
          delBatch.delete(doc(db, 'constellationStars', st.id));
          delCount++;
        }
      }
      if (delCount > 0) await delBatch.commit();

      const createBatch = writeBatch(db);
      const createdNodes: Array<{ newId: string; x: number; y: number }> = [];
      for (let i = 0; i < Math.min(saved.stars.length, 60); i++) {
        const st = saved.stars[i];
        const newId = `star_${Date.now()}_${i}_${Math.random().toString(36).slice(2, 6)}`;
        const x = clampCoord(st.x, 2, 98);
        const y = clampCoord(st.y, 4, 96);
        createBatch.set(doc(db, 'constellationStars', newId), {
          x,
          y,
          label: (st.label || '').slice(0, MAX_STAR_LABEL),
          tone: st.tone === 'gold' ? 'gold' : 'silver',
          authorUid: user.uid,
          authorName,
          visibility: 'shared',
          createdAt: serverTimestamp(),
        });
        createdNodes.push({ newId, x, y });
      }

      const findClosestStarId = (tx: number, ty: number) => {
        let bestId: string | null = null;
        let bestDist = Infinity;
        for (const node of createdNodes) {
          const d = Math.hypot(node.x - tx, node.y - ty);
          if (d < bestDist) {
            bestDist = d;
            bestId = node.newId;
          }
        }
        return bestDist <= 1.5 ? bestId : null;
      };

      const seenEdges = new Set<string>();
      for (let i = 0; i < Math.min(saved.lines.length, 120); i++) {
        const ln = saved.lines[i];
        const a = findClosestStarId(ln.fromX, ln.fromY);
        const b = findClosestStarId(ln.toX, ln.toY);
        if (!a || !b || a === b) continue;
        const edgeKey = a < b ? `${a}::${b}` : `${b}::${a}`;
        if (seenEdges.has(edgeKey)) continue;
        seenEdges.add(edgeKey);
        const lineId = `line_${Date.now()}_${i}_${Math.random().toString(36).slice(2, 6)}`;
        createBatch.set(doc(db, 'constellationLines', lineId), {
          fromStarId: a,
          toStarId: b,
          authorUid: user.uid,
          authorName,
          visibility: 'shared',
          createdAt: serverTimestamp(),
        });
      }

      await createBatch.commit();
      setPreviewItem(null);
      setSelectedStar(null);
      setConnectStartId(null);
      setNoticeMsg(`Loaded "${saved.title}" onto the night sky.`);
      skyRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    } catch (err) {
      if (err instanceof Error && err.message.includes('Quota exceeded')) {
        setErrorMsg('Daily database quota reached. Please try again tomorrow.');
      } else {
        setErrorMsg('Could not load saved constellation onto the sky.');
        try {
          handleFirestoreError(err, OperationType.WRITE, 'constellationStars');
        } catch {
          // logged
        }
      }
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteSaved = async (saved: SavedConstellation) => {
    if (!isVerified || (!isAdmin && saved.authorUid !== user?.uid) || busy) return;
    setBusy(true);
    try {
      await deleteDoc(doc(db, 'savedConstellations', saved.id));
      if (previewItem?.id === saved.id) setPreviewItem(null);
    } catch (err) {
      setErrorMsg('Could not remove saved constellation right now.');
      try {
        handleFirestoreError(err, OperationType.DELETE, `savedConstellations/${saved.id}`);
      } catch {
        // logged
      }
    } finally {
      setBusy(false);
    }
  };

  const connectStartStar = connectStartId ? starMap.get(connectStartId) ?? null : null;
  const lastStar = stars.length > 0 ? stars[stars.length - 1] : null;

  return (
    <>
      <section
        aria-label="Shared Constellation Connect game"
        className="silver-glitter-card relative z-[2] mt-5 w-full max-w-5xl overflow-hidden rounded-[2rem] bg-[#0b132b]/82 px-5 py-6 text-[#f3ecfc] backdrop-blur-md sm:px-8 sm:py-8"
      >
        <div className="relative z-[1]">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h1 className="font-display text-3xl font-medium tracking-tight text-[#f8f5ff] sm:text-4xl">
                Constellation connect
              </h1>
              <p className="mt-1 text-xs text-[#cbd5e1]">
                <span className="tabular-nums">{stars.length}</span> {stars.length === 1 ? 'star' : 'stars'}
                <span aria-hidden="true"> · </span>
                <span className="tabular-nums">{activeLines.length}</span>{' '}
                {activeLines.length === 1 ? 'connection' : 'connections'}
                {lastStar && (
                  <>
                    <span aria-hidden="true"> · </span>
                    <span>Last star by {lastStar.authorName}</span>
                  </>
                )}
              </p>
            </div>

            <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
              <div
                role="group"
                aria-label="Constellation tools"
                className="grid w-full grid-cols-2 gap-1 rounded-xl border border-[#cbd5e1]/30 bg-[#070e21]/80 p-1 sm:inline-flex sm:w-auto sm:items-center"
              >
                <button
                  type="button"
                  onClick={() => {
                    setMode('place');
                    setConnectStartId(null);
                  }}
                  className={`inline-flex cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors sm:px-3 ${
                    mode === 'place' ? 'bg-[#263561] text-white shadow-2xs' : 'text-[#cbd5e1] hover:text-white'
                  }`}
                >
                  <Sparkles className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>Add star</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode('connect');
                    setSelectedStar(null);
                  }}
                  className={`inline-flex cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors sm:px-3 ${
                    mode === 'connect' ? 'bg-[#263561] text-white shadow-2xs' : 'text-[#cbd5e1] hover:text-white'
                  }`}
                >
                  <GitBranch className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>Connect</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode('inspect');
                    setConnectStartId(null);
                  }}
                  className={`inline-flex cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors sm:px-3 ${
                    mode === 'inspect' ? 'bg-[#263561] text-white shadow-2xs' : 'text-[#cbd5e1] hover:text-white'
                  }`}
                >
                  <MousePointer className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>Inspect</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode('remove');
                    setConnectStartId(null);
                    setSelectedStar(null);
                  }}
                  className={`inline-flex cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors sm:px-3 ${
                    mode === 'remove' ? 'bg-[#4c1d2e] text-[#fecdd3] shadow-2xs' : 'text-[#cbd5e1] hover:text-white'
                  }`}
                >
                  <Eraser className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>Erase</span>
                </button>
              </div>

              <button
                type="button"
                onClick={() => setShowLabels((s) => !s)}
                aria-pressed={showLabels}
                className="inline-flex h-9 cursor-pointer items-center gap-1.5 whitespace-nowrap shrink-0 rounded-xl border border-[#cbd5e1]/30 bg-[#070e21]/80 px-3 text-xs font-medium text-[#e2e8f0] transition-colors hover:bg-[#162347]"
              >
                {showLabels ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                <span>Labels</span>
              </button>

              <button
                type="button"
                disabled={stars.length === 0}
                onClick={() => {
                  if (!isVerified) {
                    setErrorMsg('Sign in with Google to save constellations to the gallery.');
                    return;
                  }
                  setSaveFormOpen((o) => !o);
                  setNoticeMsg(null);
                  setErrorMsg(null);
                }}
                aria-expanded={saveFormOpen}
                className={`inline-flex h-9 cursor-pointer items-center gap-1.5 whitespace-nowrap shrink-0 rounded-xl border px-3.5 text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-45 ${
                  saveFormOpen
                    ? 'border-[#f5df9c]/70 bg-[#242b47] text-[#fff3cf]'
                    : 'border-[#f5df9c]/45 bg-[#151e3b]/85 text-[#f5df9c] hover:bg-[#1e2b52]'
                }`}
              >
                <Bookmark className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Save</span>
              </button>

              {isVerified && stars.length > 0 && (
                confirmClearOpen ? (
                  <div className="inline-flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setConfirmClearOpen(false)}
                      className="h-9 cursor-pointer rounded-xl border border-[#cbd5e1]/25 bg-[#070e21]/80 px-3 text-xs font-medium text-[#cbd5e1] transition-colors hover:bg-white/10"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleClearSky()}
                      className="h-9 cursor-pointer rounded-xl border border-[#fda4af]/45 bg-[#4c1d2e] px-3 text-xs font-medium text-[#fecdd3] transition-colors hover:bg-[#66253c] disabled:opacity-50"
                    >
                      Confirm clear
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmClearOpen(true);
                      setSaveFormOpen(false);
                      setErrorMsg(null);
                    }}
                    className="inline-flex h-9 cursor-pointer items-center gap-1.5 whitespace-nowrap shrink-0 rounded-xl border border-[#cbd5e1]/25 bg-[#070e21]/80 px-3 text-xs font-medium text-[#cbd5e1] transition-colors hover:border-[#fda4af]/40 hover:text-[#fecdd3]"
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Clear sky</span>
                  </button>
                )
              )}
            </div>
          </div>

          {saveFormOpen && isVerified && stars.length > 0 && (
            <form
              onSubmit={(e) => void handleSaveToGallery(e)}
              className="mt-4 flex flex-wrap items-center gap-2.5 rounded-2xl border border-[#f5df9c]/35 bg-[#070e21]/85 p-3.5"
            >
              <input
                type="text"
                maxLength={MAX_TITLE_LEN}
                value={saveTitle}
                onChange={(e) => setSaveTitle(e.target.value)}
                placeholder="Name this constellation…"
                aria-label="Constellation title"
                required
                className="min-w-[180px] flex-1 rounded-xl border border-[#cbd5e1]/30 bg-[#060c1c]/80 px-3 py-2 text-xs text-white placeholder:text-[#94a3b8] focus:border-[#f5df9c]/70 focus:outline-none"
              />
              <input
                type="text"
                maxLength={MAX_CAPTION_LEN}
                value={saveCaption}
                onChange={(e) => setSaveCaption(e.target.value)}
                placeholder="Short note or memory (optional)…"
                aria-label="Constellation caption"
                className="min-w-[200px] flex-[1.3] rounded-xl border border-[#cbd5e1]/30 bg-[#060c1c]/80 px-3 py-2 text-xs text-white placeholder:text-[#94a3b8] focus:border-[#f5df9c]/70 focus:outline-none"
              />
              <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-[#cbd5e1] select-none whitespace-nowrap">
                <input
                  type="checkbox"
                  checked={clearAfterSave}
                  onChange={(e) => setClearAfterSave(e.target.checked)}
                  className="h-3.5 w-3.5 rounded border-[#cbd5e1]/40 accent-[#f5df9c]"
                />
                <span>Clear sky after saving</span>
              </label>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setSaveFormOpen(false)}
                  className="cursor-pointer rounded-xl border border-[#cbd5e1]/25 px-3 py-2 text-xs font-medium text-[#cbd5e1] hover:bg-white/10"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!saveTitle.trim() || savingGallery}
                  className="cursor-pointer rounded-xl border border-[#f5df9c]/60 bg-[#2a3357] px-3.5 py-2 text-xs font-medium text-[#fff3cf] hover:bg-[#35406b] disabled:opacity-45"
                >
                  {savingGallery ? 'Saving…' : 'Save to gallery'}
                </button>
              </div>
            </form>
          )}

          {noticeMsg && <p className="mt-3 text-xs italic text-[#f5df9c]">{noticeMsg}</p>}
          {errorMsg && <p className="mt-3 text-xs text-rose-300">{errorMsg}</p>}

          {authReady && !isVerified && (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#cbd5e1]/25 bg-[#070e21]/70 px-4 py-3">
              <p className="text-xs text-[#cbd5e1]">Sign in with Google to view, place, and save stars on your shared sky.</p>
              <button
                type="button"
                onClick={() => void handleSignIn()}
                disabled={signingIn}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-[#f5df9c]/45 bg-[#151e3b] px-3.5 py-2 text-xs font-medium text-[#f5df9c] hover:bg-[#1e2b52]"
              >
                <LogIn className="h-3.5 w-3.5" />
                <span>{signingIn ? 'Signing in…' : 'Sign in with Google'}</span>
              </button>
            </div>
          )}

          {isVerified && mode === 'place' && (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-2.5">
              <input
                type="text"
                maxLength={MAX_STAR_LABEL}
                value={nextStarLabel}
                onChange={(e) => setNextStarLabel(e.target.value)}
                placeholder="Name your next star (optional)…"
                aria-label="Next star label"
                className="min-w-[210px] flex-1 rounded-xl border border-[#cbd5e1]/30 bg-[#070e21]/80 px-3 py-2 text-xs text-white placeholder:text-[#94a3b8] focus:border-[#f5df9c]/65 focus:outline-none"
              />
              <div className="inline-flex items-center gap-1.5 rounded-xl border border-[#cbd5e1]/25 bg-[#070e21]/80 p-1">
                <button
                  type="button"
                  onClick={() => setTone('silver')}
                  className={`cursor-pointer rounded-lg px-3 py-1 text-xs font-medium transition-colors ${
                    tone === 'silver' ? 'bg-[#334155] text-white' : 'text-[#94a3b8] hover:text-white'
                  }`}
                >
                  ✧ Silver star
                </button>
                <button
                  type="button"
                  onClick={() => setTone('gold')}
                  className={`cursor-pointer rounded-lg px-3 py-1 text-xs font-medium transition-colors ${
                    tone === 'gold' ? 'bg-[#3d3118] text-[#fff3cf]' : 'text-[#94a3b8] hover:text-[#f5df9c]'
                  }`}
                >
                  ✦ Gold star
                </button>
              </div>
            </div>
          )}

          {mode === 'connect' && (
            <p className="mt-3 text-xs text-[#cbd5e1]">
              {connectStartStar
                ? `Selected "${connectStartStar.label || 'Unnamed star'}" — click another star to draw a constellation line.`
                : 'Click any star, then click a second star to connect them.'}
            </p>
          )}

          {/* Interactive Sky Canvas */}
          <div
            ref={skyRef}
            onClick={(e) => void handleSkyClick(e)}
            className={`relative mt-4 h-[380px] w-full overflow-hidden rounded-[1.5rem] border border-[#cbd5e1]/25 bg-[radial-gradient(ellipse_at_25%_20%,rgba(244,114,182,0.14),transparent_55%),radial-gradient(ellipse_at_80%_75%,rgba(96,165,250,0.16),transparent_60%),linear-gradient(180deg,#050918_0%,#0b1533_55%,#131130_100%)] select-none sm:h-[440px] ${
              mode === 'place' ? 'cursor-crosshair' : 'cursor-default'
            }`}
          >
            {/* Subtle constellation SVG connection lines */}
            <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full">
              {activeLines.map((ln) => {
                const from = starMap.get(ln.fromStarId)!;
                const to = starMap.get(ln.toStarId)!;
                const removable = mode === 'remove' && canModifyLine(ln);
                return (
                  <g key={ln.id}>
                    <line
                      x1={from.x}
                      y1={from.y}
                      x2={to.x}
                      y2={to.y}
                      stroke={from.tone === 'gold' || to.tone === 'gold' ? 'rgba(245, 223, 156, 0.52)' : 'rgba(226, 232, 240, 0.48)'}
                      strokeWidth="0.32"
                      strokeDasharray={removable ? '1.1 0.8' : undefined}
                    />
                    {removable && (
                      <line
                        x1={from.x}
                        y1={from.y}
                        x2={to.x}
                        y2={to.y}
                        stroke="transparent"
                        strokeWidth="2.4"
                        className="cursor-pointer"
                        onClick={(ev) => void handleLineClick(ev, ln)}
                      />
                    )}
                  </g>
                );
              })}
            </svg>

            {stars.length === 0 && (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center px-4 text-center">
                <p className="text-xs italic text-[#cbd5e1]/70">
                  {isVerified
                    ? 'Tap anywhere in the night sky to place your first star.'
                    : 'Sign in with Google to begin placing stars together.'}
                </p>
              </div>
            )}

            {stars.map((star) => {
              const isSelected = selectedStar?.id === star.id || connectStartId === star.id;
              const isGold = star.tone === 'gold';
              return (
                <button
                  key={star.id}
                  type="button"
                  onClick={(ev) => void handleStarClick(ev, star)}
                  style={{ left: `${star.x}%`, top: `${star.y}%` }}
                  aria-label={star.label || 'Star'}
                  className="group absolute -translate-x-1/2 -translate-y-1/2 cursor-pointer p-1.5 focus:outline-none"
                >
                  <span
                    className={`block h-3.5 w-3.5 rounded-full transition-transform group-hover:scale-125 ${
                      isGold
                        ? 'bg-[#fef08a] shadow-[0_0_12px_rgba(245,223,156,0.9)]'
                        : 'bg-[#f8fafc] shadow-[0_0_12px_rgba(226,232,240,0.9)]'
                    } ${isSelected ? 'ring-2 ring-white scale-125' : ''}`}
                  />
                  {showLabels && star.label && (
                    <span className="pointer-events-none absolute left-1/2 top-full mt-0.5 -translate-x-1/2 whitespace-nowrap rounded-md bg-[#050918]/75 px-1.5 py-0.5 text-[10px] font-medium text-[#f8fafc]">
                      {star.label}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {selectedStar && (
            <form
              onSubmit={(e) => void handleRenameStar(e)}
              className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#cbd5e1]/25 bg-[#070e21]/85 px-3.5 py-2.5 text-xs"
            >
              <span className="text-[#cbd5e1]">
                Placed by <strong className="text-white">{selectedStar.authorName}</strong>
              </span>
              {canModifyStar(selectedStar) ? (
                <div className="flex flex-1 items-center justify-end gap-2">
                  <input
                    type="text"
                    maxLength={MAX_STAR_LABEL}
                    value={renameDraft}
                    onChange={(e) => setRenameDraft(e.target.value)}
                    placeholder="Star label…"
                    className="max-w-[200px] flex-1 rounded-lg border border-[#cbd5e1]/30 bg-[#050918] px-2.5 py-1 text-xs text-white focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={busy}
                    className="cursor-pointer rounded-lg border border-[#f5df9c]/50 bg-[#1e2b52] px-3 py-1 text-xs font-medium text-[#fff3cf]"
                  >
                    Update
                  </button>
                </div>
              ) : (
                <span className="italic text-[#94a3b8]">Only the star&apos;s author can rename it.</span>
              )}
            </form>
          )}
        </div>
      </section>

      {/* Saved Constellations Gallery */}
      <section
        aria-label="Saved constellations gallery"
        className="gold-glitter-card perf-auto-section relative z-[2] mt-6 w-full max-w-5xl overflow-hidden rounded-[2rem] bg-[#0b132b]/82 px-5 py-6 text-[#f3ecfc] backdrop-blur-md sm:px-8 sm:py-8"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-2xl font-medium tracking-tight text-[#f8f5ff] sm:text-3xl">
              Constellation Gallery
            </h2>
            <p className="mt-1 text-xs text-[#cbd5e1]">
              Saved skies you can revisit or load back onto the canvas
            </p>
          </div>
          <span className="text-xs tabular-nums text-[#f5df9c]">{savedList.length} saved</span>
        </div>

        {savedList.length === 0 ? (
          <p className="mt-5 text-center text-xs italic text-[#cbd5e1]/75">
            No constellations saved yet. Arrange stars above and press Save to keep one here.
          </p>
        ) : (
          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {savedList.map((item) => (
              <div
                key={item.id}
                className="group flex flex-col justify-between rounded-2xl border border-[#cbd5e1]/20 bg-[#060c1f]/85 p-3.5 transition-colors hover:border-[#f5df9c]/45"
              >
                <div>
                  <button
                    type="button"
                    onClick={() => setPreviewItem(item)}
                    className="block w-full cursor-pointer overflow-hidden rounded-xl border border-white/10 bg-[#040814]"
                  >
                    <svg viewBox="0 0 100 100" className="h-32 w-full">
                      {item.lines.map((ln, idx) => (
                        <line
                          key={idx}
                          x1={ln.fromX}
                          y1={ln.fromY}
                          x2={ln.toX}
                          y2={ln.toY}
                          stroke="rgba(245, 223, 156, 0.55)"
                          strokeWidth="0.6"
                        />
                      ))}
                      {item.stars.map((st, idx) => (
                        <circle
                          key={idx}
                          cx={st.x}
                          cy={st.y}
                          r="1.35"
                          fill={st.tone === 'gold' ? '#fef08a' : '#f8fafc'}
                        />
                      ))}
                    </svg>
                  </button>

                  <h3 className="font-display mt-2.5 text-xl font-medium text-white">{item.title}</h3>
                  {item.caption && <p className="mt-0.5 text-xs text-[#cbd5e1]">{item.caption}</p>}
                  <p className="mt-1 text-[11px] text-[#94a3b8]">
                    {item.starCount} stars · {item.lineCount} lines · by {item.authorName}
                  </p>
                </div>

                <div className="mt-3 flex items-center justify-between gap-2">
                  <button
                    type="button"
                    disabled={busy || !isVerified}
                    onClick={() => void handleLoadSaved(item)}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#f5df9c]/40 bg-[#151e3b] px-2.5 py-1 text-[11px] font-medium text-[#f5df9c] hover:bg-[#1e2b52] disabled:opacity-45"
                  >
                    <Upload className="h-3 w-3" />
                    <span>Load onto sky</span>
                  </button>
                  {(isAdmin || item.authorUid === user?.uid) && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleDeleteSaved(item)}
                      aria-label={`Delete ${item.title}`}
                      className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border border-[#fda4af]/30 text-[#fda4af] hover:bg-[#4c1d2e]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {previewItem &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label={previewItem.title}
            onClick={() => setPreviewItem(null)}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-2xl rounded-[1.75rem] border border-[#f5df9c]/40 bg-[#081028] p-5 text-white shadow-2xl"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="font-display text-3xl font-medium text-[#fff3cf]">{previewItem.title}</h3>
                  {previewItem.caption && <p className="mt-1 text-xs text-[#cbd5e1]">{previewItem.caption}</p>}
                </div>
                <button
                  type="button"
                  onClick={() => setPreviewItem(null)}
                  aria-label="Close preview"
                  className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border border-white/20 text-white hover:bg-white/10"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="mt-4 overflow-hidden rounded-2xl border border-white/15 bg-[#040814]">
                <svg viewBox="0 0 100 100" className="h-72 w-full sm:h-80">
                  {previewItem.lines.map((ln, idx) => (
                    <line
                      key={idx}
                      x1={ln.fromX}
                      y1={ln.fromY}
                      x2={ln.toX}
                      y2={ln.toY}
                      stroke="rgba(245, 223, 156, 0.6)"
                      strokeWidth="0.45"
                    />
                  ))}
                  {previewItem.stars.map((st, idx) => (
                    <g key={idx}>
                      <circle cx={st.x} cy={st.y} r="1.2" fill={st.tone === 'gold' ? '#fef08a' : '#f8fafc'} />
                      {st.label && (
                        <text
                          x={st.x}
                          y={st.y + 3.8}
                          textAnchor="middle"
                          fill="#e2e8f0"
                          fontSize="2.6"
                        >
                          {st.label}
                        </text>
                      )}
                    </g>
                  ))}
                </svg>
              </div>

              <div className="mt-4 flex items-center justify-between gap-2">
                <span className="text-xs text-[#94a3b8]">
                  Saved by {previewItem.authorName} · {previewItem.starCount} stars
                </span>
                <button
                  type="button"
                  disabled={busy || !isVerified}
                  onClick={() => void handleLoadSaved(previewItem)}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-[#f5df9c]/50 bg-[#1e2b52] px-4 py-2 text-xs font-medium text-[#fff3cf] hover:bg-[#2a3b6e] disabled:opacity-45"
                >
                  <Upload className="h-3.5 w-3.5" />
                  <span>Load onto sky</span>
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
