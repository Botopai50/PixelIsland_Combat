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
// GATO SIAMÊS (Seal-Point Siamese Cat) — 40×34 @ ANIMAL_PPU
// ============================================================================
export type SiameseCatPoseName =
  | 'idle0' | 'idle1' | 'idle2'
  | 'walk0' | 'walk1' | 'walk2' | 'walk3' | 'walk4' | 'walk5'
  | 'pounce0' | 'pounce1' | 'pounce2' | 'pounce3'
  | 'groom0' | 'groom1' | 'groom2';

export const SIAMESE_CAT_PW = 40;
export const SIAMESE_CAT_PH = 34;
export const SIAMESE_CAT_W = SIAMESE_CAT_PW / ANIMAL_PPU;
export const SIAMESE_CAT_H = SIAMESE_CAT_PH / ANIMAL_PPU;

const SIAMESE_CAT_PAL: Record<string, [number, number, number]> = {
  k:  [0x15, 0x11, 0x12], // 1px outline / pupils / dark nose
  // Silky warm ivory-cream Siamese body coat
  c0: [0xa9, 0x99, 0x84], // fawn-cream shadow
  c1: [0xcd, 0xbe, 0xa8], // warm biscuit mid-dark
  c2: [0xe8, 0xdd, 0xca], // silky ivory midtone
  c3: [0xf7, 0xf1, 0xe4], // sunlit cream highlight
  // Iconic dark seal-brown points (face mask, tall ears, legs/stockings, tail)
  d0: [0x24, 0x19, 0x15], // seal-brown deep shadow
  d1: [0x3d, 0x2b, 0x22], // seal-brown midtone
  d2: [0x5c, 0x43, 0x35], // seal-brown lit sheen
  // Vivid sapphire-blue Siamese eyes
  b0: [0x2e, 0x8a, 0xe8], // sapphire blue
  b1: [0x76, 0xc2, 0xff], // bright sky-blue eye highlight
  W:  [0xff, 0xff, 0xff], // crisp eye glint
};

interface SiamesePose {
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

const SIAMESE_POSES: Record<SiameseCatPoseName, SiamesePose> = {
  idle0: {
    bodyY: 0.0, bodyPitch: 0.0, headY: 0.0, headPitch: 0.04, headSway: 0.0, tailLift: 0.06, tailSway: 0.0,
    fl: 0, fr: 0, bl: 0, br: 0, flLift: 0, frLift: 0, blLift: 0, brLift: 0,
  },
  idle1: {
    bodyY: 0.010, bodyPitch: 0.01, headY: 0.016, headPitch: 0.08, headSway: 0.025, tailLift: 0.10, tailSway: 0.12,
    fl: 0, fr: 0, bl: 0, br: 0, flLift: 0, frLift: 0, blLift: 0, brLift: 0,
  },
  idle2: {
    bodyY: -0.008, bodyPitch: -0.01, headY: -0.010, headPitch: 0.0, headSway: -0.025, tailLift: 0.04, tailSway: -0.12,
    fl: 0, fr: 0, bl: 0, br: 0, flLift: 0, frLift: 0, blLift: 0, brLift: 0,
  },

  walk0: {
    bodyY: 0.008, bodyPitch: 0.01, headY: 0.0, headPitch: 0.02, headSway: 0.01, tailLift: 0.08, tailSway: 0.08,
    fl: 0.17, fr: -0.13, bl: -0.14, br: 0.15, flLift: 0.08, frLift: 0.0, blLift: 0.0, brLift: 0.07,
  },
  walk1: {
    bodyY: 0.018, bodyPitch: 0.02, headY: 0.006, headPitch: 0.04, headSway: 0.0, tailLift: 0.10, tailSway: 0.04,
    fl: 0.08, fr: -0.04, bl: -0.06, br: 0.07, flLift: 0.03, frLift: 0.05, blLift: 0.05, brLift: 0.02,
  },
  walk2: {
    bodyY: -0.005, bodyPitch: 0.0, headY: -0.004, headPitch: 0.0, headSway: -0.01, tailLift: 0.06, tailSway: -0.04,
    fl: -0.04, fr: 0.10, bl: 0.08, br: -0.05, flLift: 0.0, frLift: 0.08, blLift: 0.07, brLift: 0.0,
  },
  walk3: {
    bodyY: 0.008, bodyPitch: 0.01, headY: 0.0, headPitch: 0.02, headSway: -0.01, tailLift: 0.08, tailSway: -0.08,
    fl: -0.13, fr: 0.17, bl: 0.15, br: -0.14, flLift: 0.0, frLift: 0.08, blLift: 0.07, brLift: 0.0,
  },
  walk4: {
    bodyY: 0.018, bodyPitch: 0.02, headY: 0.006, headPitch: 0.04, headSway: 0.0, tailLift: 0.10, tailSway: -0.04,
    fl: -0.04, fr: 0.08, bl: 0.07, br: -0.06, flLift: 0.05, frLift: 0.03, blLift: 0.02, brLift: 0.05,
  },
  walk5: {
    bodyY: -0.005, bodyPitch: 0.0, headY: -0.004, headPitch: 0.0, headSway: 0.01, tailLift: 0.06, tailSway: 0.04,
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

const siameseCatCache = new Map<SiameseCatPoseName, Boar27Pack>();

function buildSiameseCatPosePack(pose: SiameseCatPoseName): Boar27Pack {
  let pack = siameseCatCache.get(pose);
  if (!pack) {
    const P = SIAMESE_POSES[pose];
    const by = P.bodyY;
    const hPivotX = P.headSway;
    const hPivotY = 0.18 + P.headY + by;
    const hPivotZ = 0.35;
    const cosP = Math.cos(P.headPitch);
    const sinP = Math.sin(P.headPitch);

    const evalFn: SdfEvaluator = (x, y, z) => {
      const py = y - z * P.bodyPitch * 0.25;

      // 1. Slender aristocratic Siamese feline torso & graceful neck
      const chest = sdEllipsoid(x, py, z, 0, 0.01 + by, 0.16, 0.130, 0.135, 0.185);
      const waist = sdEllipsoid(x, py, z, 0, 0.02 + by, -0.06, 0.118, 0.125, 0.21);
      const rump = sdEllipsoid(x, py, z, 0, 0.03 + by, -0.25, 0.132, 0.135, 0.165);
      const neck = sdCapsule(x, py, z, 0, 0.07 + by, 0.20, hPivotX * 0.5, hPivotY - 0.02, hPivotZ - 0.03, 0.085, 0.074);

      let body = smin(chest, waist, 0.06);
      body = smin(body, rump, 0.06);
      body = smin(body, neck, 0.05);

      // Long whip-like dark Siamese tail
      const ts = P.tailSway;
      const tl = P.tailLift;
      const t1 = sdCapsule(x, py, z, 0, 0.08 + by, -0.39, ts * 0.4, 0.24 + tl * 0.6 + by, -0.52, 0.030, 0.025);
      const t2 = sdCapsule(x, py, z, ts * 0.4, 0.24 + tl * 0.6 + by, -0.52, ts * 0.9, 0.44 + tl * 0.9 + by, -0.49, 0.025, 0.018);
      const t3 = sdCapsule(x, py, z, ts * 0.9, 0.44 + tl * 0.9 + by, -0.49, ts * 1.1, 0.52 + tl + by, -0.41, 0.018, 0.014);
      const tail = smin(smin(t1, t2, 0.022), t3, 0.02);
      body = smin(body, tail, 0.025);

      // 2. Refined wedge-shaped Siamese head with large tall pointed ears
      const lx = x - hPivotX;
      const dy = y - hPivotY;
      const dz = z - hPivotZ;
      const lz = dz * cosP + dy * sinP;
      const ly = -dz * sinP + dy * cosP;

      const skull = sdEllipsoid(lx, ly, lz, 0, 0.032, 0.015, 0.118, 0.108, 0.128);
      const wedge = sdCapsule(lx, ly, lz, 0, 0.012, 0.05, 0, -0.012, 0.16, 0.072, 0.044);
      const head = smin(skull, wedge, 0.03);
      body = smin(body, head, 0.025);

      // Iconic large wide-set Siamese wedge ears
      const earL = sdCapsule(lx, ly, lz, -0.078, 0.105, -0.005, -0.130, 0.265, 0.015, 0.048, 0.014);
      const earR = sdCapsule(lx, ly, lz,  0.078, 0.105, -0.005,  0.130, 0.265, 0.015, 0.048, 0.014);
      const ears = Math.min(earL, earR);

      // Dark nose + vivid sapphire-blue almond eyes + dark pupils + glint
      const nose = sdEllipsoid(lx, ly, lz, 0, -0.008, 0.198, 0.022, 0.016, 0.016);
      const eyeL = sdEllipsoid(lx, ly, lz, -0.056, 0.040, 0.125, 0.030, 0.024, 0.022);
      const eyeR = sdEllipsoid(lx, ly, lz,  0.056, 0.040, 0.125, 0.030, 0.024, 0.022);
      const eyes = Math.min(eyeL, eyeR);
      const pupilL = sdEllipsoid(lx, ly, lz, -0.056, 0.040, 0.143, 0.011, 0.019, 0.011);
      const pupilR = sdEllipsoid(lx, ly, lz,  0.056, 0.040, 0.143, 0.011, 0.019, 0.011);
      const pupils = Math.min(pupilL, pupilR);
      const glintL = sdEllipsoid(lx, ly, lz, -0.064, 0.049, 0.149, 0.009, 0.009, 0.009);
      const glintR = sdEllipsoid(lx, ly, lz,  0.064, 0.049, 0.149, 0.009, 0.009, 0.009);
      const glints = Math.min(glintL, glintR);

      // 3. Long slender legs ("dark stockings") + dainty paws
      const catLeg = (sx: number, topZ: number, swing: number, lift: number, back: boolean) => {
        const topY = -0.06 + by;
        const midY = -0.24 + by * 0.4 + lift * 0.45;
        const midZ = (back ? topZ - 0.05 : topZ + 0.01) + swing * 0.55;
        const ftY = -0.44 + lift;
        const ftZ = topZ + swing;
        const upper = sdCapsule(x, y, z, sx, topY, topZ, sx, midY, midZ, back ? 0.048 : 0.042, 0.030);
        const lower = sdCapsule(x, y, z, sx, midY, midZ, sx, ftY, ftZ, 0.028, 0.024);
        const paw = sdEllipsoid(x, y, z, sx, ftY - 0.010, ftZ + 0.022, 0.032, 0.020, 0.042);
        return smin(smin(upper, lower, 0.015), paw, 0.012);
      };

      const legs = Math.min(
        Math.min(catLeg(-0.088,  0.17, P.fl, P.flLift, false), catLeg(0.088,  0.17, P.fr, P.frLift, false)),
        Math.min(catLeg(-0.092, -0.22, P.bl, P.blLift, true),  catLeg(0.092, -0.22, P.br, P.brLift, true)),
      );
      body = smin(body, legs, 0.025);

      let d = body, mat = 'coat';
      if (ears < d) { d = ears; mat = 'point'; }
      if (tail < d + 0.006) { d = tail; mat = 'point'; }
      if (nose < d) { d = nose; mat = 'dark'; }
      if (eyes < d) { d = eyes; mat = 'eye'; }
      if (pupils < d) { d = pupils; mat = 'dark'; }
      if (glints < d) { d = glints; mat = 'glint'; }
      return { d, mat };
    };

    const shadeFn: ColorShaper = (mat, shade, x, y, z) => {
      if (mat === 'glint') return 'W';
      if (mat === 'dark') return 'k';
      if (mat === 'eye') return shade > 0.52 ? 'b1' : 'b0';
      if (mat === 'point') return shade > 0.72 ? 'd2' : shade > 0.36 ? 'd1' : 'd0';

      // Seal-point dark face mask & leg stockings
      const faceMask = z > 0.42 && Math.abs(x) < 0.095 && y > 0.11 + by + P.headY && y < 0.27 + by + P.headY;
      const stockings = y < -0.18 + by;
      if (faceMask || stockings) {
        return shade > 0.72 ? 'd2' : shade > 0.36 ? 'd1' : 'd0';
      }
      return shade > 0.78 ? 'c3' : shade > 0.52 ? 'c2' : shade > 0.26 ? 'c1' : 'c0';
    };

    pack = build27Pack(SIAMESE_CAT_PW, SIAMESE_CAT_PH, 0.86, 0.78, SIAMESE_CAT_PAL, evalFn, shadeFn);
    siameseCatCache.set(pose, pack);
  }
  return pack;
}

export function getSiameseCatPosePack(...args: Parameters<typeof buildSiameseCatPosePack>): ReturnType<typeof buildSiameseCatPosePack> {
  return registerAnimalSpritePack(
    buildSiameseCatPosePack(...args),
    { module: './SiameseCat.ts', factory: 'getSiameseCatPosePack', args },
    buildSiameseCatPosePack,
  );
}

const SIA_IDLE: readonly SiameseCatPoseName[] = ['idle0', 'idle1', 'idle0', 'idle2'];
const SIA_WALK: readonly SiameseCatPoseName[] = ['walk0', 'walk1', 'walk2', 'walk3', 'walk4', 'walk5'];
const SIA_POUNCE: readonly SiameseCatPoseName[] = ['pounce0', 'pounce1', 'pounce2', 'pounce3'];
const SIA_GROOM: readonly SiameseCatPoseName[] = ['groom0', 'groom1', 'groom2', 'groom1'];

function pickCycle<T>(frames: readonly T[], idx: number): T {
  return sampleAnimalCycle(frames, idx);
}

export class SiameseCat extends BasePixelAnimal {
  private readonly motor: CharacterMotor;
  get position() { return this.motor.position; }
  private get vel() { return this.motor.velocity; }

  private home = new THREE.Vector3();
  private state: 'idle' | 'walk' | 'pounce' | 'groom' | 'flee' = 'idle';
  private stateT = 0;
  private stateDur = rand(1.4, 2.8);
  private targetYaw = rand(0, Math.PI * 2);
  private gaitPhase = rand(0, Math.PI * 2);

  private readonly centerY = 0.29;

  constructor(ctx: GameContext, startPos: THREE.Vector3) {
    super(
      ctx,
      getSiameseCatPosePack('idle0').getView(2, 0)!,
      SIAMESE_CAT_PW,
      SIAMESE_CAT_PH,
      SIAMESE_CAT_W,
      SIAMESE_CAT_H,
      'SiameseCatBillboard',
    );
    this.hp = 35;
    this.maxHp = 35;
    this.motor = new CharacterMotor(ctx.physics);
    this.bindAnimalMotor(this.motor);
    this.motor.radius = 0.26;
    this.motor.height = 0.52;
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
            this.state = r < 0.36 ? 'groom' : r < 0.80 ? 'walk' : 'pounce';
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
          speed = 2.15;
          if (this.stateT >= this.stateDur && this.motor.grounded) {
            this.state = Math.random() < 0.45 ? 'groom' : 'idle';
            this.stateT = 0;
            this.stateDur = rand(1.4, 2.6);
          }
        } else if (this.state === 'pounce') {
          this.facing += angleDiff(this.facing, this.targetYaw) * Math.min(1, dt * 8);
          if (this.stateT > 0.25 && this.stateT < 0.65) {
            speed = 3.8;
            if (this.motor.grounded && this.stateT < 0.35) this.vel.y = 3.3;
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
          speed = 5.1;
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

    let pose: SiameseCatPoseName;
    if (!this.alive) pose = 'idle0';
    else if (this.state === 'groom') pose = pickCycle(SIA_GROOM, this.stateT * 2.8);
    else if (this.state === 'pounce' || this.state === 'flee') pose = pickCycle(SIA_POUNCE, this.stateT * 4.0);
    else if (this.state === 'walk') pose = pickCycle(SIA_WALK, (this.gaitPhase / Math.PI) * 2.8);
    else pose = pickCycle(SIA_IDLE, this.stateT * 2.2);

    const deathSink = this.alive ? 0 : Math.min(0.16, this.deadT * 0.38);
    this.renderBillboard(getSiameseCatPosePack(pose), this.position.y + this.centerY + bob - deathSink, camera, drawingBufferSize);
  }
}
