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

// ============================================================================
// VACA (Holstein Dairy Cow) — 66×54 @ ANIMAL_PPU
// ============================================================================
export type CowPoseName =
  | 'idle0' | 'idle1' | 'idle2'
  | 'walk0' | 'walk1' | 'walk2' | 'walk3' | 'walk4' | 'walk5'
  | 'graze0' | 'graze1' | 'graze2'
  | 'flee0' | 'flee1' | 'flee2' | 'flee3';

export const COW_PW = 66;
export const COW_PH = 54;
export const COW_W = COW_PW / ANIMAL_PPU;
export const COW_H = COW_PH / ANIMAL_PPU;

const COW_PAL: Record<string, [number, number, number]> = {
  k:  [0x15, 0x13, 0x16], // 1px outline / hooves / nostrils / pupils
  // Warm cream-white Holstein coat
  w0: [0x9e, 0x99, 0x8f], // white deep shadow
  w1: [0xc4, 0xbf, 0xb4], // white mid shadow
  w2: [0xe6, 0xe2, 0xd8], // white midtone
  w3: [0xf7, 0xf5, 0xee], // white bright highlight
  W:  [0xff, 0xfe, 0xfa], // sunlit cream / eye glint
  // Glossy black Holstein patches
  b0: [0x1c, 0x1b, 0x20], // black shadow
  b1: [0x2d, 0x2b, 0x33], // black midtone
  b2: [0x45, 0x43, 0x4e], // black coat highlight
  // Soft pink muzzle & udder
  p0: [0xb8, 0x6e, 0x76], // pink shadow
  p1: [0xde, 0x92, 0x99], // pink midtone
  p2: [0xf4, 0xb8, 0xbe], // pink highlight
  // Ivory horns
  h0: [0x8c, 0x7e, 0x66], // horn base shadow
  h1: [0xcf, 0xc2, 0xa8], // horn ivory highlight
};

interface CowPose {
  bodyY: number;
  headY: number;
  headZ: number;
  headPitch: number; // negative = lowered
  headSway: number;
  tailWag: number;
  tailLift: number;
  fl: number;
  fr: number;
  bl: number;
  br: number;
  flLift: number;
  frLift: number;
  blLift: number;
  brLift: number;
}

const COW_POSES: Record<CowPoseName, CowPose> = {
  idle0: {
    bodyY: 0.0, headY: 0.0, headZ: 0.0, headPitch: -0.04, headSway: 0.0, tailWag: 0.0, tailLift: 0.0,
    fl: 0, fr: 0, bl: 0, br: 0, flLift: 0, frLift: 0, blLift: 0, brLift: 0,
  },
  idle1: {
    bodyY: 0.012, headY: 0.016, headZ: 0.01, headPitch: 0.02, headSway: 0.025, tailWag: 0.09, tailLift: 0.02,
    fl: 0, fr: 0, bl: 0, br: 0, flLift: 0, frLift: 0, blLift: 0, brLift: 0,
  },
  idle2: {
    bodyY: -0.010, headY: -0.014, headZ: 0.01, headPitch: -0.08, headSway: -0.025, tailWag: -0.09, tailLift: -0.01,
    fl: 0, fr: 0, bl: 0, br: 0, flLift: 0, frLift: 0, blLift: 0, brLift: 0,
  },

  walk0: {
    bodyY: 0.010, headY: -0.010, headZ: 0.015, headPitch: -0.06, headSway: 0.012, tailWag: 0.06, tailLift: 0.03,
    fl: 0.15, fr: -0.11, bl: -0.13, br: 0.14, flLift: 0.08, frLift: 0.0, blLift: 0.0, brLift: 0.07,
  },
  walk1: {
    bodyY: 0.020, headY: -0.004, headZ: 0.02, headPitch: -0.04, headSway: 0.0, tailWag: 0.03, tailLift: 0.04,
    fl: 0.08, fr: -0.04, bl: -0.06, br: 0.07, flLift: 0.03, frLift: 0.05, blLift: 0.05, brLift: 0.02,
  },
  walk2: {
    bodyY: -0.008, headY: -0.016, headZ: 0.01, headPitch: -0.08, headSway: -0.012, tailWag: -0.03, tailLift: 0.02,
    fl: -0.04, fr: 0.09, bl: 0.07, br: -0.05, flLift: 0.0, frLift: 0.08, blLift: 0.07, brLift: 0.0,
  },
  walk3: {
    bodyY: 0.010, headY: -0.010, headZ: 0.015, headPitch: -0.06, headSway: -0.012, tailWag: -0.06, tailLift: 0.03,
    fl: -0.11, fr: 0.15, bl: 0.14, br: -0.13, flLift: 0.0, frLift: 0.08, blLift: 0.07, brLift: 0.0,
  },
  walk4: {
    bodyY: 0.020, headY: -0.004, headZ: 0.02, headPitch: -0.04, headSway: 0.0, tailWag: -0.03, tailLift: 0.04,
    fl: -0.04, fr: 0.08, bl: 0.07, br: -0.06, flLift: 0.05, frLift: 0.03, blLift: 0.02, brLift: 0.05,
  },
  walk5: {
    bodyY: -0.008, headY: -0.016, headZ: 0.01, headPitch: -0.08, headSway: 0.012, tailWag: 0.03, tailLift: 0.02,
    fl: 0.09, fr: -0.04, bl: -0.05, br: 0.07, flLift: 0.08, frLift: 0.0, blLift: 0.0, brLift: 0.07,
  },

  graze0: {
    bodyY: -0.012, headY: -0.16, headZ: 0.05, headPitch: -0.36, headSway: 0.0, tailWag: 0.06, tailLift: 0.02,
    fl: 0.06, fr: -0.03, bl: 0, br: 0, flLift: 0, frLift: 0, blLift: 0, brLift: 0,
  },
  graze1: {
    bodyY: -0.022, headY: -0.27, headZ: 0.08, headPitch: -0.56, headSway: -0.04, tailWag: 0.10, tailLift: 0.04,
    fl: 0.08, fr: -0.04, bl: 0, br: 0, flLift: 0, frLift: 0, blLift: 0, brLift: 0,
  },
  graze2: {
    bodyY: -0.020, headY: -0.25, headZ: 0.09, headPitch: -0.52, headSway: 0.04, tailWag: -0.10, tailLift: 0.03,
    fl: 0.08, fr: -0.04, bl: 0, br: 0, flLift: 0, frLift: 0, blLift: 0, brLift: 0,
  },

  flee0: {
    bodyY: -0.018, headY: 0.02, headZ: 0.05, headPitch: 0.06, headSway: 0.0, tailWag: 0.05, tailLift: 0.22,
    fl: 0.22, fr: 0.14, bl: -0.20, br: -0.12, flLift: 0.14, frLift: 0.08, blLift: 0.04, brLift: 0.0,
  },
  flee1: {
    bodyY: 0.040, headY: 0.04, headZ: 0.06, headPitch: 0.10, headSway: 0.0, tailWag: -0.05, tailLift: 0.28,
    fl: 0.24, fr: 0.20, bl: -0.24, br: -0.18, flLift: 0.18, frLift: 0.14, blLift: 0.16, brLift: 0.12,
  },
  flee2: {
    bodyY: 0.012, headY: 0.01, headZ: 0.04, headPitch: 0.02, headSway: 0.0, tailWag: 0.06, tailLift: 0.24,
    fl: -0.16, fr: -0.08, bl: 0.20, br: 0.12, flLift: 0.02, frLift: 0.07, blLift: 0.13, brLift: 0.08,
  },
  flee3: {
    bodyY: -0.022, headY: -0.01, headZ: 0.03, headPitch: -0.02, headSway: 0.0, tailWag: -0.04, tailLift: 0.18,
    fl: -0.05, fr: 0.05, bl: 0.10, br: 0.02, flLift: 0.0, frLift: 0.02, blLift: 0.02, brLift: 0.0,
  },
};

const cowCache = new Map<CowPoseName, Boar27Pack>();

function buildCowPosePack(pose: CowPoseName): Boar27Pack {
  let pack = cowCache.get(pose);
  if (!pack) {
    const P = COW_POSES[pose];
    const by = P.bodyY;
    const hPivotX = P.headSway;
    const hPivotY = 0.15 + P.headY + by;
    const hPivotZ = 0.44 + P.headZ;
    const cosP = Math.cos(P.headPitch);
    const sinP = Math.sin(P.headPitch);

    const evalFn: SdfEvaluator = (x, y, z) => {
      // 1. Sturdy dairy cow torso: broad barrel ribs, wide hips, gentle dewlap
      const chest = sdEllipsoid(x, y, z, 0, 0.05 + by, 0.20, 0.225, 0.215, 0.24);
      const barrel = sdEllipsoid(x, y, z, 0, 0.04 + by, -0.04, 0.245, 0.225, 0.28);
      const rump = sdEllipsoid(x, y, z, 0, 0.07 + by, -0.30, 0.22, 0.20, 0.22);
      const neck = sdCapsule(x, y, z, 0, 0.08 + by, 0.26, hPivotX * 0.6, hPivotY - 0.02, hPivotZ - 0.04, 0.145, 0.115);
      const dewlap = sdEllipsoid(x, y, z, hPivotX * 0.3, -0.04 + by + P.headY * 0.2, 0.33, 0.085, 0.11, 0.12);

      let body = smin(chest, barrel, 0.08);
      body = smin(body, rump, 0.08);
      body = smin(body, neck, 0.07);
      body = smin(body, dewlap, 0.04);

      // Pink udder under rear belly
      const udder = sdEllipsoid(x, y, z, 0, -0.155 + by, -0.20, 0.115, 0.082, 0.115);
      const teatFL = sdCapsule(x, y, z, -0.05, -0.20 + by, -0.16, -0.055, -0.255 + by, -0.155, 0.017, 0.013);
      const teatFR = sdCapsule(x, y, z,  0.05, -0.20 + by, -0.16,  0.055, -0.255 + by, -0.155, 0.017, 0.013);
      const teatBL = sdCapsule(x, y, z, -0.045, -0.20 + by, -0.24, -0.05, -0.25 + by, -0.245, 0.017, 0.013);
      const teatBR = sdCapsule(x, y, z,  0.045, -0.20 + by, -0.24,  0.05, -0.25 + by, -0.245, 0.017, 0.013);
      const udderAll = smin(udder, Math.min(Math.min(teatFL, teatFR), Math.min(teatBL, teatBR)), 0.015);

      // Swishing tail with dark switch tuft
      const tw = P.tailWag;
      const tl = P.tailLift;
      const tailStem = sdCapsule(x, y, z, 0, 0.12 + by, -0.49, tw * 0.7, -0.16 + tl * 0.65 + by, -0.57 - tl * 0.16, 0.024, 0.018);
      const tailTuft = sdEllipsoid(x, y, z, tw * 0.85, -0.22 + tl * 0.70 + by, -0.59 - tl * 0.18, 0.042, 0.065, 0.040);
      body = smin(body, tailStem, 0.02);

      // 2. Sculpted head in local pitched head space
      const lx = x - hPivotX;
      const dy = y - hPivotY;
      const dz = z - hPivotZ;
      const lz = dz * cosP + dy * sinP;
      const ly = -dz * sinP + dy * cosP;

      const skull = sdEllipsoid(lx, ly, lz, 0, 0.04, 0.04, 0.13, 0.125, 0.155);
      const bridge = sdCapsule(lx, ly, lz, 0, 0.03, 0.09, 0, -0.03, 0.25, 0.105, 0.092);
      const head = smin(skull, bridge, 0.045);
      body = smin(body, head, 0.03);

      // Broad soft pink bovine muzzle + nostrils
      const muzzle = sdEllipsoid(lx, ly, lz, 0, -0.042, 0.275, 0.102, 0.076, 0.072);
      const nosL = sdEllipsoid(lx, ly, lz, -0.044, -0.032, 0.340, 0.020, 0.015, 0.016);
      const nosR = sdEllipsoid(lx, ly, lz,  0.044, -0.032, 0.340, 0.020, 0.015, 0.016);
      const nostrils = Math.min(nosL, nosR);

      // Floppy side ears
      const earL = sdCapsule(lx, ly, lz, -0.115, 0.085, 0.00, -0.255, 0.055, -0.025, 0.044, 0.026);
      const earR = sdCapsule(lx, ly, lz,  0.115, 0.085, 0.00,  0.255, 0.055, -0.025, 0.044, 0.026);
      const ears = Math.min(earL, earR);
      body = smin(body, ears, 0.015);

      // Short curved ivory horns
      const hornL1 = sdCapsule(lx, ly, lz, -0.095, 0.13, 0.01, -0.175, 0.18, 0.02, 0.030, 0.022);
      const hornL2 = sdCapsule(lx, ly, lz, -0.175, 0.18, 0.02, -0.155, 0.255, 0.04, 0.022, 0.012);
      const hornR1 = sdCapsule(lx, ly, lz,  0.095, 0.13, 0.01,  0.175, 0.18, 0.02, 0.030, 0.022);
      const hornR2 = sdCapsule(lx, ly, lz,  0.175, 0.18, 0.02,  0.155, 0.255, 0.04, 0.022, 0.012);
      const horns = Math.min(smin(hornL1, hornL2, 0.015), smin(hornR1, hornR2, 0.015));

      // Gentle expressive eyes + glint
      const eyeL = sdEllipsoid(lx, ly, lz, -0.098, 0.052, 0.135, 0.030, 0.028, 0.028);
      const eyeR = sdEllipsoid(lx, ly, lz,  0.098, 0.052, 0.135, 0.030, 0.028, 0.028);
      const eyes = Math.min(eyeL, eyeR);
      const glintL = sdEllipsoid(lx, ly, lz, -0.106, 0.062, 0.156, 0.012, 0.012, 0.012);
      const glintR = sdEllipsoid(lx, ly, lz,  0.106, 0.062, 0.156, 0.012, 0.012, 0.012);
      const glints = Math.min(glintL, glintR);

      // 3. Four jointed legs + cloven dark hooves
      const frontLeg = (sx: number, swing: number, lift: number) => {
        const topY = -0.08 + by, topZ = 0.21;
        const knY = -0.28 + by * 0.4 + lift * 0.40;
        const knZ = 0.22 + swing * 0.55;
        const ftY = -0.49 + lift;
        const ftZ = 0.22 + swing;
        const upper = sdCapsule(x, y, z, sx, topY, topZ, sx, knY, knZ, 0.062, 0.044);
        const lower = sdCapsule(x, y, z, sx, knY, knZ, sx, ftY, ftZ, 0.042, 0.036);
        const hoof = sdEllipsoid(x, y, z, sx, ftY - 0.020, ftZ + 0.018, 0.044, 0.032, 0.052);
        return { leg: smin(upper, lower, 0.02), hoof };
      };
      const hindLeg = (sx: number, swing: number, lift: number) => {
        const topY = -0.07 + by, topZ = -0.27;
        const hkY = -0.27 + by * 0.4 + lift * 0.40;
        const hkZ = -0.33 + swing * 0.50;
        const ftY = -0.49 + lift;
        const ftZ = -0.28 + swing;
        const upper = sdCapsule(x, y, z, sx, topY, topZ, sx, hkY, hkZ, 0.072, 0.046);
        const lower = sdCapsule(x, y, z, sx, hkY, hkZ, sx, ftY, ftZ, 0.042, 0.036);
        const hoof = sdEllipsoid(x, y, z, sx, ftY - 0.020, ftZ + 0.018, 0.044, 0.032, 0.052);
        return { leg: smin(upper, lower, 0.02), hoof };
      };

      const fl = frontLeg(-0.145, P.fl, P.flLift);
      const fr = frontLeg( 0.145, P.fr, P.frLift);
      const bl = hindLeg(-0.150, P.bl, P.blLift);
      const br = hindLeg( 0.150, P.br, P.brLift);

      const legs = Math.min(Math.min(fl.leg, fr.leg), Math.min(bl.leg, br.leg));
      const hooves = Math.min(Math.min(fl.hoof, fr.hoof), Math.min(bl.hoof, br.hoof));
      body = smin(body, legs, 0.035);

      let d = body, mat = 'coat';
      if (udderAll < d) { d = udderAll; mat = 'pink'; }
      if (muzzle < d) { d = muzzle; mat = 'pink'; }
      if (horns < d) { d = horns; mat = 'horn'; }
      if (tailTuft < d) { d = tailTuft; mat = 'black'; }
      if (hooves < d) { d = hooves; mat = 'dark'; }
      if (eyes < d) { d = eyes; mat = 'dark'; }
      if (glints < d) { d = glints; mat = 'glint'; }
      if (nostrils < d) { d = nostrils; mat = 'dark'; }
      return { d, mat };
    };

    const shadeFn: ColorShaper = (mat, shade, x, y, z) => {
      if (mat === 'glint') return 'W';
      if (mat === 'dark') return 'k';
      if (mat === 'horn') return shade > 0.45 ? 'h1' : 'h0';
      if (mat === 'pink') return shade > 0.72 ? 'p2' : shade > 0.38 ? 'p1' : 'p0';
      if (mat === 'black') return shade > 0.70 ? 'b2' : shade > 0.35 ? 'b1' : 'b0';

      // Organic Holstein cow spots (saddle, flanks, rump, ears & eye patch)
      const spotField =
        Math.sin(x * 5.6 + z * 4.2 + 0.6) * Math.cos(y * 5.2 - z * 3.6) +
        0.45 * Math.sin(x * 9.5 - y * 6.0 + z * 7.2);
      const earOrCrownPatch = z > 0.38 && y > 0.14 + by + P.headY && Math.abs(x) > 0.06;
      const saddlePatch = Math.abs(z - 0.02) < 0.24 && y > -0.02 + by && spotField > 0.05;
      const rumpPatch = z < -0.22 && y > -0.04 + by && spotField < -0.18;
      const isBlackSpot = earOrCrownPatch || saddlePatch || rumpPatch || (y > -0.24 + by && spotField > 0.52);

      if (isBlackSpot) {
        return shade > 0.74 ? 'b2' : shade > 0.36 ? 'b1' : 'b0';
      }
      return shade > 0.84 ? 'W' : shade > 0.62 ? 'w3' : shade > 0.40 ? 'w2' : shade > 0.20 ? 'w1' : 'w0';
    };

    pack = build27Pack(COW_PW, COW_PH, 1.06, 0.88, COW_PAL, evalFn, shadeFn);
    cowCache.set(pose, pack);
  }
  return pack;
}

export function getCowPosePack(...args: Parameters<typeof buildCowPosePack>): ReturnType<typeof buildCowPosePack> {
  return registerAnimalSpritePack(buildCowPosePack(...args), { module: './Cow.ts', factory: 'getCowPosePack', args }, buildCowPosePack);
}

const COW_IDLE: readonly CowPoseName[] = ['idle0', 'idle1', 'idle0', 'idle2'];
const COW_WALK: readonly CowPoseName[] = ['walk0', 'walk1', 'walk2', 'walk3', 'walk4', 'walk5'];
const COW_GRAZE: readonly CowPoseName[] = ['graze0', 'graze1', 'graze2', 'graze1', 'graze0'];
const COW_FLEE: readonly CowPoseName[] = ['flee0', 'flee1', 'flee2', 'flee3'];

function pickCycle<T>(frames: readonly T[], idx: number): T {
  return sampleAnimalCycle(frames, idx);
}

export class Cow extends BasePixelAnimal {
  private readonly motor: CharacterMotor;
  get position() { return this.motor.position; }
  private get vel() { return this.motor.velocity; }

  private home = new THREE.Vector3();
  private state: 'idle' | 'graze' | 'walk' | 'flee' = 'idle';
  private stateT = 0;
  private stateDur = rand(1.6, 3.2);
  private targetYaw = rand(0, Math.PI * 2);
  private gaitPhase = rand(0, Math.PI * 2);

  private readonly centerY = 0.44;

  constructor(ctx: GameContext, startPos: THREE.Vector3) {
    super(ctx, getCowPosePack('idle0').getView(2, 0)!, COW_PW, COW_PH, COW_W, COW_H, 'CowBillboard');
    this.hp = 75;
    this.maxHp = 75;
    this.motor = new CharacterMotor(ctx.physics);
    this.bindAnimalMotor(this.motor);
    this.motor.radius = 0.46;
    this.motor.height = 0.92;
    this.motor.teleport(startPos);
    this.home.copy(startPos);
    this.hurtboxes.push({ a: new THREE.Vector3(), b: new THREE.Vector3(), radius: 0.56, tag: 'body', enabled: true });
    this.syncHurtbox();
  }

  center(out: THREE.Vector3): THREE.Vector3 {
    return out.set(this.position.x, this.position.y + this.centerY, this.position.z);
  }

  private syncHurtbox() {
    this.hurtboxes[0].a.set(this.position.x, this.position.y + this.centerY * 0.55, this.position.z);
    this.hurtboxes[0].b.set(this.position.x, this.position.y + this.centerY * 1.45, this.position.z);
    this.hurtboxes[0].enabled = this.alive;
    this.stickRoot.position.set(this.position.x, this.position.y + this.centerY, this.position.z);
    this.stickRoot.rotation.y = this.facing;
  }

  receiveHit(hit: HitInfo): HitResult {
    const res = emptyResult('flesh');
    if (!this.alive) { res.ignored = true; return res; }
    this.hp = Math.max(0, this.hp - hit.damage);
    res.damage = hit.damage;
    this.flash = 1.0;
    this.vel.x += hit.dir.x * 3.0;
    this.vel.z += hit.dir.z * 3.0;
    this.vel.y = 2.4;
    if (this.hp <= 0) {
      this.alive = false;
      res.killed = true;
    } else {
      this.state = 'flee';
      this.stateT = 0;
      this.stateDur = 2.6;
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
        if (this.state === 'idle') {
          if (this.stateT >= this.stateDur) {
            this.state = Math.random() < 0.50 ? 'graze' : 'walk';
            this.stateT = 0;
            this.stateDur = rand(2.0, 3.8);
            const toHome = Math.hypot(this.home.x - this.position.x, this.home.z - this.position.z);
            this.targetYaw = toHome > 8.5
              ? Math.atan2(this.home.x - this.position.x, this.home.z - this.position.z) + rand(-0.5, 0.5)
              : this.facing + rand(-1.5, 1.5);
          }
        } else if (this.state === 'graze') {
          if (this.stateT >= this.stateDur) {
            this.state = Math.random() < 0.65 ? 'walk' : 'idle';
            this.stateT = 0;
            this.stateDur = rand(1.8, 3.2);
          }
        } else if (this.state === 'walk') {
          this.facing += angleDiff(this.facing, this.targetYaw) * Math.min(1, dt * 4.5);
          speed = 1.65;
          if (this.stateT >= this.stateDur && this.motor.grounded) {
            this.state = Math.random() < 0.52 ? 'graze' : 'idle';
            this.stateT = 0;
            this.stateDur = rand(1.6, 3.0);
          }
        } else if (this.state === 'flee') {
          if (target && target.alive) {
            this.targetYaw = Math.atan2(this.position.x - target.position.x, this.position.z - target.position.z);
            this.facing += angleDiff(this.facing, this.targetYaw) * Math.min(1, dt * 7);
          }
          speed = 4.1;
          if (this.stateT >= this.stateDur && dist > 6.0 && this.motor.grounded) {
            this.state = 'idle';
            this.stateT = 0;
            this.stateDur = rand(1.5, 2.5);
          }
        }

        this.vel.x = damp(this.vel.x, Math.sin(this.facing) * speed, 8, dt);
        this.vel.z = damp(this.vel.z, Math.cos(this.facing) * speed, 8, dt);
        this.vel.y -= 20 * dt;
        this.motor.update(dt);

        const horiz = Math.hypot(this.vel.x, this.vel.z);
        if (horiz > 0.20 && this.motor.grounded) {
          this.gaitPhase += dt * 5.2 * (0.65 + horiz * 0.22);
        }
      }
      this.syncHurtbox();
    }

    const horiz = Math.hypot(this.vel.x, this.vel.z);
    const bob = this.alive && this.motor.grounded && horiz > 0.20
      ? Math.abs(Math.sin(this.gaitPhase)) * 0.025
      : 0;

    let pose: CowPoseName;
    if (!this.alive) pose = 'idle0';
    else if (this.state === 'graze') pose = pickCycle(COW_GRAZE, this.stateT * 2.0);
    else if (this.state === 'flee') pose = pickCycle(COW_FLEE, (this.gaitPhase / Math.PI) * 2.4);
    else if (this.state === 'walk') pose = pickCycle(COW_WALK, (this.gaitPhase / Math.PI) * 2.5);
    else pose = pickCycle(COW_IDLE, this.stateT * 1.8);

    const deathSink = this.alive ? 0 : Math.min(0.24, this.deadT * 0.4);
    this.renderBillboard(getCowPosePack(pose), this.position.y + this.centerY + bob - deathSink, camera, drawingBufferSize);
  }
}
