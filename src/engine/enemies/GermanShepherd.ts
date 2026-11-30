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
// PASTOR ALEMÃO (German Shepherd) — 52×44 @ ANIMAL_PPU
// ============================================================================
export type GermanShepherdPoseName =
  | 'idle0' | 'idle1' | 'idle2'
  | 'walk0' | 'walk1' | 'walk2' | 'walk3' | 'walk4' | 'walk5'
  | 'run0' | 'run1' | 'run2' | 'run3' | 'run4' | 'run5'
  | 'bark0' | 'bark1' | 'bark2';

export const GERMAN_SHEPHERD_PW = 52;
export const GERMAN_SHEPHERD_PH = 44;
export const GERMAN_SHEPHERD_W = GERMAN_SHEPHERD_PW / ANIMAL_PPU;
export const GERMAN_SHEPHERD_H = GERMAN_SHEPHERD_PH / ANIMAL_PPU;

const GERMAN_SHEPHERD_PAL: Record<string, [number, number, number]> = {
  k:  [0x14, 0x12, 0x13], // 1px outline / wet nose / pupils
  // Rich black saddle, back mantle, muzzle mask & tail tip
  b0: [0x1c, 0x19, 0x1b], // deep black shadow
  b1: [0x2e, 0x29, 0x2c], // charcoal black midtone
  b2: [0x4a, 0x42, 0x44], // sable-black highlight
  // Warm golden-tan legs, chest, belly & eyebrows
  t0: [0x7b, 0x4b, 0x22], // tan deep shadow
  t1: [0xa6, 0x6c, 0x33], // warm tan mid-dark
  t2: [0xcd, 0x90, 0x4b], // rich golden-tan midtone
  t3: [0xe6, 0xb6, 0x72], // sunlit tan highlight
  // Inner pointed ear tint
  ep: [0x7e, 0x57, 0x50], // warm muted inner ear
  // Pink tongue when barking
  p0: [0xe2, 0x6a, 0x78],
  W:  [0xff, 0xfd, 0xf7], // eye glint
};

interface GermanShepherdPose {
  bodyY: number;
  headY: number;
  headPitch: number;
  headSway: number;
  mouthOpen: boolean;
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

const GERMAN_SHEPHERD_POSES: Record<GermanShepherdPoseName, GermanShepherdPose> = {
  idle0: {
    bodyY: 0.0, headY: 0.0, headPitch: 0.02, headSway: 0.0, mouthOpen: false, tailWag: 0.0, tailLift: 0.0,
    fl: 0, fr: 0, bl: 0, br: 0, flLift: 0, frLift: 0, blLift: 0, brLift: 0,
  },
  idle1: {
    bodyY: 0.012, headY: 0.018, headPitch: 0.06, headSway: 0.025, mouthOpen: false, tailWag: 0.08, tailLift: 0.04,
    fl: 0, fr: 0, bl: 0, br: 0, flLift: 0, frLift: 0, blLift: 0, brLift: 0,
  },
  idle2: {
    bodyY: -0.008, headY: -0.010, headPitch: -0.02, headSway: -0.025, mouthOpen: false, tailWag: -0.08, tailLift: -0.02,
    fl: 0, fr: 0, bl: 0, br: 0, flLift: 0, frLift: 0, blLift: 0, brLift: 0,
  },

  walk0: {
    bodyY: 0.012, headY: 0.006, headPitch: 0.0, headSway: 0.01, mouthOpen: false, tailWag: 0.07, tailLift: 0.04,
    fl: 0.18, fr: -0.14, bl: -0.15, br: 0.16, flLift: 0.09, frLift: 0.0, blLift: 0.0, brLift: 0.08,
  },
  walk1: {
    bodyY: 0.022, headY: 0.012, headPitch: 0.02, headSway: 0.0, mouthOpen: false, tailWag: 0.03, tailLift: 0.06,
    fl: 0.08, fr: -0.04, bl: -0.06, br: 0.08, flLift: 0.04, frLift: 0.06, blLift: 0.06, brLift: 0.03,
  },
  walk2: {
    bodyY: -0.006, headY: 0.0, headPitch: -0.02, headSway: -0.01, mouthOpen: false, tailWag: -0.03, tailLift: 0.03,
    fl: -0.04, fr: 0.10, bl: 0.08, br: -0.05, flLift: 0.0, frLift: 0.09, blLift: 0.08, brLift: 0.0,
  },
  walk3: {
    bodyY: 0.012, headY: 0.006, headPitch: 0.0, headSway: -0.01, mouthOpen: false, tailWag: -0.07, tailLift: 0.04,
    fl: -0.14, fr: 0.18, bl: 0.16, br: -0.15, flLift: 0.0, frLift: 0.09, blLift: 0.08, brLift: 0.0,
  },
  walk4: {
    bodyY: 0.022, headY: 0.012, headPitch: 0.02, headSway: 0.0, mouthOpen: false, tailWag: -0.03, tailLift: 0.06,
    fl: -0.04, fr: 0.08, bl: 0.08, br: -0.06, flLift: 0.06, frLift: 0.04, blLift: 0.03, brLift: 0.06,
  },
  walk5: {
    bodyY: -0.006, headY: 0.0, headPitch: -0.02, headSway: 0.01, mouthOpen: false, tailWag: 0.03, tailLift: 0.03,
    fl: 0.10, fr: -0.04, bl: -0.05, br: 0.08, flLift: 0.09, frLift: 0.0, blLift: 0.0, brLift: 0.08,
  },

  run0: {
    bodyY: 0.016, headY: 0.01, headPitch: -0.06, headSway: 0.0, mouthOpen: true, tailWag: 0.06, tailLift: 0.12,
    fl: 0.28, fr: 0.16, bl: -0.26, br: -0.14, flLift: 0.16, frLift: 0.10, blLift: 0.06, brLift: 0.0,
  },
  run1: {
    bodyY: 0.052, headY: 0.03, headPitch: -0.04, headSway: 0.0, mouthOpen: true, tailWag: 0.02, tailLift: 0.16,
    fl: 0.30, fr: 0.24, bl: -0.30, br: -0.22, flLift: 0.20, frLift: 0.18, blLift: 0.18, brLift: 0.15,
  },
  run2: {
    bodyY: 0.022, headY: 0.01, headPitch: -0.06, headSway: 0.0, mouthOpen: true, tailWag: -0.04, tailLift: 0.13,
    fl: -0.06, fr: 0.08, bl: 0.12, br: -0.04, flLift: 0.04, frLift: 0.10, blLift: 0.14, brLift: 0.06,
  },
  run3: {
    bodyY: -0.016, headY: -0.01, headPitch: -0.08, headSway: 0.0, mouthOpen: true, tailWag: -0.06, tailLift: 0.10,
    fl: -0.24, fr: -0.14, bl: 0.26, br: 0.16, flLift: 0.02, frLift: 0.06, blLift: 0.12, brLift: 0.08,
  },
  run4: {
    bodyY: 0.028, headY: 0.015, headPitch: -0.05, headSway: 0.0, mouthOpen: true, tailWag: -0.02, tailLift: 0.14,
    fl: -0.10, fr: -0.02, bl: 0.14, br: 0.22, flLift: 0.10, frLift: 0.14, blLift: 0.08, brLift: 0.14,
  },
  run5: {
    bodyY: -0.008, headY: 0.0, headPitch: -0.06, headSway: 0.0, mouthOpen: true, tailWag: 0.04, tailLift: 0.11,
    fl: 0.16, fr: 0.04, bl: -0.12, br: -0.02, flLift: 0.12, frLift: 0.05, blLift: 0.02, brLift: 0.04,
  },

  bark0: {
    bodyY: -0.018, headY: 0.03, headPitch: 0.14, headSway: 0.0, mouthOpen: true, tailWag: 0.10, tailLift: 0.16,
    fl: 0.12, fr: 0.12, bl: -0.08, br: -0.08, flLift: 0.0, frLift: 0.0, blLift: 0.0, brLift: 0.0,
  },
  bark1: {
    bodyY: 0.012, headY: 0.065, headPitch: 0.26, headSway: 0.02, mouthOpen: true, tailWag: -0.10, tailLift: 0.22,
    fl: 0.15, fr: 0.13, bl: -0.10, br: -0.10, flLift: 0.04, frLift: 0.02, blLift: 0.0, brLift: 0.0,
  },
  bark2: {
    bodyY: -0.010, headY: 0.035, headPitch: 0.16, headSway: -0.02, mouthOpen: true, tailWag: 0.08, tailLift: 0.18,
    fl: 0.10, fr: 0.10, bl: -0.06, br: -0.06, flLift: 0.0, frLift: 0.0, blLift: 0.0, brLift: 0.0,
  },
};

const germanShepherdCache = new Map<GermanShepherdPoseName, Boar27Pack>();

function buildGermanShepherdPosePack(pose: GermanShepherdPoseName): Boar27Pack {
  let pack = germanShepherdCache.get(pose);
  if (!pack) {
    const P = GERMAN_SHEPHERD_POSES[pose];
    const by = P.bodyY;
    const hPivotX = P.headSway;
    const hPivotY = 0.23 + P.headY + by;
    const hPivotZ = 0.38;
    const cosP = Math.cos(P.headPitch);
    const sinP = Math.sin(P.headPitch);

    const evalFn: SdfEvaluator = (x, y, z) => {
      // 1. Noble sloped athletic German Shepherd silhouette
      const chest = sdEllipsoid(x, y, z, 0, 0.05 + by, 0.18, 0.175, 0.185, 0.22);
      const waist = sdEllipsoid(x, y, z, 0, 0.04 + by, -0.07, 0.155, 0.155, 0.22);
      const rump = sdEllipsoid(x, y, z, 0, 0.015 + by, -0.29, 0.16, 0.155, 0.19);
      const neck = sdCapsule(x, y, z, 0, 0.11 + by, 0.22, hPivotX * 0.5, hPivotY - 0.02, hPivotZ - 0.04, 0.125, 0.098);

      let body = smin(chest, waist, 0.07);
      body = smin(body, rump, 0.07);
      body = smin(body, neck, 0.06);

      // Bushy saber-curved tail
      const tw = P.tailWag;
      const tl = P.tailLift;
      const tail1 = sdCapsule(x, y, z, 0, 0.05 + by, -0.44, tw * 0.4, -0.09 + tl * 0.45 + by, -0.60, 0.052, 0.046);
      const tail2 = sdCapsule(x, y, z, tw * 0.4, -0.09 + tl * 0.45 + by, -0.60, tw * 0.85, -0.02 + tl * 0.85 + by, -0.74, 0.044, 0.026);
      body = smin(body, smin(tail1, tail2, 0.025), 0.03);

      // 2. Wedge-shaped alert head with tall upright pointed ears
      const lx = x - hPivotX;
      const dy = y - hPivotY;
      const dz = z - hPivotZ;
      const lz = dz * cosP + dy * sinP;
      const ly = -dz * sinP + dy * cosP;

      const skull = sdEllipsoid(lx, ly, lz, 0, 0.035, 0.01, 0.125, 0.115, 0.145);
      const snout = sdCapsule(lx, ly, lz, 0, 0.0, 0.08, 0, -0.018, 0.27, 0.076, 0.048);
      const jaw = sdEllipsoid(lx, ly, lz, 0, P.mouthOpen ? -0.068 : -0.044, 0.20, 0.046, 0.028, 0.074);
      const head = smin(smin(skull, snout, 0.035), jaw, 0.025);
      body = smin(body, head, 0.03);

      const tongue = P.mouthOpen
        ? sdCapsule(lx, ly, lz, 0, -0.044, 0.21, 0, -0.088, 0.26, 0.022, 0.017)
        : 999;

      // Iconic large pointed upright German Shepherd ears
      const earL = sdCapsule(lx, ly, lz, -0.072, 0.11, -0.02, -0.102, 0.285, 0.01, 0.048, 0.016);
      const earR = sdCapsule(lx, ly, lz,  0.072, 0.11, -0.02,  0.102, 0.285, 0.01, 0.048, 0.016);
      const ears = Math.min(earL, earR);
      const earInL = sdCapsule(lx, ly, lz, -0.072, 0.12, 0.005, -0.098, 0.255, 0.026, 0.028, 0.010);
      const earInR = sdCapsule(lx, ly, lz,  0.072, 0.12, 0.005,  0.098, 0.255, 0.026, 0.028, 0.010);
      const earInner = Math.min(earInL, earInR);

      // Wet black nose + alert eyes + glint
      const nose = sdEllipsoid(lx, ly, lz, 0, -0.008, 0.312, 0.036, 0.028, 0.028);
      const eyeL = sdEllipsoid(lx, ly, lz, -0.072, 0.048, 0.115, 0.025, 0.024, 0.024);
      const eyeR = sdEllipsoid(lx, ly, lz,  0.072, 0.048, 0.115, 0.025, 0.024, 0.024);
      const eyes = Math.min(eyeL, eyeR);
      const glintL = sdEllipsoid(lx, ly, lz, -0.080, 0.056, 0.134, 0.010, 0.010, 0.010);
      const glintR = sdEllipsoid(lx, ly, lz,  0.080, 0.056, 0.134, 0.010, 0.010, 0.010);
      const glints = Math.min(glintL, glintR);

      // 3. Strong muscular legs + paws
      const frontLeg = (sx: number, swing: number, lift: number) => {
        const topY = -0.06 + by, topZ = 0.19;
        const knY = -0.26 + by * 0.4 + lift * 0.45;
        const knZ = 0.20 + swing * 0.55;
        const ftY = -0.49 + lift;
        const ftZ = 0.21 + swing;
        const upper = sdCapsule(x, y, z, sx, topY, topZ, sx, knY, knZ, 0.056, 0.040);
        const lower = sdCapsule(x, y, z, sx, knY, knZ, sx, ftY, ftZ, 0.038, 0.032);
        const paw = sdEllipsoid(x, y, z, sx, ftY - 0.012, ftZ + 0.026, 0.042, 0.026, 0.054);
        return smin(smin(upper, lower, 0.02), paw, 0.015);
      };
      const hindLeg = (sx: number, swing: number, lift: number) => {
        const topY = -0.06 + by, topZ = -0.25;
        const hkY = -0.26 + by * 0.4 + lift * 0.45;
        const hkZ = -0.35 + swing * 0.50;
        const ftY = -0.49 + lift;
        const ftZ = -0.28 + swing;
        const upper = sdCapsule(x, y, z, sx, topY, topZ, sx, hkY, hkZ, 0.066, 0.042);
        const lower = sdCapsule(x, y, z, sx, hkY, hkZ, sx, ftY, ftZ, 0.038, 0.032);
        const paw = sdEllipsoid(x, y, z, sx, ftY - 0.012, ftZ + 0.026, 0.042, 0.026, 0.054);
        return smin(smin(upper, lower, 0.02), paw, 0.015);
      };

      const legs = Math.min(
        Math.min(frontLeg(-0.115, P.fl, P.flLift), frontLeg(0.115, P.fr, P.frLift)),
        Math.min(hindLeg(-0.120, P.bl, P.blLift), hindLeg(0.120, P.br, P.brLift)),
      );
      body = smin(body, legs, 0.03);

      let d = body, mat = 'coat';
      if (ears < d) { d = ears; mat = 'black'; }
      if (earInner < d) { d = earInner; mat = 'earInner'; }
      if (tongue < d) { d = tongue; mat = 'tongue'; }
      if (nose < d) { d = nose; mat = 'dark'; }
      if (eyes < d) { d = eyes; mat = 'dark'; }
      if (glints < d) { d = glints; mat = 'glint'; }
      return { d, mat };
    };

    const shadeFn: ColorShaper = (mat, shade, x, y, z) => {
      if (mat === 'glint') return 'W';
      if (mat === 'dark') return 'k';
      if (mat === 'tongue') return 'p0';
      if (mat === 'earInner') return shade > 0.45 ? 'ep' : 'b1';
      if (mat === 'black') return shade > 0.72 ? 'b2' : shade > 0.36 ? 'b1' : 'b0';

      // Iconic black-and-tan German Shepherd saddle, dorsal neck, muzzle mask & dark tail
      const saddle = z < 0.24 && z > -0.42 && y > 0.01 + by - Math.abs(x) * 0.18;
      const tailDark = z < -0.45 && y > -0.14 + by;
      const muzzleMask = z > 0.50;
      const foreheadCap = z > 0.30 && z <= 0.50 && y > 0.27 + by + P.headY;
      if (saddle || tailDark || muzzleMask || foreheadCap) {
        return shade > 0.74 ? 'b2' : shade > 0.38 ? 'b1' : 'b0';
      }
      return shade > 0.76 ? 't3' : shade > 0.50 ? 't2' : shade > 0.25 ? 't1' : 't0';
    };

    pack = build27Pack(GERMAN_SHEPHERD_PW, GERMAN_SHEPHERD_PH, 1.00, 0.86, GERMAN_SHEPHERD_PAL, evalFn, shadeFn);
    germanShepherdCache.set(pose, pack);
  }
  return pack;
}

export function getGermanShepherdPosePack(...args: Parameters<typeof buildGermanShepherdPosePack>): ReturnType<typeof buildGermanShepherdPosePack> {
  return registerAnimalSpritePack(
    buildGermanShepherdPosePack(...args),
    { module: './GermanShepherd.ts', factory: 'getGermanShepherdPosePack', args },
    buildGermanShepherdPosePack,
  );
}

const GSD_IDLE: readonly GermanShepherdPoseName[] = ['idle0', 'idle1', 'idle0', 'idle2'];
const GSD_WALK: readonly GermanShepherdPoseName[] = ['walk0', 'walk1', 'walk2', 'walk3', 'walk4', 'walk5'];
const GSD_RUN: readonly GermanShepherdPoseName[] = ['run0', 'run1', 'run2', 'run3', 'run4', 'run5'];
const GSD_BARK: readonly GermanShepherdPoseName[] = ['bark0', 'bark1', 'bark2', 'bark1'];

function pickCycle<T>(frames: readonly T[], idx: number): T {
  return sampleAnimalCycle(frames, idx);
}

export class GermanShepherd extends BasePixelAnimal {
  private readonly motor: CharacterMotor;
  get position() { return this.motor.position; }
  private get vel() { return this.motor.velocity; }

  private home = new THREE.Vector3();
  private state: 'idle' | 'walk' | 'run' | 'bark' | 'flee' = 'idle';
  private stateT = 0;
  private stateDur = rand(1.4, 2.8);
  private targetYaw = rand(0, Math.PI * 2);
  private gaitPhase = rand(0, Math.PI * 2);

  private readonly centerY = 0.40;

  constructor(ctx: GameContext, startPos: THREE.Vector3) {
    super(
      ctx,
      getGermanShepherdPosePack('idle0').getView(2, 0)!,
      GERMAN_SHEPHERD_PW,
      GERMAN_SHEPHERD_PH,
      GERMAN_SHEPHERD_W,
      GERMAN_SHEPHERD_H,
      'GermanShepherdBillboard',
    );
    this.hp = 70;
    this.maxHp = 70;
    this.motor = new CharacterMotor(ctx.physics);
    this.bindAnimalMotor(this.motor);
    this.motor.radius = 0.38;
    this.motor.height = 0.80;
    this.motor.teleport(startPos);
    this.home.copy(startPos);
    this.hurtboxes.push({ a: new THREE.Vector3(), b: new THREE.Vector3(), radius: 0.48, tag: 'body', enabled: true });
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
    this.vel.x += hit.dir.x * 3.8;
    this.vel.z += hit.dir.z * 3.8;
    this.vel.y = 2.8;
    if (this.hp <= 0) {
      this.alive = false;
      res.killed = true;
    } else {
      this.state = 'flee';
      this.stateT = 0;
      this.stateDur = 2.4;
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

        // Alert guard dog: barks attentively when player gets within ~3.2m
        if (this.state !== 'flee' && dist < 3.2 && this.state !== 'bark' && this.stateT > 1.0) {
          this.state = 'bark';
          this.stateT = 0;
          this.stateDur = rand(1.4, 2.2);
        }

        if (this.state === 'idle') {
          if (this.stateT >= this.stateDur) {
            this.state = Math.random() < 0.25 ? 'run' : 'walk';
            this.stateT = 0;
            this.stateDur = rand(1.8, 3.2);
            const toHome = Math.hypot(this.home.x - this.position.x, this.home.z - this.position.z);
            this.targetYaw = toHome > 9.0
              ? Math.atan2(this.home.x - this.position.x, this.home.z - this.position.z) + rand(-0.4, 0.4)
              : this.facing + rand(-1.6, 1.6);
          }
        } else if (this.state === 'bark') {
          if (target && target.alive && dist < 7.0) {
            this.targetYaw = Math.atan2(target.position.x - this.position.x, target.position.z - this.position.z);
            this.facing += angleDiff(this.facing, this.targetYaw) * Math.min(1, dt * 8);
          }
          if (this.stateT >= this.stateDur) {
            this.state = 'idle';
            this.stateT = 0;
            this.stateDur = rand(1.4, 2.4);
          }
        } else if (this.state === 'walk') {
          this.facing += angleDiff(this.facing, this.targetYaw) * Math.min(1, dt * 6);
          speed = 2.4;
          if (this.stateT >= this.stateDur && this.motor.grounded) {
            this.state = 'idle';
            this.stateT = 0;
            this.stateDur = rand(1.3, 2.4);
          }
        } else if (this.state === 'run') {
          this.facing += angleDiff(this.facing, this.targetYaw) * Math.min(1, dt * 7);
          speed = 4.6;
          if (this.stateT >= this.stateDur && this.motor.grounded) {
            this.state = 'idle';
            this.stateT = 0;
            this.stateDur = rand(1.2, 2.2);
          }
        } else if (this.state === 'flee') {
          if (target && target.alive) {
            this.targetYaw = Math.atan2(this.position.x - target.position.x, this.position.z - target.position.z);
            this.facing += angleDiff(this.facing, this.targetYaw) * Math.min(1, dt * 9);
          }
          speed = 5.0;
          if (this.stateT >= this.stateDur && dist > 6.0 && this.motor.grounded) {
            this.state = 'idle';
            this.stateT = 0;
            this.stateDur = rand(1.4, 2.2);
          }
        }

        this.vel.x = damp(this.vel.x, Math.sin(this.facing) * speed, 9, dt);
        this.vel.z = damp(this.vel.z, Math.cos(this.facing) * speed, 9, dt);
        this.vel.y -= 20 * dt;
        this.motor.update(dt);

        const horiz = Math.hypot(this.vel.x, this.vel.z);
        if (horiz > 0.22 && this.motor.grounded) {
          this.gaitPhase += dt * 6.0 * (0.65 + horiz * 0.22);
        }
      }
      this.syncHurtbox();
    }

    const horiz = Math.hypot(this.vel.x, this.vel.z);
    const bob = this.alive && this.motor.grounded && horiz > 0.22
      ? Math.abs(Math.sin(this.gaitPhase)) * 0.030
      : 0;

    let pose: GermanShepherdPoseName;
    if (!this.alive) pose = 'idle0';
    else if (this.state === 'bark') pose = pickCycle(GSD_BARK, this.stateT * 4.5);
    else if (this.state === 'run' || this.state === 'flee') pose = pickCycle(GSD_RUN, (this.gaitPhase / Math.PI) * 2.8);
    else if (this.state === 'walk') pose = pickCycle(GSD_WALK, (this.gaitPhase / Math.PI) * 2.6);
    else pose = pickCycle(GSD_IDLE, this.stateT * 2.2);

    const deathSink = this.alive ? 0 : Math.min(0.22, this.deadT * 0.4);
    this.renderBillboard(getGermanShepherdPosePack(pose), this.position.y + this.centerY + bob - deathSink, camera, drawingBufferSize);
  }
}
