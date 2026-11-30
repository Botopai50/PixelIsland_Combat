import * as THREE from 'three';
import type { HumanoidRig } from './HumanoidRig';
import type { PlayerController } from './PlayerController';
import { SPRITE_FLASH_FRAGMENT, SPRITE_VERTEX } from '../core/SpriteBillboardShader';
import { pick27View } from '../enemies/Animals';
import { AnimalViewAngles } from '../enemies/AnimalViewAngles';
import {
  getHeroSdfPosePack, HERO_SDF_ATTACK, HERO_SDF_BACKFLIP, HERO_SDF_BOW, HERO_SDF_CENTER,
  HERO_SDF_CHARGE, HERO_SDF_CHOP, HERO_SDF_CLIMB, HERO_SDF_DEAD, HERO_SDF_DODGE,
  HERO_SDF_GUARD, HERO_SDF_HURT, HERO_SDF_IDLE, HERO_SDF_JUMP, HERO_SDF_MANTLE,
  HERO_SDF_OVERHEAD, HERO_SDF_RUN, HERO_SDF_SIZE, HERO_SDF_SNEAK, HERO_SDF_SPIN,
  HERO_SDF_SPRINT, HERO_SDF_STAGGER, HERO_SDF_WALK, type HeroSdfPose,
} from '../enemies/HeroSdfSprites';
import { sampleAnimalCycle } from '../enemies/AnimalAnimation';

const SHADOW_ONLY_MAT = new THREE.MeshBasicMaterial({
  colorWrite: false,
  depthWrite: false,
  side: THREE.DoubleSide,
});

/**
 * Billboard 3D SDF do Herói — exatamente o mesmo sistema do Bento (TravelerSprites)
 * e dos outros animais/monstros (16 direções × 9 alturas + topo/baixo em 56 PPU).
 */
export class HeroFullBodyBillboard {
  readonly root = new THREE.Group();

  private readonly geometry = new THREE.PlaneGeometry(HERO_SDF_SIZE, HERO_SDF_SIZE);
  private readonly mapUniform: { value: THREE.CanvasTexture };
  private readonly uFlashColor = { value: new THREE.Color(0xff3030) };
  private readonly uFlashAmount = { value: 0 };
  private readonly material: THREE.ShaderMaterial;
  private readonly mesh: THREE.Mesh;
  private readonly viewAngles = new AnimalViewAngles();

  private readonly camPos = new THREE.Vector3();
  private readonly camUp = new THREE.Vector3();
  private readonly camBack = new THREE.Vector3();
  private readonly toCam = new THREE.Vector3();
  private readonly fwd = new THREE.Vector3();
  private readonly left = new THREE.Vector3();
  private readonly up = new THREE.Vector3(0, 1, 0);
  private readonly xAxis = new THREE.Vector3();
  private readonly yAxis = new THREE.Vector3();
  private readonly zAxis = new THREE.Vector3();
  private readonly tmp = new THREE.Vector3();
  private readonly basisMat = new THREE.Matrix4();

  private hasTex = false;
  private animT = 0;
  private locoMode: 'idle' | 'walk' | 'run' = 'idle';

  constructor(private readonly rig: HumanoidRig) {
    this.root.name = 'HeroSdfBillboard';

    // Mantém o rig 3D invisível na câmera principal, projetando sombra 3D real no chão.
    this.rig.body.traverse((obj) => {
      const m = obj as THREE.Mesh;
      if (m.isMesh) {
        m.visible = true;
        m.castShadow = true;
        m.receiveShadow = false;
        m.material = SHADOW_ONLY_MAT;
      }
    });

    const initialTex = getHeroSdfPosePack('idle0').getView(4, 0)!;
    this.mapUniform = { value: initialTex };
    this.material = new THREE.ShaderMaterial({
      uniforms: {
        uMap: this.mapUniform,
        uFlashColor: this.uFlashColor,
        uFlashAmount: this.uFlashAmount,
      },
      vertexShader: SPRITE_VERTEX,
      fragmentShader: SPRITE_FLASH_FRAGMENT,
      side: THREE.DoubleSide,
      transparent: false,
      depthWrite: true,
      depthTest: true,
    });

    this.mesh = new THREE.Mesh(this.geometry, this.material);
    this.mesh.name = 'hero_sdf_mesh';
    this.mesh.frustumCulled = false;
    this.root.add(this.mesh);
  }

  setVisible(v: boolean) {
    this.root.visible = v;
  }

  setFlash(amount: number, color = 0xff3030) {
    this.uFlashAmount.value = amount;
    this.uFlashColor.value.setHex(color);
  }

  private pickPose(p: PlayerController, dt: number): HeroSdfPose {
    const a = p.anim;
    const u = Math.max(0, Math.min(0.999, a.actionU));

    if (p.state === 'dead' || a.action === 'dead') {
      return HERO_SDF_DEAD[p.stateT > 0.35 ? 1 : 0];
    }
    if (p.state === 'hurt' || a.action === 'hurt') {
      return HERO_SDF_HURT[Math.min(1, Math.floor(u * 2))];
    }
    if (p.state === 'stagger' || a.action === 'stagger') {
      return HERO_SDF_STAGGER[Math.floor(p.time * 4) % 2];
    }
    if (p.state === 'mantle' || a.action === 'mantle') {
      return HERO_SDF_MANTLE[u < 0.5 ? 0 : 1];
    }
    if (p.state === 'climb' || a.action === 'climb') {
      const cp = ((a.climbPhase ?? p.time * 4) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2);
      return HERO_SDF_CLIMB[Math.floor((cp / (Math.PI * 2)) * 4) % 4];
    }
    if (p.state === 'dodge' || a.action === 'dodge') {
      const isBack = a.dodgeType === 'back' || a.dodgeType === 'flip';
      return (isBack ? HERO_SDF_BACKFLIP : HERO_SDF_DODGE)[Math.min(3, Math.floor(u * 4))];
    }
    if (p.state === 'bow' || p.state === 'bowRecover' || a.action === 'bow') {
      return HERO_SDF_BOW[Math.min(2, Math.floor(Math.max(0, Math.min(0.999, p.bowDraw)) * 3))];
    }
    if (p.state === 'charge' || a.action === 'charge') {
      return HERO_SDF_CHARGE[u < 0.5 ? 0 : 1];
    }
    if (p.state === 'attack' || a.action === 'attack') {
      const su = Math.max(0, Math.min(0.999, p.swingU));
      const idx = p.swingPhase === 'windup' ? 0
        : p.swingPhase === 'active' ? (su < 0.5 ? 1 : 2)
        : 3;
      if (a.attackSpin) return HERO_SDF_SPIN[idx];
      if (a.attackWork === 'chop' || a.attackWork === 'mine' || p.mainHand === 'axe' || p.mainHand === 'pickaxe') {
        return HERO_SDF_CHOP[idx];
      }
      if (a.attackOverhead) return HERO_SDF_OVERHEAD[idx];
      return HERO_SDF_ATTACK[idx];
    }
    if (p.state === 'guardHit' || a.action === 'guardHit' || a.guard > 0.3) {
      return HERO_SDF_GUARD[p.state === 'guardHit' ? 1 : 0];
    }
    if (!p.motor.grounded) {
      const vy = p.motor.velocity.y;
      return HERO_SDF_JUMP[vy > 2.0 ? 0 : vy > -2.0 ? 1 : 2];
    }

    const speed = p.motor.horizontalSpeed;
    if (a.sneak || a.crouch > 0.4) {
      if (speed > 0.3) {
        this.animT += dt * 7.0;
        return sampleAnimalCycle(HERO_SDF_SNEAK, this.animT);
      }
      return HERO_SDF_SNEAK[0];
    }

    if (speed < 0.25) this.locoMode = 'idle';
    else if (a.sprinting || speed > 4.2) this.locoMode = 'run';
    else if (this.locoMode === 'idle' && speed > 0.4) this.locoMode = speed > 4.0 ? 'run' : 'walk';
    else if (this.locoMode === 'run' && !a.sprinting && speed < 3.4) this.locoMode = 'walk';

    if (this.locoMode === 'run') {
      if (a.sprinting || speed > 6.2) {
        this.animT += dt * 12.0;
        return sampleAnimalCycle(HERO_SDF_SPRINT, this.animT);
      }
      this.animT += dt * 9.5;
      return sampleAnimalCycle(HERO_SDF_RUN, this.animT);
    }
    if (this.locoMode === 'walk') {
      this.animT += dt * 7.5;
      return sampleAnimalCycle(HERO_SDF_WALK, this.animT);
    }

    return sampleAnimalCycle(HERO_SDF_IDLE, p.time * 2.4);
  }

  update(camera: THREE.Camera, player?: PlayerController, dt = 1 / 60) {
    const pose = player ? this.pickPose(player, dt) : 'idle0';
    const pack = getHeroSdfPosePack(pose);

    camera.getWorldPosition(this.camPos);
    this.camUp.setFromMatrixColumn(camera.matrixWorld, 1).normalize();
    this.camBack.setFromMatrixColumn(camera.matrixWorld, 2).normalize();
    const cameraChanged = this.viewAngles.observeCamera(
      this.camPos.x, this.camPos.y, this.camPos.z, this.camBack.x, this.camBack.y, this.camBack.z,
    );

    const pos = this.rig.root.position;
    const facing = this.rig.root.rotation.y;
    const centerY = pos.y + HERO_SDF_CENTER;

    const fx = Math.sin(facing);
    const fz = Math.cos(facing);
    this.fwd.set(fx, 0, fz);
    this.left.set(fz, 0, -fx);

    this.toCam.set(this.camPos.x - pos.x, this.camPos.y - centerY, this.camPos.z - pos.z);
    if (this.toCam.lengthSq() > 1e-6) {
      this.toCam.normalize();
      this.toCam.addScaledVector(this.camBack, 0.35).normalize();
    } else {
      this.toCam.copy(this.camBack);
    }

    const upDot = this.toCam.dot(this.up);
    const fwdDot = this.toCam.dot(this.fwd);
    const leftDot = this.toCam.dot(this.left);

    const { tex, flipX, isPolar } = pick27View(
      pack, upDot, fwdDot, leftDot, true, this.hasTex, this.viewAngles, dt, cameraChanged,
    );
    if (isPolar) {
      this.tmp.copy(this.fwd).addScaledVector(this.camBack, -this.fwd.dot(this.camBack));
      if (this.tmp.lengthSq() > 1e-4) this.yAxis.copy(this.tmp).normalize();
      else this.yAxis.copy(this.camUp);
    } else {
      this.yAxis.copy(this.camUp);
    }

    this.zAxis.copy(this.camBack);
    this.xAxis.crossVectors(this.yAxis, this.zAxis).normalize();
    this.basisMat.makeBasis(this.xAxis, this.yAxis, this.zAxis);
    this.mesh.quaternion.setFromRotationMatrix(this.basisMat);
    this.mesh.position.set(pos.x, centerY, pos.z).addScaledVector(this.camBack, 0.02);
    if (tex) {
      this.mapUniform.value = tex;
      this.hasTex = true;
    }
    this.mesh.scale.set(flipX ? -1 : 1, 1, 1);
  }

  dispose() {
    this.geometry.dispose();
    this.material.dispose();
  }
}
