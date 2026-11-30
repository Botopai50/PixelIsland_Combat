import * as THREE from 'three';
import heroFullBodySheetUrl from './assets/hero-fullbody-sheet.png';
import type { HumanoidRig } from './HumanoidRig';
import type { PlayerController } from './PlayerController';

const COLS = 32; // 4 pitch groups x 8 yaw angles (0, 45, 90, 135, 180, 225, 270, 315)
const ROWS = 78; // 20 animações completas do herói
// Na célula 80x80, o herói ocupa Y=[21..74] (54 px de altura, pés a 5 px da base).
// 2.59m * (54/80) = 1.75m de altura visível; centro em 1.15m coloca os pés exatamente em y = 0.00!
const WORLD_SIZE = 2.59;
const CENTER_Y_OFFSET = 1.15;

const SHADOW_ONLY_MAT = new THREE.MeshBasicMaterial({
  colorWrite: false,
  depthWrite: false,
  side: THREE.DoubleSide,
});

const FULLBODY_VERTEX = /* glsl */ `
uniform vec2 uUvOffset;
uniform vec2 uUvScale;
varying vec2 vLocalUv;
varying vec2 vUv;

void main() {
  vLocalUv = uv;
  vUv = uv * uUvScale + uUvOffset;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const FULLBODY_FRAGMENT = /* glsl */ `
uniform sampler2D uMap;
uniform vec2 uUvOffset;
uniform vec2 uUvScale;
uniform vec3 uFlashColor;
uniform float uFlashAmount;
varying vec2 vLocalUv;
varying vec2 vUv;

void main() {
  vec2 clampedLocal = clamp(vLocalUv, vec2(0.004), vec2(0.996));
  vec4 texel = texture2D(uMap, clampedLocal * uUvScale + uUvOffset);
  if (texel.a < 0.5) discard;
  vec3 color = texel.rgb;
  if (uFlashAmount > 0.001) {
    color = mix(color, uFlashColor * 1.4, uFlashAmount * 0.72);
  }
  gl_FragColor = vec4(color, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

let sharedSheetTexture: THREE.Texture | null = null;
let sharedLoadPromise: Promise<void> | null = null;

export function loadHeroFullBodySheet(): Promise<void> {
  if (sharedSheetTexture) return Promise.resolve();
  if (sharedLoadPromise) return sharedLoadPromise;
  sharedLoadPromise = new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      const tex = new THREE.Texture(img);
      tex.magFilter = THREE.NearestFilter;
      tex.minFilter = THREE.NearestFilter;
      tex.generateMipmaps = false;
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.flipY = true;
      tex.needsUpdate = true;
      sharedSheetTexture = tex;
      resolve();
    };
    img.onerror = () => reject(new Error(`Falha ao carregar ${heroFullBodySheetUrl}`));
    img.src = heroFullBodySheetUrl;
  });
  return sharedLoadPromise;
}

/**
 * Billboard de corpo inteiro em 1 único plano (mesmo sistema dos animais/monstros),
 * usando a folha completa de 78 poses × 32 ângulos (4 alturas × 8 direções).
 */
export class HeroFullBodyBillboard {
  readonly root = new THREE.Group();

  private readonly geometry = new THREE.PlaneGeometry(WORLD_SIZE, WORLD_SIZE);
  private readonly uUvOffset = { value: new THREE.Vector2(0, 1 - 1 / ROWS) };
  private readonly uUvScale = { value: new THREE.Vector2(1 / COLS, 1 / ROWS) };
  private readonly uFlashColor = { value: new THREE.Color(0xff3030) };
  private readonly uFlashAmount = { value: 0 };
  private readonly material: THREE.ShaderMaterial;
  private readonly mesh: THREE.Mesh;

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
  private readonly basisMat = new THREE.Matrix4();
  private animT = 0;
  private landTimer = 0;
  private wasGrounded = true;
  private lastPitchGroup = 0;
  private lastYawIdx = 0;
  private locoMode: 'idle' | 'walk' | 'run' | 'sprint' = 'idle';

  constructor(private readonly rig: HumanoidRig) {
    this.root.name = 'HeroFullBodyBillboard';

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

    const tex = sharedSheetTexture ?? new THREE.DataTexture(new Uint8Array(4), 1, 1);
    this.material = new THREE.ShaderMaterial({
      uniforms: {
        uMap: { value: tex },
        uUvOffset: this.uUvOffset,
        uUvScale: this.uUvScale,
        uFlashColor: this.uFlashColor,
        uFlashAmount: this.uFlashAmount,
      },
      vertexShader: FULLBODY_VERTEX,
      fragmentShader: FULLBODY_FRAGMENT,
      side: THREE.DoubleSide,
      transparent: false,
      depthWrite: true,
      depthTest: true,
    });

    this.mesh = new THREE.Mesh(this.geometry, this.material);
    this.mesh.name = 'hero_fullbody_mesh';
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

  private pickRow(p: PlayerController, dt: number): number {
    const a = p.anim;
    const u = Math.max(0, Math.min(0.999, a.actionU));

    if (dt > 0) {
      if (!this.wasGrounded && p.motor.grounded) this.landTimer = 0.14;
      this.wasGrounded = p.motor.grounded;
      if (this.landTimer > 0) this.landTimer = Math.max(0, this.landTimer - dt);
    }

    if (p.state === 'dead' || a.action === 'dead') {
      return 76 + (p.stateT > 0.35 ? 1 : 0);
    }
    if (p.state === 'hurt' || a.action === 'hurt') {
      return 71 + Math.min(1, Math.floor(u * 2));
    }
    if (p.state === 'stagger' || a.action === 'stagger') {
      return 73 + Math.min(2, Math.floor(u * 3));
    }
    if (p.state === 'climb' || p.state === 'mantle' || a.action === 'climb') {
      const cp = ((a.climbPhase ?? p.time * 4) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2);
      return 67 + (Math.floor((cp / (Math.PI * 2)) * 4) % 4);
    }
    if (p.state === 'dodge' || a.action === 'dodge') {
      const isBack = a.dodgeType === 'back' || a.dodgeType === 'flip';
      return (isBack ? 63 : 59) + Math.min(3, Math.floor(u * 4));
    }
    if (p.state === 'bow' || p.state === 'bowRecover' || a.action === 'bow') {
      // Usa linhas 53..55 (8 direções consistentes) em vez de 56..58 (que olham só de frente na folha)
      return 53 + Math.min(2, Math.floor(Math.max(0, Math.min(0.999, p.bowDraw)) * 3));
    }
    if (p.state === 'charge' || a.action === 'charge') {
      return 53 + Math.min(2, Math.floor(u * 3));
    }
    if (p.state === 'attack' || a.action === 'attack') {
      const su = Math.max(0, Math.min(0.999, p.swingU));
      const frame = p.swingPhase === 'windup' ? 0
        : p.swingPhase === 'active' ? (su < 0.5 ? 1 : 2)
        : 3;
      if (a.attackSpin) return 49 + frame;
      if (a.attackOverhead) return 45 + frame;
      // Pula linha 41 (que estava virada de costas na folha) para manter corte frontal/lateral limpo
      const slashFrames = [42, 43, 44, 42];
      return slashFrames[frame];
    }
    if (p.state === 'guardHit' || a.action === 'guardHit') {
      return 40;
    }
    if (a.guard > 0.3) {
      return 38 + (Math.floor(p.time * 4) % 2);
    }
    if (!p.motor.grounded) {
      const vy = p.motor.velocity.y;
      if (vy > 2.2) return 34;
      if (vy > -2.2) return 35;
      return 36;
    }

    const speed = p.motor.horizontalSpeed;

    if (this.landTimer > 0 && speed < 1.2) {
      return 37;
    }

    if (a.sneak || a.crouch > 0.4) {
      if (speed > 0.3) {
        this.animT += dt * 7.5;
        return 26 + (Math.floor(this.animT) % 6);
      }
      return 32 + (Math.floor(p.time * 2.2) % 2);
    }

    // Histerese de velocidade para não ficar piscando entre parado / andar / correr / sprint
    if (speed < 0.25) {
      this.locoMode = 'idle';
    } else if (a.sprinting || speed > 6.2) {
      this.locoMode = 'sprint';
    } else if (this.locoMode === 'idle' && speed > 0.4) {
      this.locoMode = speed > 4.0 ? 'run' : 'walk';
    } else if (this.locoMode === 'walk' && speed > 4.1) {
      this.locoMode = 'run';
    } else if (this.locoMode === 'run' && speed < 3.3) {
      this.locoMode = 'walk';
    } else if (this.locoMode === 'sprint' && !a.sprinting && speed < 5.6) {
      this.locoMode = 'run';
    }

    if (this.locoMode === 'sprint') {
      this.animT += dt * 11.0;
      const frames = [20, 21, 22, 23, 24, 25];
      return frames[Math.floor(this.animT) % frames.length];
    }
    if (this.locoMode === 'run') {
      this.animT += dt * 9.0;
      const frames = [14, 15, 16, 18, 19, 17];
      return frames[Math.floor(this.animT) % frames.length];
    }
    if (this.locoMode === 'walk') {
      this.animT += dt * 7.5;
      const frames = [8, 9, 10, 12, 13, 11];
      return frames[Math.floor(this.animT) % frames.length];
    }

    // Parado: respiração suave (0->1->2->1); em lock-on usa postura de guarda limpa (38..39)
    if (p.lockTarget) {
      return 38 + (Math.floor(p.time * 3.0) % 2);
    }
    const idleFrames = [0, 1, 2, 1];
    return idleFrames[Math.floor(p.time * 2.4) % idleFrames.length];
  }

  update(camera: THREE.Camera, player?: PlayerController, dt = 1 / 60) {
    if (sharedSheetTexture && this.material.uniforms.uMap.value !== sharedSheetTexture) {
      this.material.uniforms.uMap.value = sharedSheetTexture;
    }

    camera.getWorldPosition(this.camPos);
    this.camUp.setFromMatrixColumn(camera.matrixWorld, 1).normalize();
    this.camBack.setFromMatrixColumn(camera.matrixWorld, 2).normalize();

    const pos = this.rig.root.position;
    const facing = this.rig.root.rotation.y;
    const centerY = pos.y + CENTER_Y_OFFSET;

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

    const upDot = Math.max(-1, Math.min(1, this.toCam.dot(this.up)));
    const fwdDot = this.toCam.dot(this.fwd);
    const leftDot = this.toCam.dot(this.left);

    const pitchDeg = THREE.MathUtils.radToDeg(Math.asin(upDot));
    // Histerese de ±3° nas faixas verticais (câmera padrão ~12–16° fica firme no grupo 0 mais nítido)
    const cuts = [18, 38, 60];
    let group = this.lastPitchGroup;
    while (group > 0 && pitchDeg < cuts[group - 1] - 3) group--;
    while (group < 3 && pitchDeg > cuts[group] + 3) group++;
    this.lastPitchGroup = group;

    const rawYaw = THREE.MathUtils.radToDeg(Math.atan2(leftDot, fwdDot));
    const yawDeg = ((rawYaw % 360) + 360) % 360;
    // Histerese de ±6° nos 8 setores horizontais para evitar piscada ao andar na diagonal
    const prevCenter = this.lastYawIdx * 45;
    let diff = ((yawDeg - prevCenter + 540) % 360) - 180;
    if (Math.abs(diff) > 22.5 + 6) {
      this.lastYawIdx = Math.round(yawDeg / 45) % 8;
    }
    const yawIdx = this.lastYawIdx;

    const col = group * 8 + yawIdx;
    const row = player ? this.pickRow(player, dt) : 0;

    // flipY = true -> row 0 está no topo da textura (v = 1 - 1/ROWS)
    this.uUvOffset.value.set(col / COLS, 1 - (row + 1) / ROWS);

    this.zAxis.copy(this.camBack);
    this.yAxis.copy(this.camUp);
    this.xAxis.crossVectors(this.yAxis, this.zAxis).normalize();
    this.basisMat.makeBasis(this.xAxis, this.yAxis, this.zAxis);
    this.mesh.quaternion.setFromRotationMatrix(this.basisMat);
    const pitchLift = Math.max(0, upDot) * 0.16;
    this.mesh.position.set(pos.x, centerY + pitchLift, pos.z).addScaledVector(this.camBack, 0.02);
  }

  dispose() {
    this.geometry.dispose();
    this.material.dispose();
  }
}
