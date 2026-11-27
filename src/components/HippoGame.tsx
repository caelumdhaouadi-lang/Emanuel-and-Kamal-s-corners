import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Maximize2, Minimize2, Pause, Play, RotateCcw, Sparkles, Volume2, VolumeX } from 'lucide-react';

const SCENE_W = 1040;
const SCENE_H = 560;
const WATER_Y = 408;
const BEST_KEY = 'emanuel_hippo_best_v2';

type GamePhase = 'TITLE_MENU' | 'PLAYING' | 'PAUSED';
type TreatKind = 'watermelon' | 'mango' | 'tulip' | 'lotus' | 'golden_melon';

interface FallingTreat {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  kind: TreatKind;
  r: number;
  rot: number;
  vRot: number;
  resolved: boolean;
}

interface Ripple {
  x: number;
  y: number;
  r: number;
  maxR: number;
  life: number;
  color: string;
}

interface Sparkle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  r: number;
  color: string;
}

interface PopupText {
  x: number;
  y: number;
  text: string;
  color: string;
  life: number;
}

interface BgKoi {
  x: number;
  y: number;
  dir: 1 | -1;
  speed: number;
  phase: number;
  color: string;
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
    // ignore storage errors
  }
}

function createInitialKoi(): BgKoi[] {
  const colors = [
    'rgba(251, 146, 60, 0.42)',
    'rgba(249, 168, 212, 0.44)',
    'rgba(253, 224, 71, 0.38)',
    'rgba(248, 113, 113, 0.36)',
  ];
  return [
    { x: 160, y: 454, dir: 1, speed: 24, phase: 0.4, color: colors[0] },
    { x: 520, y: 486, dir: -1, speed: 20, phase: 1.7, color: colors[1] },
    { x: 780, y: 462, dir: 1, speed: 27, phase: 2.9, color: colors[2] },
    { x: 340, y: 504, dir: -1, speed: 18, phase: 4.1, color: colors[3] },
  ];
}

function compactArray<T>(arr: T[], keep: (item: T) => boolean) {
  let write = 0;
  for (let i = 0; i < arr.length; i++) {
    const item = arr[i];
    if (keep(item)) {
      arr[write++] = item;
    }
  }
  arr.length = write;
}

function drawImprovedHippo(
  ctx: CanvasRenderingContext2D,
  x: number,
  waterY: number,
  facing: number,
  mouthOpen: number,
  elapsed: number,
  isDark: boolean,
  vx: number,
  happyTimer: number,
  chompBounce: number
) {
  const bob = Math.sin(elapsed * 2.5) * 2.8;
  const speedRatio = Math.min(1, Math.abs(vx) / 500);
  const tilt = Math.max(-0.075, Math.min(0.075, vx * facing * 0.00013));
  const stretchX = 1 + chompBounce * 0.065 + speedRatio * 0.025;
  const stretchY = 1 - chompBounce * 0.055;

  ctx.save();
  ctx.translate(x, waterY + bob);
  ctx.scale(facing * 1.26 * stretchX, 1.26 * stretchY);
  ctx.rotate(tilt);

  // Realistic pygmy/baby hippo palette: glossy wet slate-taupe-plum upper hide + warm rosy-peach underbelly
  const rimStroke = isDark ? 'rgba(46, 42, 62, 0.85)' : 'rgba(68, 56, 68, 0.72)';
  const hideHi = isDark ? '#8b839c' : '#9c8d98';
  const hideMid = isDark ? '#665e78' : '#7a6c79';
  const hideDeep = isDark ? '#423c52' : '#574b58';
  const bellyTone = isDark ? '#be94a2' : '#ebc2c0';
  const bellyShadow = isDark ? '#987283' : '#d2a2a3';
  const earInner = isDark ? '#d29aa8' : '#f2b8bc';

  const paddle = Math.sin(elapsed * (4.1 + speedRatio * 4.5)) * 3.2;

  // Soft underwater refracted torso & paddling stumpy legs
  ctx.fillStyle = isDark ? 'rgba(56, 52, 78, 0.36)' : 'rgba(84, 78, 102, 0.24)';
  ctx.beginPath();
  ctx.ellipse(-20 + paddle, 25, 8.5, 6.2, 0.18, 0, Math.PI * 2);
  ctx.ellipse(12 - paddle, 26, 8.2, 6, -0.18, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = isDark ? 'rgba(54, 52, 74, 0.32)' : 'rgba(92, 86, 108, 0.2)';
  ctx.beginPath();
  ctx.ellipse(-4, 21, 38, 10, 0, 0, Math.PI * 2);
  ctx.fill();

  // Gentle water surface meniscus ring around the floating body
  ctx.fillStyle = isDark ? 'rgba(245, 223, 156, 0.18)' : 'rgba(255, 255, 255, 0.72)';
  ctx.beginPath();
  ctx.ellipse(-1, 18.5, 48 + speedRatio * 4.5, 7.6, 0, 0, Math.PI * 2);
  ctx.fill();

  // Short tapered hippo tail with delicate little tuft
  const tailWag = Math.sin(elapsed * 7) * 1.8;
  ctx.fillStyle = hideDeep;
  ctx.strokeStyle = rimStroke;
  ctx.lineWidth = 1.05;
  ctx.beginPath();
  ctx.moveTo(-34, 6);
  ctx.quadraticCurveTo(-41, 7 + tailWag * 0.6, -42.5, 11 + tailWag);
  ctx.quadraticCurveTo(-38, 13 + tailWag * 0.5, -33.5, 10.5);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Far ear (small rounded cup perched high on skull)
  const earTwitch = Math.sin(elapsed * 4.5) * 0.9 + chompBounce * 1.5;
  ctx.fillStyle = hideMid;
  ctx.strokeStyle = rimStroke;
  ctx.lineWidth = 1.05;
  ctx.beginPath();
  ctx.ellipse(3.5, -18.5 + earTwitch, 4.3, 5.6, -0.32, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = earInner;
  ctx.beginPath();
  ctx.ellipse(3.6, -18.2 + earTwitch, 2.3, 3.2, -0.32, 0, Math.PI * 2);
  ctx.fill();

  // Main barrel-shaped baby hippo torso, plump nape, and raised orbital brow ridge
  const bodyGrad = ctx.createRadialGradient(-2, -9, 5, -6, 6, 46);
  bodyGrad.addColorStop(0, hideHi);
  bodyGrad.addColorStop(0.58, hideMid);
  bodyGrad.addColorStop(1, hideDeep);

  ctx.fillStyle = bodyGrad;
  ctx.strokeStyle = rimStroke;
  ctx.lineWidth = 1.15;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(-36, 11);
  // Broad rounded rump curving into sturdy back
  ctx.bezierCurveTo(-37, -6, -24, -15.5, -8, -14.5);
  // Gentle chubby nape dip rising into characteristic high hippo brow ridge
  ctx.bezierCurveTo(-1, -14, 3, -18.5, 11.5, -18.5);
  ctx.bezierCurveTo(18.5, -18.5, 22, -13, 25, -8.5);
  // Side of cheek & throat dipping below waterline
  ctx.bezierCurveTo(28, 2, 27, 14, 19, 19.5);
  ctx.bezierCurveTo(6, 24, -22, 23.5, -32.5, 17.5);
  ctx.bezierCurveTo(-35.5, 15.5, -36, 13.5, -36, 11);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Warm rosy-peach damp underbelly & throat transition (authentic pygmy hippo coloring)
  const bellyGrad = ctx.createLinearGradient(-4, 4, 2, 22);
  bellyGrad.addColorStop(0, 'rgba(235, 194, 192, 0)');
  bellyGrad.addColorStop(0.45, bellyTone);
  bellyGrad.addColorStop(1, bellyShadow);
  ctx.save();
  ctx.clip();
  ctx.fillStyle = bellyGrad;
  ctx.beginPath();
  ctx.ellipse(-2, 16.5, 29, 10.5, 0.04, 0, Math.PI * 2);
  ctx.fill();

  // Soft chubby hippo neck & shoulder folds
  ctx.strokeStyle = isDark ? 'rgba(32, 28, 44, 0.45)' : 'rgba(64, 52, 64, 0.34)';
  ctx.lineWidth = 1.25;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-1, -11.5);
  ctx.quadraticCurveTo(-5, -2.5, -2.5, 7.5);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-11, -11);
  ctx.quadraticCurveTo(-15.5, -2, -13, 8);
  ctx.stroke();

  // Subtle pale rim highlight next to neck fold for realistic volume
  ctx.strokeStyle = isDark ? 'rgba(216, 206, 232, 0.16)' : 'rgba(255, 248, 248, 0.28)';
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.moveTo(-2.5, -11);
  ctx.quadraticCurveTo(-6.5, -2, -4, 7);
  ctx.stroke();
  ctx.restore();

  // Glossy wet skin specular sheen along back & shoulder + tiny water droplets
  ctx.fillStyle = isDark ? 'rgba(226, 232, 255, 0.2)' : 'rgba(255, 252, 250, 0.38)';
  ctx.beginPath();
  ctx.ellipse(-15, -9.5, 13.5, 3.6, -0.14, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(9.5, -14.5, 6.2, 2.1, 0.1, 0, Math.PI * 2);
  ctx.fill();

  // Glistening water droplets on damp back
  ctx.fillStyle = isDark ? 'rgba(226, 238, 255, 0.48)' : 'rgba(255, 255, 255, 0.72)';
  ctx.beginPath();
  ctx.arc(-19, -9.5, 1.05, 0, Math.PI * 2);
  ctx.arc(-11.5, -11.2, 0.85, 0, Math.PI * 2);
  ctx.arc(-6, -8.5, 0.7, 0, Math.PI * 2);
  ctx.fill();

  // Near rounded cup ear with subtle inner ridge & soft pink interior
  ctx.fillStyle = hideMid;
  ctx.strokeStyle = rimStroke;
  ctx.lineWidth = 1.05;
  ctx.beginPath();
  ctx.ellipse(9.5, -19.2 - earTwitch * 0.65, 4.4, 5.8, 0.24, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  const innerEarGrad = ctx.createLinearGradient(9.5, -23, 9.5, -15);
  innerEarGrad.addColorStop(0, earInner);
  innerEarGrad.addColorStop(1, bellyShadow);
  ctx.fillStyle = innerEarGrad;
  ctx.beginPath();
  ctx.ellipse(9.7, -18.9 - earTwitch * 0.65, 2.35, 3.4, 0.24, 0, Math.PI * 2);
  ctx.fill();

  // Lower jaw & realistic wide hippo gape when catching treats
  const jawDrop = mouthOpen * 15.2;
  if (mouthOpen > 0.04) {
    // Rosy-grey fleshy lower jaw framing the gape
    ctx.fillStyle = bellyShadow;
    ctx.strokeStyle = rimStroke;
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(15, 2);
    ctx.bezierCurveTo(18, 12 + jawDrop * 0.9, 39, 13 + jawDrop * 0.85, 43.5, 5 + jawDrop * 0.7);
    ctx.bezierCurveTo(40, 1 + jawDrop * 0.35, 24, 0, 15, 2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Smooth wet pink mouth cavity
    const mouthGrad = ctx.createLinearGradient(23, -1, 28, 11 + jawDrop * 0.68);
    mouthGrad.addColorStop(0, '#78263e');
    mouthGrad.addColorStop(0.55, '#b84966');
    mouthGrad.addColorStop(1, '#e07a92');
    ctx.fillStyle = mouthGrad;
    ctx.beginPath();
    ctx.ellipse(29, 3.5 + jawDrop * 0.42, 13.8, 4.6 + jawDrop * 0.5, 0.04, 0, Math.PI * 2);
    ctx.fill();

    // Thick rounded baby hippo tongue
    ctx.fillStyle = '#f49cae';
    ctx.beginPath();
    ctx.ellipse(28.5, 6 + jawDrop * 0.55, 8.6, 3.4, 0, 0, Math.PI * 2);
    ctx.fill();

    // Blunt, rounded ivory baby tusks / molar pegs (realistic calf mouth)
    ctx.fillStyle = '#fcf9ef';
    ctx.strokeStyle = '#d4cbb8';
    ctx.lineWidth = 0.7;
    const drawRoundedPeg = (tx: number, ty: number, w: number, h: number) => {
      ctx.beginPath();
      ctx.roundRect(tx - w / 2, ty - h / 2, w, h, 2);
      ctx.fill();
      ctx.stroke();
    };
    drawRoundedPeg(23.5, 1.8, 3.6, 3.4);
    drawRoundedPeg(34.5, 1.8, 3.6, 3.4);
    if (mouthOpen > 0.25) {
      drawRoundedPeg(24.5, 6.2 + jawDrop * 0.76, 3.4, 3.4);
      drawRoundedPeg(33.5, 6.2 + jawDrop * 0.76, 3.4, 3.4);
    }
  }

  // Broad, bulbous, fleshy realistic hippo snout / upper muzzle
  const snoutLift = jawDrop * 0.16;
  const snoutGrad = ctx.createLinearGradient(26, -12 - snoutLift, 28, 10 - snoutLift);
  snoutGrad.addColorStop(0, hideHi);
  snoutGrad.addColorStop(0.52, hideMid);
  snoutGrad.addColorStop(0.84, bellyTone);
  snoutGrad.addColorStop(1, bellyShadow);

  ctx.fillStyle = snoutGrad;
  ctx.strokeStyle = rimStroke;
  ctx.lineWidth = 1.15;
  ctx.beginPath();
  ctx.moveTo(14.5, -4.5 - snoutLift);
  // Concave nose bridge rising smoothly to the broad bulbous snout dome
  ctx.bezierCurveTo(19, -9.5 - snoutLift, 29, -12.5 - snoutLift, 39.5, -9 - snoutLift);
  ctx.bezierCurveTo(46.2, -6.6 - snoutLift, 47.2, 2.2 - snoutLift, 42.5, 6.6 - snoutLift);
  // Rounded upper lip draping softly over the lower jowl
  ctx.bezierCurveTo(36, 10.6 - snoutLift, 21, 9.8 - snoutLift, 14.8, 5.2 - snoutLift);
  ctx.bezierCurveTo(12.2, 3 - snoutLift, 12.2, -2 - snoutLift, 14.5, -4.5 - snoutLift);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Wet glossy sheen across the rounded snout bridge
  ctx.fillStyle = isDark ? 'rgba(235, 240, 255, 0.22)' : 'rgba(255, 252, 250, 0.44)';
  ctx.beginPath();
  ctx.ellipse(31.5, -8.1 - snoutLift, 8.2, 2.3, 0.08, 0, Math.PI * 2);
  ctx.fill();

  // Realistic upturned crescent/slit hippo nostrils on the upper plane of the snout
  const drawNostril = (nx: number, ny: number, tiltAngle: number) => {
    ctx.save();
    ctx.translate(nx, ny);
    ctx.rotate(tiltAngle);
    // Soft raised nostril rim
    ctx.fillStyle = isDark ? 'rgba(139, 131, 156, 0.55)' : 'rgba(170, 148, 158, 0.55)';
    ctx.beginPath();
    ctx.ellipse(0, 0, 3.2, 2.1, 0, 0, Math.PI * 2);
    ctx.fill();
    // Deep dark nostril opening
    ctx.fillStyle = isDark ? '#252033' : '#362c38';
    ctx.beginPath();
    ctx.ellipse(0.2, 0.15, 2.1, 1.35, 0, 0, Math.PI * 2);
    ctx.fill();
    // Tiny wet rim highlight
    ctx.fillStyle = 'rgba(255, 255, 255, 0.36)';
    ctx.beginPath();
    ctx.arc(-0.8, -0.7, 0.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  };
  drawNostril(30.5, -5.6 - snoutLift, 0.26);
  drawNostril(39.4, -5.1 - snoutLift, -0.22);

  // Authentic subtle whisker-pore dimples on the thick fleshy muzzle
  ctx.fillStyle = isDark ? 'rgba(38, 32, 52, 0.42)' : 'rgba(72, 56, 68, 0.34)';
  const pores: Array<[number, number]> = [
    [25.5, 0.8],
    [28.5, 2.8],
    [32.5, 1.3],
    [36.5, 2.4],
    [40.2, 0.6],
  ];
  for (const [px, py] of pores) {
    ctx.beginPath();
    ctx.arc(px, py - snoutLift, 0.6, 0, Math.PI * 2);
    ctx.fill();
  }

  // Natural calm lip line & gentle smile corner when mouth is closed
  if (mouthOpen < 0.22) {
    ctx.strokeStyle = isDark ? 'rgba(38, 32, 52, 0.62)' : 'rgba(72, 54, 66, 0.58)';
    ctx.lineWidth = 1.15;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(21, 5.4 - snoutLift);
    ctx.quadraticCurveTo(30, 7.2 - snoutLift, 39.5, 4.9 - snoutLift);
    ctx.stroke();
    // Soft cheek dimple curl
    ctx.beginPath();
    ctx.arc(20.5, 4.3 - snoutLift, 1.7, 0.3, Math.PI * 0.9);
    ctx.stroke();
  }

  // Expressive realistic glossy umber-brown eye tucked naturally under the brow ridge
  const isBlinking = Math.sin(elapsed * 1.45) > 0.965;
  // Subtle rounded lower lid crease
  ctx.strokeStyle = isDark ? 'rgba(200, 165, 180, 0.35)' : 'rgba(235, 194, 192, 0.65)';
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.arc(13.8, -9.8, 3.9, 0.15 * Math.PI, 0.85 * Math.PI);
  ctx.stroke();

  if (happyTimer > 0) {
    // Happy warm squint crescent when catching treats
    ctx.strokeStyle = isDark ? '#1e192b' : '#2e242c';
    ctx.lineWidth = 1.9;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(13.8, -8.9, 3.3, Math.PI * 1.12, Math.PI * 1.88);
    ctx.stroke();
  } else if (isBlinking) {
    ctx.strokeStyle = isDark ? '#1e192b' : '#2e242c';
    ctx.lineWidth = 1.65;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(10.6, -10);
    ctx.quadraticCurveTo(13.8, -8.5, 17, -10);
    ctx.stroke();
  } else {
    // Upper fleshy eyelid hood
    ctx.fillStyle = hideDeep;
    ctx.beginPath();
    ctx.arc(13.8, -10.5, 3.8, Math.PI * 0.95, Math.PI * 2.05);
    ctx.fill();

    // Warm dark espresso-umber eye
    ctx.fillStyle = '#22171c';
    ctx.beginPath();
    ctx.arc(13.8, -9.8, 3.15, 0, Math.PI * 2);
    ctx.fill();

    // Subtle warm chestnut-amber iris depth
    ctx.fillStyle = '#6b4335';
    ctx.globalAlpha = 0.55;
    ctx.beginPath();
    ctx.arc(13.5, -9, 1.9, 0, Math.PI);
    ctx.fill();
    ctx.globalAlpha = 1;

    // Tiny wet sclera glint at outer corner
    ctx.fillStyle = 'rgba(255, 244, 240, 0.65)';
    ctx.beginPath();
    ctx.ellipse(11.3, -9.5, 0.65, 1.1, -0.2, 0, Math.PI * 2);
    ctx.fill();

    // Crisp dual glossy catchlights
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(15, -10.9, 1.15, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(12.8, -8.7, 0.48, 0, Math.PI * 2);
    ctx.fill();
  }

  // Soft natural rosy cheek warmth (deepens gently when happy)
  ctx.fillStyle = happyTimer > 0 ? 'rgba(244, 143, 177, 0.45)' : 'rgba(244, 168, 184, 0.28)';
  ctx.beginPath();
  ctx.ellipse(13.2, -3.2, 4.4, 2.2, -0.1, 0, Math.PI * 2);
  ctx.fill();

  // Sturdy little rounded foreleg breaking gently near the water rim
  const legBob = Math.sin(elapsed * 3.6) * 1.1;
  const legGrad = ctx.createLinearGradient(8, 12, 8, 22);
  legGrad.addColorStop(0, hideMid);
  legGrad.addColorStop(1, bellyTone);
  ctx.fillStyle = legGrad;
  ctx.strokeStyle = rimStroke;
  ctx.lineWidth = 1.05;
  ctx.beginPath();
  ctx.ellipse(9.5, 17.5 + legBob, 5.8, 4.4, -0.08, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  // Cute tiny rounded hippo toe pads
  ctx.fillStyle = bellyShadow;
  ctx.beginPath();
  ctx.arc(12.2, 19.6 + legBob, 1.15, 0, Math.PI * 2);
  ctx.arc(9.5, 20.1 + legBob, 1.15, 0, Math.PI * 2);
  ctx.arc(6.8, 19.6 + legBob, 1.1, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

function drawTreat(ctx: CanvasRenderingContext2D, item: FallingTreat) {
  ctx.save();
  ctx.translate(item.x, item.y);
  ctx.scale(1.16, 1.16);
  ctx.rotate(item.rot);

  if (item.kind === 'watermelon') {
    ctx.fillStyle = '#86efac';
    ctx.beginPath();
    ctx.arc(0, -2, 16, 0.1 * Math.PI, 0.9 * Math.PI);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#f0fdf4';
    ctx.beginPath();
    ctx.arc(0, -2, 13.5, 0.12 * Math.PI, 0.88 * Math.PI);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#fda4af';
    ctx.beginPath();
    ctx.arc(0, -2, 11.6, 0.14 * Math.PI, 0.86 * Math.PI);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#fecdd3';
    ctx.beginPath();
    ctx.arc(0, -2, 6, 0.2 * Math.PI, 0.8 * Math.PI);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#475569';
    ctx.beginPath();
    ctx.arc(-3.5, 3.2, 1, 0, Math.PI * 2);
    ctx.arc(0.5, 5.2, 1, 0, Math.PI * 2);
    ctx.arc(4.2, 2.8, 1, 0, Math.PI * 2);
    ctx.fill();
  } else if (item.kind === 'mango') {
    ctx.fillStyle = '#fdba74';
    ctx.strokeStyle = '#ea9854';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.ellipse(0, 0, 10.5, 13.8, 0.35, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#fef3c7';
    ctx.beginPath();
    ctx.ellipse(-3, -4, 3.2, 5.5, 0.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#86efac';
    ctx.beginPath();
    ctx.ellipse(3.5, -13, 5.5, 2.6, -0.4, 0, Math.PI * 2);
    ctx.fill();
  } else if (item.kind === 'tulip') {
    ctx.strokeStyle = '#86efac';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(0, 4);
    ctx.lineTo(0, 15);
    ctx.stroke();
    ctx.fillStyle = '#86efac';
    ctx.beginPath();
    ctx.ellipse(4, 11, 4.5, 2.2, -0.45, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#f9a8d4';
    ctx.beginPath();
    ctx.ellipse(-4.5, -2, 5.5, 8.8, -0.22, 0, Math.PI * 2);
    ctx.ellipse(4.5, -2, 5.5, 8.8, 0.22, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fce7f3';
    ctx.beginPath();
    ctx.ellipse(0, -3.5, 4.8, 9.6, 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (item.kind === 'lotus') {
    ctx.fillStyle = 'rgba(221, 214, 254, 0.42)';
    ctx.beginPath();
    ctx.arc(0, 0, 18, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ddd6fe';
    ctx.beginPath();
    ctx.ellipse(-5.5, 0, 5.5, 8.6, -0.38, 0, Math.PI * 2);
    ctx.ellipse(5.5, 0, 5.5, 8.6, 0.38, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#f5f3ff';
    ctx.beginPath();
    ctx.ellipse(0, -2.5, 5.4, 9.8, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fde68a';
    ctx.beginPath();
    ctx.arc(0, 0, 2.6, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.fillStyle = 'rgba(253, 230, 138, 0.36)';
    ctx.beginPath();
    ctx.arc(0, 0, 20, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fde68a';
    ctx.strokeStyle = '#d4a84f';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.arc(0, 0, 13, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#fffbeb';
    ctx.beginPath();
    ctx.arc(-4.2, -4.2, 3.6, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

function drawReedsAndLilies(
  ctx: CanvasRenderingContext2D,
  elapsed: number,
  isDark: boolean,
  logicalW: number
) {
  const reeds = [32, 54, 78, logicalW - 82, logicalW - 56, logicalW - 34];
  for (let i = 0; i < reeds.length; i++) {
    const rx = reeds[i];
    const sway = Math.sin(elapsed * 1.8 + i * 1.1) * 6;
    const h = 66 + (i % 3) * 18;
    ctx.strokeStyle = isDark ? 'rgba(134, 239, 172, 0.34)' : 'rgba(110, 212, 165, 0.72)';
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(rx, 430);
    ctx.quadraticCurveTo(rx + sway * 0.5, 430 - h * 0.5, rx + sway, 430 - h);
    ctx.stroke();
    if (i % 2 === 0) {
      ctx.fillStyle = isDark ? '#a78bfa' : '#d8b4fe';
      ctx.beginPath();
      ctx.ellipse(rx + sway, 430 - h + 4, 3.5, 9, 0.08, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const pads = [
    { x: logicalW * 0.14, y: 452, flower: true, tint: '#fbcfe8' },
    { x: logicalW * 0.34, y: 482, flower: false, tint: '' },
    { x: logicalW * 0.66, y: 476, flower: true, tint: '#ddd6fe' },
    { x: logicalW * 0.86, y: 448, flower: true, tint: '#fef08a' },
  ];
  for (let i = 0; i < pads.length; i++) {
    const pad = pads[i];
    const dy = Math.sin(elapsed * 1.9 + i) * 2;
    ctx.fillStyle = isDark ? 'rgba(134, 239, 172, 0.32)' : 'rgba(167, 243, 208, 0.8)';
    ctx.beginPath();
    ctx.ellipse(pad.x, pad.y + dy, 26, 8.5, 0, 0.2, Math.PI * 1.88);
    ctx.lineTo(pad.x, pad.y + dy);
    ctx.closePath();
    ctx.fill();
    if (pad.flower) {
      ctx.fillStyle = pad.tint;
      ctx.beginPath();
      ctx.ellipse(pad.x - 4, pad.y + dy - 5, 4.5, 7, -0.35, 0, Math.PI * 2);
      ctx.ellipse(pad.x + 4, pad.y + dy - 5, 4.5, 7, 0.35, 0, Math.PI * 2);
      ctx.ellipse(pad.x, pad.y + dy - 6, 4.2, 7.8, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

export function HippoGame({ isDark }: { isDark: boolean }) {
  const [phase, setPhase] = useState<GamePhase>('TITLE_MENU');
  const [score, setScore] = useState(0);
  const [best, setBest] = useState<number>(() => readBestScore());
  const [caughtCount, setCaughtCount] = useState(0);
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

  const playSfx = useCallback((kind: 'chomp' | 'golden' | 'dash') => {
    if (mutedRef.current || typeof window === 'undefined') return;
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    try {
      audioCtxRef.current ??= new AudioCtx();
      const ctx = audioCtxRef.current;
      if (ctx.state === 'suspended') {
        void ctx.resume();
      }
      const t = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      if (kind === 'chomp') {
        osc.frequency.setValueAtTime(392, t);
        osc.frequency.exponentialRampToValueAtTime(523.25, t + 0.12);
        gain.gain.setValueAtTime(0.055, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
      } else if (kind === 'golden') {
        osc.frequency.setValueAtTime(523.25, t);
        osc.frequency.setValueAtTime(659.25, t + 0.07);
        osc.frequency.setValueAtTime(783.99, t + 0.14);
        gain.gain.setValueAtTime(0.06, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.34);
      } else {
        osc.frequency.setValueAtTime(261.63, t);
        osc.frequency.exponentialRampToValueAtTime(349.23, t + 0.11);
        gain.gain.setValueAtTime(0.04, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
      }
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.36);
    } catch {
      // ignore audio error
    }
  }, []);

  const inputRef = useRef<{
    left: boolean;
    right: boolean;
    pointerX: number | null;
    dashQueued: boolean;
  }>({ left: false, right: false, pointerX: null, dashQueued: false });

  const stateRef = useRef<{
    hippoX: number;
    hippoVx: number;
    facing: 1 | -1;
    mouthOpen: number;
    happyTimer: number;
    chompBounce: number;
    dashTimer: number;
    dashCooldown: number;
    elapsed: number;
    score: number;
    caughtCount: number;
    spawnTimer: number;
    nextId: number;
    items: FallingTreat[];
    ripples: Ripple[];
    sparkles: Sparkle[];
    popups: PopupText[];
    bgKoi: BgKoi[];
  }>({
    hippoX: SCENE_W / 2,
    hippoVx: 0,
    facing: 1,
    mouthOpen: 0,
    happyTimer: 0,
    chompBounce: 0,
    dashTimer: 0,
    dashCooldown: 0,
    elapsed: 0,
    score: 0,
    caughtCount: 0,
    spawnTimer: 0.45,
    nextId: 1,
    items: [],
    ripples: [],
    sparkles: [],
    popups: [],
    bgKoi: createInitialKoi(),
  });

  const resetGame = useCallback(() => {
    stateRef.current = {
      hippoX: SCENE_W / 2,
      hippoVx: 0,
      facing: 1,
      mouthOpen: 0,
      happyTimer: 0,
      chompBounce: 0,
      dashTimer: 0,
      dashCooldown: 0,
      elapsed: 0,
      score: 0,
      caughtCount: 0,
      spawnTimer: 0.45,
      nextId: 1,
      items: [],
      ripples: [],
      sparkles: [],
      popups: [],
      bgKoi: createInitialKoi(),
    };
    inputRef.current = { left: false, right: false, pointerX: null, dashQueued: false };
    setScore(0);
    setCaughtCount(0);
  }, []);

  const startGame = useCallback(() => {
    resetGame();
    setPhase('PLAYING');
    playSfx('dash');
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
      if (e.code === 'ArrowLeft' || e.code === 'KeyA') {
        e.preventDefault();
        inputRef.current.left = true;
        inputRef.current.pointerX = null;
      } else if (e.code === 'ArrowRight' || e.code === 'KeyD') {
        e.preventDefault();
        inputRef.current.right = true;
        inputRef.current.pointerX = null;
      } else if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW') {
        e.preventDefault();
        if (!e.repeat) inputRef.current.dashQueued = true;
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'ArrowLeft' || e.code === 'KeyA') inputRef.current.left = false;
      if (e.code === 'ArrowRight' || e.code === 'KeyD') inputRef.current.right = false;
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

  // Pause loop cleanly when scrolled offscreen or browser tab is hidden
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

    // Cached offscreen static backdrop + cached theme water gradients
    const backdropCanvas = document.createElement('canvas');
    let backdropW = 0;
    let backdropH = 0;
    let backdropDpr = 0;
    let backdropDark: boolean | null = null;
    let cachedDeepWaterGrad: CanvasGradient | null = null;
    let cachedSurfaceWaterGrad: CanvasGradient | null = null;
    let cachedGradDark: boolean | null = null;

    const rebuildBackdrop = (logicalW: number, dpr: number, scale: number, dark: boolean) => {
      const pw = Math.max(1, Math.round(logicalW * scale * dpr));
      const ph = Math.max(1, Math.round(SCENE_H * scale * dpr));
      backdropCanvas.width = pw;
      backdropCanvas.height = ph;
      const bctx = backdropCanvas.getContext('2d');
      if (!bctx) return;
      bctx.setTransform(dpr * scale, 0, 0, dpr * scale, 0, 0);

      const sky = bctx.createLinearGradient(0, 0, 0, WATER_Y);
      if (dark) {
        sky.addColorStop(0, '#0a1533');
        sky.addColorStop(0.45, '#142652');
        sky.addColorStop(0.82, '#1f3970');
        sky.addColorStop(1, '#294885');
      } else {
        sky.addColorStop(0, '#e5f3ff');
        sky.addColorStop(0.45, '#fff7e6');
        sky.addColorStop(0.8, '#eef6ff');
        sky.addColorStop(1, '#e4f0ff');
      }
      bctx.fillStyle = sky;
      bctx.fillRect(0, 0, logicalW, 420);

      const orbX = Math.min(148, logicalW * 0.18);
      const halo = bctx.createRadialGradient(orbX, 92, 12, orbX, 92, 82);
      halo.addColorStop(0, dark ? 'rgba(247, 230, 178, 0.35)' : 'rgba(254, 240, 138, 0.65)');
      halo.addColorStop(1, 'rgba(254, 240, 138, 0)');
      bctx.fillStyle = halo;
      bctx.beginPath();
      bctx.arc(orbX, 92, 82, 0, Math.PI * 2);
      bctx.fill();
      bctx.fillStyle = dark ? '#f7e6b2' : '#fef08a';
      bctx.beginPath();
      bctx.arc(orbX, 92, 26, 0, Math.PI * 2);
      bctx.fill();

      // Distant soft hills
      bctx.fillStyle = dark ? 'rgba(30, 52, 102, 0.62)' : 'rgba(196, 222, 250, 0.56)';
      bctx.beginPath();
      bctx.moveTo(0, WATER_Y);
      bctx.quadraticCurveTo(logicalW * 0.16, 286, logicalW * 0.34, 350);
      bctx.quadraticCurveTo(logicalW * 0.52, 274, logicalW * 0.7, 344);
      bctx.quadraticCurveTo(logicalW * 0.86, 294, logicalW, 362);
      bctx.lineTo(logicalW, 414);
      bctx.lineTo(0, 414);
      bctx.closePath();
      bctx.fill();

      bctx.fillStyle = dark ? 'rgba(42, 71, 133, 0.55)' : 'rgba(182, 216, 244, 0.58)';
      bctx.beginPath();
      bctx.moveTo(0, WATER_Y);
      bctx.quadraticCurveTo(logicalW * 0.22, 324, logicalW * 0.46, 374);
      bctx.quadraticCurveTo(logicalW * 0.72, 320, logicalW, 378);
      bctx.lineTo(logicalW, 414);
      bctx.lineTo(0, 414);
      bctx.closePath();
      bctx.fill();

      backdropW = pw;
      backdropH = ph;
      backdropDpr = dpr;
      backdropDark = dark;
    };

    const spawnSparkles = (x: number, y: number, count: number, color: string) => {
      const s = stateRef.current;
      for (let i = 0; i < count; i++) {
        const angle = -Math.PI * Math.random();
        const speed = 40 + Math.random() * 80;
        s.sparkles.push({
          x,
          y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - 20,
          life: 0.5 + Math.random() * 0.35,
          maxLife: 0.85,
          r: 2 + Math.random() * 2.5,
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

      if (cachedGradDark !== dark || !cachedDeepWaterGrad || !cachedSurfaceWaterGrad) {
        cachedDeepWaterGrad = ctx.createLinearGradient(0, WATER_Y, 0, SCENE_H);
        if (dark) {
          cachedDeepWaterGrad.addColorStop(0, '#2a4a8a');
          cachedDeepWaterGrad.addColorStop(1, '#152957');
        } else {
          cachedDeepWaterGrad.addColorStop(0, '#bfe0fc');
          cachedDeepWaterGrad.addColorStop(1, '#98c7f5');
        }

        cachedSurfaceWaterGrad = ctx.createLinearGradient(0, 410, 0, SCENE_H);
        if (dark) {
          cachedSurfaceWaterGrad.addColorStop(0, 'rgba(54, 92, 168, 0.54)');
          cachedSurfaceWaterGrad.addColorStop(1, 'rgba(20, 41, 87, 0.78)');
        } else {
          cachedSurfaceWaterGrad.addColorStop(0, 'rgba(165, 210, 252, 0.5)');
          cachedSurfaceWaterGrad.addColorStop(1, 'rgba(128, 184, 245, 0.72)');
        }
        cachedGradDark = dark;
      }

      const s = stateRef.current;
      if (phaseRef.current !== 'PAUSED') {
        s.elapsed += dt;
        s.happyTimer = Math.max(0, s.happyTimer - dt);
        s.chompBounce = Math.max(0, s.chompBounce - dt * 3.5);
        for (const koi of s.bgKoi) {
          koi.x += koi.speed * koi.dir * dt;
          if (koi.dir > 0 && koi.x > Math.max(SCENE_W, logicalW) + 40) koi.x = -40;
          if (koi.dir < 0 && koi.x < -40) koi.x = Math.max(SCENE_W, logicalW) + 40;
        }
      }

      if (phaseRef.current === 'PLAYING') {
        if (s.dashCooldown > 0) s.dashCooldown = Math.max(0, s.dashCooldown - dt);
        if (s.dashTimer > 0) s.dashTimer = Math.max(0, s.dashTimer - dt);

        if (inputRef.current.dashQueued) {
          inputRef.current.dashQueued = false;
          if (s.dashCooldown <= 0) {
            s.dashTimer = 0.18;
            s.dashCooldown = 0.42;
            s.ripples.push({
              x: s.hippoX,
              y: 420,
              r: 18,
              maxR: 72,
              life: 0.52,
              color: dark ? '#f5df9c' : '#ffffff',
            });
            playSfx('dash');
          }
        }

        const speed = 420 * (s.dashTimer > 0 ? 1.85 : 1);
        if (inputRef.current.pointerX !== null) {
          const dx = inputRef.current.pointerX - s.hippoX;
          if (Math.abs(dx) > 3) {
            s.facing = dx > 0 ? 1 : -1;
            const step = Math.sign(dx) * Math.min(Math.abs(dx), speed * dt * 1.4);
            s.hippoX += step;
            s.hippoVx = step / dt;
          } else {
            s.hippoVx *= Math.pow(0.01, dt);
          }
        } else {
          const dir = (inputRef.current.right ? 1 : 0) - (inputRef.current.left ? 1 : 0);
          if (dir === 0) {
            s.hippoVx *= Math.pow(0.002, dt);
          } else {
            s.facing = dir as 1 | -1;
            s.hippoVx = dir * speed;
          }
          s.hippoX += s.hippoVx * dt;
        }

        s.hippoX = Math.max(58, Math.min(logicalW - 58, s.hippoX));

        s.spawnTimer -= dt;
        if (s.spawnTimer <= 0) {
          s.spawnTimer = 0.88 + Math.random() * 0.55;
          const roll = Math.random();
          const kind: TreatKind =
            roll < 0.32
              ? 'watermelon'
              : roll < 0.56
                ? 'mango'
                : roll < 0.74
                  ? 'tulip'
                  : roll < 0.88
                    ? 'lotus'
                    : 'golden_melon';
          s.items.push({
            id: s.nextId++,
            x: 64 + Math.random() * Math.max(120, logicalW - 128),
            y: -26,
            vy: 105 + Math.random() * 42,
            vx: (Math.random() - 0.5) * 22,
            kind,
            r: 18,
            rot: (Math.random() - 0.5) * 0.45,
            vRot: (Math.random() - 0.5) * 1.2,
            resolved: false,
          });
        }

        let mouthTarget = false;
        const mouthX = s.hippoX + s.facing * 26;
        for (const item of s.items) {
          item.x += item.vx * dt;
          item.y += item.vy * dt;
          item.rot += item.vRot * dt;
          if (item.x < 34 || item.x > logicalW - 34) item.vx *= -1;

          const dx = item.x - mouthX;
          const dy = item.y - 390;
          const distSq = dx * dx + dy * dy;

          if (distSq < 15625 && item.y < 418) {
            mouthTarget = true;
          }

          if (!item.resolved && distSq <= 2304) {
            item.resolved = true;
            const pts =
              item.kind === 'golden_melon'
                ? 40
                : item.kind === 'lotus'
                  ? 30
                  : item.kind === 'tulip'
                    ? 25
                    : item.kind === 'mango'
                      ? 18
                      : 15;
            s.score += pts;
            s.caughtCount += 1;
            s.happyTimer = 0.52;
            s.chompBounce = 1;
            setScore(s.score);
            setCaughtCount(s.caughtCount);
            if (s.score > bestRef.current) {
              setBest(s.score);
              saveBestScore(s.score);
            }
            const popupColor =
              item.kind === 'golden_melon' ? '#fef08a' : dark ? '#fff3cf' : '#2a4575';
            const sparkColor =
              item.kind === 'golden_melon'
                ? '#fde68a'
                : item.kind === 'lotus'
                  ? '#ddd6fe'
                  : item.kind === 'tulip'
                    ? '#fbcfe8'
                    : '#a7f3d0';
            spawnSparkles(mouthX, 384, 9, sparkColor);
            s.ripples.push({
              x: mouthX,
              y: 418,
              r: 10,
              maxR: 46,
              life: 0.44,
              color: item.kind === 'golden_melon' ? '#fde68a' : '#bae6fd',
            });
            s.popups.push({ x: mouthX, y: 350, text: `+${pts}`, color: popupColor, life: 0.95 });
            playSfx(item.kind === 'golden_melon' ? 'golden' : 'chomp');
          } else if (!item.resolved && item.y > 430) {
            item.resolved = true;
            s.ripples.push({
              x: item.x,
              y: 422,
              r: 8,
              maxR: 34,
              life: 0.4,
              color: dark ? 'rgba(186, 230, 253, 0.48)' : 'rgba(255, 255, 255, 0.8)',
            });
          }
        }

        compactArray(s.items, (item) => !item.resolved && item.y < 596);
        s.mouthOpen += ((mouthTarget ? 1 : 0) - s.mouthOpen) * Math.min(1, dt * 10);
      } else if (phaseRef.current === 'TITLE_MENU') {
        s.hippoX = Math.min(Math.max(s.hippoX, 80), Math.max(80, logicalW - 80));
        s.mouthOpen = 0.25 + 0.18 * Math.sin(s.elapsed * 2.1);
      }

      if (phaseRef.current !== 'PAUSED') {
        for (const r of s.ripples) {
          r.life -= dt;
          r.r += (r.maxR - r.r) * dt * 5;
        }
        compactArray(s.ripples, (r) => r.life > 0);

        for (const sp of s.sparkles) {
          sp.x += sp.vx * dt;
          sp.y += sp.vy * dt;
          sp.vy += 130 * dt;
          sp.life -= dt;
        }
        compactArray(s.sparkles, (sp) => sp.life > 0);

        for (const pop of s.popups) {
          pop.y -= 26 * dt;
          pop.life -= dt;
        }
        compactArray(s.popups, (pop) => pop.life > 0);
      }

      // Draw cached static sky, orb, and hills in one blit
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.drawImage(backdropCanvas, 0, 0, targetW, targetH);
      ctx.setTransform(dpr * scale, 0, 0, dpr * scale, 0, 0);

      // Animated stars at night
      if (dark) {
        const starCoords: Array<[number, number]> = [
          [0.09, 54],
          [0.21, 96],
          [0.33, 42],
          [0.46, 78],
          [0.59, 36],
          [0.72, 88],
          [0.85, 48],
          [0.94, 108],
        ];
        for (let i = 0; i < starCoords.length; i++) {
          const [sx, sy] = starCoords[i];
          ctx.fillStyle = `rgba(247, 230, 178, ${0.3 + 0.55 * Math.sin(s.elapsed * 2 + i * 1.4)})`;
          ctx.beginPath();
          ctx.arc(sx * logicalW, sy, 1.8, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Drifting clouds
      const cloudSpan = Math.max(SCENE_W, logicalW) + 180;
      const clouds: Array<[number, number, number]> = [
        [270, 86, 56],
        [540, 62, 72],
        [810, 98, 60],
        [980, 66, 46],
      ];
      ctx.fillStyle = dark ? 'rgba(186, 214, 247, 0.1)' : 'rgba(255, 255, 255, 0.78)';
      for (const [cx, cy, cwCloud] of clouds) {
        const rx = (((cx - s.elapsed * 4.5) % cloudSpan) + cloudSpan) % cloudSpan - 90;
        ctx.beginPath();
        ctx.ellipse(rx, cy, cwCloud, 16, 0, 0, Math.PI * 2);
        ctx.ellipse(rx - 24, cy + 5, cwCloud * 0.65, 11, 0, 0, Math.PI * 2);
        ctx.ellipse(rx + 26, cy + 5, cwCloud * 0.62, 11, 0, 0, Math.PI * 2);
        ctx.fill();
      }

      // Fluttering butterflies
      for (let i = 0; i < 3; i++) {
        const bx = (0.25 + i * 0.25) * logicalW + Math.sin(s.elapsed * 0.9 + i * 2) * 32;
        const by = 318 + Math.cos(s.elapsed * 1.4 + i) * 14;
        const wing = 3.5 + Math.sin(s.elapsed * 12 + i) * 2.2;
        ctx.fillStyle = i === 0 ? '#fbcfe8' : i === 1 ? '#fde68a' : '#ddd6fe';
        ctx.beginPath();
        ctx.ellipse(bx - 3, by, wing, 3.2, -0.4, 0, Math.PI * 2);
        ctx.ellipse(bx + 3, by, wing, 3.2, 0.4, 0, Math.PI * 2);
        ctx.fill();
      }

      // Lagoon deep water
      ctx.fillStyle = cachedDeepWaterGrad;
      ctx.fillRect(0, 402, logicalW, 164);

      // Sun/Moon water shimmer
      const orbX = Math.min(148, logicalW * 0.18);
      ctx.fillStyle = dark ? 'rgba(247, 230, 178, 0.14)' : 'rgba(255, 252, 232, 0.45)';
      for (let i = 0; i < 6; i++) {
        const sy = 424 + i * 20;
        const sw = 42 - i * 4 + Math.sin(s.elapsed * 2.4 + i) * 6;
        ctx.beginPath();
        ctx.ellipse(orbX + Math.sin(s.elapsed * 1.6 + i) * 5, sy, sw, 3.2, 0, 0, Math.PI * 2);
        ctx.fill();
      }

      // Koi shadows
      for (const koi of s.bgKoi) {
        ctx.save();
        ctx.translate(koi.x, koi.y + Math.sin(s.elapsed * 2.5 + koi.phase) * 4);
        ctx.scale(koi.dir, 1);
        ctx.fillStyle = koi.color;
        ctx.beginPath();
        ctx.ellipse(0, 0, 10, 4.5, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(-8, 0);
        ctx.lineTo(-15, -4);
        ctx.lineTo(-15, 4);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }

      drawReedsAndLilies(ctx, s.elapsed, dark, logicalW);

      for (const item of s.items) {
        drawTreat(ctx, item);
      }

      // Upgraded illustrated crowned hippo
      drawImprovedHippo(
        ctx,
        s.hippoX,
        WATER_Y,
        s.facing,
        s.mouthOpen,
        s.elapsed,
        dark,
        s.hippoVx,
        s.happyTimer,
        s.chompBounce
      );

      // Translucent foreground wave crest & meniscus line
      ctx.fillStyle = cachedSurfaceWaterGrad;
      ctx.beginPath();
      ctx.moveTo(0, SCENE_H);
      for (let wx = 0; wx <= logicalW + 22; wx += 22) {
        const wy = 416 + Math.sin(s.elapsed * 2.1 + wx * 0.015) * 4.5;
        ctx.lineTo(wx, wy);
      }
      ctx.lineTo(logicalW, SCENE_H);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = dark ? 'rgba(247, 230, 178, 0.45)' : 'rgba(255, 255, 255, 0.85)';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      for (let wx = 0; wx <= logicalW + 22; wx += 22) {
        const wy = 416 + Math.sin(s.elapsed * 2.1 + wx * 0.015) * 4.5;
        if (wx === 0) ctx.moveTo(wx, wy);
        else ctx.lineTo(wx, wy);
      }
      ctx.stroke();

      for (const r of s.ripples) {
        ctx.globalAlpha = Math.max(0, Math.min(1, r.life * 2));
        ctx.strokeStyle = r.color;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.ellipse(r.x, r.y, r.r, r.r * 0.34, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;

      for (const sp of s.sparkles) {
        ctx.globalAlpha = Math.max(0, Math.min(1, sp.life / sp.maxLife));
        ctx.fillStyle = sp.color;
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, sp.r, 0, Math.PI * 2);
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

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas || phaseRef.current !== 'PLAYING') return;
    const rect = canvas.getBoundingClientRect();
    const scale = (canvas.clientHeight || 440) / SCENE_H;
    inputRef.current.pointerX = (e.clientX - rect.left) / scale;
  };

  return (
    <section
      ref={sectionRef}
      aria-label="Hippo Lagoon Catch game"
      className={
        expanded
          ? 'fixed inset-0 z-50 flex flex-col bg-[#f3f9ff]/95 p-3 backdrop-blur-md dark:bg-[#081226]/95 sm:p-6'
          : 'gold-glitter-card perf-auto-section relative z-[2] mt-6 w-full max-w-5xl overflow-hidden rounded-[2rem] bg-[#f3f9ff]/80 px-5 py-7 backdrop-blur-md dark:bg-[#0d1933]/85 sm:px-8 sm:py-9'
      }
    >
      <div className={expanded ? 'mx-auto flex h-full w-full max-w-6xl flex-col' : ''}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-3xl font-medium tracking-tight text-[#131f38] dark:text-[#f8f1dc] sm:text-4xl">
              Hippo Lagoon Catch
            </h2>
            <p className="mt-1 text-xs text-[#42567a] dark:text-[#b2c2e0]">
              Glide across the lagoon with mouse, touch, or arrow keys · Press Space to splash dash
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center gap-3 rounded-xl border border-[#c6a154]/40 bg-white/80 px-3.5 py-1.5 text-xs text-[#131f38] dark:border-[#f5df9c]/30 dark:bg-[#09152c]/85 dark:text-[#f8f1dc]">
              <span>
                Score <strong className="tabular-nums font-semibold">{score}</strong>
              </span>
              <span aria-hidden="true" className="opacity-35">·</span>
              <span>
                Treats <strong className="tabular-nums font-semibold">{caughtCount}</strong>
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
                  className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-xl border border-[#c6a154]/45 bg-white/80 px-3 text-xs font-medium text-[#131f38] transition-colors hover:bg-[#fef9e7] dark:border-[#f5df9c]/35 dark:bg-[#0b162e]/85 dark:text-[#f8f1dc] dark:hover:bg-[#132547]"
                >
                  {phase === 'PAUSED' ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
                  <span>{phase === 'PAUSED' ? 'Resume' : 'Pause'}</span>
                </button>
                <button
                  type="button"
                  onClick={startGame}
                  aria-label="Restart game"
                  className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl border border-[#c6a154]/45 bg-white/80 text-[#131f38] transition-colors hover:bg-[#fef9e7] dark:border-[#f5df9c]/35 dark:bg-[#0b162e]/85 dark:text-[#f8f1dc] dark:hover:bg-[#132547]"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                </button>
              </>
            )}

            <button
              type="button"
              onClick={() => setMuted((m) => !m)}
              aria-label={muted ? 'Unmute game sounds' : 'Mute game sounds'}
              className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl border border-[#c6a154]/45 bg-white/80 text-[#131f38] transition-colors hover:bg-[#fef9e7] dark:border-[#f5df9c]/35 dark:bg-[#0b162e]/85 dark:text-[#f8f1dc] dark:hover:bg-[#132547]"
            >
              {muted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
            </button>

            <button
              type="button"
              onClick={() => setExpanded((e) => !e)}
              aria-label={expanded ? 'Exit full screen' : 'Expand game'}
              className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl border border-[#c6a154]/45 bg-white/80 text-[#131f38] transition-colors hover:bg-[#fef9e7] dark:border-[#f5df9c]/35 dark:bg-[#0b162e]/85 dark:text-[#f8f1dc] dark:hover:bg-[#132547]"
            >
              {expanded ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
            </button>
          </div>
        </div>

        <div
          className={`relative mt-4 overflow-hidden rounded-[1.5rem] border border-[#c6a154]/35 bg-[#e5f3ff] dark:border-[#f5df9c]/30 dark:bg-[#0a1533] ${
            expanded ? 'flex-1 min-h-0' : 'h-[360px] sm:h-[430px]'
          }`}
        >
          <canvas
            ref={canvasRef}
            onPointerMove={handlePointerMove}
            onPointerDown={(e) => {
              handlePointerMove(e);
              if (phaseRef.current === 'PLAYING') inputRef.current.dashQueued = true;
            }}
            onPointerLeave={() => {
              inputRef.current.pointerX = null;
            }}
            className="h-full w-full touch-none select-none cursor-pointer"
          />

          {phase === 'TITLE_MENU' && (
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center bg-[#f3f9ff]/25 px-4 text-center dark:bg-[#081226]/35">
              <div className="pointer-events-auto max-w-sm rounded-2xl border border-[#f5df9c]/75 bg-white/88 px-6 py-5 shadow-lg backdrop-blur-md dark:border-[#f5df9c]/35 dark:bg-[#0b162e]/88">
                <p className="inline-flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-[0.2em] text-[#8a641c] dark:text-[#f5df9c]">
                  <Sparkles className="h-3.5 w-3.5" />
                  Gentle Lagoon Game
                </p>
                <h3 className="font-display mt-1 text-3xl font-medium text-[#131f38] dark:text-[#f8f1dc]">
                  Hippo Lagoon Catch
                </h3>
                <p className="mt-1.5 text-xs text-[#42567a] dark:text-[#b2c2e0]">
                  Catch drifting watermelons, mangoes, tulips, lotuses & golden melons!
                </p>
                <button
                  type="button"
                  onClick={startGame}
                  className="mt-4 inline-flex cursor-pointer items-center gap-2 rounded-xl border border-[#b6892b]/65 bg-[#fef9e7] px-5 py-2 text-xs font-semibold text-[#131f38] shadow-xs transition-transform hover:scale-[1.03] dark:border-[#f5df9c]/50 dark:bg-[#16294f] dark:text-[#fff3cf]"
                >
                  <Play className="h-3.5 w-3.5 fill-current" />
                  <span>Play</span>
                </button>
              </div>
            </div>
          )}

          {phase === 'PAUSED' && (
            <div className="absolute inset-0 flex items-center justify-center bg-[#081226]/35 backdrop-blur-[2px]">
              <div className="rounded-2xl border border-[#f5df9c]/60 bg-white/92 px-6 py-5 text-center shadow-lg dark:bg-[#0b162e]/92">
                <p className="font-display text-2xl font-medium text-[#131f38] dark:text-[#f8f1dc]">
                  Lagoon Paused
                </p>
                <button
                  type="button"
                  onClick={togglePause}
                  className="mt-3 inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-[#b6892b]/65 bg-[#fef9e7] px-4 py-2 text-xs font-semibold text-[#131f38] dark:border-[#f5df9c]/50 dark:bg-[#16294f] dark:text-[#fff3cf]"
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
                inputRef.current.pointerX = null;
                inputRef.current.left = true;
              }}
              onPointerUp={() => {
                inputRef.current.left = false;
              }}
              onPointerCancel={() => {
                inputRef.current.left = false;
              }}
              className="flex-1 rounded-xl border border-[#c6a154]/45 bg-white/80 py-2.5 text-xs font-medium text-[#131f38] dark:border-[#f5df9c]/35 dark:bg-[#0b162e]/85 dark:text-[#f8f1dc]"
            >
              Left
            </button>
            <button
              type="button"
              onPointerDown={() => {
                inputRef.current.dashQueued = true;
              }}
              className="flex-1 rounded-xl border border-[#b6892b]/60 bg-[#fef9e7] py-2.5 text-xs font-semibold text-[#131f38] dark:border-[#f5df9c]/45 dark:bg-[#16294f] dark:text-[#fff3cf]"
            >
              Splash Dash
            </button>
            <button
              type="button"
              onPointerDown={() => {
                inputRef.current.pointerX = null;
                inputRef.current.right = true;
              }}
              onPointerUp={() => {
                inputRef.current.right = false;
              }}
              onPointerCancel={() => {
                inputRef.current.right = false;
              }}
              className="flex-1 rounded-xl border border-[#c6a154]/45 bg-white/80 py-2.5 text-xs font-medium text-[#131f38] dark:border-[#f5df9c]/35 dark:bg-[#0b162e]/85 dark:text-[#f8f1dc]"
            >
              Right
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
