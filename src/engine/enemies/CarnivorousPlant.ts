import * as THREE from 'three';
import type { GameContext } from '../core/Context';
import { emptyResult, type HitInfo, type HitResult } from '../combat/types';
import { angleDelta, dampAngle } from '../core/math';
import { BasePixelAnimal } from './Animals';
import { sampleAnimalCycle } from './AnimalAnimation';
import {
  getPlantPosePack,
  PLANT_BITE,
  PLANT_CENTER_Y,
  PLANT_H,
  PLANT_IDLE,
  PLANT_PH,
  PLANT_PW,
  PLANT_SPIT,
  PLANT_W,
  PLANT_WHIP,
  type PlantPose,
} from './PlantSprites';

type Target = Parameters<BasePixelAnimal['update']>[1];
type AttackName = 'bite' | 'whip' | 'spit';

const IDLE_CYCLE: readonly PlantPose[] = [PLANT_IDLE[0], PLANT_IDLE[1], PLANT_IDLE[0], PLANT_IDLE[2]];

const AGGRO_RANGE = 10.5;
const BITE_RANGE = 2.75;
const BITE_REACH = 2.85;
const BITE_HALF_WIDTH = 0.88;
const WHIP_RANGE = 4.25;
const WHIP_RADIUS = 4.35;
const WHIP_SPREAD = Math.PI * 0.46;
const SPIT_MIN_RANGE = 3.2;
const SPIT_MAX_RANGE = 9.5;
const SPIT_SPLASH_RADIUS = 1.35;
const SPIT_DIRECT_RADIUS = 0.85;
const SPIT_MAX_AGE = 2.5;
const DEATH_DURATION = 1.1;

const ATTACK_DEFS = {
  bite: { frames: PLANT_BITE, windup: 0.56, active: 0.24, recovery: 0.26, damage: 24, knockback: 7.2, strength: 0.88, cooldown: 1.15 },
  whip: { frames: PLANT_WHIP, windup: 0.78, active: 0.26, recovery: 0.30, damage: 18, knockback: 6.0, strength: 0.78, cooldown: 1.30 },
  spit: { frames: PLANT_SPIT, windup: 0.68, active: 0.22, recovery: 0.28, damage: 16, knockback: 4.2, strength: 0.65, cooldown: 1.45 },
} as const;

interface ActiveAttack {
  name: AttackName;
  age: number;
  windup: number;
  active: number;
  end: number;
  triggered: boolean;
  targetPos: THREE.Vector3;
}

interface VenomProjectile {
  group: THREE.Group;
  core: THREE.Mesh;
  glow: THREE.Mesh;
  ring: THREE.Mesh;
  start: THREE.Vector3;
  end: THREE.Vector3;
  prev: THREE.Vector3;
  flightTime: number;
  arcHeight: number;
  age: number;
  impacted: boolean;
  splashAge: number;
}

/** Rooted ambush monster with 3 telegraphed attacks: bite lunge, vine whip sweep, and arcing venom spit. */
export class CarnivorousPlant extends BasePixelAnimal {
  readonly position: THREE.Vector3;

  private age = 0;
  private cooldown = 0;
  private attack?: ActiveAttack;
  private lastAttack?: AttackName;
  private readonly projectiles: VenomProjectile[] = [];

  private readonly offset = new THREE.Vector3();
  private readonly forward = new THREE.Vector3();
  private readonly origin = new THREE.Vector3();
  private readonly impact = new THREE.Vector3();
  private readonly segDir = new THREE.Vector3();

  private readonly telegraphs = new THREE.Group();
  private readonly biteLaneGeo = new THREE.BoxGeometry(BITE_HALF_WIDTH * 1.8, 0.02, BITE_REACH);
  private readonly whipFanGeo = new THREE.CircleGeometry(WHIP_RADIUS, 32, -Math.PI / 2 - WHIP_SPREAD, WHIP_SPREAD * 2);
  private readonly ringGeo = new THREE.RingGeometry(0.84, 1, 32);
  private readonly orbGeo = new THREE.SphereGeometry(0.24, 12, 10);
  private readonly glowGeo = new THREE.SphereGeometry(0.39, 12, 10);

  private readonly biteMat = new THREE.MeshBasicMaterial({
    color: 0xff6a45, side: THREE.DoubleSide, transparent: true, opacity: 0.55, depthWrite: false,
  });
  private readonly whipMat = new THREE.MeshBasicMaterial({
    color: 0xffb347, side: THREE.DoubleSide, transparent: true, opacity: 0.34, depthWrite: false,
  });
  private readonly spitRingMat = new THREE.MeshBasicMaterial({
    color: 0x9dff3b, side: THREE.DoubleSide, transparent: true, opacity: 0.72, depthWrite: false,
  });
  private readonly venomCoreMat = new THREE.MeshStandardMaterial({
    color: 0x8ef52f, emissive: 0x56d816, emissiveIntensity: 0.9, roughness: 0.35, flatShading: true,
  });
  private readonly venomGlowMat = new THREE.MeshBasicMaterial({
    color: 0xb7ff4a, transparent: true, opacity: 0.38, depthWrite: false,
  });

  private readonly biteLane = new THREE.Mesh(this.biteLaneGeo, this.biteMat);
  private readonly whipArc = new THREE.Mesh(this.whipFanGeo, this.whipMat);
  private readonly spitRing = new THREE.Mesh(this.ringGeo, this.spitRingMat);
  private readonly chargeOrb = new THREE.Mesh(this.orbGeo, this.venomCoreMat);

  constructor(ctx: GameContext, position: THREE.Vector3) {
    super(ctx, getPlantPosePack('idle0').getView(4, 0)!, PLANT_PW, PLANT_PH, PLANT_W, PLANT_H, 'CarnivorousPlantBillboard');
    this.position = position.clone();
    const ground = ctx.physics.groundHeight(position.x, position.z, position.y, 0.4).y;
    if (Number.isFinite(ground)) this.position.y = ground;

    this.hp = this.maxHp = 135;
    this.hurtboxes.push(
      { a: new THREE.Vector3(), b: new THREE.Vector3(), radius: 0.48, tag: 'body' },
      { a: new THREE.Vector3(), b: new THREE.Vector3(), radius: 0.56, tag: 'body' },
    );

    this.whipArc.rotation.x = -Math.PI / 2;
    this.spitRing.rotation.x = -Math.PI / 2;
    this.telegraphs.add(this.biteLane, this.whipArc, this.spitRing, this.chargeOrb);
    this.telegraphs.visible = false;
    ctx.scene.add(this.telegraphs);

    this.syncBody();
  }

  center(out: THREE.Vector3) {
    out.copy(this.position);
    out.y += 1.48;
    return out;
  }

  receiveHit(hit: HitInfo): HitResult {
    const result = emptyResult();
    if (!this.alive) {
      result.ignored = true;
      return result;
    }
    result.damage = Math.min(this.hp, hit.damage);
    this.hp -= result.damage;
    this.flash = 1;
    if (this.hp <= 0) {
      this.alive = false;
      this.attack = undefined;
      this.telegraphs.visible = false;
      result.killed = true;
    }
    this.syncBody();
    return result;
  }

  update(dt: number, target: Target, camera: THREE.Camera, buffer?: THREE.Vector2) {
    if (this.removed) return;

    const peaceful = this.ctx.tuning.peacefulAnimals;
    const combatTarget = peaceful ? null : target;

    if (dt > 0) {
      this.age += dt;
      this.flash = Math.max(0, this.flash - dt * 5);
      this.cooldown = Math.max(0, this.cooldown - dt);

      if (peaceful) {
        this.attack = undefined;
        if (this.projectiles.length > 0) this.clearProjectiles();
      } else {
        this.updateProjectiles(dt, combatTarget);
      }

      if (!this.alive) {
        this.deadT += dt;
        this.attack = undefined;
        if (this.deadT >= DEATH_DURATION) {
          this.removed = true;
          this.root.visible = false;
          this.telegraphs.visible = false;
          this.clearProjectiles();
          return;
        }
      } else {
        if (this.attack) {
          if (!combatTarget?.alive && !this.attack.triggered) {
            this.attack = undefined;
          } else {
            this.advanceAttack(dt, combatTarget);
          }
        } else if (combatTarget?.alive) {
          this.aimAndChooseMove(dt, combatTarget);
        }
      }
      this.syncBody();
    }

    this.updateTelegraphs();

    const pose: PlantPose = this.alive && this.attack
      ? this.attackPose(this.attack)
      : sampleAnimalCycle(IDLE_CYCLE, this.age * 1.15);

    this.renderBillboard(getPlantPosePack(pose), this.position.y + PLANT_CENTER_Y, camera, buffer);

    if (!this.alive) {
      const sinkProgress = THREE.MathUtils.clamp(this.deadT / DEATH_DURATION, 0, 1);
      const deathSink = sinkProgress * sinkProgress * 1.75;
      this.mesh.position.y -= deathSink;
      this.sunShadowMesh.position.y -= deathSink;
      const shadowScale = Math.max(0.05, 1 - sinkProgress);
      this.contactShadow.scale.multiplyScalar(shadowScale);
    }
  }

  private syncBody() {
    this.forward.set(Math.sin(this.facing), 0, Math.cos(this.facing));
    const [stalk, maw] = this.hurtboxes;
    stalk.a.copy(this.position).y += 0.25;
    stalk.b.copy(this.position).y += 1.25;
    maw.a.copy(this.position).addScaledVector(this.forward, 0.22).y += 1.35;
    maw.b.copy(this.position).addScaledVector(this.forward, 0.30).y += 2.05;
    stalk.enabled = maw.enabled = this.alive;
    this.stickRoot.position.copy(this.position);
    this.stickRoot.rotation.y = this.facing;
  }

  private aimAndChooseMove(dt: number, target: NonNullable<Target>) {
    const toTarget = this.offset.subVectors(target.position, this.position);
    const range = Math.hypot(toTarget.x, toTarget.z);
    if (range > AGGRO_RANGE || Math.abs(toTarget.y) > 3.5) return;

    const aimYaw = Math.atan2(toTarget.x, toTarget.z);
    this.facing = dampAngle(this.facing, aimYaw, 5.2, dt);

    if (this.cooldown > 0 || Math.abs(angleDelta(this.facing, aimYaw)) > 0.34) return;

    const move = this.pickMove(range, Math.abs(toTarget.y));
    if (move) this.beginAttack(move, target);
  }

  private pickMove(range: number, dy: number): AttackName | null {
    if (range <= BITE_RANGE && dy < 1.35) {
      return this.lastAttack === 'bite' && range > 1.7 ? 'whip' : 'bite';
    }
    if (range <= WHIP_RANGE && dy < 1.30) {
      if (this.lastAttack === 'whip' && range >= SPIT_MIN_RANGE) return 'spit';
      return 'whip';
    }
    if (range >= SPIT_MIN_RANGE && range <= SPIT_MAX_RANGE && dy < 3.2) {
      return 'spit';
    }
    return null;
  }

  private beginAttack(name: AttackName, target: NonNullable<Target>) {
    const def = ATTACK_DEFS[name];
    const targetPos = target.position.clone();
    const toTarget = this.offset.subVectors(targetPos, this.position);
    const flatDist = Math.hypot(toTarget.x, toTarget.z);
    if (name === 'spit' && flatDist > SPIT_MAX_RANGE) {
      const scale = SPIT_MAX_RANGE / flatDist;
      targetPos.x = this.position.x + toTarget.x * scale;
      targetPos.z = this.position.z + toTarget.z * scale;
    }
    const ground = this.ctx.physics.groundHeight(targetPos.x, targetPos.z, targetPos.y, 0.35).y;
    if (Number.isFinite(ground)) targetPos.y = ground;

    this.attack = {
      name,
      age: 0,
      windup: def.windup,
      active: def.active,
      end: def.windup + def.active + def.recovery,
      triggered: false,
      targetPos,
    };
    this.lastAttack = name;

    const baseGround = this.position.y + 0.065;
    this.forward.set(Math.sin(this.facing), 0, Math.cos(this.facing));

    if (name === 'bite') {
      this.biteLane.position.set(
        this.position.x + this.forward.x * (BITE_REACH * 0.5),
        baseGround,
        this.position.z + this.forward.z * (BITE_REACH * 0.5),
      );
      this.biteLane.rotation.set(0, this.facing, 0);
    } else if (name === 'whip') {
      this.whipArc.position.set(this.position.x, baseGround, this.position.z);
      this.whipArc.rotation.set(-Math.PI / 2, 0, this.facing, 'YXZ');
    } else {
      this.spitRing.position.set(targetPos.x, targetPos.y + 0.08, targetPos.z);
      this.spitRing.scale.setScalar(SPIT_SPLASH_RADIUS);
    }
  }

  private advanceAttack(dt: number, target: Target) {
    const attack = this.attack!;
    const prev = attack.age;
    attack.age += dt;

    if (!attack.triggered && prev < attack.windup && attack.age >= attack.windup) {
      attack.triggered = true;
      if (attack.name === 'bite') {
        if (target?.alive) this.strikeBite(target);
      } else if (attack.name === 'whip') {
        if (target?.alive) this.strikeWhip(target);
      } else {
        this.launchVenomSpit(attack.targetPos);
      }
    }

    if (attack.age >= attack.end) {
      this.cooldown = ATTACK_DEFS[attack.name].cooldown;
      this.attack = undefined;
    }
  }

  private attackPose(attack: ActiveAttack): PlantPose {
    const frames = ATTACK_DEFS[attack.name].frames;
    if (attack.age < attack.windup) {
      return frames[attack.age < attack.windup * 0.38 ? 0 : 1];
    }
    return frames[attack.age < attack.windup + attack.active ? 2 : 3];
  }

  private strikeBite(target: NonNullable<Target>) {
    const offset = this.offset.subVectors(target.position, this.position);
    const fx = Math.sin(this.facing);
    const fz = Math.cos(this.facing);
    const forward = offset.x * fx + offset.z * fz;
    const sideways = Math.abs(offset.x * fz - offset.z * fx);
    if (forward < -0.15 || forward > BITE_REACH || sideways > BITE_HALF_WIDTH || Math.abs(offset.y) >= 1.35) return;

    const dir = new THREE.Vector3(fx, 0, fz);
    this.applyMeleeHit('bite', target, dir);
  }

  private strikeWhip(target: NonNullable<Target>) {
    const offset = this.offset.subVectors(target.position, this.position);
    const dist = Math.hypot(offset.x, offset.z);
    if (dist > WHIP_RADIUS || Math.abs(offset.y) >= 1.30) return;

    const yawToTarget = Math.atan2(offset.x, offset.z);
    if (dist > 0.35 && Math.abs(angleDelta(this.facing, yawToTarget)) > WHIP_SPREAD) return;

    const dir = new THREE.Vector3(offset.x, 0, offset.z).normalize();
    if (dir.lengthSq() < 1e-4) dir.set(Math.sin(this.facing), 0, Math.cos(this.facing));
    this.applyMeleeHit('whip', target, dir);
  }

  private applyMeleeHit(name: 'bite' | 'whip', target: NonNullable<Target>, dir: THREE.Vector3) {
    const origin = this.center(this.origin);
    const point = target.center(this.impact);
    const ray = this.segDir.subVectors(point, origin);
    const distance = ray.length();
    if (distance > 0 && this.ctx.physics.raycast(origin, ray.divideScalar(distance), distance)) return;

    const def = ATTACK_DEFS[name];
    const hit: HitInfo = {
      attacker: this,
      team: 'enemy',
      tool: 'club',
      damage: def.damage,
      strength: def.strength,
      knockback: def.knockback,
      point: point.clone(),
      dir,
      normal: dir.clone().negate(),
      hurtbox: target.hurtboxes[0],
      projectile: false,
      charged: false,
      origin: origin.clone(),
    };
    const result = target.receiveHit(hit);
    if (!result.ignored) this.ctx.events.emit('hit', { hit, result, target, source: 'enemy' });
  }

  private mouthPosition(out: THREE.Vector3) {
    this.forward.set(Math.sin(this.facing), 0, Math.cos(this.facing));
    return out.copy(this.position).addScaledVector(this.forward, 0.72).setY(this.position.y + 1.68);
  }

  private launchVenomSpit(landing: THREE.Vector3) {
    const start = this.mouthPosition(new THREE.Vector3());
    const end = landing.clone();
    end.y += 0.14;
    const dist = Math.hypot(end.x - start.x, end.z - start.z);
    const flightTime = THREE.MathUtils.clamp(0.36 + dist * 0.055, 0.42, 0.88);
    const arcHeight = THREE.MathUtils.clamp(1.2 + dist * 0.17, 1.35, 2.8);

    const group = new THREE.Group();
    const core = new THREE.Mesh(this.orbGeo, this.venomCoreMat);
    const glow = new THREE.Mesh(this.glowGeo, this.venomGlowMat);
    group.add(core, glow);
    group.position.copy(start);

    const ring = new THREE.Mesh(this.ringGeo, this.spitRingMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(landing.x, landing.y + 0.08, landing.z);
    ring.scale.setScalar(SPIT_SPLASH_RADIUS);

    this.ctx.scene.add(group, ring);

    this.projectiles.push({
      group,
      core,
      glow,
      ring,
      start,
      end,
      prev: start.clone(),
      flightTime,
      arcHeight,
      age: 0,
      impacted: false,
      splashAge: 0,
    });
  }

  private updateProjectiles(dt: number, target: Target) {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.age += dt;

      if (p.impacted) {
        p.splashAge += dt;
        const t = p.splashAge / 0.22;
        if (t >= 1) {
          this.removeProjectileAt(i);
          continue;
        }
        p.ring.scale.setScalar(SPIT_SPLASH_RADIUS * (0.65 + t * 0.65));
        p.glow.scale.setScalar(1 + t * 2.2);
        p.core.visible = false;
        continue;
      }

      if (p.age >= SPIT_MAX_AGE) {
        this.removeProjectileAt(i);
        continue;
      }

      p.prev.copy(p.group.position);
      const flight = Math.min(1, p.age / p.flightTime);
      p.group.position.lerpVectors(p.start, p.end, flight);
      p.group.position.y += p.arcHeight * Math.sin(Math.PI * flight);
      const pulse = 0.92 + 0.16 * Math.sin(p.age * 24);
      p.core.scale.setScalar(pulse);
      p.glow.scale.setScalar(pulse * 1.15);
      p.group.rotation.y += dt * 7;
      p.group.rotation.x += dt * 5;

      // Direct hit check against target
      if (target?.alive) {
        const targetCenter = target.center(this.impact);
        if (p.group.position.distanceTo(targetCenter) <= SPIT_DIRECT_RADIUS) {
          this.dealSpitHit(p, target);
          this.triggerProjectileSplash(p);
          continue;
        }
      }

      // World obstacle raycast along flight segment
      const seg = this.segDir.subVectors(p.group.position, p.prev);
      const segLen = seg.length();
      if (segLen > 1e-4 && this.ctx.physics.raycast(p.prev, seg.divideScalar(segLen), segLen)) {
        if (target?.alive) this.checkSpitSplash(p, target);
        this.triggerProjectileSplash(p);
        continue;
      }

      // Ground impact at end of arc
      if (flight >= 1) {
        if (target?.alive) this.checkSpitSplash(p, target);
        this.triggerProjectileSplash(p);
      }
    }
  }

  private checkSpitSplash(p: VenomProjectile, target: NonNullable<Target>) {
    const dx = target.position.x - p.group.position.x;
    const dz = target.position.z - p.group.position.z;
    const dy = Math.abs(target.position.y - p.group.position.y);
    if (Math.hypot(dx, dz) <= SPIT_SPLASH_RADIUS && dy < 1.35) {
      this.dealSpitHit(p, target);
    }
  }

  private dealSpitHit(p: VenomProjectile, target: NonNullable<Target>) {
    const def = ATTACK_DEFS.spit;
    const point = target.center(this.impact);
    const dir = point.clone().sub(p.start).setY(0).normalize();
    if (dir.lengthSq() < 1e-4) dir.set(Math.sin(this.facing), 0, Math.cos(this.facing));
    const hit: HitInfo = {
      attacker: this,
      team: 'enemy',
      tool: 'arrow',
      damage: def.damage,
      strength: def.strength,
      knockback: def.knockback,
      point: point.clone(),
      dir,
      normal: dir.clone().negate(),
      hurtbox: target.hurtboxes[0],
      projectile: true,
      charged: false,
      origin: p.start.clone(),
    };
    const result = target.receiveHit(hit);
    if (!result.ignored) this.ctx.events.emit('hit', { hit, result, target, source: 'enemy' });
  }

  private triggerProjectileSplash(p: VenomProjectile) {
    p.impacted = true;
    p.splashAge = 0;
    p.ring.position.set(p.group.position.x, p.group.position.y + 0.04, p.group.position.z);
  }

  private removeProjectileAt(index: number) {
    const p = this.projectiles[index];
    p.group.removeFromParent();
    p.ring.removeFromParent();
    this.projectiles.splice(index, 1);
  }

  private clearProjectiles() {
    for (const p of this.projectiles) {
      p.group.removeFromParent();
      p.ring.removeFromParent();
    }
    this.projectiles.length = 0;
  }

  private updateTelegraphs() {
    const attack = this.attack;
    this.telegraphs.visible = !!attack && this.alive;
    if (!attack || !this.alive) return;

    const pulse = Math.sin(attack.age * 18) ** 2;
    const afterWindup = attack.age - attack.windup;
    const warning = afterWindup < 0;
    const burst = afterWindup >= 0 && afterWindup < 0.22;

    this.biteLane.visible = attack.name === 'bite' && (warning || burst);
    if (this.biteLane.visible) {
      this.biteMat.opacity = warning ? 0.36 + 0.30 * pulse : Math.max(0, 0.85 - afterWindup * 3.8);
    }

    this.whipArc.visible = attack.name === 'whip' && (warning || burst);
    if (this.whipArc.visible) {
      this.whipMat.opacity = warning ? 0.22 + 0.22 * pulse : Math.max(0, 0.72 - afterWindup * 3.2);
      const scale = burst ? 0.45 + 0.55 * Math.min(1, afterWindup / 0.16) : 1;
      this.whipArc.scale.setScalar(scale);
    }

    this.spitRing.visible = attack.name === 'spit' && warning;
    if (this.spitRing.visible) {
      this.spitRingMat.opacity = 0.50 + 0.34 * pulse;
    }

    this.chargeOrb.visible = attack.name === 'spit' && warning;
    if (this.chargeOrb.visible) {
      this.mouthPosition(this.chargeOrb.position);
      const charge = THREE.MathUtils.clamp(attack.age / attack.windup, 0.15, 1);
      this.chargeOrb.scale.setScalar(charge * (0.85 + 0.2 * pulse));
    }
  }

  dispose() {
    this.removed = true;
    this.clearProjectiles();
    this.telegraphs.removeFromParent();
    this.biteLaneGeo.dispose();
    this.whipFanGeo.dispose();
    this.ringGeo.dispose();
    this.orbGeo.dispose();
    this.glowGeo.dispose();
    this.biteMat.dispose();
    this.whipMat.dispose();
    this.spitRingMat.dispose();
    this.venomCoreMat.dispose();
    this.venomGlowMat.dispose();
    super.dispose();
  }
}
