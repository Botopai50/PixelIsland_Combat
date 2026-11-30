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
// LABRADOR (Golden / Yellow Labrador Retriever) — 48×40 @ ANIMAL_PPU
// ============================================================================
export type LabradorPoseName =
  | 'idle0' | 'idle1' | 'idle2'
  | 'walk0' | 'walk1' | 'walk2' | 'walk3' | 'walk4' | 'walk5'
  | 'run0' | 'run1' | 'run2' | 'run3' | 'run4' | 'run5'
  | 'bark0' | 'bark1' | 'bark2';

export const LABRADOR_PW = 48;
export const LABRADOR_PH = 40;
export const LABRADOR_W = LABRADOR_PW / ANIMAL_PPU;
export const LABRADOR_H = LABRADOR_PH / ANIMAL_PPU;

const LABRADOR_PAL: Record<string, [number, number, number]> = {
  k:  [0x17, 0x13, 0x12], // 1px outline / wet nose / pupils
  // Warm golden-honey Labrador coat
  g0: [0x8b, 0x5c, 0x26], // deep honey-amber shadow
  g1: [0xb8, 0x81, 0x3b], // rich golden mid-dark
  g2: [0xdc, 0xa8, 0x58], // warm golden midtone
  g3: [0xf1, 0xcb, 0x82], // sunlit yellow-gold highlight
  // Soft cream chest, belly & ear-edge highlights
  c0: [0xd4, 0xba, 0x8c], // cream shadow
  c1: [0xf4, 0xe4, 0xc0], // warm cream highlight
  // Darker honey-gold ears
  e0: [0x78, 0x4b, 0x1e], // ear shadow
  e1: [0xa6, 0x6d, 0x2f], // ear midtone
  // Red dog collar + gold tag
  r0: [0x8a, 0x1d, 0x24], // collar shadow
  r1: [0xcf, 0x32, 0x3a], // collar bright red
  t0: [0xf2, 0xca, 0x4e], // brass collar tag
  // Happy pink tongue
  p0: [0xe6, 0x6e, 0x7e], // pink tongue
  W:  [0xff, 0xfd, 0xf7], // eye glint
};

interface LabradorPose {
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

const LABRADOR_POSES: Record<LabradorPoseName, LabradorPose> = {
  idle0: {
    bodyY: 0.0, headY: 0.0, headPitch: 0.02, headSway: 0.0, mouthOpen: false, tailWag: 0.0, tailLift: 0.04,
    fl: 0, fr: 0, bl: 0, br: 0, flLift: 0, frLift: 0, blLift: 0, brLift: 0,
  },
  idle1: {
    bodyY: 0.012, headY: 0.016, headPitch: 0.06, headSway: 0.025, mouthOpen: true, tailWag: 0.14, tailLift: 0.10,
    fl: 0, fr: 0, bl: 0, br: 0, flLift: 0, frLift: 0, blLift: 0, brLift: 0,
  },
  idle2: {
    bodyY: -0.008, headY: -0.010, headPitch: -0.02, headSway: -0.025, mouthOpen: true, tailWag: -0.14, tailLift: 0.08,
    fl: 0, fr: 0, bl: 0, br: 0, flLift: 0, frLift: 0, blLift: 0, brLift: 0,
  },

  walk0: {
    bodyY: 0.012, headY: 0.008, headPitch: 0.02, headSway: 0.01, mouthOpen: true, tailWag: 0.12, tailLift: 0.08,
    fl: 0.17, fr: -0.13, bl: -0.14, br: 0.15, flLift: 0.09, frLift: 0.0, blLift: 0.0, brLift: 0.08,
  },
  walk1: {
    bodyY: 0.022, headY: 0.014, headPitch: 0.03, headSway: 0.0, mouthOpen: true, tailWag: 0.06, tailLift: 0.10,
    fl: 0.08, fr: -0.04, bl: -0.06, br: 0.08, flLift: 0.04, frLift: 0.06, blLift: 0.06, brLift: 0.03,
  },
  walk2: {
    bodyY: -0.006, headY: 0.0, headPitch: 0.0, headSway: -0.01, mouthOpen: false, tailWag: -0.06, tailLift: 0.07,
    fl: -0.04, fr: 0.10, bl: 0.08, br: -0.05, flLift: 0.0, frLift: 0.09, blLift: 0.08, brLift: 0.0,
  },
  walk3: {
    bodyY: 0.012, headY: 0.008, headPitch: 0.02, headSway: -0.01, mouthOpen: true, tailWag: -0.12, tailLift: 0.08,
    fl: -0.13, fr: 0.17, bl: 0.15, br: -0.14, flLift: 0.0, frLift: 0.09, blLift: 0.08, brLift: 0.0,
  },
  walk4: {
    bodyY: 0.022, headY: 0.014, headPitch: 0.03, headSway: 0.0, mouthOpen: true, tailWag: -0.06, tailLift: 0.10,
    fl: -0.04, fr: 0.08, bl: 0.08, br: -0.06, flLift: 0.06, frLift: 0.04, blLift: 0.03, brLift: 0.06,
  },
  walk5: {
    bodyY: -0.006, headY: 0.0, headPitch: 0.0, headSway: 0.01, mouthOpen: false, tailWag: 0.06, tailLift: 0.07,
    fl: 0.10, fr: -0.04, bl: -0.05, br: 0.08, flLift: 0.09, frLift: 0.0, blLift: 0.0, brLift: 0.08,
  },

  run0: {
    bodyY: 0.015, headY: 0.01, headPitch: -0.04, headSway: 0.0, mouthOpen: true, tailWag: 0.10, tailLift: 0.14,
    fl: 0.26, fr: 0.16, bl: -0.24, br: -0.14, flLift: 0.16, frLift: 0.10, blLift: 0.06, brLift: 0.0,
  },
  run1: {
    bodyY: 0.050, headY: 0.03, headPitch: -0.02, headSway: 0.0, mouthOpen: true, tailWag: 0.04, tailLift: 0.18,
    fl: 0.28, fr: 0.24, bl: -0.28, br: -0.22, flLift: 0.20, frLift: 0.18, blLift: 0.18, brLift: 0.15,
  },
  run2: {
    bodyY: 0.022, headY: 0.01, headPitch: -0.05, headSway: 0.0, mouthOpen: true, tailWag: -0.06, tailLift: 0.15,
    fl: -0.06, fr: 0.08, bl: 0.12, br: -0.04, flLift: 0.04, frLift: 0.10, blLift: 0.14, brLift: 0.06,
  },
  run3: {
    bodyY: -0.014, headY: -0.01, headPitch: -0.06, headSway: 0.0, mouthOpen: true, tailWag: -0.10, tailLift: 0.12,
    fl: -0.22, fr: -0.14, bl: 0.24, br: 0.16, flLift: 0.02, frLift: 0.06, blLift: 0.12, brLift: 0.08,
  },
  run4: {
    bodyY: 0.028, headY: 0.015, headPitch: -0.03, headSway: 0.0, mouthOpen: true, tailWag: -0.04, tailLift: 0.16,
    fl: -0.10, fr: -0.02, bl: 0.14, br: 0.20, flLift: 0.10, frLift: 0.14, blLift: 0.08, brLift: 0.14,
  },
  run5: {
    bodyY: -0.008, headY: 0.0, headPitch: -0.04, headSway: 0.0, mouthOpen: true, tailWag: 0.06, tailLift: 0.13,
    fl: 0.14, fr: 0.04, bl: -0.12, br: -0.02, flLift: 0.12, frLift: 0.05, blLift: 0.02, brLift: 0.04,
  },

  bark0: {
    bodyY: -0.020, headY: 0.03, headPitch: 0.16, headSway: 0.0, mouthOpen: true, tailWag: 0.18, tailLift: 0.18,
    fl: 0.12, fr: 0.12, bl: -0.06, br: -0.06, flLift: 0.0, frLift: 0.0, blLift: 0.0, brLift: 0.0,
  },
  bark1: {
    bodyY: 0.015, headY: 0.07, headPitch: 0.28, headSway: 0.02, mouthOpen: true, tailWag: -0.18, tailLift: 0.24,
    fl: 0.16, fr: 0.14, bl: -0.08, br: -0.08, flLift: 0.06, frLift: 0.04, blLift: 0.0, brLift: 0.0,
  },
  bark2: {
    bodyY: -0.010, headY: 0.04, headPitch: 0.18, headSway: -0.02, mouthOpen: true, tailWag: 0.16, tailLift: 0.20,
    fl: 0.10, fr: 0.10, bl: -0.04, br: -0.04, flLift: 0.0, frLift: 0.0, blLift: 0.0, brLift: 0.0,
  },
};

const labradorCache = new Map<LabradorPoseName, Boar27Pack>();

function buildLabradorPosePack(pose: LabradorPoseName): Boar27Pack {
  let pack = labradorCache.get(pose);
  if (!pack) {
    const P = LABRADOR_POSES[pose];
    const by = P.bodyY;
    const hPivotX = P.headSway;
    const hPivotY = 0.20 + P.headY + by;
    const hPivotZ = 0.36;
    const cosP = Math.cos(P.headPitch);
    const sinP = Math.sin(P.headPitch);

    const evalFn: SdfEvaluator = (x, y, z) => {
      // 1. Athletic Labrador chest, barrel & hindquarters
      const chest = sdEllipsoid(x, y, z, 0, 0.03 + by, 0.17, 0.185, 0.18, 0.21);
      const waist = sdEllipsoid(x, y, z, 0, 0.04 + by, -0.06, 0.165, 0.165, 0.22);
      const rump = sdEllipsoid(x, y, z, 0, 0.05 + by, -0.27, 0.165, 0.16, 0.18);
      const neck = sdCapsule(x, y, z, 0, 0.08 + by, 0.22, hPivotX * 0.5, hPivotY - 0.02, hPivotZ - 0.04, 0.125, 0.105);

      let body = smin(chest, waist, 0.07);
      body = smin(body, rump, 0.07);
      body = smin(body, neck, 0.06);

      // Red collar + gold tag around neck
      const collar = sdCapsule(x, y, z, 0, 0.11 + by, 0.26, hPivotX * 0.35, 0.135 + by, 0.29, 0.128, 0.122);
      const tag = sdEllipsoid(x, y, z, hPivotX * 0.35, 0.015 + by, 0.365, 0.028, 0.032, 0.018);

      // Thick iconic Labrador "otter tail"
      const tw = P.tailWag;
      const tl = P.tailLift;
      const tail1 = sdCapsule(x, y, z, 0, 0.10 + by, -0.41, tw * 0.55, 0.15 + tl * 0.5 + by, -0.58, 0.056, 0.042);
      const tail2 = sdCapsule(x, y, z, tw * 0.55, 0.15 + tl * 0.5 + by, -0.58, tw * 1.05, 0.21 + tl * 0.9 + by, -0.71, 0.040, 0.024);
      body = smin(body, smin(tail1, tail2, 0.025), 0.03);

      // 2. Broad friendly Labrador head
      const lx = x - hPivotX;
      const dy = y - hPivotY;
      const dz = z - hPivotZ;
      const lz = dz * cosP + dy * sinP;
      const ly = -dz * sinP + dy * cosP;

      const skull = sdEllipsoid(lx, ly, lz, 0, 0.035, 0.02, 0.135, 0.125, 0.145);
      const muzzle = sdCapsule(lx, ly, lz, 0, -0.005, 0.08, 0, -0.020, 0.24, 0.082, 0.064);
      const jaw = sdEllipsoid(lx, ly, lz, 0, P.mouthOpen ? -0.072 : -0.048, 0.18, 0.056, 0.032, 0.072);
      const head = smin(smin(skull, muzzle, 0.04), jaw, 0.025);
      body = smin(body, head, 0.03);

      // Happy pink tongue when panting/barking
      const tongue = P.mouthOpen
        ? sdCapsule(lx, ly, lz, 0, -0.048, 0.19, 0, -0.095, 0.245, 0.026, 0.020)
        : 999;

      // Soft floppy triangular ears hanging beside cheeks
      const earL = sdCapsule(lx, ly, lz, -0.115, 0.085, 0.00, -0.155, -0.045, 0.02, 0.046, 0.034);
      const earR = sdCapsule(lx, ly, lz,  0.115, 0.085, 0.00,  0.155, -0.045, 0.02, 0.046, 0.034);
      const ears = Math.min(earL, earR);

      // Wet black nose + warm expressive eyes + glint
      const nose = sdEllipsoid(lx, ly, lz, 0, -0.005, 0.285, 0.042, 0.032, 0.030);
      const eyeL = sdEllipsoid(lx, ly, lz, -0.080, 0.048, 0.118, 0.027, 0.027, 0.025);
      const eyeR = sdEllipsoid(lx, ly, lz,  0.080, 0.048, 0.118, 0.027, 0.027, 0.025);
      const eyes = Math.min(eyeL, eyeR);
      const glintL = sdEllipsoid(lx, ly, lz, -0.088, 0.058, 0.138, 0.011, 0.011, 0.011);
      const glintR = sdEllipsoid(lx, ly, lz,  0.088, 0.058, 0.138, 0.011, 0.011, 0.011);
      const glints = Math.min(glintL, glintR);

      // 3. Sturdy athletic legs + paws
      const frontLeg = (sx: number, swing: number, lift: number) => {
        const topY = -0.07 + by, topZ = 0.18;
        const knY = -0.26 + by * 0.4 + lift * 0.45;
        const knZ = 0.19 + swing * 0.55;
        const ftY = -0.46 + lift;
        const ftZ = 0.20 + swing;
        const upper = sdCapsule(x, y, z, sx, topY, topZ, sx, knY, knZ, 0.058, 0.042);
        const lower = sdCapsule(x, y, z, sx, knY, knZ, sx, ftY, ftZ, 0.040, 0.034);
        const paw = sdEllipsoid(x, y, z, sx, ftY - 0.012, ftZ + 0.028, 0.044, 0.028, 0.056);
        return smin(smin(upper, lower, 0.02), paw, 0.015);
      };
      const hindLeg = (sx: number, swing: number, lift: number) => {
        const topY = -0.06 + by, topZ = -0.24;
        const hkY = -0.25 + by * 0.4 + lift * 0.45;
        const hkZ = -0.31 + swing * 0.50;
        const ftY = -0.46 + lift;
        const ftZ = -0.25 + swing;
        const upper = sdCapsule(x, y, z, sx, topY, topZ, sx, hkY, hkZ, 0.066, 0.044);
        const lower = sdCapsule(x, y, z, sx, hkY, hkZ, sx, ftY, ftZ, 0.040, 0.034);
        const paw = sdEllipsoid(x, y, z, sx, ftY - 0.012, ftZ + 0.028, 0.044, 0.028, 0.056);
        return smin(smin(upper, lower, 0.02), paw, 0.015);
      };

      const legs = Math.min(
        Math.min(frontLeg(-0.115, P.fl, P.flLift), frontLeg(0.115, P.fr, P.frLift)),
        Math.min(hindLeg(-0.120, P.bl, P.blLift), hindLeg(0.120, P.br, P.brLift)),
      );
      body = smin(body, legs, 0.03);

      let d = body, mat = 'coat';
      if (ears < d) { d = ears; mat = 'ear'; }
      if (collar < d + 0.008) { d = collar; mat = 'collar'; }
      if (tag < d) { d = tag; mat = 'tag'; }
      if (tongue < d) { d = tongue; mat = 'tongue'; }
      if (nose < d) { d = nose; mat = 'dark'; }
      if (eyes < d) { d = eyes; mat = 'dark'; }
      if (glints < d) { d = glints; mat = 'glint'; }
      return { d, mat };
    };

    const shadeFn: ColorShaper = (mat, shade, _x, y, z) => {
      if (mat === 'glint') return 'W';
      if (mat === 'dark') return 'k';
      if (mat === 'tongue') return 'p0';
      if (mat === 'tag') return 't0';
      if (mat === 'collar') return shade > 0.45 ? 'r1' : 'r0';
      if (mat === 'ear') return shade > 0.48 ? 'e1' : 'e0';

      // Lighter cream chest/belly/paws on a warm golden coat
      if ((y < -0.08 + by && z > -0.20) || (z > 0.20 && y < 0.06 + by && y > -0.14 + by)) {
        return shade > 0.48 ? 'c1' : 'c0';
      }
      return shade > 0.78 ? 'g3' : shade > 0.52 ? 'g2' : shade > 0.26 ? 'g1' : 'g0';
    };

    pack = build27Pack(LABRADOR_PW, LABRADOR_PH, 0.96, 0.82, LABRADOR_PAL, evalFn, shadeFn);
    labradorCache.set(pose, pack);
  }
  return pack;
}

export function getLabradorPosePack(...args: Parameters<typeof buildLabradorPosePack>): ReturnType<typeof buildLabradorPosePack> {
  return registerAnimalSpritePack(buildLabradorPosePack(...args), { module: './Labrador.ts', factory: 'getLabradorPosePack', args }, buildLabradorPosePack);
}

const LAB_IDLE: readonly LabradorPoseName[] = ['idle0', 'idle1', 'idle0', 'idle2'];
const LAB_WALK: readonly LabradorPoseName[] = ['walk0', 'walk1', 'walk2', 'walk3', 'walk4', 'walk5'];
const LAB_RUN: readonly LabradorPoseName[] = ['run0', 'run1', 'run2', 'run3', 'run4', 'run5'];
const LAB_BARK: readonly LabradorPoseName[] = ['bark0', 'bark1', 'bark2', 'bark1'];

function pickCycle<T>(frames: readonly T[], idx: number): T {
  return sampleAnimalCycle(frames, idx);
}

export class Labrador extends BasePixelAnimal {
  private readonly motor: CharacterMotor;
  get position() { return this.motor.position; }
  private get vel() { return this.motor.velocity; }

  private home = new THREE.Vector3();
  private state: 'idle' | 'walk' | 'run' | 'bark' | 'flee' = 'idle';
  private stateT = 0;
  private stateDur = rand(1.4, 2.8);
  private targetYaw = rand(0, Math.PI * 2);
  private gaitPhase = rand(0, Math.PI * 2);

  private readonly centerY = 0.36;

  constructor(ctx: GameContext, startPos: THREE.Vector3) {
    super(ctx, getLabradorPosePack('idle0').getView(2, 0)!, LABRADOR_PW, LABRADOR_PH, LABRADOR_W, LABRADOR_H, 'LabradorBillboard');
    this.hp = 60;
    this.maxHp = 60;
    this.motor = new CharacterMotor(ctx.physics);
    this.bindAnimalMotor(this.motor);
    this.motor.radius = 0.36;
    this.motor.height = 0.72;
    this.motor.teleport(startPos);
    this.home.copy(startPos);
    this.hurtboxes.push({ a: new THREE.Vector3(), b: new THREE.Vector3(), radius: 0.44, tag: 'body', enabled: true });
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
    this.vel.x += hit.dir.x * 4.0;
    this.vel.z += hit.dir.z * 4.0;
    this.vel.y = 3.0;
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

        // Friendly behavior: trots over to greet player when nearby, wags and barks happily
        if (this.state !== 'flee' && dist < 5.5 && dist > 2.3 && this.state === 'idle' && this.stateT > 0.8) {
          this.state = 'run';
          this.stateT = 0;
          this.stateDur = 1.6;
        } else if (this.state !== 'flee' && dist <= 2.3 && this.state !== 'bark') {
          this.state = 'bark';
          this.stateT = 0;
          this.stateDur = rand(1.2, 2.0);
        }

        if (this.state === 'idle') {
          if (this.stateT >= this.stateDur) {
            this.state = Math.random() < 0.25 ? 'bark' : 'walk';
            this.stateT = 0;
            this.stateDur = rand(1.6, 3.0);
            const toHome = Math.hypot(this.home.x - this.position.x, this.home.z - this.position.z);
            this.targetYaw = toHome > 8.5
              ? Math.atan2(this.home.x - this.position.x, this.home.z - this.position.z) + rand(-0.5, 0.5)
              : this.facing + rand(-1.6, 1.6);
          }
        } else if (this.state === 'bark') {
          if (target && target.alive && dist < 6.0) {
            this.targetYaw = Math.atan2(target.position.x - this.position.x, target.position.z - this.position.z);
            this.facing += angleDiff(this.facing, this.targetYaw) * Math.min(1, dt * 8);
          }
          if (this.stateT >= this.stateDur) {
            this.state = 'idle';
            this.stateT = 0;
            this.stateDur = rand(1.4, 2.6);
          }
        } else if (this.state === 'walk') {
          this.facing += angleDiff(this.facing, this.targetYaw) * Math.min(1, dt * 6);
          speed = 2.2;
          if (this.stateT >= this.stateDur && this.motor.grounded) {
            this.state = 'idle';
            this.stateT = 0;
            this.stateDur = rand(1.3, 2.4);
          }
        } else if (this.state === 'run') {
          if (target && target.alive && dist < 7.0) {
            this.targetYaw = Math.atan2(target.position.x - this.position.x, target.position.z - this.position.z);
          }
          this.facing += angleDiff(this.facing, this.targetYaw) * Math.min(1, dt * 8);
          speed = 4.2;
          if (this.stateT >= this.stateDur || dist <= 2.3) {
            this.state = 'bark';
            this.stateT = 0;
            this.stateDur = rand(1.0, 1.8);
          }
        } else if (this.state === 'flee') {
          if (target && target.alive) {
            this.targetYaw = Math.atan2(this.position.x - target.position.x, this.position.z - target.position.z);
            this.facing += angleDiff(this.facing, this.targetYaw) * Math.min(1, dt * 9);
          }
          speed = 4.8;
          if (this.stateT >= this.stateDur && dist > 5.5 && this.motor.grounded) {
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

    let pose: LabradorPoseName;
    if (!this.alive) pose = 'idle0';
    else if (this.state === 'bark') pose = pickCycle(LAB_BARK, this.stateT * 4.5);
    else if (this.state === 'run' || this.state === 'flee') pose = pickCycle(LAB_RUN, (this.gaitPhase / Math.PI) * 2.8);
    else if (this.state === 'walk') pose = pickCycle(LAB_WALK, (this.gaitPhase / Math.PI) * 2.6);
    else pose = pickCycle(LAB_IDLE, this.stateT * 2.6);

    const deathSink = this.alive ? 0 : Math.min(0.20, this.deadT * 0.4);
    this.renderBillboard(getLabradorPosePack(pose), this.position.y + this.centerY + bob - deathSink, camera, drawingBufferSize);
  }
}
