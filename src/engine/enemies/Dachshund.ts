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
// DACHSHUND (Salsicha / Wiener Dog) — 46×28 @ ANIMAL_PPU
// ============================================================================
export type DachshundPoseName =
  | 'idle0' | 'idle1' | 'idle2'
  | 'walk0' | 'walk1' | 'walk2' | 'walk3' | 'walk4' | 'walk5'
  | 'run0' | 'run1' | 'run2' | 'run3' | 'run4' | 'run5'
  | 'sniff0' | 'sniff1' | 'sniff2';

export const DACHSHUND_PW = 46;
export const DACHSHUND_PH = 28;
export const DACHSHUND_W = DACHSHUND_PW / ANIMAL_PPU;
export const DACHSHUND_H = DACHSHUND_PH / ANIMAL_PPU;

const DACHSHUND_PAL: Record<string, [number, number, number]> = {
  k:  [0x15, 0x10, 0x10], // 1px outline / wet nose / pupils
  // Glossy mahogany-chestnut sausage-dog coat
  b0: [0x3b, 0x1c, 0x12], // deep espresso-chestnut shadow
  b1: [0x61, 0x2e, 0x1b], // rich mahogany mid-dark
  b2: [0x8b, 0x45, 0x26], // warm chestnut midtone
  b3: [0xb4, 0x64, 0x3b], // glossy sunlit highlight
  // Classic warm tan chest, muzzle trim, eyebrows & short paws
  t0: [0x9c, 0x62, 0x30], // tan shadow
  t1: [0xd2, 0x91, 0x52], // tan bright highlight
  // Darker velvety drooping ears
  e0: [0x2c, 0x14, 0x0e], // ear deep shadow
  e1: [0x4c, 0x22, 0x16], // ear highlight
  W:  [0xff, 0xfd, 0xf7], // eye glint
};

interface DachshundPose {
  bodyY: number;
  headY: number;
  headPitch: number;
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

const DACHSHUND_POSES: Record<DachshundPoseName, DachshundPose> = {
  idle0: {
    bodyY: 0.0, headY: 0.0, headPitch: 0.04, headSway: 0.0, tailWag: 0.0, tailLift: 0.04,
    fl: 0, fr: 0, bl: 0, br: 0, flLift: 0, frLift: 0, blLift: 0, brLift: 0,
  },
  idle1: {
    bodyY: 0.010, headY: 0.016, headPitch: 0.08, headSway: 0.025, tailWag: 0.14, tailLift: 0.10,
    fl: 0, fr: 0, bl: 0, br: 0, flLift: 0, frLift: 0, blLift: 0, brLift: 0,
  },
  idle2: {
    bodyY: -0.008, headY: -0.010, headPitch: 0.0, headSway: -0.025, tailWag: -0.14, tailLift: 0.08,
    fl: 0, fr: 0, bl: 0, br: 0, flLift: 0, frLift: 0, blLift: 0, brLift: 0,
  },

  walk0: {
    bodyY: 0.010, headY: 0.006, headPitch: 0.02, headSway: 0.01, tailWag: 0.12, tailLift: 0.10,
    fl: 0.12, fr: -0.09, bl: -0.10, br: 0.11, flLift: 0.06, frLift: 0.0, blLift: 0.0, brLift: 0.05,
  },
  walk1: {
    bodyY: 0.018, headY: 0.010, headPitch: 0.03, headSway: 0.0, tailWag: 0.06, tailLift: 0.12,
    fl: 0.06, fr: -0.03, bl: -0.04, br: 0.06, flLift: 0.03, frLift: 0.04, blLift: 0.04, brLift: 0.02,
  },
  walk2: {
    bodyY: -0.004, headY: 0.0, headPitch: 0.0, headSway: -0.01, tailWag: -0.06, tailLift: 0.09,
    fl: -0.03, fr: 0.08, bl: 0.06, br: -0.04, flLift: 0.0, frLift: 0.06, blLift: 0.05, brLift: 0.0,
  },
  walk3: {
    bodyY: 0.010, headY: 0.006, headPitch: 0.02, headSway: -0.01, tailWag: -0.12, tailLift: 0.10,
    fl: -0.09, fr: 0.12, bl: 0.11, br: -0.10, flLift: 0.0, frLift: 0.06, blLift: 0.05, brLift: 0.0,
  },
  walk4: {
    bodyY: 0.018, headY: 0.010, headPitch: 0.03, headSway: 0.0, tailWag: -0.06, tailLift: 0.12,
    fl: -0.03, fr: 0.06, bl: 0.06, br: -0.04, flLift: 0.04, frLift: 0.03, blLift: 0.02, brLift: 0.04,
  },
  walk5: {
    bodyY: -0.004, headY: 0.0, headPitch: 0.0, headSway: 0.01, tailWag: 0.06, tailLift: 0.09,
    fl: 0.08, fr: -0.03, bl: -0.04, br: 0.06, flLift: 0.06, frLift: 0.0, blLift: 0.0, brLift: 0.05,
  },

  run0: {
    bodyY: 0.014, headY: 0.008, headPitch: -0.02, headSway: 0.0, tailWag: 0.10, tailLift: 0.14,
    fl: 0.16, fr: 0.10, bl: -0.15, br: -0.09, flLift: 0.09, frLift: 0.06, blLift: 0.04, brLift: 0.0,
  },
  run1: {
    bodyY: 0.036, headY: 0.020, headPitch: 0.0, headSway: 0.0, tailWag: 0.04, tailLift: 0.18,
    fl: 0.18, fr: 0.15, bl: -0.18, br: -0.14, flLift: 0.12, frLift: 0.10, blLift: 0.10, brLift: 0.08,
  },
  run2: {
    bodyY: 0.016, headY: 0.008, headPitch: -0.02, headSway: 0.0, tailWag: -0.06, tailLift: 0.15,
    fl: -0.04, fr: 0.06, bl: 0.08, br: -0.03, flLift: 0.03, frLift: 0.07, blLift: 0.08, brLift: 0.04,
  },
  run3: {
    bodyY: -0.010, headY: -0.006, headPitch: -0.04, headSway: 0.0, tailWag: -0.10, tailLift: 0.12,
    fl: -0.14, fr: -0.09, bl: 0.15, br: 0.10, flLift: 0.02, frLift: 0.04, blLift: 0.08, brLift: 0.05,
  },
  run4: {
    bodyY: 0.022, headY: 0.012, headPitch: -0.01, headSway: 0.0, tailWag: -0.04, tailLift: 0.16,
    fl: -0.06, fr: -0.01, bl: 0.10, br: 0.14, flLift: 0.06, frLift: 0.08, blLift: 0.05, brLift: 0.08,
  },
  run5: {
    bodyY: -0.006, headY: 0.0, headPitch: -0.02, headSway: 0.0, tailWag: 0.06, tailLift: 0.13,
    fl: 0.10, fr: 0.03, bl: -0.08, br: -0.01, flLift: 0.07, frLift: 0.03, blLift: 0.02, brLift: 0.03,
  },

  sniff0: {
    bodyY: -0.010, headY: -0.08, headPitch: -0.34, headSway: 0.0, tailWag: 0.12, tailLift: 0.14,
    fl: 0.04, fr: -0.02, bl: 0, br: 0, flLift: 0, frLift: 0, blLift: 0, brLift: 0,
  },
  sniff1: {
    bodyY: -0.016, headY: -0.13, headPitch: -0.48, headSway: -0.04, tailWag: -0.14, tailLift: 0.18,
    fl: 0.05, fr: -0.02, bl: 0, br: 0, flLift: 0, frLift: 0, blLift: 0, brLift: 0,
  },
  sniff2: {
    bodyY: -0.014, headY: -0.12, headPitch: -0.44, headSway: 0.04, tailWag: 0.14, tailLift: 0.16,
    fl: 0.05, fr: -0.02, bl: 0, br: 0, flLift: 0, frLift: 0, blLift: 0, brLift: 0,
  },
};

const dachshundCache = new Map<DachshundPoseName, Boar27Pack>();

function buildDachshundPosePack(pose: DachshundPoseName): Boar27Pack {
  let pack = dachshundCache.get(pose);
  if (!pack) {
    const P = DACHSHUND_POSES[pose];
    const by = P.bodyY;
    const hPivotX = P.headSway;
    const hPivotY = 0.09 + P.headY + by;
    const hPivotZ = 0.50;
    const cosP = Math.cos(P.headPitch);
    const sinP = Math.sin(P.headPitch);

    const evalFn: SdfEvaluator = (x, y, z) => {
      // 1. Unmistakable long sausage-dog torso!
      const torso = sdCapsule(x, y, z, 0, -0.04 + by, -0.36, 0, -0.04 + by, 0.34, 0.135, 0.145);
      const chestKeel = sdEllipsoid(x, y, z, 0, -0.06 + by, 0.32, 0.145, 0.135, 0.155);
      const rump = sdEllipsoid(x, y, z, 0, -0.03 + by, -0.37, 0.140, 0.130, 0.145);
      const neck = sdCapsule(x, y, z, 0, 0.01 + by, 0.34, hPivotX * 0.5, hPivotY - 0.01, hPivotZ - 0.04, 0.102, 0.086);

      let body = smin(torso, chestKeel, 0.05);
      body = smin(body, rump, 0.05);
      body = smin(body, neck, 0.05);

      // Perky slender curved dachshund tail
      const tw = P.tailWag;
      const tl = P.tailLift;
      const tail1 = sdCapsule(x, y, z, 0, 0.02 + by, -0.49, tw * 0.45, 0.09 + tl * 0.5 + by, -0.63, 0.034, 0.024);
      const tail2 = sdCapsule(x, y, z, tw * 0.45, 0.09 + tl * 0.5 + by, -0.63, tw * 0.90, 0.19 + tl * 0.9 + by, -0.71, 0.024, 0.014);
      body = smin(body, smin(tail1, tail2, 0.02), 0.025);

      // 2. Long tapered dachshund head with big velvety floppy ears
      const lx = x - hPivotX;
      const dy = y - hPivotY;
      const dz = z - hPivotZ;
      const lz = dz * cosP + dy * sinP;
      const ly = -dz * sinP + dy * cosP;

      const skull = sdEllipsoid(lx, ly, lz, 0, 0.03, 0.0, 0.110, 0.100, 0.125);
      const snout = sdCapsule(lx, ly, lz, 0, 0.002, 0.06, 0, -0.014, 0.25, 0.068, 0.042);
      const head = smin(skull, snout, 0.035);
      body = smin(body, head, 0.025);

      // Big long velvety drooping ears
      const earL = sdCapsule(lx, ly, lz, -0.095, 0.065, -0.01, -0.125, -0.105, 0.02, 0.048, 0.036);
      const earR = sdCapsule(lx, ly, lz,  0.095, 0.065, -0.01,  0.125, -0.105, 0.02, 0.048, 0.036);
      const ears = Math.min(earL, earR);

      // Glossy black nose + cute expressive eyes + glint
      const nose = sdEllipsoid(lx, ly, lz, 0, -0.008, 0.285, 0.034, 0.026, 0.026);
      const eyeL = sdEllipsoid(lx, ly, lz, -0.068, 0.042, 0.100, 0.024, 0.024, 0.022);
      const eyeR = sdEllipsoid(lx, ly, lz,  0.068, 0.042, 0.100, 0.024, 0.024, 0.022);
      const eyes = Math.min(eyeL, eyeR);
      const glintL = sdEllipsoid(lx, ly, lz, -0.075, 0.050, 0.118, 0.010, 0.010, 0.010);
      const glintR = sdEllipsoid(lx, ly, lz,  0.075, 0.050, 0.118, 0.010, 0.010, 0.010);
      const glints = Math.min(glintL, glintR);

      // 3. Super short stubby energetic legs + cute little paws
      const stubLeg = (sx: number, baseZ: number, swing: number, lift: number) => {
        const topY = -0.12 + by;
        const ftY = -0.30 + lift;
        const ftZ = baseZ + swing;
        const leg = sdCapsule(x, y, z, sx, topY, baseZ, sx, ftY, ftZ, 0.048, 0.036);
        const paw = sdEllipsoid(x, y, z, sx, ftY - 0.012, ftZ + 0.028, 0.042, 0.024, 0.052);
        return smin(leg, paw, 0.014);
      };

      const legs = Math.min(
        Math.min(stubLeg(-0.095,  0.29, P.fl, P.flLift), stubLeg(0.095,  0.29, P.fr, P.frLift)),
        Math.min(stubLeg(-0.095, -0.31, P.bl, P.blLift), stubLeg(0.095, -0.31, P.br, P.brLift)),
      );
      body = smin(body, legs, 0.025);

      let d = body, mat = 'coat';
      if (ears < d) { d = ears; mat = 'ear'; }
      if (nose < d) { d = nose; mat = 'dark'; }
      if (eyes < d) { d = eyes; mat = 'dark'; }
      if (glints < d) { d = glints; mat = 'glint'; }
      return { d, mat };
    };

    const shadeFn: ColorShaper = (mat, shade, x, y, z) => {
      if (mat === 'glint') return 'W';
      if (mat === 'dark') return 'k';
      if (mat === 'ear') return shade > 0.45 ? 'e1' : 'e0';

      // Classic tan points on paws, chest, lower muzzle & little eyebrow dots
      const paws = y < -0.19 + by;
      const chestPatch = z > 0.28 && y < -0.02 + by && Math.abs(x) < 0.11;
      const lowerMuzzle = z > 0.56 && y < 0.07 + by + P.headY;
      const browDots = z > 0.56 && z < 0.64 && y > 0.14 + by + P.headY && Math.abs(x) > 0.03 && Math.abs(x) < 0.08;
      if (paws || chestPatch || lowerMuzzle || browDots) {
        return shade > 0.46 ? 't1' : 't0';
      }
      return shade > 0.78 ? 'b3' : shade > 0.52 ? 'b2' : shade > 0.25 ? 'b1' : 'b0';
    };

    pack = build27Pack(DACHSHUND_PW, DACHSHUND_PH, 1.02, 0.62, DACHSHUND_PAL, evalFn, shadeFn);
    dachshundCache.set(pose, pack);
  }
  return pack;
}

export function getDachshundPosePack(...args: Parameters<typeof buildDachshundPosePack>): ReturnType<typeof buildDachshundPosePack> {
  return registerAnimalSpritePack(
    buildDachshundPosePack(...args),
    { module: './Dachshund.ts', factory: 'getDachshundPosePack', args },
    buildDachshundPosePack,
  );
}

const DACH_IDLE: readonly DachshundPoseName[] = ['idle0', 'idle1', 'idle0', 'idle2'];
const DACH_WALK: readonly DachshundPoseName[] = ['walk0', 'walk1', 'walk2', 'walk3', 'walk4', 'walk5'];
const DACH_RUN: readonly DachshundPoseName[] = ['run0', 'run1', 'run2', 'run3', 'run4', 'run5'];
const DACH_SNIFF: readonly DachshundPoseName[] = ['sniff0', 'sniff1', 'sniff2', 'sniff1'];

function pickCycle<T>(frames: readonly T[], idx: number): T {
  return sampleAnimalCycle(frames, idx);
}

export class Dachshund extends BasePixelAnimal {
  private readonly motor: CharacterMotor;
  get position() { return this.motor.position; }
  private get vel() { return this.motor.velocity; }

  private home = new THREE.Vector3();
  private state: 'idle' | 'walk' | 'run' | 'sniff' | 'flee' = 'idle';
  private stateT = 0;
  private stateDur = rand(1.2, 2.4);
  private targetYaw = rand(0, Math.PI * 2);
  private gaitPhase = rand(0, Math.PI * 2);

  private readonly centerY = 0.22;

  constructor(ctx: GameContext, startPos: THREE.Vector3) {
    super(
      ctx,
      getDachshundPosePack('idle0').getView(2, 0)!,
      DACHSHUND_PW,
      DACHSHUND_PH,
      DACHSHUND_W,
      DACHSHUND_H,
      'DachshundBillboard',
    );
    this.hp = 40;
    this.maxHp = 40;
    this.motor = new CharacterMotor(ctx.physics);
    this.bindAnimalMotor(this.motor);
    this.motor.radius = 0.28;
    this.motor.height = 0.44;
    this.motor.teleport(startPos);
    this.home.copy(startPos);
    this.hurtboxes.push({ a: new THREE.Vector3(), b: new THREE.Vector3(), radius: 0.36, tag: 'body', enabled: true });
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
    this.vel.x += hit.dir.x * 4.5;
    this.vel.z += hit.dir.z * 4.5;
    this.vel.y = 3.2;
    if (this.hp <= 0) {
      this.alive = false;
      res.killed = true;
    } else {
      this.state = 'flee';
      this.stateT = 0;
      this.stateDur = 2.2;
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
            const r = Math.random();
            this.state = r < 0.35 ? 'sniff' : r < 0.78 ? 'walk' : 'run';
            this.stateT = 0;
            this.stateDur = rand(1.5, 2.8);
            const toHome = Math.hypot(this.home.x - this.position.x, this.home.z - this.position.z);
            this.targetYaw = toHome > 7.5
              ? Math.atan2(this.home.x - this.position.x, this.home.z - this.position.z) + rand(-0.5, 0.5)
              : this.facing + rand(-1.8, 1.8);
          }
        } else if (this.state === 'sniff') {
          if (this.stateT >= this.stateDur) {
            this.state = 'walk';
            this.stateT = 0;
            this.stateDur = rand(1.4, 2.6);
          }
        } else if (this.state === 'walk') {
          this.facing += angleDiff(this.facing, this.targetYaw) * Math.min(1, dt * 7);
          speed = 2.0;
          if (this.stateT >= this.stateDur && this.motor.grounded) {
            this.state = Math.random() < 0.45 ? 'sniff' : 'idle';
            this.stateT = 0;
            this.stateDur = rand(1.2, 2.2);
          }
        } else if (this.state === 'run') {
          this.facing += angleDiff(this.facing, this.targetYaw) * Math.min(1, dt * 8);
          speed = 3.6;
          if (this.stateT >= this.stateDur && this.motor.grounded) {
            this.state = 'sniff';
            this.stateT = 0;
            this.stateDur = rand(1.2, 2.0);
          }
        } else if (this.state === 'flee') {
          if (target && target.alive) {
            this.targetYaw = Math.atan2(this.position.x - target.position.x, this.position.z - target.position.z);
            this.facing += angleDiff(this.facing, this.targetYaw) * Math.min(1, dt * 9);
          }
          speed = 4.2;
          if (this.stateT >= this.stateDur && dist > 5.0 && this.motor.grounded) {
            this.state = 'idle';
            this.stateT = 0;
            this.stateDur = rand(1.2, 2.0);
          }
        }

        this.vel.x = damp(this.vel.x, Math.sin(this.facing) * speed, 10, dt);
        this.vel.z = damp(this.vel.z, Math.cos(this.facing) * speed, 10, dt);
        this.vel.y -= 20 * dt;
        this.motor.update(dt);

        const horiz = Math.hypot(this.vel.x, this.vel.z);
        if (horiz > 0.20 && this.motor.grounded) {
          this.gaitPhase += dt * 8.0 * (0.65 + horiz * 0.25);
        }
      }
      this.syncHurtbox();
    }

    const horiz = Math.hypot(this.vel.x, this.vel.z);
    const bob = this.alive && this.motor.grounded && horiz > 0.20
      ? Math.abs(Math.sin(this.gaitPhase)) * 0.020
      : 0;

    let pose: DachshundPoseName;
    if (!this.alive) pose = 'idle0';
    else if (this.state === 'sniff') pose = pickCycle(DACH_SNIFF, this.stateT * 3.2);
    else if (this.state === 'run' || this.state === 'flee') pose = pickCycle(DACH_RUN, (this.gaitPhase / Math.PI) * 3.0);
    else if (this.state === 'walk') pose = pickCycle(DACH_WALK, (this.gaitPhase / Math.PI) * 2.8);
    else pose = pickCycle(DACH_IDLE, this.stateT * 2.6);

    const deathSink = this.alive ? 0 : Math.min(0.14, this.deadT * 0.35);
    this.renderBillboard(getDachshundPosePack(pose), this.position.y + this.centerY + bob - deathSink, camera, drawingBufferSize);
  }
}
