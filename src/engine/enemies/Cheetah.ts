import { sampleAnimalCycle } from './AnimalAnimation';
import { registerAnimalSpritePack } from './AnimalSpriteCache';
import * as THREE from 'three';
import type { GameContext } from '../core/Context';
import type { HitInfo, HitResult } from '../combat/types';
import { emptyResult } from '../combat/types';
import type { EnemyTarget } from './Enemy';
import type { Boar27Pack } from './Boar';
import {
  ANIMAL_PPU,
  BasePixelAnimal,
  angleDiff,
  build27Pack,
  sdCapsule,
  sdEllipsoid,
  smin,
  type ColorShaper,
  type SdfEvaluator,
} from './Animals';
import { CharacterMotor } from '../physics/CharacterMotor';
import { damp, rand } from '../core/math';

function pickCycle<T>(frames: readonly T[], idx: number): T {
  return sampleAnimalCycle(frames, idx);
}

// ============================================================================
// GUEPARDO (Realistic African Cheetah) — 72×52 @ ANIMAL_PPU
// ============================================================================
export type CheetahPoseName =
  | 'idle0' | 'idle1' | 'idle2'
  | 'walk0' | 'walk1' | 'walk2' | 'walk3' | 'walk4' | 'walk5'
  | 'sprint0' | 'sprint1' | 'sprint2' | 'sprint3' | 'sprint4' | 'sprint5';

export const CHEETAH_PW = 72;
export const CHEETAH_PH = 52;
export const CHEETAH_W = CHEETAH_PW / ANIMAL_PPU;
export const CHEETAH_H = CHEETAH_PH / ANIMAL_PPU;

/** Realistic savanna pale-ochre/warm-tan coat, rich dorsal ochre, cream-white underbelly, jet-black spots & tear marks, golden-amber eyes. */
const CHEETAH_PAL: Record<string, [number, number, number]> = {
  k:  [0x13, 0x0f, 0x0c], // jet-black outline, solid spots, malar tear marks, tail bands, nose, pupil
  k1: [0x2e, 0x23, 0x1a], // dark charcoal-brown ear back edge / claw tips / deep crease
  d0: [0x6d, 0x4a, 0x24], // deep warm-ochre dorsal shadow
  d1: [0x98, 0x6b, 0x35], // rich golden-ochre dorsal mid-shadow & nape mantle
  d2: [0xbf, 0x8c, 0x48], // warm ochre dorsal back
  g0: [0x7c, 0x5c, 0x35], // deep savanna-tan shadow
  g1: [0xa6, 0x80, 0x4c], // shaded tawny-buff flank
  g2: [0xcb, 0xa3, 0x65], // natural pale-ochre / warm-tan midtone
  g3: [0xe0, 0xc0, 0x86], // sunlit pale-ochre savanna coat
  g4: [0xef, 0xd9, 0xa8], // sunlit dorsal rim highlight
  c0: [0xc2, 0xb4, 0x9c], // warm cream belly / inner-leg shadow
  c1: [0xe2, 0xd8, 0xc4], // soft cream midtone
  W:  [0xf6, 0xf1, 0xe4], // crisp cream-white throat, chest, belly, chin, tail tip & eye glint
  e0: [0xa6, 0x66, 0x16], // warm golden-amber iris shadow
  e1: [0xe8, 0xa4, 0x28], // vivid golden-amber eye
};

/** Fast deterministic 3D integer hash in [0, 1] for organic non-grid cheetah spots. */
function spotHash3(x: number, y: number, z: number): number {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(z, 2147483647)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177) | 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

/**
 * 3D cellular organic cheetah spot test (checks nearest 2×2×2 hashed cells).
 * Eliminates 2D grid artifacts and produces variably sized, natural solid black spots.
 */
function isOrganicCheetahSpot(px: number, py: number, pz: number, cellS: number, baseR: number): boolean {
  const sx = px / cellS;
  const sy = py / cellS;
  const sz = pz / cellS;
  const ix = Math.floor(sx - 0.5);
  const iy = Math.floor(sy - 0.5);
  const iz = Math.floor(sz - 0.5);

  for (let ox = 0; ox <= 1; ox++) {
    const cx = ix + ox;
    for (let oy = 0; oy <= 1; oy++) {
      const cy = iy + oy;
      for (let oz = 0; oz <= 1; oz++) {
        const cz = iz + oz;
        const jx = cx + 0.14 + spotHash3(cx, cy, cz) * 0.72;
        const jy = cy + 0.14 + spotHash3(cx + 19, cy + 37, cz + 71) * 0.72;
        const jz = cz + 0.14 + spotHash3(cx + 53, cy + 11, cz + 97) * 0.72;
        const sizeMul = 0.74 + spotHash3(cx + 83, cy + 29, cz + 41) * 0.50;
        const r = baseR * sizeMul;
        const dx = sx - jx;
        const dy = (sy - jy) * 1.08;
        const dz = (sz - jz) * 0.92;
        if (dx * dx + dy * dy + dz * dz < r * r) {
          return true;
        }
      }
    }
  }
  return false;
}

interface CheetahPose {
  bodyY: number;
  spineFlex: number;
  headY: number;
  headZ: number;
  headPitch: number;
  flSwing: number;
  flLift: number;
  frSwing: number;
  frLift: number;
  blSwing: number;
  blLift: number;
  brSwing: number;
  brLift: number;
  tailLift: number;
  tailSway: number;
  tailStraight: number;
}

const CHEETAH_POSES: Record<CheetahPoseName, CheetahPose> = {
  // Noble poised alert idle
  idle0: {
    bodyY: 0.0, spineFlex: 0.0, headY: 0.0, headZ: 0.0, headPitch: 0.02,
    flSwing: 0.02, flLift: 0.0, frSwing: -0.02, frLift: 0.0,
    blSwing: -0.02, blLift: 0.0, brSwing: 0.02, brLift: 0.0,
    tailLift: -0.06, tailSway: 0.06, tailStraight: 0.0,
  },
  idle1: {
    bodyY: 0.014, spineFlex: 0.0, headY: 0.02, headZ: 0.01, headPitch: 0.06,
    flSwing: 0.02, flLift: 0.0, frSwing: -0.02, frLift: 0.0,
    blSwing: -0.02, blLift: 0.0, brSwing: 0.02, brLift: 0.0,
    tailLift: 0.02, tailSway: 0.14, tailStraight: 0.0,
  },
  idle2: {
    bodyY: -0.01, spineFlex: 0.0, headY: -0.01, headZ: 0.015, headPitch: -0.03,
    flSwing: 0.02, flLift: 0.0, frSwing: -0.02, frLift: 0.0,
    blSwing: -0.02, blLift: 0.0, brSwing: 0.02, brLift: 0.0,
    tailLift: -0.09, tailSway: -0.14, tailStraight: 0.0,
  },

  // 6-frame graceful long-legged stalking stride
  walk0: {
    bodyY: -0.015, spineFlex: 0.0, headY: -0.025, headZ: 0.04, headPitch: -0.03,
    flSwing: 0.24, flLift: 0.14, frSwing: -0.18, frLift: 0.0,
    blSwing: -0.20, blLift: 0.0, brSwing: 0.20, brLift: 0.12,
    tailLift: -0.04, tailSway: 0.08, tailStraight: 0.25,
  },
  walk1: {
    bodyY: 0.005, spineFlex: 0.0, headY: -0.015, headZ: 0.05, headPitch: -0.02,
    flSwing: 0.12, flLift: 0.04, frSwing: -0.06, frLift: 0.08,
    blSwing: -0.08, blLift: 0.08, brSwing: 0.10, brLift: 0.04,
    tailLift: -0.02, tailSway: 0.03, tailStraight: 0.25,
  },
  walk2: {
    bodyY: -0.025, spineFlex: 0.0, headY: -0.035, headZ: 0.04, headPitch: -0.04,
    flSwing: -0.05, flLift: 0.0, frSwing: 0.12, frLift: 0.16,
    blSwing: 0.10, blLift: 0.14, brSwing: -0.05, brLift: 0.0,
    tailLift: -0.06, tailSway: -0.04, tailStraight: 0.25,
  },
  walk3: {
    bodyY: -0.015, spineFlex: 0.0, headY: -0.025, headZ: 0.04, headPitch: -0.03,
    flSwing: -0.18, flLift: 0.0, frSwing: 0.24, frLift: 0.14,
    blSwing: 0.20, blLift: 0.12, brSwing: -0.20, brLift: 0.0,
    tailLift: -0.04, tailSway: -0.08, tailStraight: 0.25,
  },
  walk4: {
    bodyY: 0.005, spineFlex: 0.0, headY: -0.015, headZ: 0.05, headPitch: -0.02,
    flSwing: -0.06, flLift: 0.08, frSwing: 0.12, frLift: 0.04,
    blSwing: 0.10, blLift: 0.04, brSwing: -0.08, brLift: 0.08,
    tailLift: -0.02, tailSway: -0.03, tailStraight: 0.25,
  },
  walk5: {
    bodyY: -0.025, spineFlex: 0.0, headY: -0.035, headZ: 0.04, headPitch: -0.04,
    flSwing: 0.12, flLift: 0.16, frSwing: -0.05, frLift: 0.0,
    blSwing: -0.05, blLift: 0.0, brSwing: 0.10, brLift: 0.14,
    tailLift: -0.06, tailSway: 0.04, tailStraight: 0.25,
  },

  // 6-frame full-extension high-speed cheetah gallop with long tail streaming straight behind
  sprint0: {
    bodyY: -0.03, spineFlex: 0.07, headY: -0.05, headZ: 0.08, headPitch: -0.06,
    flSwing: -0.22, flLift: 0.18, frSwing: -0.30, frLift: 0.08,
    blSwing: 0.34, blLift: 0.26, brSwing: 0.24, brLift: 0.16,
    tailLift: 0.14, tailSway: -0.03, tailStraight: 0.95,
  },
  sprint1: {
    bodyY: 0.04, spineFlex: -0.04, headY: -0.06, headZ: 0.12, headPitch: -0.08,
    flSwing: 0.28, flLift: 0.36, frSwing: 0.16, frLift: 0.24,
    blSwing: -0.24, blLift: 0.14, brSwing: -0.34, brLift: 0.24,
    tailLift: 0.18, tailSway: 0.0, tailStraight: 1.0,
  },
  sprint2: {
    bodyY: 0.07, spineFlex: -0.08, headY: -0.07, headZ: 0.15, headPitch: -0.10,
    flSwing: 0.46, flLift: 0.46, frSwing: 0.36, frLift: 0.36,
    blSwing: -0.42, blLift: 0.42, brSwing: -0.34, brLift: 0.32,
    tailLift: 0.20, tailSway: 0.02, tailStraight: 1.0,
  },
  sprint3: {
    bodyY: 0.02, spineFlex: -0.02, headY: -0.06, headZ: 0.12, headPitch: -0.08,
    flSwing: 0.34, flLift: 0.12, frSwing: 0.40, frLift: 0.28,
    blSwing: -0.22, blLift: 0.30, brSwing: -0.12, brLift: 0.18,
    tailLift: 0.16, tailSway: 0.02, tailStraight: 0.95,
  },
  sprint4: {
    bodyY: -0.04, spineFlex: 0.05, headY: -0.05, headZ: 0.09, headPitch: -0.05,
    flSwing: 0.06, flLift: 0.0, frSwing: 0.16, frLift: 0.05,
    blSwing: 0.18, blLift: 0.24, brSwing: 0.28, brLift: 0.32,
    tailLift: 0.12, tailSway: 0.0, tailStraight: 0.90,
  },
  sprint5: {
    bodyY: -0.05, spineFlex: 0.08, headY: -0.05, headZ: 0.07, headPitch: -0.04,
    flSwing: -0.28, flLift: 0.24, frSwing: -0.14, frLift: 0.10,
    blSwing: 0.36, blLift: 0.14, brSwing: 0.26, brLift: 0.06,
    tailLift: 0.10, tailSway: -0.02, tailStraight: 0.90,
  },
};

const cheetahCache = new Map<CheetahPoseName, Boar27Pack>();
function buildCheetahPosePack(pose: CheetahPoseName): Boar27Pack {
  let pack = cheetahCache.get(pose);
  if (!pack) {
    const P = CHEETAH_POSES[pose];
    const by = P.bodyY;
    const hPivotY = 0.36 + by + P.headY;
    const hPivotZ = 0.63 + P.headZ;
    const cosP = Math.cos(P.headPitch);
    const sinP = Math.sin(P.headPitch);

    const evalFn: SdfEvaluator = (x, y, z) => {
      // 1. Iconic greyhound-feline anatomy: deep narrow ribcage, dramatically tucked athletic abdomen,
      //    sculpted high shoulder blades (scapulae), bony hip crests, slender arched neck & dorsal nape mantle
      const chest = sdEllipsoid(x, y, z, 0, 0.05 + by, 0.33, 0.130, 0.184, 0.232);
      const brisket = sdEllipsoid(x, y, z, 0, -0.068 + by, 0.37, 0.090, 0.088, 0.132);
      const scapulaL = sdEllipsoid(x, y, z, -0.074, 0.188 + by + P.flLift * 0.12, 0.30 + P.flSwing * 0.11, 0.062, 0.096, 0.136);
      const scapulaR = sdEllipsoid(x, y, z,  0.074, 0.188 + by + P.frLift * 0.12, 0.30 + P.frSwing * 0.11, 0.062, 0.096, 0.136);
      const spine = sdCapsule(x, y, z, 0, 0.195 + by, 0.24, 0, 0.175 + by + P.spineFlex * 1.1, -0.22, 0.056, 0.062);
      const waist = sdEllipsoid(x, y, z, 0, 0.128 + by + P.spineFlex * 1.2, 0.01, 0.082, 0.092, 0.235);
      const rump = sdEllipsoid(x, y, z, 0, 0.105 + by, -0.25, 0.126, 0.138, 0.192);
      const hipL = sdEllipsoid(x, y, z, -0.082, 0.168 + by, -0.21, 0.050, 0.068, 0.094);
      const hipR = sdEllipsoid(x, y, z,  0.082, 0.168 + by, -0.21, 0.050, 0.068, 0.094);

      const neckMidY = 0.255 + by + P.headY * 0.5;
      const neckMidZ = 0.54 + P.headZ * 0.5;
      const neckLow = sdCapsule(x, y, z, 0, 0.135 + by, 0.42, 0, neckMidY, neckMidZ, 0.086, 0.068);
      const neckHigh = sdCapsule(x, y, z, 0, neckMidY, neckMidZ, 0, hPivotY - 0.016, hPivotZ - 0.028, 0.068, 0.058);
      const neck = smin(neckLow, neckHigh, 0.040);
      const napeMantle = sdCapsule(x, y, z, 0, 0.226 + by, 0.31, 0, hPivotY + 0.036, hPivotZ - 0.068, 0.036, 0.026);

      let fur = smin(chest, brisket, 0.050);
      fur = smin(fur, Math.min(scapulaL, scapulaR), 0.048);
      fur = smin(fur, spine, 0.045);
      fur = smin(fur, waist, 0.068);
      fur = smin(fur, rump, 0.072);
      fur = smin(fur, Math.min(hipL, hipR), 0.044);
      fur = smin(fur, neck, 0.058);
      fur = smin(fur, napeMantle, 0.032);

      // 2. Small, sleek, rounded cheetah skull with wide cheekbones, short feline muzzle & high-set rounded ears
      const dy = y - hPivotY;
      const dz = z - hPivotZ;
      const lx = x;
      const lz = dz * cosP + dy * sinP;
      const ly = -dz * sinP + dy * cosP;

      const skull = sdEllipsoid(lx, ly, lz, 0, 0.018, 0.008, 0.092, 0.090, 0.104);
      const cheekL = sdEllipsoid(lx, ly, lz, -0.058, -0.008, 0.042, 0.042, 0.040, 0.046);
      const cheekR = sdEllipsoid(lx, ly, lz,  0.058, -0.008, 0.042, 0.042, 0.040, 0.046);
      const muzzle = sdCapsule(lx, ly, lz, 0, -0.012, 0.055, 0, -0.024, 0.146, 0.050, 0.037);
      const chin = sdEllipsoid(lx, ly, lz, 0, -0.048, 0.112, 0.032, 0.022, 0.040);
      const earL = sdEllipsoid(lx, ly, lz, -0.074, 0.092, -0.018, 0.031, 0.034, 0.022);
      const earR = sdEllipsoid(lx, ly, lz,  0.074, 0.092, -0.018, 0.031, 0.034, 0.022);

      let headD = smin(skull, Math.min(cheekL, cheekR), 0.024);
      headD = smin(headD, muzzle, 0.024);
      headD = smin(headD, chin, 0.018);
      headD = smin(headD, Math.min(earL, earR), 0.014);
      fur = smin(fur, headD, 0.038);

      // 3. Long, lean, high-set legs with sculpted tendons/hocks, slender ankles & semi-retractable claw paws
      let claws = 999;
      const frontLeg = (sx: number, swing: number, lift: number) => {
        const shY = 0.06 + by, shZ = 0.35;
        const elY = -0.22 + by * 0.45 + lift * 0.18;
        const elZ = 0.27 + swing * 0.50;
        const wrY = -0.47 + lift * 0.30;
        const wrZ = 0.33 + swing * 0.94;
        const pwY = -0.62 + lift * 0.36;
        const pwZ = 0.36 + swing * 1.12;
        const upper = sdCapsule(x, y, z, sx, shY, shZ, sx, elY, elZ, 0.056, 0.033);
        const forearm = sdCapsule(x, y, z, sx, elY, elZ, sx, wrY, wrZ, 0.032, 0.022);
        const pastern = sdCapsule(x, y, z, sx, wrY, wrZ, sx, pwY, pwZ, 0.022, 0.020);
        const paw = sdEllipsoid(x, y, z, sx, pwY - 0.008, pwZ + 0.036, 0.035, 0.022, 0.054);
        const clawTip = sdEllipsoid(x, y, z, sx, pwY - 0.014, pwZ + 0.088, 0.024, 0.012, 0.016);
        claws = Math.min(claws, clawTip);
        return smin(smin(upper, forearm, 0.018), smin(pastern, paw, 0.014), 0.015);
      };
      const hindLeg = (sx: number, swing: number, lift: number) => {
        const hipY = 0.07 + by, hipZ = -0.22;
        const thigh = sdEllipsoid(x, y, z, sx * 1.02, 0.015 + by, -0.22 + swing * 0.15, 0.066, 0.124, 0.106);
        const hkY = -0.25 + by * 0.45 + lift * 0.18;
        const hkZ = -0.39 + (swing < 0 ? swing * 0.38 : swing * 0.65);
        const pwY = -0.62 + lift * 0.36;
        const pwZ = -0.27 + (swing < 0 ? swing * 1.24 : swing * 0.94);
        const gaskin = sdCapsule(x, y, z, sx, hipY, hipZ, sx, hkY, hkZ, 0.060, 0.029);
        const hock = sdEllipsoid(x, y, z, sx, hkY + 0.010, hkZ - 0.022, 0.023, 0.028, 0.028);
        const cannon = sdCapsule(x, y, z, sx, hkY, hkZ, sx, pwY, pwZ, 0.027, 0.020);
        const paw = sdEllipsoid(x, y, z, sx, pwY - 0.008, pwZ + 0.036, 0.035, 0.022, 0.054);
        const clawTip = sdEllipsoid(x, y, z, sx, pwY - 0.014, pwZ + 0.088, 0.024, 0.012, 0.016);
        claws = Math.min(claws, clawTip);
        return smin(smin(thigh, gaskin, 0.024), smin(smin(hock, cannon, 0.014), paw, 0.014), 0.018);
      };

      const legs = Math.min(
        Math.min(frontLeg(-0.102, P.flSwing, P.flLift), frontLeg(0.102, P.frSwing, P.frLift)),
        Math.min(hindLeg(-0.108, P.blSwing, P.blLift), hindLeg(0.108, P.brSwing, P.brLift)),
      );
      fur = smin(fur, legs, 0.028);

      // 4. Long, thick rudder tail: graceful S-sweep at idle, streaming straight counterbalance in sprint
      const drop = (1.0 - P.tailStraight) * 0.24;
      const t1X = P.tailSway * 0.32;
      const t1Y = 0.06 + by * 0.5 - drop * 0.85 + P.tailLift * 0.42;
      const t1Z = -0.63;
      const t2X = P.tailSway * 0.82;
      const t2Y = 0.06 - drop * 0.72 + P.tailLift * 0.82;
      const t2Z = -0.90;
      const t3X = P.tailSway * 1.12;
      const t3Y = 0.11 - drop * 0.15 + P.tailLift * 1.05;
      const t3Z = -1.11 - P.tailStraight * 0.04;
      const tail1 = sdCapsule(x, y, z, 0, 0.11 + by, -0.38, t1X, t1Y, t1Z, 0.036, 0.034);
      const tail2 = sdCapsule(x, y, z, t1X, t1Y, t1Z, t2X, t2Y, t2Z, 0.033, 0.031);
      const tail3 = sdCapsule(x, y, z, t2X, t2Y, t2Z, t3X, t3Y, t3Z, 0.030, 0.027);
      const tailD = smin(smin(tail1, tail2, 0.024), tail3, 0.022);
      fur = smin(fur, tailD, 0.030);

      // 5. Predatory dark-rimmed golden-amber eyes & crisp black feline nose
      const eyeRimL = sdEllipsoid(lx, ly, lz, -0.054, 0.028, 0.088, 0.028, 0.023, 0.022);
      const eyeRimR = sdEllipsoid(lx, ly, lz,  0.054, 0.028, 0.088, 0.028, 0.023, 0.022);
      const eyeRims = Math.min(eyeRimL, eyeRimR);

      const eyeL = sdEllipsoid(lx, ly, lz, -0.054, 0.028, 0.097, 0.022, 0.018, 0.018);
      const eyeR = sdEllipsoid(lx, ly, lz,  0.054, 0.028, 0.097, 0.022, 0.018, 0.018);
      const eyes = Math.min(eyeL, eyeR);
      const nose = sdEllipsoid(lx, ly, lz, 0, -0.015, 0.178, 0.025, 0.018, 0.019);

      let d = fur, mat = 'fur';
      if (napeMantle < fur + 0.005 && y > 0.19 + by && z > 0.25 && z < hPivotZ - 0.03) mat = 'nape';
      if (tailD < fur + 0.006 && z < -0.40) mat = 'tail';
      if (claws < d) { d = claws; mat = 'claw'; }
      if (eyeRims < d) { d = eyeRims; mat = 'eyeRim'; }
      if (eyes < d) { d = eyes; mat = 'eye'; }
      if (nose < d) { d = nose; mat = 'nose'; }
      return { d, mat };
    };

    const shadeFn: ColorShaper = (mat, shade, x, y, z) => {
      if (mat === 'nose' || mat === 'eyeRim') return 'k';
      if (mat === 'claw') return shade > 0.45 ? 'k1' : 'k';
      if (mat === 'eye') {
        const dy = y - hPivotY;
        const dz = z - hPivotZ;
        const ly = -dz * sinP + dy * cosP;
        if (ly > 0.034 && Math.abs(x) > 0.051) return 'W';
        if (Math.abs(Math.abs(x) - 0.054) < 0.011 && Math.abs(ly - 0.028) < 0.011) return 'k';
        return shade > 0.42 ? 'e1' : 'e0';
      }

      // Long rudder tail: organic spots near base, bold black rings along distal half, crisp white tip
      if (mat === 'tail') {
        if (z < -1.01) return shade > 0.56 ? 'W' : shade > 0.28 ? 'c1' : 'c0';
        if (z < -0.66) {
          const band = Math.floor((-z - 0.66) / 0.072);
          if (band % 2 === 0) return 'k';
          return shade > 0.60 ? 'g3' : shade > 0.34 ? 'g2' : 'g1';
        }
        if (isOrganicCheetahSpot(x, y, z, 0.092, 0.28)) return 'k';
        return shade > 0.72 ? 'g3' : shade > 0.42 ? 'g2' : 'g1';
      }

      // Bristly dorsal nape mantle along neck crest
      if (mat === 'nape') {
        if (isOrganicCheetahSpot(x, y, z, 0.082, 0.24)) return 'k';
        const bristle = Math.sin(z * 58 + y * 36) * 0.06;
        const s = shade + bristle;
        return s > 0.72 ? 'g3' : s > 0.46 ? 'd2' : s > 0.24 ? 'd1' : 'd0';
      }

      // Head & Face: unmistakable bold jet-black malar tear marks, black ear backs w/ buff spot, cream muzzle/chin
      const dy = y - hPivotY;
      const dz = z - hPivotZ;
      const lz = dz * cosP + dy * sinP;
      const ly = -dz * sinP + dy * cosP;
      if (dz > -0.10 && ly > -0.12 && lz > -0.07) {
        // Bold curved jet-black malar tear stripes from inner eye corners down sides of nose to mouth
        const tTear = Math.max(0, Math.min(1, (0.022 - ly) / 0.068));
        const tearX = 0.034 + tTear * 0.015;
        if (lz > 0.066 && ly < 0.024 && ly > -0.054 && Math.abs(Math.abs(x) - tearX) < 0.021) {
          return 'k';
        }
        // Crisp dark feline upper-lip line under nose
        if (lz > 0.132 && ly < -0.030 && ly > -0.048 && Math.abs(x) < 0.048) {
          return 'k';
        }
        // High-set rounded ears: jet-black backs with authentic pale buff outer spot, soft cream inner ear
        if (ly > 0.070 && Math.abs(x) > 0.046) {
          if (lz < -0.014) {
            if (Math.abs(x) > 0.078 && ly < 0.098) return shade > 0.45 ? 'g3' : 'g2';
            return shade > 0.65 ? 'k1' : 'k';
          }
          if (lz > -0.008 && Math.abs(x) > 0.060 && ly < 0.102) {
            return shade > 0.42 ? 'c1' : 'c0';
          }
        }
        // Pale cream-white chin & lower muzzle pads
        if (ly < -0.026 && lz > 0.035) {
          return shade > 0.56 ? 'W' : shade > 0.30 ? 'c1' : 'c0';
        }
        // Fine forehead & upper cheek spots
        if (ly > 0.026 && lz < 0.072 && isOrganicCheetahSpot(x, ly, lz, 0.066, 0.22)) {
          return 'k';
        }
      }

      // Pure cream-white throat, chest front, tucked underbelly & inner legs
      const isBelly = y < -0.035 + by && Math.abs(x) < 0.098 && z > -0.26 && z < 0.44;
      const isTuckedBelly = y < 0.065 + by + P.spineFlex * 1.1 && Math.abs(x) < 0.072 && z > -0.18 && z < 0.16;
      const isThroatChest = z > 0.38 && z < 0.58 && y < 0.24 + by && y > -0.12 + by && Math.abs(x) < 0.074;
      const isInnerLeg = y < -0.14 + by && y > -0.58 && Math.abs(x) < 0.088;
      if (isBelly || isTuckedBelly || isThroatChest || isInnerLeg) {
        return shade > 0.58 ? 'W' : shade > 0.30 ? 'c1' : 'c0';
      }

      // Organic 3D variably-sized solid black cheetah spots:
      // bolder spots along back & flanks; finer denser spots on neck, shoulders & legs
      if (z > -0.44 && z < 0.58 && y > -0.49) {
        const isFineZone = z > 0.36 || y < -0.12 + by;
        const cellS = isFineZone ? 0.086 : 0.114;
        const baseR = isFineZone ? 0.24 : 0.275;
        if (isOrganicCheetahSpot(x, y, z, cellS, baseR)) {
          return 'k';
        }
      }

      // Dorsal-to-flank savanna coat shading: richer warm ochre along spine/back, pale golden-tan on flanks
      const isDorsal = y > 0.13 + by && Math.abs(x) < 0.105 && z > -0.36 && z < 0.52;
      const grain = Math.sin(x * 26 + z * 20) * 0.022;
      const s = shade + grain;
      if (isDorsal) {
        return s > 0.85 ? 'g4' : s > 0.64 ? 'g3' : s > 0.40 ? 'd2' : s > 0.20 ? 'd1' : 'd0';
      }
      return s > 0.84 ? 'g4' : s > 0.60 ? 'g3' : s > 0.36 ? 'g2' : s > 0.16 ? 'g1' : 'g0';
    };

    pack = build27Pack(CHEETAH_PW, CHEETAH_PH, 1.24, 0.89, CHEETAH_PAL, evalFn, shadeFn);
    cheetahCache.set(pose, pack);
  }
  return pack;
}

export function getCheetahPosePack(...args: Parameters<typeof buildCheetahPosePack>): ReturnType<typeof buildCheetahPosePack> {
  return registerAnimalSpritePack(buildCheetahPosePack(...args), { module: './Cheetah.ts', factory: 'getCheetahPosePack', args }, buildCheetahPosePack);
}

// ============================================================================
// INSTÂNCIA NA ARENA (Cheetah)
// ============================================================================
const CHEETAH_IDLE: readonly CheetahPoseName[] = ['idle0', 'idle1', 'idle0', 'idle2'];
const CHEETAH_WALK: readonly CheetahPoseName[] = ['walk0', 'walk1', 'walk2', 'walk3', 'walk4', 'walk5'];
const CHEETAH_SPRINT: readonly CheetahPoseName[] = ['sprint0', 'sprint1', 'sprint2', 'sprint3', 'sprint4', 'sprint5'];

/**
 * Cheetah: stalks gracefully and bursts into high-speed sprints across the arena.
 */
export class Cheetah extends BasePixelAnimal {
  private readonly motor: CharacterMotor;
  get position() { return this.motor.position; }
  private get vel() { return this.motor.velocity; }
  private readonly home = new THREE.Vector3();
  private state: 'idle' | 'walk' | 'sprint' = 'idle';
  private stateT = 0;
  private stateDur = rand(1.4, 2.6);
  private targetYaw = rand(0, Math.PI * 2);
  private gaitPhase = rand(0, Math.PI * 2);

  constructor(ctx: GameContext, pos: THREE.Vector3) {
    super(ctx, getCheetahPosePack('idle0').getView(2, 0)!, CHEETAH_PW, CHEETAH_PH, CHEETAH_W, CHEETAH_H, 'CheetahBillboard');
    this.hp = 65;
    this.maxHp = 65;
    this.motor = new CharacterMotor(ctx.physics);
    this.bindAnimalMotor(this.motor);
    this.motor.radius = 0.44;
    this.motor.height = 0.86;
    this.motor.teleport(pos);
    this.home.copy(pos);
    this.hurtboxes.push({ a: new THREE.Vector3(), b: new THREE.Vector3(), radius: 0.48, tag: 'body', enabled: true });
    this.syncHurtbox();
  }

  center(out: THREE.Vector3): THREE.Vector3 {
    return out.set(this.position.x, this.position.y + 0.44, this.position.z);
  }

  private syncHurtbox() {
    this.hurtboxes[0].a.set(this.position.x, this.position.y + 0.22, this.position.z);
    this.hurtboxes[0].b.set(this.position.x, this.position.y + 0.64, this.position.z);
    this.hurtboxes[0].enabled = this.alive;
    this.stickRoot.position.set(this.position.x, this.position.y + 0.44, this.position.z);
    this.stickRoot.rotation.y = this.facing;
  }

  receiveHit(hit: HitInfo): HitResult {
    const res = emptyResult('flesh');
    if (!this.alive) { res.ignored = true; return res; }
    this.hp = Math.max(0, this.hp - hit.damage);
    res.damage = hit.damage;
    this.flash = 1.0;
    this.vel.x += hit.dir.x * 4.5;
    this.vel.z += hit.dir.z * 4.5;
    this.vel.y = 3.2;
    if (this.hp <= 0) {
      this.alive = false;
      res.killed = true;
    } else {
      this.state = 'sprint';
      this.stateT = 0;
      this.stateDur = 2.4;
      this.targetYaw = Math.atan2(hit.dir.x, hit.dir.z);
    }
    return res;
  }

  update(dt: number, target: EnemyTarget | null, camera: THREE.Camera, drawingBufferSize?: THREE.Vector2) {
    if (dt > 0) {
      this.stateT += dt;
      this.flash = Math.max(0, this.flash - dt * 4.5);

      if (!this.alive) {
        this.deadT += dt;
        this.vel.x = damp(this.vel.x, 0, 6, dt);
        this.vel.z = damp(this.vel.z, 0, 6, dt);
        this.vel.y -= 20 * dt;
        this.motor.update(dt);
      } else {
        const dist = target && target.alive
          ? Math.hypot(target.position.x - this.position.x, target.position.z - this.position.z)
          : 999;

        let speed = 0;
        if (dist < 3.4 && this.state !== 'sprint') {
          this.state = 'sprint';
          this.stateT = 0;
          this.stateDur = 2.2;
          if (target) {
            this.targetYaw = Math.atan2(this.position.x - target.position.x, this.position.z - target.position.z);
          }
        }

        if (this.state === 'idle') {
          if (this.stateT >= this.stateDur) {
            this.state = Math.random() < 0.72 ? 'walk' : 'sprint';
            this.stateT = 0;
            this.stateDur = this.state === 'sprint' ? rand(1.4, 2.2) : rand(2.0, 3.6);
            const toHome = Math.hypot(this.home.x - this.position.x, this.home.z - this.position.z);
            this.targetYaw = toHome > 9.0
              ? Math.atan2(this.home.x - this.position.x, this.home.z - this.position.z) + rand(-0.4, 0.4)
              : this.facing + rand(-1.5, 1.5);
          }
        } else if (this.state === 'walk') {
          this.facing += angleDiff(this.facing, this.targetYaw) * Math.min(1, dt * 6);
          speed = 2.6;
          if (this.stateT >= this.stateDur) {
            this.state = 'idle';
            this.stateT = 0;
            this.stateDur = rand(1.2, 2.4);
          }
        } else if (this.state === 'sprint') {
          if (target && target.alive && dist < 4.5) {
            this.targetYaw = Math.atan2(this.position.x - target.position.x, this.position.z - target.position.z);
          }
          this.facing += angleDiff(this.facing, this.targetYaw) * Math.min(1, dt * 11);
          speed = 7.4;
          if (this.stateT >= this.stateDur && dist > 4.5) {
            this.state = 'idle';
            this.stateT = 0;
            this.stateDur = rand(1.2, 2.2);
          }
        }

        this.vel.x = damp(this.vel.x, Math.sin(this.facing) * speed, 10, dt);
        this.vel.z = damp(this.vel.z, Math.cos(this.facing) * speed, 10, dt);
        this.vel.y -= 20 * dt;
        this.motor.update(dt);

        const horiz = Math.hypot(this.vel.x, this.vel.z);
        if (horiz > 0.25 && this.motor.grounded) {
          this.gaitPhase += dt * 7.0 * (0.65 + horiz * 0.22);
        }
      }
      this.syncHurtbox();
    }

    let pose: CheetahPoseName;
    if (!this.alive) pose = 'idle0';
    else if (this.state === 'sprint') pose = pickCycle(CHEETAH_SPRINT, (this.gaitPhase / Math.PI) * 3.0);
    else if (this.state === 'walk') pose = pickCycle(CHEETAH_WALK, (this.gaitPhase / Math.PI) * 2.5);
    else pose = pickCycle(CHEETAH_IDLE, this.stateT * 2.0);

    const bob = this.alive && this.motor.grounded && (this.state === 'walk' || this.state === 'sprint')
      ? Math.abs(Math.sin(this.gaitPhase)) * (this.state === 'sprint' ? 0.05 : 0.03)
      : 0;
    const deathSink = this.alive ? 0 : Math.min(0.22, this.deadT * 0.4);
    this.renderBillboard(getCheetahPosePack(pose), this.position.y + 0.50 + bob - deathSink, camera, drawingBufferSize);
  }
}
