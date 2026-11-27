import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Maximize2, Minimize2, Pause, Play, RotateCcw, Sparkles, Volume2, VolumeX } from 'lucide-react';

const SCENE_W = 1040;
const SCENE_H = 560;
const SURFACE_Y = 290;
const BEST_KEY = 'kamal_orca_best_v2';

type GamePhase = 'TITLE_MENU' | 'PLAYING' | 'PAUSED';
type SeaKind = 'fish' | 'star' | 'tulip' | 'pearl';

interface SeaItem {
  id: number;
  x: number;
  y: number;
  kind: SeaKind;
  r: number;
  phase: number;
  tint: number;
  collected: boolean;
}

interface WaterParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  r: number;
  color: string;
}

interface ScorePopup {
  x: number;
  y: number;
  text: string;
  color: string;
  life: number;
}

interface BgBubble {
  x: number;
  y: number;
  r: number;
  speed: number;
}

interface BgJelly {
  x: number;
  y: number;
  scale: number;
  speed: number;
  phase: number;
  tint: string;
}

function readBestScore(): number {
  try {
    const raw = window.localStorage.getItem(BEST_KEY);
    const n = raw ? Number(raw) : 0;
    return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
  } catch {
    return 0;
  }
}

function saveBestScore(score: number) {
  try {
    window.localStorage.setItem(BEST_KEY, String(Math.floor(score)));
  } catch {
    // ignore
  }
}

function createBubbles(): BgBubble[] {
  const list: BgBubble[] = [];
  for (let i = 0; i < 16; i++) {
    list.push({
      x: (i * 73) % SCENE_W,
      y: 315 + ((i * 59) % 210),
      r: 2 + (i % 3) * 1.4,
      speed: 22 + (i % 4) * 9,
    });
  }
  return list;
}

function createJellies(): BgJelly[] {
  const tints = ['rgba(249, 168, 212, 0.35)', 'rgba(196, 181, 253, 0.35)', 'rgba(167, 243, 208, 0.32)'];
  return [
    { x: 220, y: 390, scale: 0.9, speed: 16, phase: 0.5, tint: tints[0] },
    { x: 560, y: 445, scale: 1.05, speed: 14, phase: 2.1, tint: tints[1] },
    { x: 870, y: 410, scale: 0.85, speed: 18, phase: 3.7, tint: tints[2] },
  ];
}

function compactArray<T>(arr: T[], keep: (item: T) => boolean) {
  let write = 0;
  for (let i = 0; i < arr.length; i++) {
    const item = arr[i];
    if (keep(item)) arr[write++] = item;
  }
  arr.length = write;
}

function drawOrca(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  vy: number,
  elapsed: number,
  isDark: boolean
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(1.22, 1.22);
  ctx.rotate(Math.max(-0.52, Math.min(0.52, vy * 0.0011)));

  const tailSwing = Math.sin(elapsed * 7.2) * 4.5;
  const darkFill = isDark ? '#262b4a' : '#2f3554';
  const rimStroke = isDark ? '#3d4570' : '#4a527d';
  const pecFill = isDark ? '#31375c' : '#3d4469';

  ctx.strokeStyle = isDark ? 'rgba(233, 213, 255, 0.25)' : 'rgba(255, 255, 255, 0.6)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-42, tailSwing * 0.6);
  ctx.quadraticCurveTo(-56, -4 + tailSwing * 0.3, -68, -1);
  ctx.stroke();

  // Tail flukes
  ctx.fillStyle = darkFill;
  ctx.beginPath();
  ctx.moveTo(-26, 2);
  ctx.quadraticCurveTo(-40, -11 + tailSwing * 0.5, -47, -15 + tailSwing);
  ctx.quadraticCurveTo(-38, -1 + tailSwing * 0.2, -33, 2);
  ctx.quadraticCurveTo(-39, 7 + tailSwing * 0.2, -46, 16 + tailSwing);
  ctx.quadraticCurveTo(-38, 10 + tailSwing * 0.5, -26, 4);
  ctx.closePath();
  ctx.fill();

  // Dorsal fin
  ctx.fillStyle = darkFill;
  ctx.beginPath();
  ctx.moveTo(-3, -11);
  ctx.quadraticCurveTo(-11, -32, -19, -29);
  ctx.quadraticCurveTo(-14, -18, -15, -10);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = rimStroke;
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.moveTo(-5, -13);
  ctx.quadraticCurveTo(-11, -27, -17, -27);
  ctx.stroke();

  // Sleek body
  ctx.fillStyle = darkFill;
  ctx.beginPath();
  ctx.moveTo(33, 1);
  ctx.quadraticCurveTo(23, -15, -2, -14);
  ctx.quadraticCurveTo(-23, -12, -32, 1);
  ctx.quadraticCurveTo(-23, 12, 2, 13);
  ctx.quadraticCurveTo(25, 13, 33, 1);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = rimStroke;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(22, -6);
  ctx.quadraticCurveTo(4, -12, -18, -8);
  ctx.stroke();

  // White belly & saddle patch
  ctx.fillStyle = '#fffafc';
  ctx.beginPath();
  ctx.moveTo(29, 4);
  ctx.quadraticCurveTo(15, 14, -9, 11);
  ctx.quadraticCurveTo(-2, 4, 9, 5);
  ctx.quadraticCurveTo(19, 5, 29, 4);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = 'rgba(233, 224, 248, 0.58)';
  ctx.beginPath();
  ctx.ellipse(-13, -5.5, 6.2, 2.5, -0.35, 0, Math.PI * 2);
  ctx.fill();

  // Eye patch & eye
  ctx.fillStyle = '#fffafc';
  ctx.beginPath();
  ctx.ellipse(14.5, -4.5, 5.6, 2.9, -0.18, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#1e2238';
  ctx.beginPath();
  ctx.arc(21.5, -2.2, 1.9, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(22.2, -2.8, 0.7, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = '#94a3b8';
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  ctx.arc(27, 1.5, 3.2, 0.2, 1.3);
  ctx.stroke();

  ctx.fillStyle = 'rgba(249, 168, 212, 0.74)';
  ctx.beginPath();
  ctx.ellipse(20.5, 2.2, 3.1, 1.6, 0, 0, Math.PI * 2);
  ctx.fill();

  // Pectoral flipper
  ctx.fillStyle = pecFill;
  ctx.beginPath();
  ctx.moveTo(6, 7.5);
  ctx.quadraticCurveTo(0, 19.5, -10, 18.5);
  ctx.quadraticCurveTo(-6, 11.5, -1, 6.5);
  ctx.closePath();
  ctx.fill();

  ctx.restore();
}

function drawSeaCollectible(ctx: CanvasRenderingContext2D, item: SeaItem, elapsed: number) {
  ctx.save();
  ctx.translate(item.x, item.y);
  ctx.scale(1.14, 1.14);

  if (item.kind === 'fish') {
    const colors = ['#fbcfe8', '#a7f3d0', '#fed7aa', '#bae6fd'];
    const c = colors[item.tint % colors.length];
    const wag = Math.sin(elapsed * 8 + item.phase) * 2.5;
    ctx.fillStyle = c;
    ctx.beginPath();
    ctx.ellipse(0, 0, 11.5, 6.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(9, 0);
    ctx.lineTo(17, -6 + wag);
    ctx.lineTo(17, 6 + wag);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#1e293b';
    ctx.beginPath();
    ctx.arc(-5, -1.5, 1.4, 0, Math.PI * 2);
    ctx.fill();
  } else if (item.kind === 'star') {
    ctx.rotate(Math.sin(elapsed * 2 + item.phase) * 0.25);
    ctx.fillStyle = 'rgba(233, 213, 255, 0.35)';
    ctx.beginPath();
    ctx.arc(0, 0, 17, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fef08a';
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const r = i % 2 === 0 ? 12 : 5.2;
      const a = (i * Math.PI) / 5 - Math.PI / 2;
      if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
      else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    ctx.closePath();
    ctx.fill();
  } else if (item.kind === 'tulip') {
    ctx.strokeStyle = '#86efac';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(0, 4);
    ctx.lineTo(0, 15);
    ctx.stroke();
    ctx.fillStyle = '#f9a8d4';
    ctx.beginPath();
    ctx.ellipse(-4.5, -2, 5.5, 8.8, -0.22, 0, Math.PI * 2);
    ctx.ellipse(4.5, -2, 5.5, 8.8, 0.22, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fce7f3';
    ctx.beginPath();
    ctx.ellipse(0, -3.5, 4.8, 9.6, 0, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.fillStyle = 'rgba(254, 240, 138, 0.32)';
    ctx.beginPath();
    ctx.arc(0, 0, 18, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fffbeb';
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(0, 0, 11.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(-3.5, -3.5, 3, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

export function OrcaGame({ isDark }: { isDark: boolean }) {
  const [phase, setPhase] = useState<GamePhase>('TITLE_MENU');
  const [score, setScore] = useState(0);
  const [best, setBest] = useState<number>(() => readBestScore());
  const [collectedCount, setCollectedCount] = useState(0);
  const [muted, setMuted] = useState(false);
  const [expanded, setExpanded] = useState(false);

  const sectionRef = useRef<HTMLElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const phaseRef = useRef<GamePhase>('TITLE_MENU');
  phaseRef.current = phase;
  const mutedRef = useRef(muted);
  mutedRef.current = muted;
  const bestRef = useRef(best);
  bestRef.current = best;
  const isDarkRef = useRef(isDark);
  isDarkRef.current = isDark;
  const inViewRef = useRef(true);

  const audioCtxRef = useRef<AudioContext | null>(null);

  const playSfx = useCallback((kind: 'leap' | 'splash' | 'collect' | 'pearl') => {
    if (mutedRef.current || typeof window === 'undefined') return;
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    try {
      audioCtxRef.current ??= new AudioCtx();
      const ctx = audioCtxRef.current;
      if (ctx.state === 'suspended') void ctx.resume();
      const t = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      if (kind === 'leap') {
        osc.frequency.setValueAtTime(293.66, t);
        osc.frequency.exponentialRampToValueAtTime(440, t + 0.16);
        gain.gain.setValueAtTime(0.055, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
      } else if (kind === 'splash') {
        osc.frequency.setValueAtTime(220, t);
        osc.frequency.exponentialRampToValueAtTime(130, t + 0.14);
        gain.gain.setValueAtTime(0.035, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
      } else if (kind === 'collect') {
        osc.frequency.setValueAtTime(523.25, t);
        osc.frequency.exponentialRampToValueAtTime(659.25, t + 0.14);
        gain.gain.setValueAtTime(0.055, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
      } else {
        osc.frequency.setValueAtTime(587.33, t);
        osc.frequency.setValueAtTime(739.99, t + 0.08);
        osc.frequency.setValueAtTime(880, t + 0.16);
        gain.gain.setValueAtTime(0.06, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.36);
      }
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.38);
    } catch {
      // ignore
    }
  }, []);

  const inputRef = useRef<{ diveHeld: boolean; leapQueued: boolean }>({
    diveHeld: false,
    leapQueued: false,
  });

  const stateRef = useRef<{
    orcaX: number;
    orcaY: number;
    orcaVy: number;
    airJumpsLeft: number;
    elapsed: number;
    speed: number;
    score: number;
    collectedCount: number;
    spawnTimer: number;
    nextId: number;
    wasUnderwater: boolean;
    items: SeaItem[];
    particles: WaterParticle[];
    popups: ScorePopup[];
    bgBubbles: BgBubble[];
    bgJellies: BgJelly[];
  }>({
    orcaX: 190,
    orcaY: SURFACE_Y,
    orcaVy: 0,
    airJumpsLeft: 2,
    elapsed: 0,
    speed: 170,
    score: 0,
    collectedCount: 0,
    spawnTimer: 0.45,
    nextId: 1,
    wasUnderwater: false,
    items: [],
    particles: [],
    popups: [],
    bgBubbles: createBubbles(),
    bgJellies: createJellies(),
  });

  const resetGame = useCallback(() => {
    stateRef.current = {
      orcaX: 190,
      orcaY: SURFACE_Y,
      orcaVy: 0,
      airJumpsLeft: 2,
      elapsed: 0,
      speed: 170,
      score: 0,
      collectedCount: 0,
      spawnTimer: 0.45,
      nextId: 1,
      wasUnderwater: false,
      items: [],
      particles: [],
      popups: [],
      bgBubbles: createBubbles(),
      bgJellies: createJellies(),
    };
    inputRef.current = { diveHeld: false, leapQueued: false };
    setScore(0);
    setCollectedCount(0);
  }, []);

  const startGame = useCallback(() => {
    resetGame();
    setPhase('PLAYING');
    playSfx('leap');
  }, [playSfx, resetGame]);

  const togglePause = useCallback(() => {
    setPhase((p) => (p === 'PLAYING' ? 'PAUSED' : p === 'PAUSED' ? 'PLAYING' : p));
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Escape' && expanded) {
        setExpanded(false);
        return;
      }
      if (phaseRef.current !== 'PLAYING') return;
      const tag = document.activeElement?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || (document.activeElement as HTMLElement | null)?.isContentEditable) {
        return;
      }
      if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW') {
        e.preventDefault();
        if (!e.repeat) inputRef.current.leapQueued = true;
      } else if (e.code === 'ArrowDown' || e.code === 'KeyS') {
        e.preventDefault();
        inputRef.current.diveHeld = true;
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'ArrowDown' || e.code === 'KeyS') inputRef.current.diveHeld = false;
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [expanded]);

  useEffect(() => {
    return () => {
      if (audioCtxRef.current) {
        audioCtxRef.current.close().catch(() => {});
        audioCtxRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    const target = sectionRef.current;
    if (!target || typeof IntersectionObserver === 'undefined') return;
    const obs = new IntersectionObserver(
      (entries) => {
        inViewRef.current = entries[0]?.isIntersecting ?? true;
      },
      { threshold: 0.05 }
    );
    obs.observe(target);
    return () => obs.disconnect();
  }, []);

  useEffect(() => {
    let rafId = 0;
    let lastTime = performance.now();

    const backdropCanvas = document.createElement('canvas');
    let backdropW = 0;
    let backdropH = 0;
    let backdropDpr = 0;
    let backdropDark: boolean | null = null;
    let cachedOceanGrad: CanvasGradient | null = null;
    let cachedSeabedGrad: CanvasGradient | null = null;
    let cachedGradDark: boolean | null = null;

    const rebuildBackdrop = (logicalW: number, dpr: number, scale: number, dark: boolean) => {
      const pw = Math.max(1, Math.round(logicalW * scale * dpr));
      const ph = Math.max(1, Math.round(SCENE_H * scale * dpr));
      backdropCanvas.width = pw;
      backdropCanvas.height = ph;
      const bctx = backdropCanvas.getContext('2d');
      if (!bctx) return;
      bctx.setTransform(dpr * scale, 0, 0, dpr * scale, 0, 0);

      const sky = bctx.createLinearGradient(0, 0, 0, SURFACE_Y);
      if (dark) {
        sky.addColorStop(0, '#140b1d');
        sky.addColorStop(0.42, '#231434');
        sky.addColorStop(0.78, '#2d1e48');
        sky.addColorStop(1, '#372b5e');
      } else {
        sky.addColorStop(0, '#fce7f3');
        sky.addColorStop(0.45, '#f3e8ff');
        sky.addColorStop(0.82, '#e0f2fe');
        sky.addColorStop(1, '#dbeafe');
      }
      bctx.fillStyle = sky;
      bctx.fillRect(0, 0, logicalW, SURFACE_Y + 24);

      // Soft moon & halo
      const moonX = Math.max(logicalW - 140, logicalW * 0.82);
      const halo = bctx.createRadialGradient(moonX, 80, 10, moonX, 80, 76);
      halo.addColorStop(0, dark ? 'rgba(233, 213, 255, 0.32)' : 'rgba(255, 255, 255, 0.72)');
      halo.addColorStop(1, 'rgba(255, 255, 255, 0)');
      bctx.fillStyle = halo;
      bctx.beginPath();
      bctx.arc(moonX, 80, 76, 0, Math.PI * 2);
      bctx.fill();
      bctx.fillStyle = dark ? '#f5f3ff' : '#ffffff';
      bctx.beginPath();
      bctx.arc(moonX, 80, 22, 0, Math.PI * 2);
      bctx.fill();

      // Lighthouse island silhouette
      const lhX = logicalW * 0.14;
      bctx.fillStyle = dark ? 'rgba(42, 34, 72, 0.85)' : 'rgba(199, 210, 254, 0.72)';
      bctx.beginPath();
      bctx.ellipse(lhX, SURFACE_Y + 4, 62, 16, 0, Math.PI, Math.PI * 2);
      bctx.fill();
      bctx.fillStyle = dark ? '#382c5c' : '#fff1f7';
      bctx.beginPath();
      bctx.moveTo(lhX - 7, SURFACE_Y);
      bctx.lineTo(lhX - 4, SURFACE_Y - 56);
      bctx.lineTo(lhX + 4, SURFACE_Y - 56);
      bctx.lineTo(lhX + 7, SURFACE_Y);
      bctx.closePath();
      bctx.fill();
      bctx.fillStyle = '#fef08a';
      bctx.beginPath();
      bctx.arc(lhX, SURFACE_Y - 60, 5, 0, Math.PI * 2);
      bctx.fill();

      backdropW = pw;
      backdropH = ph;
      backdropDpr = dpr;
      backdropDark = dark;
    };

    const spawnParticles = (x: number, y: number, count: number, color: string, spread = 1) => {
      const s = stateRef.current;
      for (let i = 0; i < count; i++) {
        const angle = -Math.PI * Math.random();
        const speed = (36 + Math.random() * 98) * spread;
        s.particles.push({
          x,
          y,
          vx: Math.cos(angle) * speed * 0.72,
          vy: Math.sin(angle) * speed - 20,
          life: 0.55 + Math.random() * 0.4,
          maxLife: 0.95,
          r: 2.2 + Math.random() * 2.8,
          color,
        });
      }
    };

    const tick = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      const canvas = canvasRef.current;
      if (!canvas || document.visibilityState === 'hidden' || !inViewRef.current) {
        rafId = requestAnimationFrame(tick);
        return;
      }

      const ctx = canvas.getContext('2d');
      if (!ctx) {
        rafId = requestAnimationFrame(tick);
        return;
      }

      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const cw = canvas.clientWidth || 760;
      const ch = canvas.clientHeight || 440;
      const scale = ch / SCENE_H;
      const logicalW = cw / scale;
      const targetW = Math.round(cw * dpr);
      const targetH = Math.round(ch * dpr);

      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }

      const dark = isDarkRef.current;
      if (
        backdropW !== targetW ||
        backdropH !== targetH ||
        backdropDpr !== dpr ||
        backdropDark !== dark
      ) {
        rebuildBackdrop(logicalW, dpr, scale, dark);
      }

      if (cachedGradDark !== dark || !cachedOceanGrad || !cachedSeabedGrad) {
        cachedOceanGrad = ctx.createLinearGradient(0, SURFACE_Y, 0, SCENE_H);
        if (dark) {
          cachedOceanGrad.addColorStop(0, 'rgba(38, 44, 89, 0.88)');
          cachedOceanGrad.addColorStop(1, 'rgba(18, 16, 44, 0.96)');
        } else {
          cachedOceanGrad.addColorStop(0, 'rgba(186, 224, 255, 0.82)');
          cachedOceanGrad.addColorStop(1, 'rgba(155, 196, 245, 0.92)');
        }

        cachedSeabedGrad = ctx.createLinearGradient(0, 468, 0, SCENE_H);
        if (dark) {
          cachedSeabedGrad.addColorStop(0, '#1c1840');
          cachedSeabedGrad.addColorStop(1, '#120f2b');
        } else {
          cachedSeabedGrad.addColorStop(0, '#c8e1fc');
          cachedSeabedGrad.addColorStop(1, '#b6d5f7');
        }
        cachedGradDark = dark;
      }

      const s = stateRef.current;
      s.orcaX = Math.min(190, Math.max(88, logicalW * 0.24));

      if (phaseRef.current !== 'PAUSED') {
        s.elapsed += dt;
        const wrapW = Math.max(SCENE_W, logicalW);
        for (const b of s.bgBubbles) {
          b.y -= b.speed * dt;
          b.x -= s.speed * 0.14 * dt;
          if (b.y < 302) {
            b.y = 538;
            b.x = (b.x + 170) % wrapW;
          }
          if (b.x < -10) b.x += wrapW + 20;
        }
        for (const j of s.bgJellies) {
          j.x -= (j.speed + s.speed * 0.12) * dt;
          if (j.x < -40) j.x = wrapW + 40;
        }
      }

      if (phaseRef.current === 'PLAYING') {
        s.speed = Math.min(215, 170 + s.elapsed * 1.1);
        const waveAtOrca = SURFACE_Y + Math.sin(s.elapsed * 2.1 + s.orcaX * 0.012) * 8;
        const underwater = s.orcaY > waveAtOrca + 6;

        if (underwater !== s.wasUnderwater) {
          spawnParticles(s.orcaX + 12, waveAtOrca, 10, dark ? '#e9d5ff' : '#ffffff', 0.9);
          playSfx('splash');
          s.wasUnderwater = underwater;
        }

        if (!underwater) {
          s.orcaVy += 780 * dt;
        } else {
          if (inputRef.current.diveHeld) {
            s.orcaVy += 540 * dt;
          } else {
            s.orcaVy += (waveAtOrca - s.orcaY) * 6 * dt;
            s.orcaVy *= Math.pow(0.18, dt);
          }
          s.airJumpsLeft = 2;
        }

        if (Math.abs(s.orcaY - waveAtOrca) < 22) s.airJumpsLeft = 2;

        if (inputRef.current.leapQueued) {
          inputRef.current.leapQueued = false;
          if (s.orcaY >= waveAtOrca - 24) {
            s.orcaVy = -465;
            s.airJumpsLeft = 2;
            spawnParticles(s.orcaX, waveAtOrca, 12, dark ? '#fbcfe8' : '#ffffff', 1);
            playSfx('leap');
          } else if (s.airJumpsLeft > 0) {
            s.orcaVy = -395;
            s.airJumpsLeft -= 1;
            spawnParticles(s.orcaX - 12, s.orcaY + 8, 8, '#fbcfe8', 0.8);
            playSfx('leap');
          }
        }

        if (inputRef.current.diveHeld && !underwater && s.orcaVy < 250) {
          s.orcaVy += 620 * dt;
        }

        s.orcaY += s.orcaVy * dt;
        if (s.orcaY < 42) {
          s.orcaY = 42;
          s.orcaVy = Math.max(0, s.orcaVy);
        }
        if (s.orcaY > 514) {
          s.orcaY = 514;
          s.orcaVy = Math.min(0, s.orcaVy);
        }

        if (underwater && Math.random() < 0.28) {
          s.particles.push({
            x: s.orcaX - 24,
            y: s.orcaY + (Math.random() - 0.5) * 14,
            vx: -34 - Math.random() * 24,
            vy: -30 - Math.random() * 24,
            life: 0.8,
            maxLife: 0.8,
            r: 2.2 + Math.random() * 2.4,
            color: 'rgba(255, 250, 252, 0.72)',
          });
        }

        s.spawnTimer -= dt;
        if (s.spawnTimer <= 0) {
          s.spawnTimer = 0.82 + Math.random() * 0.55;
          const roll = Math.random();
          let kind: SeaKind = 'fish';
          let iy = 348 + Math.random() * 140;
          if (roll < 0.34) {
            kind = 'fish';
            iy = 342 + Math.random() * 146;
          } else if (roll < 0.62) {
            kind = 'star';
            iy = 74 + Math.random() * 140;
          } else if (roll < 0.84) {
            kind = 'tulip';
            iy = 283;
          } else {
            kind = 'pearl';
            iy = Math.random() < 0.5 ? 64 + Math.random() * 110 : 418 + Math.random() * 75;
          }
          s.items.push({
            id: s.nextId++,
            x: logicalW + 46,
            y: iy,
            kind,
            r: kind === 'tulip' ? 18 : 17,
            phase: Math.random() * Math.PI * 2,
            tint: Math.floor(Math.random() * 4),
            collected: false,
          });
        }

        for (const item of s.items) {
          item.x -= s.speed * dt;
          if (item.kind === 'fish') item.y += Math.sin(s.elapsed * 3.1 + item.phase) * 24 * dt;
          else if (item.kind === 'tulip') item.y = 283 + Math.sin(s.elapsed * 2.1 + item.x * 0.012) * 8;
          else item.y += Math.sin(s.elapsed * 2.4 + item.phase) * 14 * dt;

          if (!item.collected) {
            const dx = item.x - s.orcaX;
            const dy = item.y - s.orcaY;
            const hitR = item.r + 30;
            if (dx * dx + dy * dy <= hitR * hitR) {
              item.collected = true;
              const pts =
                item.kind === 'pearl'
                  ? 35
                  : item.kind === 'tulip'
                    ? 25
                    : item.kind === 'star'
                      ? 20
                      : 15;
              s.score += pts;
              s.collectedCount += 1;
              setScore(s.score);
              setCollectedCount(s.collectedCount);
              if (s.score > bestRef.current) {
                setBest(s.score);
                saveBestScore(s.score);
              }
              const col =
                item.kind === 'pearl'
                  ? '#fef08a'
                  : item.kind === 'tulip'
                    ? '#fbcfe8'
                    : item.kind === 'star'
                      ? '#e9d5ff'
                      : '#a7f3d0';
              spawnParticles(item.x, item.y, 13, col, 0.92);
              s.popups.push({
                x: item.x,
                y: item.y - 18,
                text: `+${pts}`,
                color: dark ? col : '#6b3e57',
                life: 0.95,
              });
              playSfx(item.kind === 'pearl' ? 'pearl' : 'collect');
            }
          }
        }
        compactArray(s.items, (item) => !item.collected && item.x > -60);
      } else if (phaseRef.current === 'TITLE_MENU') {
        s.orcaY = SURFACE_Y + Math.sin(s.elapsed * 1.9) * 9;
        s.orcaVy = Math.cos(s.elapsed * 1.9) * 18;
      }

      if (phaseRef.current !== 'PAUSED') {
        for (const p of s.particles) {
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          p.vy += 155 * dt;
          p.life -= dt;
        }
        compactArray(s.particles, (p) => p.life > 0);

        for (const pop of s.popups) {
          pop.y -= 26 * dt;
          pop.life -= dt;
        }
        compactArray(s.popups, (pop) => pop.life > 0);
      }

      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.drawImage(backdropCanvas, 0, 0, targetW, targetH);
      ctx.setTransform(dpr * scale, 0, 0, dpr * scale, 0, 0);

      // Soft twinkling stars
      const skyStars = [0.12, 0.27, 0.44, 0.61, 0.74, 0.9];
      for (let i = 0; i < skyStars.length; i++) {
        ctx.fillStyle = dark
          ? `rgba(248, 250, 252, ${0.35 + 0.55 * Math.sin(s.elapsed * 2.2 + i)})`
          : `rgba(255, 255, 255, ${0.5 + 0.45 * Math.sin(s.elapsed * 2 + i)})`;
        ctx.beginPath();
        ctx.arc(skyStars[i] * logicalW, 48 + (i % 3) * 32, 1.8, 0, Math.PI * 2);
        ctx.fill();
      }

      // Ocean fill with undulating wave top
      ctx.fillStyle = cachedOceanGrad;
      ctx.beginPath();
      ctx.moveTo(0, SCENE_H);
      for (let wx = 0; wx <= logicalW + 24; wx += 24) {
        const wy = SURFACE_Y + Math.sin(s.elapsed * 2.1 + wx * 0.012) * 8;
        ctx.lineTo(wx, wy);
      }
      ctx.lineTo(logicalW, SCENE_H);
      ctx.closePath();
      ctx.fill();

      // Background jellies & bubbles
      for (const j of s.bgJellies) {
        const jy = j.y + Math.sin(s.elapsed * 1.4 + j.phase) * 8;
        ctx.save();
        ctx.translate(j.x, jy);
        ctx.scale(j.scale, j.scale);
        ctx.fillStyle = j.tint;
        ctx.beginPath();
        ctx.arc(0, 0, 14, Math.PI, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = j.tint;
        ctx.lineWidth = 1.6;
        for (let t = -8; t <= 8; t += 8) {
          ctx.beginPath();
          ctx.moveTo(t, 0);
          ctx.quadraticCurveTo(t + Math.sin(s.elapsed * 3 + t) * 4, 10, t, 20);
          ctx.stroke();
        }
        ctx.restore();
      }

      ctx.fillStyle = dark ? 'rgba(226, 232, 240, 0.22)' : 'rgba(255, 255, 255, 0.45)';
      for (const b of s.bgBubbles) {
        ctx.beginPath();
        ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
        ctx.fill();
      }

      // Seabed & kelp
      ctx.fillStyle = cachedSeabedGrad;
      ctx.beginPath();
      ctx.moveTo(0, SCENE_H);
      for (let sx = 0; sx <= logicalW + 26; sx += 26) {
        const sy = 516 + Math.sin(sx * 0.008 + s.elapsed * 0.25) * 11 + Math.cos(sx * 0.017) * 5;
        ctx.lineTo(sx, sy);
      }
      ctx.lineTo(logicalW, SCENE_H);
      ctx.closePath();
      ctx.fill();

      const span = Math.max(1260, logicalW + 220);
      const scroll = (s.elapsed * s.speed * 0.36) % span;
      const kelpX = [95, 195, 340, 490, 625, 790, 955, 1110];
      ctx.lineCap = 'round';
      for (let i = 0; i < kelpX.length; i++) {
        const kx = (((kelpX[i] - scroll) + span) % span) - 80;
        const ky = 526 + Math.sin(kx * 0.008 + s.elapsed * 0.25) * 9;
        const kh = 42 + (i % 3) * 18;
        const sway = Math.sin(s.elapsed * 1.9 + i * 1.1) * 9;
        ctx.strokeStyle = dark
          ? i % 2 === 0
            ? 'rgba(167, 243, 208, 0.26)'
            : 'rgba(196, 181, 253, 0.26)'
          : i % 2 === 0
            ? 'rgba(110, 231, 183, 0.56)'
            : 'rgba(167, 243, 208, 0.65)';
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.moveTo(kx, ky);
        ctx.quadraticCurveTo(kx + sway * 0.5, ky - kh * 0.5, kx + sway, ky - kh);
        ctx.stroke();
      }
      ctx.lineCap = 'butt';

      for (const item of s.items) {
        drawSeaCollectible(ctx, item, s.elapsed);
      }

      drawOrca(ctx, s.orcaX, s.orcaY, s.orcaVy, s.elapsed, dark);

      // Luminous wave crest stroke
      ctx.strokeStyle = dark ? 'rgba(233, 213, 255, 0.45)' : 'rgba(255, 255, 255, 0.85)';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      for (let wx = 0; wx <= logicalW + 24; wx += 24) {
        const wy = SURFACE_Y + Math.sin(s.elapsed * 2.1 + wx * 0.012) * 8;
        if (wx === 0) ctx.moveTo(wx, wy);
        else ctx.lineTo(wx, wy);
      }
      ctx.stroke();

      for (const p of s.particles) {
        ctx.globalAlpha = Math.max(0, Math.min(1, p.life / p.maxLife));
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      ctx.font = '600 15px "Plus Jakarta Sans", sans-serif';
      ctx.textAlign = 'center';
      for (const pop of s.popups) {
        ctx.globalAlpha = Math.max(0, Math.min(1, pop.life / 0.95));
        ctx.fillStyle = pop.color;
        ctx.fillText(pop.text, pop.x, pop.y);
      }
      ctx.globalAlpha = 1;

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [playSfx]);

  return (
    <section
      ref={sectionRef}
      aria-label="Orca Wave Leap game"
      className={
        expanded
          ? 'fixed inset-0 z-50 flex flex-col bg-[#fff5f9]/95 p-3 backdrop-blur-md dark:bg-[#170a12]/95 sm:p-6'
          : 'silver-glitter-card perf-auto-section relative z-[2] mt-6 w-full max-w-5xl overflow-hidden rounded-[2rem] bg-[#fff5fa]/82 px-5 py-7 backdrop-blur-md dark:bg-[#24101c]/86 sm:px-8 sm:py-9'
      }
    >
      <div className={expanded ? 'mx-auto flex h-full w-full max-w-6xl flex-col' : ''}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-3xl font-medium tracking-tight text-[#2c1421] dark:text-[#fcebf3] sm:text-4xl">
              Orca Wave Leap
            </h2>
            <p className="mt-1 text-xs text-[#6b4457] dark:text-[#d1a7bc]">
              Tap, click, or press Space / Up to leap (double-leap in air!) · Hold Down / S to dive
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center gap-3 rounded-xl border border-[#94a3b8]/45 bg-white/80 px-3.5 py-1.5 text-xs text-[#2c1421] dark:border-[#cbd5e1]/30 dark:bg-[#1a0b14]/85 dark:text-[#fcebf3]">
              <span>
                Score <strong className="tabular-nums font-semibold">{score}</strong>
              </span>
              <span aria-hidden="true" className="opacity-35">·</span>
              <span>
                Found <strong className="tabular-nums font-semibold">{collectedCount}</strong>
              </span>
              <span aria-hidden="true" className="opacity-35">·</span>
              <span>
                Best <strong className="tabular-nums font-semibold">{best}</strong>
              </span>
            </div>

            {phase !== 'TITLE_MENU' && (
              <>
                <button
                  type="button"
                  onClick={togglePause}
                  aria-label={phase === 'PAUSED' ? 'Resume game' : 'Pause game'}
                  className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-xl border border-[#94a3b8]/45 bg-white/80 px-3 text-xs font-medium text-[#2c1421] transition-colors hover:bg-[#f1f5f9] dark:border-[#cbd5e1]/30 dark:bg-[#2c1421]/85 dark:text-[#fcebf3] dark:hover:bg-[#3b1c2f]"
                >
                  {phase === 'PAUSED' ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
                  <span>{phase === 'PAUSED' ? 'Resume' : 'Pause'}</span>
                </button>
                <button
                  type="button"
                  onClick={startGame}
                  aria-label="Restart game"
                  className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl border border-[#94a3b8]/45 bg-white/80 text-[#2c1421] transition-colors hover:bg-[#f1f5f9] dark:border-[#cbd5e1]/30 dark:bg-[#2c1421]/85 dark:text-[#fcebf3] dark:hover:bg-[#3b1c2f]"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                </button>
              </>
            )}

            <button
              type="button"
              onClick={() => setMuted((m) => !m)}
              aria-label={muted ? 'Unmute game sounds' : 'Mute game sounds'}
              className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl border border-[#94a3b8]/45 bg-white/80 text-[#2c1421] transition-colors hover:bg-[#f1f5f9] dark:border-[#cbd5e1]/30 dark:bg-[#2c1421]/85 dark:text-[#fcebf3] dark:hover:bg-[#3b1c2f]"
            >
              {muted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
            </button>

            <button
              type="button"
              onClick={() => setExpanded((e) => !e)}
              aria-label={expanded ? 'Exit full screen' : 'Expand game'}
              className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl border border-[#94a3b8]/45 bg-white/80 text-[#2c1421] transition-colors hover:bg-[#f1f5f9] dark:border-[#cbd5e1]/30 dark:bg-[#2c1421]/85 dark:text-[#fcebf3] dark:hover:bg-[#3b1c2f]"
            >
              {expanded ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
            </button>
          </div>
        </div>

        <div
          className={`relative mt-4 overflow-hidden rounded-[1.5rem] border border-[#94a3b8]/35 bg-[#fce7f3] dark:border-[#cbd5e1]/30 dark:bg-[#140b1d] ${
            expanded ? 'flex-1 min-h-0' : 'h-[360px] sm:h-[430px]'
          }`}
        >
          <canvas
            ref={canvasRef}
            onPointerDown={() => {
              if (phaseRef.current === 'PLAYING') inputRef.current.leapQueued = true;
            }}
            className="h-full w-full touch-none select-none cursor-pointer"
          />

          {phase === 'TITLE_MENU' && (
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center bg-[#fff5fa]/25 px-4 text-center dark:bg-[#140b1d]/35">
              <div className="pointer-events-auto max-w-sm rounded-2xl border border-[#94a3b8]/55 bg-white/88 px-6 py-5 shadow-lg backdrop-blur-md dark:border-[#cbd5e1]/30 dark:bg-[#24101c]/90">
                <p className="inline-flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-[0.2em] text-[#64748b] dark:text-[#e2e8f0]">
                  <Sparkles className="h-3.5 w-3.5" />
                  Gentle Ocean Game
                </p>
                <h3 className="font-display mt-1 text-3xl font-medium text-[#2c1421] dark:text-[#fcebf3]">
                  Orca Wave Leap
                </h3>
                <p className="mt-1.5 text-xs text-[#6b4457] dark:text-[#d1a7bc]">
                  Glide and leap through pastel waves to collect fish, stars, tulips & pearls!
                </p>
                <button
                  type="button"
                  onClick={startGame}
                  className="mt-4 inline-flex cursor-pointer items-center gap-2 rounded-xl border border-[#94a3b8]/65 bg-[#fce7f3] px-5 py-2 text-xs font-semibold text-[#2c1421] shadow-xs transition-transform hover:scale-[1.03] dark:border-[#cbd5e1]/45 dark:bg-[#3b1c2f] dark:text-[#fcebf3]"
                >
                  <Play className="h-3.5 w-3.5 fill-current" />
                  <span>Play</span>
                </button>
              </div>
            </div>
          )}

          {phase === 'PAUSED' && (
            <div className="absolute inset-0 flex items-center justify-center bg-[#140b1d]/35 backdrop-blur-[2px]">
              <div className="rounded-2xl border border-[#cbd5e1]/50 bg-white/92 px-6 py-5 text-center shadow-lg dark:bg-[#24101c]/92">
                <p className="font-display text-2xl font-medium text-[#2c1421] dark:text-[#fcebf3]">
                  Ocean Paused
                </p>
                <button
                  type="button"
                  onClick={togglePause}
                  className="mt-3 inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-[#94a3b8]/65 bg-[#fce7f3] px-4 py-2 text-xs font-semibold text-[#2c1421] dark:border-[#cbd5e1]/45 dark:bg-[#3b1c2f] dark:text-[#fcebf3]"
                >
                  <Play className="h-3.5 w-3.5 fill-current" />
                  <span>Resume</span>
                </button>
              </div>
            </div>
          )}
        </div>

        {phase === 'PLAYING' && (
          <div className="mt-3 flex items-center justify-center gap-3 sm:hidden">
            <button
              type="button"
              onPointerDown={() => {
                inputRef.current.diveHeld = true;
              }}
              onPointerUp={() => {
                inputRef.current.diveHeld = false;
              }}
              onPointerCancel={() => {
                inputRef.current.diveHeld = false;
              }}
              className="flex-1 rounded-xl border border-[#94a3b8]/45 bg-white/80 py-2.5 text-xs font-medium text-[#2c1421] dark:border-[#cbd5e1]/30 dark:bg-[#2c1421]/85 dark:text-[#fcebf3]"
            >
              Hold to Dive
            </button>
            <button
              type="button"
              onPointerDown={() => {
                inputRef.current.leapQueued = true;
              }}
              className="flex-1 rounded-xl border border-[#94a3b8]/60 bg-[#fce7f3] py-2.5 text-xs font-semibold text-[#2c1421] dark:border-[#cbd5e1]/45 dark:bg-[#3b1c2f] dark:text-[#fcebf3]"
            >
              Leap
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
