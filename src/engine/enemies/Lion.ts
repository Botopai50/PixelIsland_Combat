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
// LEÃO AFRICANO (Realistic Serengeti Male Lion) — 72×54 @ 56 PPU
// ============================================================================
export type LionPoseName =
  | 'idle0' | 'idle1' | 'idle2'
  | 'walk0' | 'walk1' | 'walk2' | 'walk3' | 'walk4' | 'walk5'
  | 'roar0' | 'roar1' | 'roar2'
  | 'pounce0' | 'pounce1' | 'pounce2' | 'pounce3';

export const LION_PW = 72;
export const LION_PH = 54;
export const LION_W = LION_PW / ANIMAL_PPU;
export const LION_H = LION_PH / ANIMAL_PPU;

/** Realistic Serengeti lion palette: natural sandy-tawny coat + espresso-to-ochre gradient mane. */
const LION_PAL: Record<string, [number, number, number]> = {
  k:  [0x14, 0x10, 0x0e], // 1px outline / lip line / ear-backs / eye rim / pupils
  // Dark espresso-to-amber layered mane & tail tuft
  m0: [0x1c, 0x13, 0x0e], // deep black-brown chest/lower mane & tail tuft
  m1: [0x36, 0x22, 0x15], // dark espresso-umber mane
  m2: [0x5a, 0x39, 0x20], // rich dark-chestnut mid mane
  m3: [0x82, 0x57, 0x31], // warm bronze-tawny inner mane
  m4: [0xaa, 0x7a, 0x47], // sunlit golden-brown face-framing fringe
  // Authentic sandy-tawny / wheat-ochre short feline coat
  g0: [0x6e, 0x51, 0x30], // deep tawny shadow
  g1: [0x94, 0x71, 0x45], // shaded savanna ochre
  g2: [0xb8, 0x91, 0x5c], // natural sandy-tawny midtone
  g3: [0xd4, 0xb0, 0x79], // sunlit wheat-gold coat
  g4: [0xe6, 0xc9, 0x98], // warm sun-bleached dorsal rim
  // Soft cream underbelly, chin, muzzle pads & inner legs
  c0: [0xb8, 0xa2, 0x82], // cream shadow
  c1: [0xde, 0xcf, 0xb4], // warm cream midtone
  W:  [0xf4, 0xec, 0xdc], // ivory chin, fangs & subtle eye glint
  // Realistic feline rhinarium (nose leather), amber eyes & roaring mouth
  n0: [0x2a, 0x1c, 0x1a], // dark nose base
  n1: [0x4c, 0x33, 0x30], // warm slate-rose nose bridge
  e0: [0x9a, 0x62, 0x1e], // deep amber iris shadow
  e1: [0xd4, 0x96, 0x34], // realistic warm amber-hazel eye
  r0: [0x5c, 0x18, 0x22], // deep throat shadow
  r1: [0x9c, 0x35, 0x42], // tongue & gums on roar
};

interface LionPose {
  bodyY: number;
  bodyPitch: number;
  headY: number;
  headZ: number;
  headPitch: number;
  jawOpen: number;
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
}

const LION_POSES: Record<LionPoseName, LionPose> = {
  // Regal heavy breathing & slow tail swish
  idle0: {
    bodyY: 0.0, bodyPitch: 0.0, headY: 0.0, headZ: 0.0, headPitch: 0.02, jawOpen: 0.0,
    flSwing: 0.02, flLift: 0.0, frSwing: -0.02, frLift: 0.0,
    blSwing: -0.02, blLift: 0.0, brSwing: 0.02, brLift: 0.0,
    tailLift: -0.06, tailSway: 0.05,
  },
  idle1: {
    bodyY: 0.012, bodyPitch: 0.01, headY: 0.018, headZ: 0.01, headPitch: 0.06, jawOpen: 0.0,
    flSwing: 0.02, flLift: 0.0, frSwing: -0.02, frLift: 0.0,
    blSwing: -0.02, blLift: 0.0, brSwing: 0.02, brLift: 0.0,
    tailLift: -0.02, tailSway: 0.14,
  },
  idle2: {
    bodyY: -0.010, bodyPitch: -0.01, headY: -0.012, headZ: 0.015, headPitch: -0.03, jawOpen: 0.0,
    flSwing: 0.02, flLift: 0.0, frSwing: -0.02, frLift: 0.0,
    blSwing: -0.02, blLift: 0.0, brSwing: 0.02, brLift: 0.0,
    tailLift: -0.08, tailSway: -0.14,
  },

  // 6-frame heavy, fluid big-cat savanna prowl/stride
  walk0: {
    bodyY: 0.0, bodyPitch: 0.01, headY: -0.012, headZ: 0.03, headPitch: -0.04, jawOpen: 0.0,
    flSwing: 0.24, flLift: 0.13, frSwing: -0.18, frLift: 0.0,
    blSwing: -0.20, blLift: 0.0, brSwing: 0.20, brLift: 0.11,
    tailLift: -0.06, tailSway: 0.09,
  },
  walk1: {
    bodyY: 0.018, bodyPitch: 0.02, headY: -0.002, headZ: 0.04, headPitch: -0.02, jawOpen: 0.0,
    flSwing: 0.12, flLift: 0.04, frSwing: -0.06, frLift: 0.08,
    blSwing: -0.08, blLift: 0.08, brSwing: 0.10, brLift: 0.04,
    tailLift: -0.04, tailSway: 0.04,
  },
  walk2: {
    bodyY: -0.014, bodyPitch: 0.0, headY: -0.018, headZ: 0.03, headPitch: -0.05, jawOpen: 0.0,
    flSwing: -0.05, flLift: 0.0, frSwing: 0.12, frLift: 0.14,
    blSwing: 0.10, blLift: 0.13, brSwing: -0.05, brLift: 0.0,
    tailLift: -0.08, tailSway: -0.04,
  },
  walk3: {
    bodyY: 0.0, bodyPitch: 0.01, headY: -0.012, headZ: 0.03, headPitch: -0.04, jawOpen: 0.0,
    flSwing: -0.18, flLift: 0.0, frSwing: 0.24, frLift: 0.13,
    blSwing: 0.20, blLift: 0.11, brSwing: -0.20, brLift: 0.0,
    tailLift: -0.06, tailSway: -0.09,
  },
  walk4: {
    bodyY: 0.018, bodyPitch: 0.02, headY: -0.002, headZ: 0.04, headPitch: -0.02, jawOpen: 0.0,
    flSwing: -0.06, flLift: 0.08, frSwing: 0.12, frLift: 0.04,
    blSwing: 0.10, blLift: 0.04, brSwing: -0.08, brLift: 0.08,
    tailLift: -0.04, tailSway: -0.04,
  },
  walk5: {
    bodyY: -0.014, bodyPitch: 0.0, headY: -0.018, headZ: 0.03, headPitch: -0.05, jawOpen: 0.0,
    flSwing: 0.12, flLift: 0.14, frSwing: -0.05, frLift: 0.0,
    blSwing: -0.05, blLift: 0.0, brSwing: 0.10, brLift: 0.13,
    tailLift: -0.08, tailSway: 0.04,
  },

  // 3-frame thunderous savanna roar (neck extended, head lifted, jaws wide with fangs)
  roar0: {
    bodyY: 0.005, bodyPitch: 0.03, headY: 0.04, headZ: 0.03, headPitch: 0.12, jawOpen: 0.55,
    flSwing: 0.08, flLift: 0.0, frSwing: 0.04, frLift: 0.0,
    blSwing: -0.06, blLift: 0.0, brSwing: -0.06, brLift: 0.0,
    tailLift: 0.04, tailSway: 0.10,
  },
  roar1: {
    bodyY: 0.020, bodyPitch: 0.05, headY: 0.08, headZ: 0.04, headPitch: 0.24, jawOpen: 1.0,
    flSwing: 0.10, flLift: 0.0, frSwing: 0.06, frLift: 0.0,
    blSwing: -0.08, blLift: 0.0, brSwing: -0.08, brLift: 0.0,
    tailLift: 0.12, tailSway: -0.08,
  },
  roar2: {
    bodyY: 0.012, bodyPitch: 0.04, headY: 0.05, headZ: 0.03, headPitch: 0.16, jawOpen: 0.80,
    flSwing: 0.08, flLift: 0.0, frSwing: 0.04, frLift: 0.0,
    blSwing: -0.06, blLift: 0.0, brSwing: -0.06, brLift: 0.0,
    tailLift: 0.08, tailSway: 0.08,
  },

  // 4-frame powerful ambush pounce
  pounce0: {
    bodyY: -0.11, bodyPitch: -0.08, headY: -0.11, headZ: 0.08, headPitch: -0.10, jawOpen: 0.40,
    flSwing: 0.14, flLift: 0.0, frSwing: 0.10, frLift: 0.0,
    blSwing: 0.16, blLift: 0.0, brSwing: 0.12, brLift: 0.0,
    tailLift: 0.08, tailSway: 0.14,
  },
  pounce1: {
    bodyY: 0.06, bodyPitch: 0.10, headY: -0.02, headZ: 0.11, headPitch: -0.04, jawOpen: 0.85,
    flSwing: 0.36, flLift: 0.44, frSwing: 0.28, frLift: 0.36,
    blSwing: -0.32, blLift: 0.24, brSwing: -0.26, brLift: 0.18,
    tailLift: 0.22, tailSway: 0.0,
  },
  pounce2: {
    bodyY: 0.04, bodyPitch: -0.04, headY: -0.04, headZ: 0.13, headPitch: -0.08, jawOpen: 1.0,
    flSwing: 0.42, flLift: 0.50, frSwing: 0.34, frLift: 0.42,
    blSwing: -0.36, blLift: 0.28, brSwing: -0.30, brLift: 0.22,
    tailLift: 0.26, tailSway: 0.0,
  },
  pounce3: {
    bodyY: -0.06, bodyPitch: -0.06, headY: -0.08, headZ: 0.08, headPitch: -0.08, jawOpen: 0.45,
    flSwing: 0.24, flLift: 0.04, frSwing: 0.18, frLift: 0.02,
    blSwing: -0.12, blLift: 0.16, brSwing: -0.06, brLift: 0.10,
    tailLift: 0.12, tailSway: -0.08,
  },
};

const lionCache = new Map<LionPoseName, Boar27Pack>();

function buildLionPosePack(pose: LionPoseName): Boar27Pack {
  let pack = lionCache.get(pose);
  if (!pack) {
    const P = LION_POSES[pose];
    const by = P.bodyY;
    const hPivotY = 0.21 + by + P.headY;
    const hPivotZ = 0.47 + P.headZ;
    const cosP = Math.cos(P.headPitch);
    const sinP = Math.sin(P.headPitch);
    const jawDrop = P.jawOpen * 0.125;
    const jawBack = P.jawOpen * 0.028;

    const evalFn: SdfEvaluator = (x, y, z) => {
      const py = y - z * P.bodyPitch * 0.22;

      // 1. Athletic, realistic big-cat torso: deep chest, sculpted shoulder blades, tucked loin, powerful haunches
      const chest = sdEllipsoid(x, py, z, 0, 0.03 + by, 0.21, 0.205, 0.215, 0.26);
      const scapL = sdEllipsoid(x, py, z, -0.135, 0.12 + by + P.flLift * 0.12, 0.22 + P.flSwing * 0.12, 0.085, 0.115, 0.12);
      const scapR = sdEllipsoid(x, py, z,  0.135, 0.12 + by + P.frLift * 0.12, 0.22 + P.frSwing * 0.12, 0.085, 0.115, 0.12);
      const ribBack = sdEllipsoid(x, py, z, 0, 0.07 + by, -0.04, 0.165, 0.160, 0.24);
      const loin = sdEllipsoid(x, py, z, 0, 0.075 + by, -0.22, 0.145, 0.135, 0.18);
      const rump = sdEllipsoid(x, py, z, 0, 0.055 + by, -0.39, 0.182, 0.180, 0.21);

      let body = smin(chest, Math.min(scapL, scapR), 0.06);
      body = smin(body, ribBack, 0.085);
      body = smin(body, loin, 0.08);
      body = smin(body, rump, 0.085);

      // 2. Sculpted shaggy multi-layered mane (crown crest, cheek ruffs, deep chest bib, shoulder mantle & belly fringe)
      const hy = hPivotY;
      const hz = hPivotZ;
      const maneCrown = sdEllipsoid(x, y, z, 0, hy + 0.095, hz - 0.07, 0.215, 0.195, 0.20);
      const maneCheekL = sdEllipsoid(x, y, z, -0.165, hy - 0.02, hz - 0.04, 0.125, 0.185, 0.175);
      const maneCheekR = sdEllipsoid(x, y, z,  0.165, hy - 0.02, hz - 0.04, 0.125, 0.185, 0.175);
      const maneChest = sdEllipsoid(x, y, z, 0, -0.03 + by * 0.55 + P.headY * 0.45, 0.36 + P.headZ * 0.45, 0.225, 0.235, 0.205);
      const maneMantle = sdEllipsoid(x, py, z, 0, 0.18 + by * 0.65 + P.headY * 0.35, 0.20 + P.headZ * 0.35, 0.215, 0.175, 0.24);
      const maneBellyFringe = sdCapsule(x, py, z, 0, -0.14 + by, 0.26, 0, -0.11 + by, -0.04, 0.115, 0.075);

      let maneD = smin(maneCrown, Math.min(maneCheekL, maneCheekR), 0.065);
      maneD = smin(maneD, maneChest, 0.075);
      maneD = smin(maneD, maneMantle, 0.075);
      maneD = smin(maneD, maneBellyFringe, 0.055);

      // Organic shaggy mane lock displacement so the silhouette reads as real layered hair, not a smooth sphere!
      const lockNoise =
        Math.sin(x * 26.0 + y * 14.0 - z * 18.0) * 0.011 +
        Math.cos(y * 32.0 - z * 24.0 + Math.abs(x) * 18.0) * 0.008;
      maneD += lockNoise;

      let fur = smin(body, maneD, 0.065);

      // 3. Realistic broad-bridged noble African lion head (local pitch-rotated space)
      const dy = y - hPivotY;
      const dz = z - hPivotZ;
      const lx = x;
      const lz = dz * cosP + dy * sinP;
      const ly = -dz * sinP + dy * cosP;

      const skull = sdEllipsoid(lx, ly, lz, 0, 0.025, 0.03, 0.138, 0.125, 0.150);
      // Heavy straight Roman nasal bridge + boxy lion muzzle
      const bridge = sdCapsule(lx, ly, lz, 0, 0.035, 0.08, 0, -0.005, 0.265, 0.072, 0.056);
      // Distinct whisker pads / jowls + prominent brow ridges
      const padL = sdEllipsoid(lx, ly, lz, -0.048, -0.036, 0.245, 0.052, 0.042, 0.055);
      const padR = sdEllipsoid(lx, ly, lz,  0.048, -0.036, 0.245, 0.052, 0.042, 0.055);
      const browL = sdEllipsoid(lx, ly, lz, -0.068, 0.072, 0.135, 0.048, 0.024, 0.042);
      const browR = sdEllipsoid(lx, ly, lz,  0.068, 0.072, 0.135, 0.048, 0.024, 0.042);
      const lowerJaw = sdCapsule(lx, ly, lz, 0, -0.060, 0.09, 0, -0.068 - jawDrop, 0.248 - jawBack, 0.058, 0.042);

      // Rounded feline ears peeking out of the upper mane
      const earL = sdEllipsoid(lx, ly, lz, -0.128, 0.138, -0.015, 0.046, 0.048, 0.030);
      const earR = sdEllipsoid(lx, ly, lz,  0.128, 0.138, -0.015, 0.046, 0.048, 0.030);
      const ears = Math.min(earL, earR);

      let faceD = smin(skull, bridge, 0.035);
      faceD = smin(faceD, Math.min(padL, padR), 0.028);
      faceD = smin(faceD, Math.min(browL, browR), 0.022);
      faceD = smin(faceD, lowerJaw, P.jawOpen > 0.2 ? 0.016 : 0.034);
      faceD = smin(faceD, ears, 0.018);
      fur = smin(fur, faceD, 0.04);

      // 4. Massive, anatomically jointed big-cat legs with heavy forearms, hocks & broad paws
      const frontLeg = (sx: number, swing: number, lift: number) => {
        const shY = 0.01 + by, shZ = 0.24;
        const elY = -0.24 + by * 0.45 + lift * 0.18;
        const elZ = 0.17 + swing * 0.48;
        const pwY = -0.54 + lift * 0.30;
        const pwZ = 0.25 + swing * 1.02;
        const upper = sdCapsule(x, y, z, sx, shY, shZ, sx, elY, elZ, 0.102, 0.068);
        const forearm = sdCapsule(x, y, z, sx, elY, elZ, sx, pwY, pwZ, 0.066, 0.050);
        const paw = sdEllipsoid(x, y, z, sx, pwY - 0.014, pwZ + 0.052, 0.072, 0.036, 0.082);
        return smin(smin(upper, forearm, 0.032), paw, 0.024);
      };
      const hindLeg = (sx: number, swing: number, lift: number) => {
        const hipY = 0.03 + by, hipZ = -0.36;
        const thigh = sdEllipsoid(x, y, z, sx * 1.04, -0.04 + by, -0.36 + swing * 0.16, 0.106, 0.152, 0.135);
        const hkY = -0.25 + by * 0.45 + lift * 0.18;
        const hkZ = -0.51 + (swing < 0 ? swing * 0.36 : swing * 0.62);
        const pwY = -0.54 + lift * 0.30;
        const pwZ = -0.39 + (swing < 0 ? swing * 1.18 : swing * 0.90);
        const upper = sdCapsule(x, y, z, sx, hipY, hipZ, sx, hkY, hkZ, 0.102, 0.058);
        const lower = sdCapsule(x, y, z, sx, hkY, hkZ, sx, pwY, pwZ, 0.056, 0.046);
        const paw = sdEllipsoid(x, y, z, sx, pwY - 0.014, pwZ + 0.050, 0.070, 0.036, 0.080);
        return smin(smin(thigh, upper, 0.04), smin(lower, paw, 0.024), 0.03);
      };

      const legs = Math.min(
        Math.min(frontLeg(-0.152, P.flSwing, P.flLift), frontLeg(0.152, P.frSwing, P.frLift)),
        Math.min(hindLeg(-0.158, P.blSwing, P.blLift), hindLeg(0.158, P.brSwing, P.brLift)),
      );
      fur = smin(fur, legs, 0.044);

      // 5. Natural low-sweeping feline S-curve tail ending in a spade-shaped dark hair tuft
      const t1X = P.tailSway * 0.40;
      const t1Y = -0.15 + by * 0.5 + P.tailLift * 0.45;
      const t1Z = -0.74;
      const t2X = P.tailSway;
      const t2Y = -0.10 + P.tailLift * 0.95;
      const t2Z = -1.03;
      const tail1 = sdCapsule(x, y, z, 0, 0.04 + by, -0.53, t1X, t1Y, t1Z, 0.040, 0.032);
      const tail2 = sdCapsule(x, y, z, t1X, t1Y, t1Z, t2X, t2Y, t2Z, 0.032, 0.024);
      const tailTuft = sdEllipsoid(x, y, z, t2X, t2Y + 0.01, t2Z - 0.065, 0.058, 0.050, 0.098);
      const tailD = smin(smin(tail1, tail2, 0.028), tailTuft, 0.022);
      fur = smin(fur, tailD, 0.035);

      // 6. Deep-set amber eyes with dark rim, flat triangular feline nose, roaring jaws & 4 canines
      const eyeRimL = sdEllipsoid(lx, ly, lz, -0.076, 0.044, 0.146, 0.032, 0.024, 0.024);
      const eyeRimR = sdEllipsoid(lx, ly, lz,  0.076, 0.044, 0.146, 0.032, 0.024, 0.024);
      const eyeRims = Math.min(eyeRimL, eyeRimR);

      const eyeL = sdEllipsoid(lx, ly, lz, -0.076, 0.044, 0.156, 0.024, 0.018, 0.018);
      const eyeR = sdEllipsoid(lx, ly, lz,  0.076, 0.044, 0.156, 0.024, 0.018, 0.018);
      const eyes = Math.min(eyeL, eyeR);

      const nose = sdEllipsoid(lx, ly, lz, 0, -0.008, 0.305, 0.044, 0.028, 0.030);

      let mouth = 99;
      let fangs = 99;
      if (P.jawOpen > 0.18) {
        mouth = sdEllipsoid(lx, ly, lz, 0, -0.052 - jawDrop * 0.42, 0.205, 0.054, 0.024 + jawDrop * 0.44, 0.072);
        const fUL = sdCapsule(lx, ly, lz, -0.038, -0.040, 0.248, -0.038, -0.088, 0.248, 0.013, 0.005);
        const fUR = sdCapsule(lx, ly, lz,  0.038, -0.040, 0.248,  0.038, -0.088, 0.248, 0.013, 0.005);
        const fLL = sdCapsule(lx, ly, lz, -0.030, -0.068 - jawDrop * 0.85, 0.236 - jawBack, -0.030, -0.036 - jawDrop * 0.85, 0.236 - jawBack, 0.011, 0.005);
        const fLR = sdCapsule(lx, ly, lz,  0.030, -0.068 - jawDrop * 0.85, 0.236 - jawBack,  0.030, -0.036 - jawDrop * 0.85, 0.236 - jawBack, 0.011, 0.005);
        fangs = Math.min(Math.min(fUL, fUR), Math.min(fLL, fLR));
      }

      let d = fur, mat = 'fur';
      if (maneD < fur + 0.010 && faceD > maneD + 0.006) mat = 'mane';
      if (ears < fur + 0.012 && lz < -0.015) mat = 'earBack';
      if (tailTuft < fur + 0.008 && z < -1.00) mat = 'tuft';
      if (eyeRims < d) { d = eyeRims; mat = 'eyeRim'; }
      if (eyes < d) { d = eyes; mat = 'eye'; }
      if (mouth < d) { d = mouth; mat = 'mouth'; }
      if (fangs < d) { d = fangs; mat = 'fang'; }
      if (nose < d) { d = nose; mat = 'nose'; }
      return { d, mat };
    };

    const shadeFn: ColorShaper = (mat, shade, x, y, z) => {
      if (mat === 'eyeRim' || mat === 'earBack') return 'k';
      if (mat === 'nose') return shade > 0.56 ? 'n1' : 'n0';
      if (mat === 'mouth') return shade > 0.45 ? 'r1' : 'r0';
      if (mat === 'fang') return 'W';
      if (mat === 'eye') {
        const dy = y - hPivotY;
        const dz = z - hPivotZ;
        const ly = -dz * sinP + dy * cosP;
        if (ly > 0.050 && Math.abs(x) > 0.072) return 'W';
        if (Math.abs(x) < 0.078 && Math.abs(ly - 0.044) < 0.011) return 'k';
        return shade > 0.45 ? 'e1' : 'e0';
      }
      if (mat === 'tuft') return shade > 0.62 ? 'm1' : 'm0';
      if (mat === 'mane') {
        // Realistic Serengeti mane gradient: lighter golden-tawny framing the face,
        // darkening to rich espresso & near-black on the chest, shoulders & belly fringe!
        const faceDist = Math.hypot(x * 0.9, (y - hPivotY) * 0.85, (z - (hPivotZ + 0.05)) * 0.9);
        const darken = Math.min(0.42, Math.max(0, (faceDist - 0.16) * 1.15)) + (y < 0.02 + by ? 0.16 : 0);
        const strand = Math.sin(x * 28.0 + y * 18.0) * 0.07 + Math.cos(z * 26.0 - y * 22.0) * 0.05;
        const s = shade - darken + strand;
        return s > 0.72 ? 'm4' : s > 0.48 ? 'm3' : s > 0.26 ? 'm2' : s > 0.10 ? 'm1' : 'm0';
      }

      // Local face space for realistic markings (pale chin/whisker pads, dark lip line)
      const dy = y - hPivotY;
      const dz = z - hPivotZ;
      const lz = dz * cosP + dy * sinP;
      const ly = -dz * sinP + dy * cosP;

      // Dark feline mouth/lip seam when closed
      if (P.jawOpen < 0.15 && dz > -0.02 && lz > 0.18 && Math.abs(ly + 0.048) < 0.012 && Math.abs(x) < 0.065) {
        return 'k';
      }
      // Pale cream chin & lower whisker-pad highlight
      if (dz > -0.05 && lz > 0.15 && ly < -0.044) {
        return shade > 0.46 ? 'W' : 'c1';
      }
      // Subtle pale cream underbelly & inner legs
      if (y < -0.08 + by && Math.abs(x) < 0.145 && z > -0.36 && z < 0.22) {
        return shade > 0.55 ? 'c1' : 'c0';
      }

      // Natural sandy-tawny short-fur coat with subtle muscle-contour sheen
      const grain = Math.sin(x * 22.0 + z * 18.0) * 0.03;
      const s = shade + grain;
      return s > 0.86 ? 'g4' : s > 0.62 ? 'g3' : s > 0.36 ? 'g2' : s > 0.16 ? 'g1' : 'g0';
    };

    pack = build27Pack(LION_PW, LION_PH, 1.14, 0.86, LION_PAL, evalFn, shadeFn);
    lionCache.set(pose, pack);
  }
  return pack;
}

export function getLionPosePack(...args: Parameters<typeof buildLionPosePack>): ReturnType<typeof buildLionPosePack> {
  return registerAnimalSpritePack(buildLionPosePack(...args), { module: './Lion.ts', factory: 'getLionPosePack', args }, buildLionPosePack);
}

// ============================================================================
// INSTÂNCIA NA ARENA (Lion)
// ============================================================================
const LION_IDLE: readonly LionPoseName[] = ['idle0', 'idle1', 'idle0', 'idle2'];
const LION_WALK: readonly LionPoseName[] = ['walk0', 'walk1', 'walk2', 'walk3', 'walk4', 'walk5'];
const LION_ROAR: readonly LionPoseName[] = ['roar0', 'roar1', 'roar2', 'roar1'];

/**
 * African Lion: patrols proudly, unleashes a majestic roar, and pounces if provoked.
 */
export class Lion extends BasePixelAnimal {
  private readonly motor: CharacterMotor;
  get position() { return this.motor.position; }
  private get vel() { return this.motor.velocity; }
  private readonly home = new THREE.Vector3();
  private state: 'idle' | 'walk' | 'roar' | 'pounce' = 'idle';
  private stateT = 0;
  private stateDur = rand(1.6, 3.0);
  private targetYaw = rand(0, Math.PI * 2);
  private gaitPhase = rand(0, Math.PI * 2);
  private pounceCooldown = 0;
  private provoked = false;

  constructor(ctx: GameContext, pos: THREE.Vector3) {
    super(ctx, getLionPosePack('idle0').getView(2, 0)!, LION_PW, LION_PH, LION_W, LION_H, 'LionBillboard');
    this.hp = 120;
    this.maxHp = 120;
    this.motor = new CharacterMotor(ctx.physics);
    this.bindAnimalMotor(this.motor);
    this.motor.radius = 0.52;
    this.motor.height = 0.96;
    this.motor.teleport(pos);
    this.home.copy(pos);
    this.hurtboxes.push({ a: new THREE.Vector3(), b: new THREE.Vector3(), radius: 0.58, tag: 'body', enabled: true });
    this.syncHurtbox();
  }

  center(out: THREE.Vector3): THREE.Vector3 {
    return out.set(this.position.x, this.position.y + 0.50, this.position.z);
  }

  private syncHurtbox() {
    this.hurtboxes[0].a.set(this.position.x, this.position.y + 0.26, this.position.z);
    this.hurtboxes[0].b.set(this.position.x, this.position.y + 0.72, this.position.z);
    this.hurtboxes[0].enabled = this.alive;
    this.stickRoot.position.set(this.position.x, this.position.y + 0.50, this.position.z);
    this.stickRoot.rotation.y = this.facing;
  }

  receiveHit(hit: HitInfo): HitResult {
    const res = emptyResult('flesh');
    if (!this.alive) { res.ignored = true; return res; }
    this.hp = Math.max(0, this.hp - hit.damage);
    res.damage = hit.damage;
    this.flash = 1.0;
    this.vel.x += hit.dir.x * 3.5;
    this.vel.z += hit.dir.z * 3.5;
    this.vel.y = 2.6;
    if (this.hp <= 0) {
      this.alive = false;
      res.killed = true;
    } else {
      this.provoked = true;
      this.state = 'roar';
      this.stateT = 0;
      this.stateDur = 1.2;
    }
    return res;
  }

  update(dt: number, target: EnemyTarget | null, camera: THREE.Camera, drawingBufferSize?: THREE.Vector2) {
    if (dt > 0) {
      this.stateT += dt;
      this.pounceCooldown = Math.max(0, this.pounceCooldown - dt);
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
        const aggroDist = this.provoked ? 7.0 : 3.6;
        if (dist < aggroDist && this.state !== 'pounce' && this.state !== 'roar') {
          this.state = 'roar';
          this.stateT = 0;
          this.stateDur = 1.1;
        }

        if (this.state === 'idle') {
          if (this.stateT >= this.stateDur) {
            this.state = Math.random() < 0.78 ? 'walk' : 'roar';
            this.stateT = 0;
            this.stateDur = this.state === 'roar' ? 1.2 : rand(2.2, 3.8);
            const toHome = Math.hypot(this.home.x - this.position.x, this.home.z - this.position.z);
            this.targetYaw = toHome > 8.5
              ? Math.atan2(this.home.x - this.position.x, this.home.z - this.position.z) + rand(-0.5, 0.5)
              : this.facing + rand(-1.4, 1.4);
          }
        } else if (this.state === 'walk') {
          this.facing += angleDiff(this.facing, this.targetYaw) * Math.min(1, dt * 5.5);
          speed = 2.2;
          if (this.stateT >= this.stateDur) {
            this.state = 'idle';
            this.stateT = 0;
            this.stateDur = rand(1.4, 2.8);
          }
        } else if (this.state === 'roar') {
          if (target && target.alive && dist < 8.0) {
            const toPlayer = Math.atan2(target.position.x - this.position.x, target.position.z - this.position.z);
            this.facing += angleDiff(this.facing, toPlayer) * Math.min(1, dt * 7);
          }
          if (this.stateT >= this.stateDur) {
            this.state = dist < aggroDist ? 'pounce' : 'idle';
            this.stateT = 0;
            this.stateDur = this.state === 'pounce' ? 2.2 : rand(1.4, 2.4);
          }
        } else if (this.state === 'pounce') {
          if (target && target.alive) {
            this.targetYaw = Math.atan2(target.position.x - this.position.x, target.position.z - this.position.z);
            this.facing += angleDiff(this.facing, this.targetYaw) * Math.min(1, dt * 10);
          }
          speed = 5.2;
          if (this.motor.grounded && this.pounceCooldown <= 0 && dist < 3.6) {
            this.vel.y = 4.5;
            this.pounceCooldown = 1.1;
          }
          if (this.stateT >= this.stateDur && dist > aggroDist + 1.5 && this.motor.grounded) {
            this.provoked = false;
            this.state = 'idle';
            this.stateT = 0;
            this.stateDur = rand(1.4, 2.4);
          }
        }

        this.vel.x = damp(this.vel.x, Math.sin(this.facing) * speed, 9, dt);
        this.vel.z = damp(this.vel.z, Math.cos(this.facing) * speed, 9, dt);
        this.vel.y -= 20 * dt;
        this.motor.update(dt);

        const targetPitch = !this.motor.grounded ? Math.max(-0.26, Math.min(0.26, this.vel.y * 0.045)) : 0;
        this.bodyPitch = damp(this.bodyPitch, targetPitch, 10, dt);

        const horiz = Math.hypot(this.vel.x, this.vel.z);
        if (horiz > 0.25 && this.motor.grounded) {
          this.gaitPhase += dt * 6.0 * (0.65 + horiz * 0.20);
        }
      }
      this.syncHurtbox();
    }

    let pose: LionPoseName;
    if (!this.alive) pose = 'idle0';
    else if (!this.motor.grounded) {
      pose = this.vel.y > 1.8 ? 'pounce1' : this.vel.y > -0.6 ? 'pounce2' : 'pounce3';
    } else if (this.state === 'roar') pose = pickCycle(LION_ROAR, this.stateT * 3.8);
    else if (this.state === 'pounce') {
      pose = this.pounceCooldown > 0.85 ? 'pounce0' : pickCycle(LION_WALK, (this.gaitPhase / Math.PI) * 3.0);
    } else if (this.state === 'walk') pose = pickCycle(LION_WALK, (this.gaitPhase / Math.PI) * 2.4);
    else pose = pickCycle(LION_IDLE, this.stateT * 1.8);

    const bob = this.alive && this.motor.grounded && (this.state === 'walk' || this.state === 'pounce')
      ? Math.abs(Math.sin(this.gaitPhase)) * 0.032
      : 0;
    const deathSink = this.alive ? 0 : Math.min(0.24, this.deadT * 0.4);
    this.renderBillboard(getLionPosePack(pose), this.position.y + 0.50 + bob - deathSink, camera, drawingBufferSize);
  }
}
