import * as THREE from 'three';
import type { GameContext } from '../core/Context';
import { emptyResult, type HitInfo, type HitResult } from '../combat/types';
import { angleDelta, damp, dampAngle } from '../core/math';
import { CharacterMotor } from '../physics/CharacterMotor';
import { BasePixelAnimal } from './Animals';
import { sampleAnimalCycle } from './AnimalAnimation';
import {
  BRIAR_CENTER, BRIAR_CLAW, BRIAR_HOWL, BRIAR_IDLE, BRIAR_PH, BRIAR_PW, BRIAR_SIZE, BRIAR_SLAM, BRIAR_WALK,
  getBriarWolfPosePack, type BriarWolfPose,
} from './BriarWolfSprites';

type Target = NonNullable<Parameters<BasePixelAnimal['update']>[1]>;
type AttackKind = 'claw' | 'slam' | 'howl';

const ATTACKS: Record<AttackKind, { poses: readonly BriarWolfPose[]; windup: number; active: number; recover: number; damage: number; kb: number }> = {
  claw: { poses: BRIAR_CLAW, windup: 0.42, active: 0.22, recover: 0.32, damage: 22, kb: 6.5 },
  slam: { poses: BRIAR_SLAM, windup: 0.68, active: 0.24, recover: 0.44, damage: 30, kb: 9.0 },
  howl: { poses: BRIAR_HOWL, windup: 0.35, active: 0.45, recover: 0.25, damage: 0, kb: 0 },
};

const CHASE_RANGE = 12.5;
const CLAW_RANGE = 2.65;
const SLAM_RANGE = 3.2;

export class BriarWolf extends BasePixelAnimal {
  readonly bossName = 'Lobo-Crânio';
  engaged = false;
  get enraged() { return this.hp <= this.maxHp * 0.5; }
  get position() { return this.motor.position; }

  private readonly motor: CharacterMotor;
  private readonly home: THREE.Vector3;
  private readonly delta = new THREE.Vector3();
  private readonly origin = new THREE.Vector3();
  private readonly point = new THREE.Vector3();
  private readonly warnGroup = new THREE.Group();
  private readonly slamRingGeo = new THREE.RingGeometry(0.84, 1.0, 32);
  private readonly clawFanGeo = new THREE.RingGeometry(0.45, CLAW_RANGE, 24, 1, -Math.PI * 0.38, Math.PI * 0.76);
  private readonly warnMat = new THREE.MeshBasicMaterial({
    color: 0xe8486c, side: THREE.DoubleSide, transparent: true, depthWrite: false, opacity: 0.58,
  });
  private readonly slamRing: THREE.Mesh;
  private readonly clawFan: THREE.Mesh;

  private age = 0;
  private stride = 0;
  private cooldown = 0;
  private wanderYaw = Math.random() * Math.PI * 2;
  private wanderT = 1.6;
  private attack?: { kind: AttackKind; age: number; hit: boolean };
  private nextHeavy = false;

  constructor(ctx: GameContext, start: THREE.Vector3) {
    super(ctx, getBriarWolfPosePack('idle0').getView(4, 0)!, BRIAR_PW, BRIAR_PH, BRIAR_SIZE, BRIAR_SIZE, 'BriarWolfBillboard');
    this.hp = this.maxHp = 210;
    this.motor = new CharacterMotor(ctx.physics);
    this.motor.height = 1.95;
    this.motor.radius = 0.55;
    this.motor.teleport(start);
    this.bindAnimalMotor(this.motor);
    this.home = start.clone();
    this.facing = Math.PI;

    this.hurtboxes.push(
      { a: new THREE.Vector3(), b: new THREE.Vector3(), radius: 0.62, tag: 'body', enabled: true },
    );

    this.slamRing = new THREE.Mesh(this.slamRingGeo, this.warnMat);
    this.slamRing.rotation.x = -Math.PI / 2;
    this.clawFan = new THREE.Mesh(this.clawFanGeo, this.warnMat);
    this.clawFan.rotation.x = -Math.PI / 2;
    this.warnGroup.add(this.slamRing, this.clawFan);
    this.warnGroup.visible = false;
    this.ctx.scene.add(this.warnGroup);
    this.syncBody();
  }

  center(out: THREE.Vector3): THREE.Vector3 {
    return out.set(this.position.x, this.position.y + 1.05, this.position.z);
  }

  receiveHit(hit: HitInfo): HitResult {
    const res = emptyResult('flesh');
    if (!this.alive) { res.ignored = true; return res; }
    res.damage = Math.min(this.hp, hit.damage);
    this.hp -= res.damage;
    this.flash = 1.0;
    this.engaged = true;
    this.motor.velocity.x += hit.dir.x * Math.min(hit.knockback * 0.55, 4.2);
    this.motor.velocity.z += hit.dir.z * Math.min(hit.knockback * 0.55, 4.2);
    if (this.hp <= 0) {
      this.alive = false;
      this.hurtboxes[0].enabled = false;
      this.warnGroup.visible = false;
      this.attack = undefined;
      res.killed = true;
    }
    return res;
  }

  private syncBody() {
    this.hurtboxes[0].a.set(this.position.x, this.position.y + 0.35, this.position.z);
    this.hurtboxes[0].b.set(this.position.x, this.position.y + 1.75, this.position.z);
    this.hurtboxes[0].enabled = this.alive;
    this.stickRoot.position.set(this.position.x, this.position.y + 1.05, this.position.z);
    this.stickRoot.rotation.y = this.facing;
  }

  update(dt: number, target: Target | null, camera: THREE.Camera, buffer?: THREE.Vector2) {
    if (!this.alive) {
      this.deadT += dt;
      this.warnGroup.visible = false;
      this.motor.velocity.x = damp(this.motor.velocity.x, 0, 8, dt);
      this.motor.velocity.z = damp(this.motor.velocity.z, 0, 8, dt);
      this.motor.velocity.y -= 22 * dt;
      this.motor.update(dt);
      if (this.deadT < 1.1) {
        const sink = Math.min(1, this.deadT / 1.1) * 1.1;
        this.renderBillboard(getBriarWolfPosePack('idle2'), this.position.y + BRIAR_CENTER - sink, camera, buffer);
      } else {
        this.root.visible = false;
      }
      return;
    }

    const peaceful = Boolean(this.ctx.tuning.peacefulAnimals);
    let moveX = 0;
    let moveZ = 0;
    let pose: BriarWolfPose = sampleAnimalCycle(BRIAR_IDLE, this.age * 2.4);

    if (dt > 0) {
      this.age += dt;
      this.flash = Math.max(0, this.flash - dt * 4.5);
      this.cooldown = Math.max(0, this.cooldown - dt);

      if (peaceful) {
        this.attack = undefined;
        this.engaged = false;
        this.warnGroup.visible = false;
      }

      if (this.attack) {
        const spec = ATTACKS[this.attack.kind];
        this.attack.age += dt;
        const total = spec.windup + spec.active + spec.recover;
        const t = this.attack.age;

        // Telegraph visuals
        this.warnGroup.visible = t < spec.windup + spec.active && this.attack.kind !== 'howl';
        if (this.warnGroup.visible) {
          this.warnMat.opacity = t < spec.windup ? 0.28 + 0.38 * (t / spec.windup) : 0.72;
          this.slamRing.visible = this.attack.kind === 'slam';
          this.clawFan.visible = this.attack.kind === 'claw';
          if (this.attack.kind === 'slam') {
            this.slamRing.position.set(this.position.x, this.position.y + 0.04, this.position.z);
            this.slamRing.scale.setScalar(SLAM_RANGE);
          } else if (this.attack.kind === 'claw') {
            this.clawFan.position.set(this.position.x, this.position.y + 0.04, this.position.z);
            this.clawFan.rotation.z = this.facing - Math.PI / 2;
          }
        }

        // Lunge slightly on claw / slam impact
        if (this.attack.kind === 'claw' && t >= spec.windup && t < spec.windup + spec.active) {
          moveX = Math.sin(this.facing) * 3.8;
          moveZ = Math.cos(this.facing) * 3.8;
        }

        if (!this.attack.hit && t >= spec.windup && target?.alive) {
          this.attack.hit = true;
          if (this.attack.kind === 'claw') this.doClawHit(target, spec.damage, spec.kb);
          else if (this.attack.kind === 'slam') this.doSlamHit(target, spec.damage, spec.kb);
        }

        const idx = t < spec.windup * 0.55 ? 0 : t < spec.windup ? 1 : t < spec.windup + spec.active ? 2 : 3;
        pose = spec.poses[Math.min(idx, spec.poses.length - 1)];

        if (t >= total) {
          this.attack = undefined;
          this.warnGroup.visible = false;
          this.cooldown = this.enraged ? 0.55 : 0.95;
        }
      } else if (!peaceful && target?.alive) {
        this.warnGroup.visible = false;
        this.delta.subVectors(target.position, this.position);
        const dist = Math.hypot(this.delta.x, this.delta.z);
        if (dist < CHASE_RANGE || this.engaged) {
          if (!this.engaged && dist < CHASE_RANGE * 0.8) {
            this.engaged = true;
            this.attack = { kind: 'howl', age: 0, hit: true };
          } else if (dist > CHASE_RANGE * 1.8) {
            this.engaged = false;
          } else {
            const aim = Math.atan2(this.delta.x, this.delta.z);
            this.facing = dampAngle(this.facing, aim, 7.5, dt);
            const aligned = Math.abs(angleDelta(this.facing, aim)) < 0.45;
            if (this.cooldown <= 0 && aligned && dist <= (this.nextHeavy ? SLAM_RANGE : CLAW_RANGE)) {
              const kind: AttackKind = this.nextHeavy ? 'slam' : 'claw';
              this.nextHeavy = !this.nextHeavy;
              this.attack = { kind, age: 0, hit: false };
            } else if (dist > 1.85) {
              const speed = this.enraged ? 5.2 : 4.2;
              moveX = Math.sin(aim) * speed;
              moveZ = Math.cos(aim) * speed;
              this.stride += dt * (this.enraged ? 11 : 9);
              pose = sampleAnimalCycle(BRIAR_WALK, this.stride);
            }
          }
        }
      } else {
        // Patrol / idle suave em volta do ponto inicial
        this.warnGroup.visible = false;
        this.wanderT -= dt;
        if (this.wanderT <= 0) {
          this.wanderT = 2.0 + Math.random() * 2.5;
          const dx = this.home.x - this.position.x;
          const dz = this.home.z - this.position.z;
          this.wanderYaw = Math.hypot(dx, dz) > 6 ? Math.atan2(dx, dz) : Math.random() * Math.PI * 2;
        }
        this.facing = dampAngle(this.facing, this.wanderYaw, 3.5, dt);
        moveX = Math.sin(this.facing) * 1.4;
        moveZ = Math.cos(this.facing) * 1.4;
        this.stride += dt * 4.5;
        pose = sampleAnimalCycle(BRIAR_WALK, this.stride);
      }

      this.motor.velocity.x = damp(this.motor.velocity.x, moveX, 9, dt);
      this.motor.velocity.z = damp(this.motor.velocity.z, moveZ, 9, dt);
      this.motor.velocity.y -= 22 * dt;
      this.motor.update(dt);
      this.syncBody();
    }

    this.renderBillboard(getBriarWolfPosePack(pose), this.position.y + BRIAR_CENTER, camera, buffer);
  }

  private doClawHit(target: Target, damage: number, knockback: number) {
    this.delta.subVectors(target.position, this.position);
    const dist = Math.hypot(this.delta.x, this.delta.z);
    if (dist > CLAW_RANGE + 0.35 || Math.abs(this.delta.y) > 1.4) return;
    const aim = Math.atan2(this.delta.x, this.delta.z);
    if (Math.abs(angleDelta(this.facing, aim)) > Math.PI * 0.44) return;
    this.applyHit(target, damage, knockback);
  }

  private doSlamHit(target: Target, damage: number, knockback: number) {
    this.delta.subVectors(target.position, this.position);
    const dist = Math.hypot(this.delta.x, this.delta.z);
    if (dist > SLAM_RANGE + 0.25 || Math.abs(this.delta.y) > 1.6) return;
    this.applyHit(target, damage, knockback);
  }

  private applyHit(target: Target, damage: number, knockback: number) {
    const origin = this.center(this.origin);
    const point = target.center(this.point);
    const dir = new THREE.Vector3(point.x - origin.x, 0, point.z - origin.z).normalize();
    if (dir.lengthSq() < 1e-4) dir.set(Math.sin(this.facing), 0, Math.cos(this.facing));
    const hit: HitInfo = {
      attacker: this, team: 'enemy', tool: 'club', damage, strength: 0.9, knockback,
      point: point.clone(), dir, normal: dir.clone().negate(), hurtbox: target.hurtboxes[0],
      projectile: false, charged: false, origin: origin.clone(),
    };
    const res = target.receiveHit(hit);
    if (!res.ignored) this.ctx.events.emit('hit', { hit, result: res, target, source: 'enemy' });
  }

  override dispose() {
    this.ctx.scene.remove(this.warnGroup);
    this.slamRingGeo.dispose();
    this.clawFanGeo.dispose();
    this.warnMat.dispose();
    super.dispose();
  }
}
