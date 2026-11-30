import { build27Pack, sdCapsule, sdEllipsoid, type SdfEvaluator } from './Animals';
import { registerAnimalSpritePack } from './AnimalSpriteCache';

export const HERO_SDF_IDLE = ['idle0', 'idle1', 'idle2'] as const;
export const HERO_SDF_WALK = ['walk0', 'walk1', 'walk2', 'walk3', 'walk4', 'walk5'] as const;
export const HERO_SDF_RUN = ['run0', 'run1', 'run2', 'run3', 'run4', 'run5'] as const;
export const HERO_SDF_SPRINT = ['sprint0', 'sprint1', 'sprint2', 'sprint3', 'sprint4', 'sprint5'] as const;
export const HERO_SDF_SNEAK = ['sneak0', 'sneak1', 'sneak2', 'sneak3'] as const;
export const HERO_SDF_JUMP = ['jump0', 'jump1', 'jump2'] as const;
export const HERO_SDF_GUARD = ['guard0', 'guard1'] as const;
export const HERO_SDF_ATTACK = ['attack0', 'attack1', 'attack2', 'attack3'] as const;
export const HERO_SDF_OVERHEAD = ['overhead0', 'overhead1', 'overhead2', 'overhead3'] as const;
export const HERO_SDF_SPIN = ['spin0', 'spin1', 'spin2', 'spin3'] as const;
export const HERO_SDF_CHARGE = ['charge0', 'charge1'] as const;
export const HERO_SDF_CHOP = ['chop0', 'chop1', 'chop2', 'chop3'] as const;
export const HERO_SDF_BOW = ['bow0', 'bow1', 'bow2'] as const;
export const HERO_SDF_DODGE = ['dodge0', 'dodge1', 'dodge2', 'dodge3'] as const;
export const HERO_SDF_BACKFLIP = ['backflip0', 'backflip1', 'backflip2', 'backflip3'] as const;
export const HERO_SDF_CLIMB = ['climb0', 'climb1', 'climb2', 'climb3'] as const;
export const HERO_SDF_MANTLE = ['mantle0', 'mantle1'] as const;
export const HERO_SDF_HURT = ['hurt0', 'hurt1'] as const;
export const HERO_SDF_STAGGER = ['stagger0', 'stagger1'] as const;
export const HERO_SDF_DEAD = ['dead0', 'dead1'] as const;

export type HeroSdfPose =
  | typeof HERO_SDF_IDLE[number]
  | typeof HERO_SDF_WALK[number]
  | typeof HERO_SDF_RUN[number]
  | typeof HERO_SDF_SPRINT[number]
  | typeof HERO_SDF_SNEAK[number]
  | typeof HERO_SDF_JUMP[number]
  | typeof HERO_SDF_GUARD[number]
  | typeof HERO_SDF_ATTACK[number]
  | typeof HERO_SDF_OVERHEAD[number]
  | typeof HERO_SDF_SPIN[number]
  | typeof HERO_SDF_CHARGE[number]
  | typeof HERO_SDF_CHOP[number]
  | typeof HERO_SDF_BOW[number]
  | typeof HERO_SDF_DODGE[number]
  | typeof HERO_SDF_BACKFLIP[number]
  | typeof HERO_SDF_CLIMB[number]
  | typeof HERO_SDF_MANTLE[number]
  | typeof HERO_SDF_HURT[number]
  | typeof HERO_SDF_STAGGER[number]
  | typeof HERO_SDF_DEAD[number];

export const HERO_SDF_ALL_POSES: readonly HeroSdfPose[] = [
  ...HERO_SDF_IDLE, ...HERO_SDF_WALK, ...HERO_SDF_RUN, ...HERO_SDF_SPRINT, ...HERO_SDF_SNEAK,
  ...HERO_SDF_JUMP, ...HERO_SDF_GUARD, ...HERO_SDF_ATTACK, ...HERO_SDF_OVERHEAD, ...HERO_SDF_SPIN,
  ...HERO_SDF_CHARGE, ...HERO_SDF_CHOP, ...HERO_SDF_BOW, ...HERO_SDF_DODGE, ...HERO_SDF_BACKFLIP,
  ...HERO_SDF_CLIMB, ...HERO_SDF_MANTLE, ...HERO_SDF_HURT, ...HERO_SDF_STAGGER, ...HERO_SDF_DEAD,
];

// Mesma resolução, altura e densidade 56 PPU do Bento (TravelerSprites.ts)
export const HERO_SDF_PW = 66;
export const HERO_SDF_PH = 66;
export const HERO_SDF_SIZE = 2.46;
export const HERO_SDF_CENTER = 1.04;

type Point = [number, number, number];
type Distance = (x: number, y: number, z: number) => number;
type Part = { min: Point; max: Point; distance: Distance; material: string };

// Paleta do Herói (cabelo castanho espetado, manto verde-musgo, túnica creme, couro, botas e rolo nas costas)
const colors = {
  hair: [[34, 21, 18], [76, 46, 30], [124, 78, 46]],
  skin: [[154, 80, 52], [218, 138, 86], [252, 186, 128]],
  cloak: [[36, 58, 32], [68, 102, 48], [112, 146, 72]],
  linen: [[116, 102, 82], [186, 170, 138], [234, 222, 192]],
  leather: [[62, 36, 26], [108, 64, 40], [154, 96, 58]],
  pants: [[36, 27, 26], [64, 48, 42], [94, 72, 60]],
  boot: [[46, 28, 22], [88, 52, 34], [134, 82, 50]],
  roll: [[98, 64, 38], [152, 104, 58], [202, 148, 86]],
  brass: [[126, 92, 32], [198, 152, 56], [248, 214, 114]],
} satisfies Record<string, [Point, Point, Point]>;

const palette: Record<string, Point> = {
  k: [22, 18, 22],
  eyes: [252, 240, 218],
  pupil: [26, 22, 28],
};
for (const [name, shades] of Object.entries(colors)) {
  shades.forEach((color, i) => { palette[name + i] = color; });
}

const rawPacks = new Map<HeroSdfPose, ReturnType<typeof build27Pack>>();
const gamePacks = new Map<HeroSdfPose, ReturnType<typeof build27Pack>>();

export function buildHeroSdfPosePack(pose: HeroSdfPose) {
  const cached = rawPacks.get(pose);
  if (cached) return cached;

  const frame = Number(pose.at(-1));
  const walking = pose.startsWith('walk');
  const running = pose.startsWith('run');
  const sprinting = pose.startsWith('sprint');
  const sneaking = pose.startsWith('sneak');
  const jumping = pose.startsWith('jump');
  const guarding = pose.startsWith('guard');
  const attacking = pose.startsWith('attack');
  const overhead = pose.startsWith('overhead');
  const spinning = pose.startsWith('spin');
  const charging = pose.startsWith('charge');
  const chopping = pose.startsWith('chop');
  const bowing = pose.startsWith('bow');
  const dodging = pose.startsWith('dodge');
  const backflip = pose.startsWith('backflip');
  const climbing = pose.startsWith('climb');
  const mantling = pose.startsWith('mantle');
  const hurting = pose.startsWith('hurt');
  const staggering = pose.startsWith('stagger');
  const dead = pose.startsWith('dead');

  const stride = (walking || running || sprinting) ? (frame * Math.PI) / 3
    : (sneaking || climbing) ? (frame * Math.PI) / 2
    : 0;

  const breathe = pose.startsWith('idle') ? [0, 0.018, -0.012][frame] : 0;
  const bob = walking ? Math.abs(Math.sin(stride)) * 0.032
    : running ? Math.abs(Math.sin(stride)) * 0.055 - 0.03
    : sprinting ? Math.abs(Math.sin(stride)) * 0.07 - 0.06
    : sneaking ? -0.14 + Math.abs(Math.sin(stride)) * 0.025
    : jumping ? [0.10, 0.16, 0.04][frame]
    : guarding ? -0.05
    : attacking ? [-0.02, -0.05, -0.06, -0.02][frame]
    : overhead ? [0.05, -0.02, -0.10, -0.03][frame]
    : spinning ? -0.06
    : charging ? [-0.08, -0.11][frame]
    : chopping ? [0.04, -0.02, -0.09, -0.03][frame]
    : bowing ? -0.03
    : dodging ? [-0.14, -0.26, -0.22, -0.08][frame]
    : backflip ? [0.06, 0.18, 0.14, -0.04][frame]
    : climbing ? Math.sin(stride) * 0.04
    : mantling ? [0.04, 0.16][frame]
    : hurting ? [-0.04, -0.02][frame]
    : staggering ? [-0.05, -0.03][frame]
    : dead ? [-0.36, -0.66][frame]
    : breathe;

  const torsoPitch = sprinting ? 0.36
    : running ? 0.24
    : walking ? 0.07
    : sneaking ? 0.36
    : jumping ? [-0.08, 0.10, 0.16][frame]
    : guarding ? 0.12
    : attacking ? [-0.12, 0.22, 0.26, 0.08][frame]
    : overhead ? [-0.24, 0.06, 0.38, 0.12][frame]
    : spinning ? 0.22
    : charging ? 0.16
    : chopping ? [-0.20, 0.04, 0.34, 0.10][frame]
    : bowing ? 0.04
    : dodging ? [0.55, 1.35, 2.25, 0.40][frame]
    : backflip ? [-0.65, -1.75, -2.65, -0.30][frame]
    : climbing ? -0.10
    : mantling ? [0.42, 0.18][frame]
    : hurting ? [-0.28, -0.14][frame]
    : staggering ? [0.18, -0.16][frame]
    : dead ? [-0.75, -1.42][frame]
    : 0.02;

  const torsoYaw = attacking ? [-0.62, 0.18, 0.72, 0.24][frame]
    : overhead ? [-0.22, 0.02, 0.26, 0.08][frame]
    : spinning ? (frame * Math.PI) / 2
    : charging ? [-0.78, -0.88][frame]
    : chopping ? [-0.35, -0.05, 0.32, 0.10][frame]
    : bowing ? [-0.55, -0.78, -0.92][frame]
    : guarding ? 0.28
    : staggering ? [-0.26, 0.26][frame]
    : walking ? Math.sin(stride) * 0.10
    : (running || sprinting) ? Math.sin(stride) * 0.18
    : 0;

  const parts: Part[] = [];

  function ellipsoid(center: Point, radii: Point, material: string) {
    const [cx, cy, cz] = center;
    const [rx, ry, rz] = radii;
    parts.push({
      min: [cx - rx, cy - ry, cz - rz], max: [cx + rx, cy + ry, cz + rz], material,
      distance: (x, y, z) => sdEllipsoid(x, y, z, cx, cy, cz, rx, ry, rz),
    });
  }

  function limb(a: Point, b: Point, ra: number, rb: number, material: string) {
    const r = Math.max(ra, rb);
    parts.push({
      min: [Math.min(a[0], b[0]) - r, Math.min(a[1], b[1]) - r, Math.min(a[2], b[2]) - r],
      max: [Math.max(a[0], b[0]) + r, Math.max(a[1], b[1]) + r, Math.max(a[2], b[2]) + r],
      material,
      distance: (x, y, z) => sdCapsule(x, y, z, ...a, ...b, ra, rb),
    });
  }

  function panel(center: Point, size: Point, material: string, angle = 0, bevel = 0.020) {
    const [cx, cy, cz] = center;
    const [hx, hy, hz] = size;
    const c = Math.cos(angle), s = Math.sin(angle);
    const dx = Math.abs(c) * hx + Math.abs(s) * hy + bevel;
    const dy = Math.abs(s) * hx + Math.abs(c) * hy + bevel;
    parts.push({
      min: [cx - dx, cy - dy, cz - hz - bevel], max: [cx + dx, cy + dy, cz + hz + bevel],
      material,
      distance: (x, y, z) => {
        x -= cx; y -= cy; z -= cz;
        const u = Math.abs(x * c + y * s) - hx;
        const v = Math.abs(y * c - x * s) - hy;
        const w = Math.abs(z) - hz;
        const bc = bevel * 0.32;
        return Math.max(u, v, w, (u + v) * 0.707 + bc, (u + w) * 0.707 + bc, (v + w) * 0.707 + bc) - bevel;
      },
    });
  }

  const pivotY = -0.18 + bob;
  const cp = Math.cos(torsoPitch), sp = Math.sin(torsoPitch);
  const cy = Math.cos(torsoYaw), sy = Math.sin(torsoYaw);
  const bodyPt = (x: number, y: number, z: number): Point => {
    const dy = y - pivotY;
    const py = pivotY + dy * cp - z * sp;
    const pz = dy * sp + z * cp;
    return [x * cy + pz * sy, py, -x * sy + pz * cy];
  };

  // ============================================================================
  // 1. PERNAS & BOTAS DE CAÇADOR
  // ============================================================================
  for (const side of [-1, 1]) {
    const phase = stride + (side < 0 ? 0 : Math.PI);
    const hipX = side * 0.135;
    let kneeZ = 0.03;
    let footZ = 0.01;
    let footY = -0.94;
    let kneeY = -0.54 + bob * 0.45;

    if (dodging || backflip || dead) {
      const kZ = dead ? 0.02 : 0.22;
      const fZ = dead ? 0.04 : -0.10;
      const fY = dead ? -0.90 : -0.74;
      const p1 = bodyPt(hipX, -0.48 + bob, kZ);
      const p2 = bodyPt(side * 0.17, fY + bob, fZ);
      limb(bodyPt(hipX, -0.18 + bob, 0), p1, 0.12, 0.10, 'pants');
      limb(p1, p2, 0.095, 0.075, 'boot');
      continue;
    }

    if (walking) {
      footZ = Math.sin(phase) * 0.24;
      footY = -0.94 + Math.max(0, Math.cos(phase)) * 0.09;
      kneeZ = footZ * 0.65 + 0.07;
    } else if (running || sprinting) {
      const amp = sprinting ? 0.44 : 0.38;
      footZ = Math.sin(phase) * amp;
      footY = -0.92 + Math.max(0, Math.cos(phase)) * (sprinting ? 0.24 : 0.18);
      kneeZ = footZ * 0.60 + (sprinting ? 0.18 : 0.14);
      kneeY = -0.52 + Math.max(0, Math.cos(phase)) * 0.10;
    } else if (sneaking) {
      footZ = Math.sin(phase) * 0.20;
      footY = -0.94 + Math.max(0, Math.cos(phase)) * 0.07;
      kneeZ = 0.22 + footZ * 0.4;
      kneeY = -0.60;
    } else if (climbing) {
      const lift = Math.max(0, Math.sin(phase));
      footZ = 0.16 + lift * 0.06;
      footY = -0.88 + lift * 0.28;
      kneeZ = 0.24 + lift * 0.12;
      kneeY = -0.48 + lift * 0.22;
    } else if (mantling) {
      const lift = frame === 0 ? 0.24 : 0.10;
      footZ = 0.14;
      footY = -0.86 + lift;
      kneeZ = 0.28;
      kneeY = -0.46 + lift;
    } else if (jumping) {
      const tuck = [0.22, 0.34, 0.10][frame];
      footZ = side * 0.10 - tuck * 0.4;
      footY = -0.82 + tuck * 0.55 + (side > 0 ? 0.06 : 0);
      kneeZ = 0.24 + side * 0.06;
      kneeY = -0.46 + tuck * 0.45;
    } else if (attacking || overhead || chopping || charging || spinning) {
      footZ = side < 0 ? 0.16 : -0.16;
      kneeZ = footZ * 0.6 + 0.08;
    } else if (guarding || bowing) {
      footZ = side * 0.18;
      kneeZ = footZ * 0.5 + 0.10;
    } else {
      footZ = side * 0.04;
      kneeZ = 0.04;
    }

    const hip: Point = [hipX, -0.18 + bob, 0];
    const knee: Point = [side * 0.165, kneeY, kneeZ];
    const ankle: Point = [side * 0.175, footY + 0.12, footZ];
    const toe: Point = [side * 0.18, footY, footZ + 0.11];

    limb(hip, knee, 0.128, 0.108, 'pants');
    limb(knee, ankle, 0.104, 0.082, 'pants');
    limb([ankle[0], ankle[1] + 0.12, ankle[2]], [ankle[0], footY + 0.02, ankle[2]], 0.095, 0.086, 'boot');
    panel([ankle[0], ankle[1] + 0.11, ankle[2] + 0.02], [0.092, 0.026, 0.095], 'leather', 0, 0.014);
    limb([ankle[0], footY + 0.02, ankle[2]], toe, 0.082, 0.066, 'boot');
    panel([ankle[0], footY - 0.045, footZ + 0.06], [0.092, 0.018, 0.135], 'hair', 0, 0.010);
  }

  // ============================================================================
  // 2. TRONCO: TÚNICA CREME, MANTO VERDE-MUSGO, CINTO, BOLSA E ROLO NAS COSTAS
  // ============================================================================
  const chestY = 0.24 + bob;
  ellipsoid(bodyPt(0, 0.08 + bob, 0), [0.245, 0.285, 0.160], 'linen');
  panel(bodyPt(0, -0.14 + bob, 0.03), [0.225, 0.036, 0.155], 'leather', 0.02);
  panel(bodyPt(0.01, -0.14 + bob, 0.195), [0.046, 0.038, 0.014], 'brass', 0, 0.010);
  panel(bodyPt(0.20, -0.18 + bob, 0.09), [0.064, 0.082, 0.062], 'leather', 0.15);
  panel(bodyPt(0.04, -0.24 + bob, 0.14), [0.135, 0.115, 0.042], 'linen', 0.12);
  limb(bodyPt(-0.18, chestY + 0.08, 0.14), bodyPt(0.16, -0.12 + bob, 0.17), 0.038, 0.030, 'leather');
  ellipsoid(bodyPt(0, chestY + 0.06, -0.02), [0.295, 0.145, 0.195], 'cloak');
  panel(bodyPt(0, 0.04 + bob, -0.175), [0.235, 0.235, 0.042], 'cloak', 0, 0.028);
  panel(bodyPt(-0.19, chestY - 0.01, 0.06), [0.115, 0.105, 0.115], 'cloak', -0.22, 0.026);
  panel(bodyPt(0.19, chestY - 0.01, 0.06), [0.115, 0.105, 0.115], 'cloak', 0.22, 0.026);
  limb(bodyPt(-0.17, chestY + 0.11, 0.06), bodyPt(0.17, chestY + 0.11, 0.06), 0.072, 0.072, 'cloak');
  ellipsoid(bodyPt(0, chestY + 0.08, 0.165), [0.032, 0.032, 0.024], 'brass');
  limb(bodyPt(-0.24, chestY + 0.10, -0.24), bodyPt(0.24, chestY + 0.10, -0.24), 0.092, 0.092, 'roll');
  for (const sx of [-0.14, 0.14]) {
    panel(bodyPt(sx, chestY + 0.10, -0.24), [0.020, 0.098, 0.096], 'leather', 0, 0.012);
  }

  // ============================================================================
  // 3. BRAÇOS (TODAS AS 20 ANIMAÇÕES: CORRER, ESCALAR, CORTAR ÁRVORE, ARCO, ETC.)
  // ============================================================================
  for (const side of [-1, 1]) {
    const isRight = side < 0;
    const armPhase = stride + (isRight ? Math.PI : 0);
    let elX = side * 0.30, elY = 0.04 + bob, elZ = 0.02;
    let haX = side * 0.35, haY = -0.20 + bob, haZ = 0.08;

    if (walking) {
      elZ = Math.sin(armPhase) * 0.16;
      haZ = Math.sin(armPhase) * 0.28 + 0.06;
      haY = -0.18 + bob + Math.abs(Math.sin(armPhase)) * 0.06;
    } else if (running || sprinting) {
      const amp = sprinting ? 0.34 : 0.26;
      elZ = Math.sin(armPhase) * amp - 0.04;
      haZ = Math.sin(armPhase) * (amp + 0.14) + 0.18;
      haY = -0.02 + bob + Math.sin(armPhase) * 0.16;
    } else if (sneaking) {
      elZ = 0.12 + Math.sin(armPhase) * 0.10;
      haZ = 0.24 + Math.sin(armPhase) * 0.14;
      haY = -0.10 + bob;
    } else if (climbing) {
      const reach = Math.sin(armPhase);
      elX = side * 0.28;
      elY = 0.32 + reach * 0.16 + bob;
      elZ = 0.22;
      haX = side * 0.22;
      haY = 0.56 + reach * 0.22 + bob;
      haZ = 0.28;
    } else if (mantling) {
      elX = side * 0.30;
      elY = [0.22, 0.04][frame] + bob;
      elZ = 0.24;
      haX = side * 0.24;
      haY = [0.10, -0.12][frame] + bob;
      haZ = 0.34;
    } else if (jumping) {
      elX = side * 0.36; elY = 0.20 + bob; elZ = 0.06;
      haX = side * 0.44; haY = 0.36 + bob; haZ = 0.16;
    } else if (guarding) {
      if (!isRight) {
        elX = 0.28; elY = 0.08 + bob; elZ = 0.18;
        haX = 0.08; haY = 0.16 + bob; haZ = 0.36;
      } else {
        elX = -0.32; elY = 0.06 + bob; elZ = -0.06;
        haX = -0.36; haY = -0.08 + bob; haZ = 0.14;
      }
    } else if (bowing) {
      const draw = [0.15, 0.6, 1.0][frame];
      if (!isRight) {
        // Braço esquerdo estendido segurando o arco apontado para frente
        elX = 0.14; elY = 0.22 + bob; elZ = 0.26;
        haX = 0.06; haY = 0.24 + bob; haZ = 0.54;
      } else {
        // Braço direito puxando a corda junto ao rosto
        elX = -0.36; elY = 0.24 + bob; elZ = 0.06 - draw * 0.14;
        haX = -0.12; haY = 0.26 + bob; haZ = 0.28 - draw * 0.18;
      }
    } else if (overhead || chopping) {
      // Golpe de cima para baixo / cortar árvore e minerar com as duas mãos!
      const upY = [0.56, 0.38, -0.18, 0.02][frame];
      const fwdZ = [-0.08, 0.26, 0.44, 0.22][frame];
      elX = side * 0.26;
      elY = upY * 0.65 + 0.14 + bob;
      elZ = fwdZ * 0.65 + 0.08;
      haX = side * (chopping ? 0.08 : 0.12);
      haY = upY + bob;
      haZ = fwdZ;
    } else if (spinning) {
      elX = side * 0.38; elY = 0.16 + bob; elZ = isRight ? 0.18 : -0.12;
      haX = side * 0.52; haY = 0.12 + bob; haZ = isRight ? 0.34 : -0.18;
    } else if (charging) {
      elX = isRight ? -0.38 : 0.32; elY = 0.14 + bob; elZ = isRight ? -0.16 : 0.18;
      haX = isRight ? -0.46 : 0.20; haY = 0.08 + bob; haZ = isRight ? -0.22 : 0.34;
    } else if (attacking) {
      if (isRight) {
        elX = [-0.38, -0.28, 0.12, -0.26][frame];
        elY = [0.24, 0.16, 0.06, 0.06][frame] + bob;
        elZ = [-0.12, 0.24, 0.34, 0.12][frame];
        haX = [-0.46, -0.16, 0.34, -0.30][frame];
        haY = [0.38, 0.14, 0.02, -0.10][frame] + bob;
        haZ = [-0.18, 0.46, 0.44, 0.22][frame];
      } else {
        elX = 0.34; elY = 0.08 + bob; elZ = [0.12, -0.06, -0.18, 0.04][frame];
        haX = 0.40; haY = -0.06 + bob; haZ = [0.24, -0.10, -0.24, 0.12][frame];
      }
    } else if (hurting || staggering) {
      elX = side * 0.38; elY = 0.16 + bob; elZ = -0.08;
      haX = side * 0.48; haY = 0.22 + bob; haZ = -0.12;
    }

    const sh = bodyPt(side * 0.24, chestY + 0.02, 0);
    const el = bodyPt(elX, elY, elZ);
    const ha = bodyPt(haX, haY, haZ);
    const bracerStart: Point = [el[0] * 0.45 + ha[0] * 0.55, el[1] * 0.45 + ha[1] * 0.55, el[2] * 0.45 + ha[2] * 0.55];

    limb(sh, el, 0.095, 0.082, 'linen');
    limb(el, ha, 0.072, 0.052, 'skin');
    limb(bracerStart, ha, 0.064, 0.058, 'leather');
    ellipsoid(ha, [0.054, 0.062, 0.048], 'skin');
  }

  // ============================================================================
  // 4. CABEÇA: ROSTO EXPRESSIVO + CABELO CASTANHO ESPETADO ICÔNICO!
  // ============================================================================
  const headY = 0.56 + bob;
  limb(bodyPt(0, 0.32 + bob, 0.01), bodyPt(0, headY - 0.08, 0.02), 0.068, 0.074, 'skin');
  ellipsoid(bodyPt(0, headY, 0.03), [0.145, 0.165, 0.132], 'skin');
  ellipsoid(bodyPt(0, headY - 0.02, 0.16), [0.028, 0.032, 0.030], 'skin');
  for (const side of [-1, 1]) {
    ellipsoid(bodyPt(side * 0.14, headY - 0.01, 0.03), [0.030, 0.048, 0.034], 'skin');
    panel(bodyPt(side * 0.056, headY + 0.018, 0.148), [0.024, 0.018, 0.012], 'eyes', 0, 0.008);
    panel(bodyPt(side * 0.056, headY + 0.018, 0.168), [0.012, 0.016, 0.008], 'pupil', 0, 0.004);
    panel(bodyPt(side * 0.056, headY + 0.062, 0.148), [0.036, 0.010, 0.012], 'hair', side * 0.12, 0.008);
  }
  ellipsoid(bodyPt(0, headY + 0.095, -0.01), [0.175, 0.140, 0.158], 'hair');
  ellipsoid(bodyPt(0, headY + 0.01, -0.075), [0.155, 0.125, 0.105], 'hair');
  const spikes: readonly [number, number, number, number, number, number][] = [
    [-0.12, 0.10, 0.04, -0.25, 0.17, 0.06],
    [0.12, 0.10, 0.04, 0.25, 0.17, 0.06],
    [-0.10, 0.16, 0.01, -0.20, 0.28, 0.02],
    [0.10, 0.16, 0.01, 0.20, 0.28, 0.02],
    [0.00, 0.18, 0.01, 0.02, 0.31, 0.03],
    [-0.08, 0.14, -0.07, -0.17, 0.24, -0.17],
    [0.08, 0.14, -0.07, 0.17, 0.24, -0.17],
    [0.00, 0.12, -0.10, 0.00, 0.18, -0.23],
    [-0.06, 0.12, 0.09, -0.03, 0.07, 0.16],
    [0.06, 0.12, 0.09, 0.09, 0.07, 0.15],
  ];
  for (const [x, y, z, ex, ey, ez] of spikes) {
    limb(bodyPt(x, headY + y, z), bodyPt(ex, headY + ey, ez), 0.062, 0.010, 'hair');
  }

  const evaluate: SdfEvaluator = (x, y, z) => {
    let d = Infinity;
    let mat = 'k';
    for (const part of parts) {
      const { min, max } = part;
      const bound = Math.max(min[0] - x, x - max[0], min[1] - y, y - max[1], min[2] - z, z - max[2]);
      if (bound > 0 && bound >= d) continue;
      const distance = part.distance(x, y, z);
      if (distance < d) {
        d = distance;
        mat = part.material;
      }
    }
    return { d, mat };
  };

  const extent = HERO_SDF_SIZE / 2;
  const pack = build27Pack(
    HERO_SDF_PW, HERO_SDF_PH, extent, extent, palette, evaluate,
    (mat, shade, x, y, z) => {
      if (mat === 'eyes' || mat === 'pupil' || mat === 'k') return mat;
      const patch = Math.floor(x * 16 + z * 7) + 3 * Math.floor(y * 20 - z * 5);
      const grain = Math.sin(patch * 3.1);
      const light = shade + grain * 0.10;
      return mat + (light > 0.78 ? '2' : light > 0.42 ? '1' : '0');
    },
    true, HERO_SDF_PW / HERO_SDF_SIZE, 320,
  );
  rawPacks.set(pose, pack);
  return pack;
}

export function getHeroSdfPosePack(pose: HeroSdfPose) {
  const cached = gamePacks.get(pose);
  if (cached) return cached;
  const pack = registerAnimalSpritePack(
    { ...buildHeroSdfPosePack(pose) },
    { module: './HeroSdfSprites.ts', factory: 'getHeroSdfPosePack', args: [pose], asymmetric: true },
    (next: HeroSdfPose) => ({ ...buildHeroSdfPosePack(next) }),
  );
  gamePacks.set(pose, pack);
  return pack;
}
