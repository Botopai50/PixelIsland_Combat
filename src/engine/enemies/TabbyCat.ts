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
// GATO RAJADO (Orange Mackerel Tabby Cat) — 40×34 @ ANIMAL_PPU
// ============================================================================
export type TabbyCatPoseName =
  | 'idle0' | 'idle1' | 'idle2'
  | 'walk0' | 'walk1' | 'walk2' | 'walk3' | 'walk4' | 'walk5'
  | 'pounce0' | 'pounce1' | 'pounce2' | 'pounce3'
  | 'groom0' | 'groom1' | 'groom2';

export const TABBY_CAT_PW = 40;
export const TABBY_CAT_PH = 34;
export const TABBY_CAT_W = TABBY_CAT_PW / ANIMAL_PPU;
export const TABBY_CAT_H = TABBY_CAT_PH / ANIMAL_PPU;

const TABBY_CAT_PAL: Record<string, [number, number, number]> = {
  k:  [0x16, 0x11, 0x12], // 1px outline / pupils
  // Warm ginger-orange tabby fur
  o0: [0x92, 0x45, 0x1a], // ginger deep shadow
  o1: [0xc4, 0x67, 0x28], // ginger mid-dark
  o2: [0xe6, 0x8d, 0x3e], // bright warm orange midtone
  o3: [0xf7, 0xb8, 0x6c], // sunlit ginger highlight
  // Bold darker marmalade/rust mackerel tabby stripes
  s0: [0x58, 0x26, 0x10], // stripe deep shadow
  s1: [0x82, 0x3b, 0x18], // stripe midtone
  s2: [0xa6, 0x4f, 0x22], // stripe lit
  // Soft cream-white chin, bib, belly & sock paws
  w0: [0xc8, 0xbf, 0xb2], // white shadow
  w1: [0xf4, 0xef, 0xe4], // bright cream-white
  // Soft pink nose & inner ears
  p0: [0xdf, 0x86, 0x90], // pink nose / inner ear
  // Vivid emerald-green cat eyes
  e0: [0x3d, 0xb8, 0x52], // emerald eye
  W:  [0xff, 0xff, 0xf8], // crisp eye glint
};

interface CatPose {
  bodyY: number;
  bodyPitch: number;
  headY: number;
  headPitch: number;
  headSway: number;
  tailLift: number;
  tailSway: number;
  fl: number;
  fr: number;
  bl: number;
  br: number;
  flLift: number;
  frLift: number;
  blLift: number;
  brLift: number;
}

const TABBY_POSES: Record<TabbyCatPoseName, CatPose> = {
  idle0: {
    bodyY: 0.0, bodyPitch: 0.0, headY: 0.0, headPitch: 0.02, headSway: 0.0, tailLift: 0.06, tailSway: 0.0,
    fl: 0, fr: 0, bl: 0, br: 0, flLift: 0, frLift: 0, blLift: 0, brLift: 0,
  },
  idle1: {
    bodyY: 0.010, bodyPitch: 0.01, headY: 0.015, headPitch: 0.06, headSway: 0.025, tailLift: 0.10, tailSway: 0.12,
    fl: 0, fr: 0, bl: 0, br: 0, flLift: 0, frLift: 0, blLift: 0, brLift: 0,
  },
  idle2: {
    bodyY: -0.008, bodyPitch: -0.01, headY: -0.010, headPitch: -0.02, headSway: -0.025, tailLift: 0.04, tailSway: -0.12,
    fl: 0, fr: 0, bl: 0, br: 0, flLift: 0, frLift: 0, blLift: 0, brLift: 0,
  },

  walk0: {
    bodyY: 0.008, bodyPitch: 0.01, headY: 0.0, headPitch: 0.0, headSway: 0.01, tailLift: 0.08, tailSway: 0.08,
    fl: 0.16, fr: -0.12, bl: -0.13, br: 0.14, flLift: 0.08, frLift: 0.0, blLift: 0.0, brLift: 0.07,
  },
  walk1: {
    bodyY: 0.018, bodyPitch: 0.02, headY: 0.006, headPitch: 0.02, headSway: 0.0, tailLift: 0.10, tailSway: 0.04,
    fl: 0.08, fr: -0.04, bl: -0.06, br: 0.07, flLift: 0.03, frLift: 0.05, blLift: 0.05, brLift: 0.02,
  },
  walk2: {
    bodyY: -0.005, bodyPitch: 0.0, headY: -0.004, headPitch: -0.02, headSway: -0.01, tailLift: 0.06, tailSway: -0.04,
    fl: -0.04, fr: 0.10, bl: 0.08, br: -0.05, flLift: 0.0, frLift: 0.08, blLift: 0.07, brLift: 0.0,
  },
  walk3: {
    bodyY: 0.008, bodyPitch: 0.01, headY: 0.0, headPitch: 0.0, headSway: -0.01, tailLift: 0.08, tailSway: -0.08,
    fl: -0.12, fr: 0.16, bl: 0.14, br: -0.13, flLift: 0.0, frLift: 0.08, blLift: 0.07, brLift: 0.0,
  },
  walk4: {
    bodyY: 0.018, bodyPitch: 0.02, headY: 0.006, headPitch: 0.02, headSway: 0.0, tailLift: 0.10, tailSway: -0.04,
    fl: -0.04, fr: 0.08, bl: 0.07, br: -0.06, flLift: 0.05, frLift: 0.03, blLift: 0.02, brLift: 0.05,
  },
  walk5: {
    bodyY: -0.005, bodyPitch: 0.0, headY: -0.004, headPitch: -0.02, headSway: 0.01, tailLift: 0.06, tailSway: 0.04,
    fl: 0.10, fr: -0.04, bl: -0.05, br: 0.08, flLift: 0.08, frLift: 0.0, blLift: 0.0, brLift: 0.07,
  },

  pounce0: {
    bodyY: -0.055, bodyPitch: -0.08, headY: -0.05, headPitch: -0.10, headSway: 0.0, tailLift: -0.08, tailSway: 0.14,
    fl: 0.08, fr: 0.08, bl: -0.12, br: -0.12, flLift: 0.0, frLift: 0.0, blLift: 0.0, brLift: 0.0,
  },
  pounce1: {
    bodyY: 0.085, bodyPitch: 0.12, headY: 0.05, headPitch: 0.06, headSway: 0.0, tailLift: -0.04, tailSway: 0.0,
    fl: 0.28, fr: 0.24, bl: -0.26, br: -0.22, flLift: 0.20, frLift: 0.18, blLift: 0.16, brLift: 0.14,
  },
  pounce2: {
    bodyY: 0.045, bodyPitch: -0.06, headY: 0.02, headPitch: -0.06, headSway: 0.0, tailLift: 0.02, tailSway: -0.08,
    fl: 0.20, fr: 0.18, bl: 0.12, br: 0.10, flLift: 0.08, frLift: 0.06, blLift: 0.12, brLift: 0.10,
  },
  pounce3: {
    bodyY: -0.025, bodyPitch: -0.04, headY: -0.02, headPitch: -0.04, headSway: 0.0, tailLift: 0.08, tailSway: 0.06,
    fl: -0.06, fr: 0.04, bl: 0.10, br: 0.04, flLift: 0.0, frLift: 0.02, blLift: 0.02, brLift: 0.0,
  },

  groom0: {
    bodyY: -0.035, bodyPitch: 0.12, headY: -0.04, headPitch: -0.28, headSway: 0.05, tailLift: -0.04, tailSway: 0.10,
    fl: 0.16, fr: -0.04, bl: 0.08, br: 0.08, flLift: 0.14, frLift: 0.0, blLift: 0.0, brLift: 0.0,
  },
  groom1: {
    bodyY: -0.040, bodyPitch: 0.14, headY: -0.06, headPitch: -0.36, headSway: 0.08, tailLift: -0.02, tailSway: 0.14,
    fl: 0.20, fr: -0.04, bl: 0.08, br: 0.08, flLift: 0.18, frLift: 0.0, blLift: 0.0, brLift: 0.0,
  },
  groom2: {
    bodyY: -0.032, bodyPitch: 0.10, headY: -0.03, headPitch: -0.22, headSway: 0.03, tailLift: -0.03, tailSway: 0.08,
    fl: 0.14, fr: -0.04, bl: 0.08, br: 0.08, flLift: 0.12, frLift: 0.0, blLift: 0.0, brLift: 0.0,
  },
};

const tabbyCatCache = new Map<TabbyCatPoseName, Boar27Pack>();

function buildTabbyCatPosePack(pose: TabbyCatPoseName): Boar27Pack {
  let pack = tabbyCatCache.get(pose);
  if (!pack) {
    const P = TABBY_POSES[pose];
    const by = P.bodyY;
    const hPivotX = P.headSway;
    const hPivotY = 0.16 + P.headY + by;
    const hPivotZ = 0.34;
    const cosP = Math.cos(P.headPitch);
    const sinP = Math.sin(P.headPitch);

    const evalFn: SdfEvaluator = (x, y, z) => {
      const py = y - z * P.bodyPitch * 0.25;

      // 1. Sleek supple feline body
      const chest = sdEllipsoid(x, py, z, 0, 0.01 + by, 0.16, 0.145, 0.145, 0.19);
      const waist = sdEllipsoid(x, py, z, 0, 0.02 + by, -0.06, 0.132, 0.135, 0.21);
      const rump = sdEllipsoid(x, py, z, 0, 0.03 + by, -0.25, 0.145, 0.145, 0.17);
      const neck = sdCapsule(x, py, z, 0, 0.06 + by, 0.20, hPivotX * 0.5, hPivotY - 0.02, hPivotZ - 0.03, 0.095, 0.082);

      let body = smin(chest, waist, 0.06);
      body = smin(body, rump, 0.06);
      body = smin(body, neck, 0.05);

      // Tall graceful S-curved cat tail!
      const ts = P.tailSway;
      const tl = P.tailLift;
      const t1 = sdCapsule(x, py, z, 0, 0.08 + by, -0.39, ts * 0.4, 0.23 + tl * 0.6 + by, -0.51, 0.038, 0.032);
      const t2 = sdCapsule(x, py, z, ts * 0.4, 0.23 + tl * 0.6 + by, -0.51, ts * 0.9, 0.42 + tl * 0.9 + by, -0.47, 0.032, 0.024);
      const t3 = sdCapsule(x, py, z, ts * 0.9, 0.42 + tl * 0.9 + by, -0.47, ts * 1.1, 0.49 + tl + by, -0.39, 0.024, 0.018);
      body = smin(body, smin(smin(t1, t2, 0.025), t3, 0.02), 0.03);

      // 2. Round adorable tabby cat head with triangular ears
      const lx = x - hPivotX;
      const dy = y - hPivotY;
      const dz = z - hPivotZ;
      const lz = dz * cosP + dy * sinP;
      const ly = -dz * sinP + dy * cosP;

      const skull = sdEllipsoid(lx, ly, lz, 0, 0.035, 0.02, 0.135, 0.120, 0.130);
      const cheekL = sdEllipsoid(lx, ly, lz, -0.075, -0.005, 0.055, 0.072, 0.062, 0.068);
      const cheekR = sdEllipsoid(lx, ly, lz,  0.075, -0.005, 0.055, 0.072, 0.062, 0.068);
      const muzzle = sdEllipsoid(lx, ly, lz, 0, -0.015, 0.135, 0.062, 0.048, 0.056);
      const head = smin(smin(skull, Math.min(cheekL, cheekR), 0.03), muzzle, 0.025);
      body = smin(body, head, 0.025);

      // Pointed triangular ears + pink inner ear
      const earL = sdCapsule(lx, ly, lz, -0.082, 0.115, 0.00, -0.115, 0.245, 0.015, 0.044, 0.014);
      const earR = sdCapsule(lx, ly, lz,  0.082, 0.115, 0.00,  0.115, 0.245, 0.015, 0.044, 0.014);
      const ears = Math.min(earL, earR);
      body = smin(body, ears, 0.018);

      const earInL = sdCapsule(lx, ly, lz, -0.082, 0.125, 0.022, -0.110, 0.220, 0.030, 0.024, 0.008);
      const earInR = sdCapsule(lx, ly, lz,  0.082, 0.125, 0.022,  0.110, 0.220, 0.030, 0.024, 0.008);
      const earInner = Math.min(earInL, earInR);

      // Tiny pink nose + bright emerald eyes + dark slit pupils + glint
      const nose = sdEllipsoid(lx, ly, lz, 0, -0.008, 0.188, 0.024, 0.018, 0.018);
      const eyeL = sdEllipsoid(lx, ly, lz, -0.062, 0.042, 0.124, 0.030, 0.028, 0.022);
      const eyeR = sdEllipsoid(lx, ly, lz,  0.062, 0.042, 0.124, 0.030, 0.028, 0.022);
      const eyes = Math.min(eyeL, eyeR);
      const pupilL = sdEllipsoid(lx, ly, lz, -0.062, 0.042, 0.142, 0.012, 0.022, 0.012);
      const pupilR = sdEllipsoid(lx, ly, lz,  0.062, 0.042, 0.142, 0.012, 0.022, 0.012);
      const pupils = Math.min(pupilL, pupilR);
      const glintL = sdEllipsoid(lx, ly, lz, -0.070, 0.052, 0.148, 0.009, 0.009, 0.009);
      const glintR = sdEllipsoid(lx, ly, lz,  0.070, 0.052, 0.148, 0.009, 0.009, 0.009);
      const glints = Math.min(glintL, glintR);

      // 3. Agile slender feline legs + dainty white paws
      const catLeg = (sx: number, topZ: number, swing: number, lift: number, back: boolean) => {
        const topY = -0.06 + by;
        const midY = -0.23 + by * 0.4 + lift * 0.45;
        const midZ = (back ? topZ - 0.05 : topZ + 0.01) + swing * 0.55;
        const ftY = -0.42 + lift;
        const ftZ = topZ + swing;
        const upper = sdCapsule(x, y, z, sx, topY, topZ, sx, midY, midZ, back ? 0.054 : 0.046, 0.034);
        const lower = sdCapsule(x, y, z, sx, midY, midZ, sx, ftY, ftZ, 0.032, 0.026);
        const paw = sdEllipsoid(x, y, z, sx, ftY - 0.010, ftZ + 0.022, 0.034, 0.022, 0.044);
        return smin(smin(upper, lower, 0.016), paw, 0.012);
      };

      const legs = Math.min(
        Math.min(catLeg(-0.095,  0.17, P.fl, P.flLift, false), catLeg(0.095,  0.17, P.fr, P.frLift, false)),
        Math.min(catLeg(-0.100, -0.22, P.bl, P.blLift, true),  catLeg(0.100, -0.22, P.br, P.brLift, true)),
      );
      body = smin(body, legs, 0.025);

      let d = body, mat = 'coat';
      if (earInner < d) { d = earInner; mat = 'pink'; }
      if (nose < d) { d = nose; mat = 'pink'; }
      if (eyes < d) { d = eyes; mat = 'eye'; }
      if (pupils < d) { d = pupils; mat = 'dark'; }
      if (glints < d) { d = glints; mat = 'glint'; }
      return { d, mat };
    };

    const shadeFn: ColorShaper = (mat, shade, x, y, z) => {
      if (mat === 'glint') return 'W';
      if (mat === 'dark') return 'k';
      if (mat === 'eye') return 'e0';
      if (mat === 'pink') return 'p0';

      // White sock paws, chest bib, belly & chin
      const whitePaws = y < -0.30 + by;
      const whiteBib = z > 0.18 && y < 0.06 + by && Math.abs(x) < 0.095;
      const whiteBelly = y < -0.10 + by && Math.abs(x) < 0.10;
      const whiteChin = z > 0.38 && y < 0.14 + by + P.headY;
      if (whitePaws || whiteBib || whiteBelly || whiteChin) {
        return shade > 0.45 ? 'w1' : 'w0';
      }

      // Signature mackerel tabby stripes along torso, ringed tail & forehead
      const torsoStripe = z < 0.25 && z > -0.40 && Math.sin(z * 26.0 + Math.abs(x) * 6.0) > 0.36;
      const dorsalStripe = z < 0.25 && z > -0.40 && Math.abs(x) < 0.045 && y > 0.11 + by;
      const tailRing = z <= -0.40 && Math.sin((y - z) * 28.0) > 0.25;
      const headStripe = z >= 0.25 && y > 0.21 + by + P.headY && Math.sin(x * 36.0) > 0.30;
      if (torsoStripe || dorsalStripe || tailRing || headStripe) {
        return shade > 0.70 ? 's2' : shade > 0.36 ? 's1' : 's0';
      }
      return shade > 0.78 ? 'o3' : shade > 0.50 ? 'o2' : shade > 0.25 ? 'o1' : 'o0';
    };

    pack = build27Pack(TABBY_CAT_PW, TABBY_CAT_PH, 0.86, 0.76, TABBY_CAT_PAL, evalFn, shadeFn);
    tabbyCatCache.set(pose, pack);
  }
  return pack;
}

export function getTabbyCatPosePack(...args: Parameters<typeof buildTabbyCatPosePack>): ReturnType<typeof buildTabbyCatPosePack> {
  return registerAnimalSpritePack(
    buildTabbyCatPosePack(...args),
    { module: './TabbyCat.ts', factory: 'getTabbyCatPosePack', args },
    buildTabbyCatPosePack,
  );
}

const TABBY_IDLE: readonly TabbyCatPoseName[] = ['idle0', 'idle1', 'idle0', 'idle2'];
const TABBY_WALK: readonly TabbyCatPoseName[] = ['walk0', 'walk1', 'walk2', 'walk3', 'walk4', 'walk5'];
const TABBY_POUNCE: readonly TabbyCatPoseName[] = ['pounce0', 'pounce1', 'pounce2', 'pounce3'];
const TABBY_GROOM: readonly TabbyCatPoseName[] = ['groom0', 'groom1', 'groom2', 'groom1'];

function pickCycle<T>(frames: readonly T[], idx: number): T {
  return sampleAnimalCycle(frames, idx);
}

export class TabbyCat extends BasePixelAnimal {
  private readonly motor: CharacterMotor;
  get position() { return this.motor.position; }
  private get vel() { return this.motor.velocity; }

  private home = new THREE.Vector3();
  private state: 'idle' | 'walk' | 'pounce' | 'groom' | 'flee' = 'idle';
  private stateT = 0;
  private stateDur = rand(1.4, 2.8);
  private targetYaw = rand(0, Math.PI * 2);
  private gaitPhase = rand(0, Math.PI * 2);

  private readonly centerY = 0.28;

  constructor(ctx: GameContext, startPos: THREE.Vector3) {
    super(
      ctx,
      getTabbyCatPosePack('idle0').getView(2, 0)!,
      TABBY_CAT_PW,
      TABBY_CAT_PH,
      TABBY_CAT_W,
      TABBY_CAT_H,
      'TabbyCatBillboard',
    );
    this.hp = 35;
    this.maxHp = 35;
    this.motor = new CharacterMotor(ctx.physics);
    this.bindAnimalMotor(this.motor);
    this.motor.radius = 0.26;
    this.motor.height = 0.50;
    this.motor.teleport(startPos);
    this.home.copy(startPos);
    this.hurtboxes.push({ a: new THREE.Vector3(), b: new THREE.Vector3(), radius: 0.34, tag: 'body', enabled: true });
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
    this.vel.y = 3.5;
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

        if (this.state === 'idle') {
          if (this.stateT >= this.stateDur) {
            const r = Math.random();
            this.state = r < 0.34 ? 'groom' : r < 0.80 ? 'walk' : 'pounce';
            this.stateT = 0;
            this.stateDur = this.state === 'pounce' ? 1.0 : rand(1.6, 3.0);
            const toHome = Math.hypot(this.home.x - this.position.x, this.home.z - this.position.z);
            this.targetYaw = toHome > 7.5
              ? Math.atan2(this.home.x - this.position.x, this.home.z - this.position.z) + rand(-0.5, 0.5)
              : this.facing + rand(-1.8, 1.8);
          }
        } else if (this.state === 'groom') {
          if (this.stateT >= this.stateDur) {
            this.state = 'walk';
            this.stateT = 0;
            this.stateDur = rand(1.5, 2.8);
          }
        } else if (this.state === 'walk') {
          this.facing += angleDiff(this.facing, this.targetYaw) * Math.min(1, dt * 7);
          speed = 2.05;
          if (this.stateT >= this.stateDur && this.motor.grounded) {
            this.state = Math.random() < 0.45 ? 'groom' : 'idle';
            this.stateT = 0;
            this.stateDur = rand(1.4, 2.6);
          }
        } else if (this.state === 'pounce') {
          this.facing += angleDiff(this.facing, this.targetYaw) * Math.min(1, dt * 8);
          if (this.stateT > 0.25 && this.stateT < 0.65) {
            speed = 3.6;
            if (this.motor.grounded && this.stateT < 0.35) this.vel.y = 3.2;
          }
          if (this.stateT >= this.stateDur && this.motor.grounded) {
            this.state = 'idle';
            this.stateT = 0;
            this.stateDur = rand(1.2, 2.2);
          }
        } else if (this.state === 'flee') {
          if (target && target.alive) {
            this.targetYaw = Math.atan2(this.position.x - target.position.x, this.position.z - target.position.z);
            this.facing += angleDiff(this.facing, this.targetYaw) * Math.min(1, dt * 10);
          }
          speed = 4.9;
          if (this.stateT >= this.stateDur && dist > 5.5 && this.motor.grounded) {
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
        if (horiz > 0.20 && this.motor.grounded) {
          this.gaitPhase += dt * 6.5 * (0.65 + horiz * 0.25);
        }
      }
      this.syncHurtbox();
    }

    const horiz = Math.hypot(this.vel.x, this.vel.z);
    const bob = this.alive && this.motor.grounded && horiz > 0.20
      ? Math.abs(Math.sin(this.gaitPhase)) * 0.022
      : 0;

    let pose: TabbyCatPoseName;
    if (!this.alive) pose = 'idle0';
    else if (this.state === 'groom') pose = pickCycle(TABBY_GROOM, this.stateT * 2.8);
    else if (this.state === 'pounce' || this.state === 'flee') pose = pickCycle(TABBY_POUNCE, this.stateT * 4.0);
    else if (this.state === 'walk') pose = pickCycle(TABBY_WALK, (this.gaitPhase / Math.PI) * 2.8);
    else pose = pickCycle(TABBY_IDLE, this.stateT * 2.2);

    const deathSink = this.alive ? 0 : Math.min(0.16, this.deadT * 0.38);
    this.renderBillboard(getTabbyCatPosePack(pose), this.position.y + this.centerY + bob - deathSink, camera, drawingBufferSize);
  }
}
