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
// CAPIVARA (Capybara — The Chill Giant Rodent) — 52×38 @ ANIMAL_PPU
// ============================================================================
export type CapybaraPoseName =
  | 'idle0' | 'idle1' | 'idle2'
  | 'walk0' | 'walk1' | 'walk2' | 'walk3' | 'walk4' | 'walk5'
  | 'swim0' | 'swim1' | 'swim2' | 'swim3'
  | 'chill0' | 'chill1' | 'chill2';

export const CAPYBARA_PW = 52;
export const CAPYBARA_PH = 38;
export const CAPYBARA_W = CAPYBARA_PW / ANIMAL_PPU;
export const CAPYBARA_H = CAPYBARA_PH / ANIMAL_PPU;

const CAPYBARA_PAL: Record<string, [number, number, number]> = {
  k:  [0x17, 0x13, 0x11], // 1px outline / nostrils / serene half-lidded eyes
  // Warm coarse reddish-brown / golden-chestnut capybara fur
  f0: [0x4c, 0x33, 0x20], // deep umber shadow
  f1: [0x74, 0x51, 0x32], // coarse chestnut mid-dark
  f2: [0x9c, 0x71, 0x48], // warm capybara brown midtone
  f3: [0xc2, 0x96, 0x66], // sunlit golden-brown highlight
  // Darker snout bridge & feet
  d0: [0x33, 0x24, 0x1a], // dark muzzle/paw shadow
  d1: [0x50, 0x3a, 0x2a], // dark muzzle/paw midtone
  // Soft warm tan underbelly
  u0: [0x8b, 0x6a, 0x46], // underbelly shadow
  u1: [0xb4, 0x8f, 0x64], // underbelly highlight
  W:  [0xff, 0xfb, 0xf2], // subtle calm eye glint
};

interface CapybaraPose {
  bodyY: number;
  headY: number;
  headPitch: number;
  headSway: number;
  sit: number; // 0 = standing, 1 = lounging/chilling
  swim: boolean;
  fl: number;
  fr: number;
  bl: number;
  br: number;
  flLift: number;
  frLift: number;
  blLift: number;
  brLift: number;
}

const CAPYBARA_POSES: Record<CapybaraPoseName, CapybaraPose> = {
  idle0: {
    bodyY: 0.0, headY: 0.0, headPitch: 0.02, headSway: 0.0, sit: 0, swim: false,
    fl: 0, fr: 0, bl: 0, br: 0, flLift: 0, frLift: 0, blLift: 0, brLift: 0,
  },
  idle1: {
    bodyY: 0.010, headY: 0.012, headPitch: 0.05, headSway: 0.02, sit: 0, swim: false,
    fl: 0, fr: 0, bl: 0, br: 0, flLift: 0, frLift: 0, blLift: 0, brLift: 0,
  },
  idle2: {
    bodyY: -0.008, headY: -0.008, headPitch: -0.02, headSway: -0.02, sit: 0, swim: false,
    fl: 0, fr: 0, bl: 0, br: 0, flLift: 0, frLift: 0, blLift: 0, brLift: 0,
  },

  walk0: {
    bodyY: 0.008, headY: 0.0, headPitch: 0.0, headSway: 0.01, sit: 0, swim: false,
    fl: 0.14, fr: -0.10, bl: -0.12, br: 0.12, flLift: 0.07, frLift: 0.0, blLift: 0.0, brLift: 0.06,
  },
  walk1: {
    bodyY: 0.016, headY: 0.006, headPitch: 0.02, headSway: 0.0, sit: 0, swim: false,
    fl: 0.07, fr: -0.03, bl: -0.05, br: 0.06, flLift: 0.03, frLift: 0.04, blLift: 0.04, brLift: 0.02,
  },
  walk2: {
    bodyY: -0.005, headY: -0.004, headPitch: -0.01, headSway: -0.01, sit: 0, swim: false,
    fl: -0.03, fr: 0.08, bl: 0.06, br: -0.04, flLift: 0.0, frLift: 0.07, blLift: 0.06, brLift: 0.0,
  },
  walk3: {
    bodyY: 0.008, headY: 0.0, headPitch: 0.0, headSway: -0.01, sit: 0, swim: false,
    fl: -0.10, fr: 0.14, bl: 0.12, br: -0.12, flLift: 0.0, frLift: 0.07, blLift: 0.06, brLift: 0.0,
  },
  walk4: {
    bodyY: 0.016, headY: 0.006, headPitch: 0.02, headSway: 0.0, sit: 0, swim: false,
    fl: -0.03, fr: 0.07, bl: 0.06, br: -0.05, flLift: 0.04, frLift: 0.03, blLift: 0.02, brLift: 0.04,
  },
  walk5: {
    bodyY: -0.005, headY: -0.004, headPitch: -0.01, headSway: 0.01, sit: 0, swim: false,
    fl: 0.08, fr: -0.03, bl: -0.04, br: 0.06, flLift: 0.07, frLift: 0.0, blLift: 0.0, brLift: 0.06,
  },

  swim0: {
    bodyY: -0.04, headY: 0.05, headPitch: 0.10, headSway: 0.0, sit: 0, swim: true,
    fl: 0.16, fr: -0.10, bl: -0.14, br: 0.12, flLift: 0.06, frLift: 0.04, blLift: 0.05, brLift: 0.06,
  },
  swim1: {
    bodyY: -0.02, headY: 0.06, headPitch: 0.12, headSway: 0.015, sit: 0, swim: true,
    fl: 0.02, fr: 0.12, bl: 0.10, br: -0.08, flLift: 0.05, frLift: 0.06, blLift: 0.06, brLift: 0.04,
  },
  swim2: {
    bodyY: -0.04, headY: 0.05, headPitch: 0.10, headSway: 0.0, sit: 0, swim: true,
    fl: -0.12, fr: 0.16, bl: 0.14, br: -0.12, flLift: 0.04, frLift: 0.06, blLift: 0.06, brLift: 0.05,
  },
  swim3: {
    bodyY: -0.02, headY: 0.06, headPitch: 0.12, headSway: -0.015, sit: 0, swim: true,
    fl: 0.10, fr: -0.04, bl: -0.08, br: 0.10, flLift: 0.06, frLift: 0.05, blLift: 0.04, brLift: 0.06,
  },

  // Classic zen capybara lounging/chilling pose!
  chill0: {
    bodyY: -0.14, headY: 0.02, headPitch: 0.06, headSway: 0.0, sit: 1, swim: false,
    fl: 0.08, fr: 0.08, bl: 0.12, br: 0.12, flLift: 0.10, frLift: 0.10, blLift: 0.12, brLift: 0.12,
  },
  chill1: {
    bodyY: -0.13, headY: 0.03, headPitch: 0.08, headSway: 0.02, sit: 1, swim: false,
    fl: 0.08, fr: 0.08, bl: 0.12, br: 0.12, flLift: 0.10, frLift: 0.10, blLift: 0.12, brLift: 0.12,
  },
  chill2: {
    bodyY: -0.145, headY: 0.015, headPitch: 0.04, headSway: -0.02, sit: 1, swim: false,
    fl: 0.08, fr: 0.08, bl: 0.12, br: 0.12, flLift: 0.10, frLift: 0.10, blLift: 0.12, brLift: 0.12,
  },
};

const capybaraCache = new Map<CapybaraPoseName, Boar27Pack>();

function buildCapybaraPosePack(pose: CapybaraPoseName): Boar27Pack {
  let pack = capybaraCache.get(pose);
  if (!pack) {
    const P = CAPYBARA_POSES[pose];
    const by = P.bodyY;
    const hPivotX = P.headSway;
    const hPivotY = 0.11 + P.headY + by;
    const hPivotZ = 0.38;
    const cosP = Math.cos(P.headPitch);
    const sinP = Math.sin(P.headPitch);

    const evalFn: SdfEvaluator = (x, y, z) => {
      // 1. Iconic stout, barrel-shaped tailless capybara body!
      const chest = sdEllipsoid(x, y, z, 0, -0.01 + by, 0.16, 0.215, 0.195, 0.22);
      const barrel = sdEllipsoid(x, y, z, 0, 0.0 + by, -0.06, 0.245, 0.220, 0.28);
      const rump = sdEllipsoid(x, y, z, 0, -0.02 + by, -0.28, 0.220, 0.200, 0.20);
      const neck = sdCapsule(x, y, z, 0, 0.03 + by, 0.22, hPivotX * 0.4, hPivotY - 0.01, hPivotZ - 0.05, 0.155, 0.135);

      let body = smin(chest, barrel, 0.08);
      body = smin(body, rump, 0.08);
      body = smin(body, neck, 0.07);

      // 2. Unmistakable boxy/blunt rectangular capybara head & snout!
      const lx = x - hPivotX;
      const dy = y - hPivotY;
      const dz = z - hPivotZ;
      const lz = dz * cosP + dy * sinP;
      const ly = -dz * sinP + dy * cosP;

      const skull = sdEllipsoid(lx, ly, lz, 0, 0.04, 0.01, 0.135, 0.125, 0.155);
      // Long blunt flat-topped rectangular snout
      const snoutTop = sdCapsule(lx, ly, lz, 0, 0.035, 0.08, 0, 0.015, 0.26, 0.105, 0.088);
      const snoutBot = sdCapsule(lx, ly, lz, 0, -0.025, 0.10, 0, -0.038, 0.25, 0.098, 0.084);
      const snoutTip = sdEllipsoid(lx, ly, lz, 0, -0.010, 0.285, 0.090, 0.082, 0.055);
      const head = smin(smin(skull, smin(snoutTop, snoutBot, 0.035), 0.035), snoutTip, 0.03);
      body = smin(body, head, 0.03);

      // Small rounded high-set ears at the back of the head
      const earL = sdEllipsoid(lx, ly, lz, -0.105, 0.138, -0.035, 0.036, 0.046, 0.032);
      const earR = sdEllipsoid(lx, ly, lz,  0.105, 0.138, -0.035, 0.036, 0.046, 0.032);
      body = smin(body, Math.min(earL, earR), 0.015);

      // Serene high-set half-lidded dark eyes + subtle glint + wide dark nostrils
      const eyeL = sdEllipsoid(lx, ly, lz, -0.095, 0.072, 0.095, 0.024, 0.016, 0.026);
      const eyeR = sdEllipsoid(lx, ly, lz,  0.095, 0.072, 0.095, 0.024, 0.016, 0.026);
      const eyes = Math.min(eyeL, eyeR);
      const glintL = sdEllipsoid(lx, ly, lz, -0.104, 0.076, 0.112, 0.008, 0.008, 0.008);
      const glintR = sdEllipsoid(lx, ly, lz,  0.104, 0.076, 0.112, 0.008, 0.008, 0.008);
      const glints = Math.min(glintL, glintR);

      const nosL = sdEllipsoid(lx, ly, lz, -0.042, 0.012, 0.335, 0.018, 0.016, 0.015);
      const nosR = sdEllipsoid(lx, ly, lz,  0.042, 0.012, 0.335, 0.018, 0.016, 0.015);
      const nostrils = Math.min(nosL, nosR);

      // 3. Short sturdy legs with slightly webbed paws (tucked when chilling!)
      const leg = (sx: number, baseZ: number, swing: number, lift: number) => {
        const topY = -0.12 + by;
        const ftY = -0.39 + lift + (P.sit > 0.5 ? 0.14 : 0);
        const ftZ = baseZ + swing;
        const limb = sdCapsule(x, y, z, sx, topY, baseZ, sx, ftY, ftZ, 0.062, 0.044);
        const paw = sdEllipsoid(x, y, z, sx, ftY - 0.012, ftZ + 0.025, 0.052, 0.028, 0.062);
        return smin(limb, paw, 0.015);
      };

      const legs = Math.min(
        Math.min(leg(-0.145,  0.20, P.fl, P.flLift), leg(0.145,  0.20, P.fr, P.frLift)),
        Math.min(leg(-0.155, -0.24, P.bl, P.blLift), leg(0.155, -0.24, P.br, P.brLift)),
      );
      body = smin(body, legs, 0.035);

      let d = body, mat = 'coat';
      if (eyes < d) { d = eyes; mat = 'dark'; }
      if (glints < d) { d = glints; mat = 'glint'; }
      if (nostrils < d) { d = nostrils; mat = 'dark'; }
      return { d, mat };
    };

    const shadeFn: ColorShaper = (mat, shade, x, y, z) => {
      if (mat === 'glint') return 'W';
      if (mat === 'dark') return 'k';

      // Slightly darker nose/snout tip and lower webbed paws
      const darkSnout = z > 0.56;
      const darkPaws = y < -0.28 + by;
      if (darkSnout || darkPaws) {
        return shade > 0.45 ? 'd1' : 'd0';
      }
      // Subtle coarse-hair texture & lighter tan underbelly
      if (y < -0.12 + by && Math.abs(x) < 0.16) {
        return shade > 0.48 ? 'u1' : 'u0';
      }
      const grain = Math.sin(x * 24 + z * 18) * Math.cos(y * 22) * 0.06;
      const s = shade + grain;
      return s > 0.78 ? 'f3' : s > 0.50 ? 'f2' : s > 0.25 ? 'f1' : 'f0';
    };

    pack = build27Pack(CAPYBARA_PW, CAPYBARA_PH, 0.96, 0.72, CAPYBARA_PAL, evalFn, shadeFn);
    capybaraCache.set(pose, pack);
  }
  return pack;
}

export function getCapybaraPosePack(...args: Parameters<typeof buildCapybaraPosePack>): ReturnType<typeof buildCapybaraPosePack> {
  return registerAnimalSpritePack(
    buildCapybaraPosePack(...args),
    { module: './Capybara.ts', factory: 'getCapybaraPosePack', args },
    buildCapybaraPosePack,
  );
}

const CAPY_IDLE: readonly CapybaraPoseName[] = ['idle0', 'idle1', 'idle0', 'idle2'];
const CAPY_WALK: readonly CapybaraPoseName[] = ['walk0', 'walk1', 'walk2', 'walk3', 'walk4', 'walk5'];
const CAPY_SWIM: readonly CapybaraPoseName[] = ['swim0', 'swim1', 'swim2', 'swim3'];
const CAPY_CHILL: readonly CapybaraPoseName[] = ['chill0', 'chill1', 'chill0', 'chill2'];

function pickCycle<T>(frames: readonly T[], idx: number): T {
  return sampleAnimalCycle(frames, idx);
}

export class Capybara extends BasePixelAnimal {
  private readonly motor: CharacterMotor;
  get position() { return this.motor.position; }
  private get vel() { return this.motor.velocity; }

  private home = new THREE.Vector3();
  private state: 'idle' | 'walk' | 'swim' | 'chill' | 'flee' = 'chill';
  private stateT = 0;
  private stateDur = rand(2.2, 4.2);
  private targetYaw = rand(0, Math.PI * 2);
  private gaitPhase = rand(0, Math.PI * 2);

  private readonly centerY = 0.30;

  constructor(ctx: GameContext, startPos: THREE.Vector3, pondCenter?: THREE.Vector3) {
    super(
      ctx,
      getCapybaraPosePack('idle0').getView(2, 0)!,
      CAPYBARA_PW,
      CAPYBARA_PH,
      CAPYBARA_W,
      CAPYBARA_H,
      'CapybaraBillboard',
    );
    this.hp = 65;
    this.maxHp = 65;
    this.motor = new CharacterMotor(ctx.physics);
    this.bindAnimalMotor(this.motor);
    this.motor.radius = 0.38;
    this.motor.height = 0.62;
    this.motor.teleport(startPos);
    this.home.copy(pondCenter ?? startPos);
    this.hurtboxes.push({ a: new THREE.Vector3(), b: new THREE.Vector3(), radius: 0.46, tag: 'body', enabled: true });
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
    this.vel.x += hit.dir.x * 3.5;
    this.vel.z += hit.dir.z * 3.5;
    this.vel.y = 2.6;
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

        const toHome = Math.hypot(this.home.x - this.position.x, this.home.z - this.position.z);
        let speed = 0;

        // Ultra-chill capybara: does NOT panic when player walks up; lounges, waddles, or swims!
        if (this.state === 'idle' || this.state === 'chill') {
          if (this.stateT >= this.stateDur) {
            const r = Math.random();
            if (r < 0.35 && this.state !== 'chill') {
              this.state = 'chill';
              this.stateT = 0;
              this.stateDur = rand(2.6, 4.6);
            } else {
              this.state = toHome < 3.4 && Math.random() < 0.50 ? 'swim' : 'walk';
              this.stateT = 0;
              this.stateDur = rand(1.8, 3.4);
              this.targetYaw = toHome > 6.0
                ? Math.atan2(this.home.x - this.position.x, this.home.z - this.position.z) + rand(-0.4, 0.4)
                : this.facing + rand(-1.4, 1.4);
            }
          }
        } else if (this.state === 'walk' || this.state === 'swim') {
          this.facing += angleDiff(this.facing, this.targetYaw) * Math.min(1, dt * 5);
          speed = this.state === 'swim' ? 1.9 : 1.45;
          if (this.stateT >= this.stateDur) {
            this.state = Math.random() < 0.55 ? 'chill' : 'idle';
            this.stateT = 0;
            this.stateDur = rand(2.0, 3.8);
          }
        } else if (this.state === 'flee') {
          if (target && target.alive) {
            this.targetYaw = Math.atan2(this.position.x - target.position.x, this.position.z - target.position.z);
            this.facing += angleDiff(this.facing, this.targetYaw) * Math.min(1, dt * 7);
          }
          speed = 3.2;
          if (this.stateT >= this.stateDur && dist > 5.0 && this.motor.grounded) {
            this.state = 'chill';
            this.stateT = 0;
            this.stateDur = rand(2.0, 3.5);
          }
        }

        this.vel.x = damp(this.vel.x, Math.sin(this.facing) * speed, 8, dt);
        this.vel.z = damp(this.vel.z, Math.cos(this.facing) * speed, 8, dt);
        this.vel.y -= 20 * dt;
        this.motor.update(dt);

        const horiz = Math.hypot(this.vel.x, this.vel.z);
        if (horiz > 0.18 && this.motor.grounded) {
          this.gaitPhase += dt * 5.2 * (0.65 + horiz * 0.25);
        }
      }
      this.syncHurtbox();
    }

    const horiz = Math.hypot(this.vel.x, this.vel.z);
    const bob = this.alive && this.motor.grounded && horiz > 0.18 && this.state !== 'swim'
      ? Math.abs(Math.sin(this.gaitPhase)) * 0.020
      : 0;

    let pose: CapybaraPoseName;
    if (!this.alive) pose = 'idle0';
    else if (this.state === 'chill') pose = pickCycle(CAPY_CHILL, this.stateT * 1.4);
    else if (this.state === 'swim') pose = pickCycle(CAPY_SWIM, this.stateT * 4.2);
    else if (this.state === 'walk' || this.state === 'flee') pose = pickCycle(CAPY_WALK, (this.gaitPhase / Math.PI) * 2.6);
    else pose = pickCycle(CAPY_IDLE, this.stateT * 1.6);

    const deathSink = this.alive ? 0 : Math.min(0.18, this.deadT * 0.38);
    this.renderBillboard(getCapybaraPosePack(pose), this.position.y + this.centerY + bob - deathSink, camera, drawingBufferSize);
  }
}
