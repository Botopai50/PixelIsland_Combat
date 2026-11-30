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

  private pickRow(p: PlayerController, animPhase: number): number {
    const a = p.anim;
    const u = Math.max(0, Math.min(0.999, a.actionU));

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
      return 56 + Math.min(2, Math.floor(Math.max(0, Math.min(0.999, p.bowDraw)) * 3));
    }
    if (p.state === 'charge' || a.action === 'charge') {
      return 53 + Math.min(2, Math.floor(u * 3));
    }
    if (p.state === 'attack' || a.action === 'attack') {
      const base = a.attackSpin ? 49 : a.attackOverhead ? 45 : 41;
      return base + Math.min(3, Math.floor(u * 4));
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
    const cycle6 = Math.floor((((animPhase / (Math.PI * 2)) % 1) + 1) % 1 * 6) % 6;

    if (a.sneak || a.crouch > 0.4) {
      if (speed > 0.3) return 26 + cycle6;
      return 32 + (Math.floor(p.time * 2.2) % 2);
    }
    if (speed > 0.35) {
      if (a.sprinting) return 20 + cycle6;
      if (speed > 3.6) return 14 + cycle6;
      return 8 + cycle6;
    }
    if ((a.ready ?? 0) > 0.3) {
      return 4 + (Math.floor(p.time * 3.5) % 4);
    }
    return Math.floor(p.time * 3.0) % 4;
  }

  update(camera: THREE.Camera, player?: PlayerController, animPhase = 0) {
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
    const group = pitchDeg < 12 ? 0 : pitchDeg < 32 ? 1 : pitchDeg < 55 ? 2 : 3;

    const rawYaw = THREE.MathUtils.radToDeg(Math.atan2(leftDot, fwdDot));
    const yawDeg = ((rawYaw % 360) + 360) % 360;
    const yawIdx = Math.round(yawDeg / 45) % 8;

    const col = group * 8 + yawIdx;
    const row = player ? this.pickRow(player, animPhase) : 0;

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
