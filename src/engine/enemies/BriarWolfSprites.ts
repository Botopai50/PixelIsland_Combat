import { build27Pack, clamp, sdCapsule, sdEllipsoid, smin, type ColorShaper, type SdfEvaluator } from './Animals';
import { registerAnimalSpritePack } from './AnimalSpriteCache';

export const BRIAR_IDLE = ['idle0', 'idle1', 'idle2'] as const;
export const BRIAR_WALK = ['walk0', 'walk1', 'walk2', 'walk3', 'walk4', 'walk5'] as const;
export const BRIAR_CLAW = ['claw0', 'claw1', 'claw2', 'claw3'] as const;
export const BRIAR_SLAM = ['slam0', 'slam1', 'slam2', 'slam3'] as const;
export const BRIAR_HOWL = ['howl0', 'howl1'] as const;

export type BriarWolfPose =
  | typeof BRIAR_IDLE[number]
  | typeof BRIAR_WALK[number]
  | typeof BRIAR_CLAW[number]
  | typeof BRIAR_SLAM[number]
  | typeof BRIAR_HOWL[number];

// Alta resolução (80×80) com enquadramento justo (~70px de altura útil) e altura real ~2.0m (pouco acima do herói)
export const BRIAR_PW = 80;
export const BRIAR_PH = 80;
export const BRIAR_SIZE = 2.95;
export const BRIAR_CENTER = 0.98;

type Point = [number, number, number];

type CapsulePart = {
  ax: number; ay: number; az: number;
  bx: number; by: number; bz: number;
  ra: number; rb: number; mat: string;
  blend: boolean;
  minX: number; minY: number; minZ: number;
  maxX: number; maxY: number; maxZ: number;
};

type EllipsoidPart = {
  cx: number; cy: number; cz: number;
  rx: number; ry: number; rz: number;
  mat: string;
  minX: number; minY: number; minZ: number;
  maxX: number; maxY: number; maxZ: number;
};

type LeafBlade = {
  bx: number; by: number; bz: number;
  ux: number; uy: number; uz: number; // direção ao longo da folha
  tx: number; ty: number; tz: number; // direção da largura
  nx: number; ny: number; nz: number; // normal da lâmina
  length: number; invLen: number; maxW: number; arch: number; thick: number;
  mat: string;
  minX: number; minY: number; minZ: number;
  maxX: number; maxY: number; maxZ: number;
};

// Paleta de 5 tons fiel à arte de referência (madeira escura, musgo-oliva, flores carmesim-rosa, osso-marfim, brasa âmbar)
const palette: Record<string, [number, number, number]> = {
  k: [20, 14, 20],
  bark0: [42, 26, 24], bark1: [72, 46, 36], bark2: [108, 72, 48], bark3: [146, 102, 66], bark4: [182, 134, 88],
  moss0: [38, 54, 30], moss1: [68, 92, 42], moss2: [108, 136, 54], moss3: [152, 178, 72], moss4: [194, 212, 102],
  vein: [176, 198, 92],
  flower0: [82, 18, 42], flower1: [134, 32, 62], flower2: [188, 54, 86], flower3: [228, 92, 122], flower4: [250, 148, 172],
  stamen: [246, 206, 112],
  bone0: [108, 88, 74], bone1: [156, 134, 110], bone2: [204, 184, 154], bone3: [238, 224, 196], bone4: [254, 248, 232],
  cavity: [18, 10, 16],
  gum: [104, 28, 46],
  eye: [250, 166, 56],
};

function makeCapsules() {
  const items: CapsulePart[] = [];
  let minX = 99, minY = 99, minZ = 99, maxX = -99, maxY = -99, maxZ = -99;
  return {
    items,
    get minX() { return minX; }, get minY() { return minY; }, get minZ() { return minZ; },
    get maxX() { return maxX; }, get maxY() { return maxY; }, get maxZ() { return maxZ; },
    add(a: Point, b: Point, ra: number, rb: number, mat: string, blend = false) {
      const r = Math.max(ra, rb);
      const x0 = Math.min(a[0], b[0]) - r, x1 = Math.max(a[0], b[0]) + r;
      const y0 = Math.min(a[1], b[1]) - r, y1 = Math.max(a[1], b[1]) + r;
      const z0 = Math.min(a[2], b[2]) - r, z1 = Math.max(a[2], b[2]) + r;
      items.push({
        ax: a[0], ay: a[1], az: a[2], bx: b[0], by: b[1], bz: b[2],
        ra, rb, mat, blend, minX: x0, minY: y0, minZ: z0, maxX: x1, maxY: y1, maxZ: z1,
      });
      if (x0 < minX) minX = x0; if (y0 < minY) minY = y0; if (z0 < minZ) minZ = z0;
      if (x1 > maxX) maxX = x1; if (y1 > maxY) maxY = y1; if (z1 > maxZ) maxZ = z1;
    },
  };
}

function makeEllipsoids() {
  const items: EllipsoidPart[] = [];
  let minX = 99, minY = 99, minZ = 99, maxX = -99, maxY = -99, maxZ = -99;
  return {
    items,
    get minX() { return minX; }, get minY() { return minY; }, get minZ() { return minZ; },
    get maxX() { return maxX; }, get maxY() { return maxY; }, get maxZ() { return maxZ; },
    add(c: Point, r: Point, mat: string) {
      const x0 = c[0] - r[0], x1 = c[0] + r[0];
      const y0 = c[1] - r[1], y1 = c[1] + r[1];
      const z0 = c[2] - r[2], z1 = c[2] + r[2];
      items.push({
        cx: c[0], cy: c[1], cz: c[2], rx: r[0], ry: r[1], rz: r[2], mat,
        minX: x0, minY: y0, minZ: z0, maxX: x1, maxY: y1, maxZ: z1,
      });
      if (x0 < minX) minX = x0; if (y0 < minY) minY = y0; if (z0 < minZ) minZ = z0;
      if (x1 > maxX) maxX = x1; if (y1 > maxY) maxY = y1; if (z1 > maxZ) maxZ = z1;
    },
  };
}

function makeBlades() {
  const items: LeafBlade[] = [];
  let minX = 99, minY = 99, minZ = 99, maxX = -99, maxY = -99, maxZ = -99;
  return {
    items,
    get minX() { return minX; }, get minY() { return minY; }, get minZ() { return minZ; },
    get maxX() { return maxX; }, get maxY() { return maxY; }, get maxZ() { return maxZ; },
    add(base: Point, tip: Point, normalHint: Point, maxW: number, arch: number, thick: number, mat: string) {
      const dx = tip[0] - base[0], dy = tip[1] - base[1], dz = tip[2] - base[2];
      const length = Math.hypot(dx, dy, dz) || 0.01;
      const ux = dx / length, uy = dy / length, uz = dz / length;
      // Gram-Schmidt para normal ortogonal e eixo de largura
      const dot = normalHint[0] * ux + normalHint[1] * uy + normalHint[2] * uz;
      let nx = normalHint[0] - dot * ux;
      let ny = normalHint[1] - dot * uy;
      let nz = normalHint[2] - dot * uz;
      const nl = Math.hypot(nx, ny, nz) || 1;
      nx /= nl; ny /= nl; nz /= nl;
      const tx = uy * nz - uz * ny;
      const ty = uz * nx - ux * nz;
      const tz = ux * ny - uy * nx;

      let x0 = 99, y0 = 99, z0 = 99, x1 = -99, y1 = -99, z1 = -99;
      for (const t of [0, 0.5, 1]) {
        const aOff = arch * Math.sin(t * Math.PI);
        for (const s of [-1, 1]) {
          const px = base[0] + ux * (t * length) + tx * (s * maxW) + nx * aOff;
          const py = base[1] + uy * (t * length) + ty * (s * maxW) + ny * aOff;
          const pz = base[2] + uz * (t * length) + tz * (s * maxW) + nz * aOff;
          if (px < x0) x0 = px; if (px > x1) x1 = px;
          if (py < y0) y0 = py; if (py > y1) y1 = py;
          if (pz < z0) z0 = pz; if (pz > z1) z1 = pz;
        }
      }
      const pad = thick + 0.04;
      x0 -= pad; y0 -= pad; z0 -= pad; x1 += pad; y1 += pad; z1 += pad;
      items.push({
        bx: base[0], by: base[1], bz: base[2],
        ux, uy, uz, tx, ty, tz, nx, ny, nz,
        length, invLen: 1 / length, maxW, arch, thick, mat,
        minX: x0, minY: y0, minZ: z0, maxX: x1, maxY: y1, maxZ: z1,
      });
      if (x0 < minX) minX = x0; if (y0 < minY) minY = y0; if (z0 < minZ) minZ = z0;
      if (x1 > maxX) maxX = x1; if (y1 > maxY) maxY = y1; if (z1 > maxZ) maxZ = z1;
    },
  };
}

function sdBlade(x: number, y: number, z: number, b: LeafBlade) {
  const rx = x - b.bx, ry = y - b.by, rz = z - b.bz;
  const along = rx * b.ux + ry * b.uy + rz * b.uz;
  const across = rx * b.tx + ry * b.ty + rz * b.tz;
  const norm = rx * b.nx + ry * b.ny + rz * b.nz;
  const t = clamp(along * b.invLen, 0, 1);
  // Perfil pontudo de folha/pétala: larga em t≈0.38, afina até ponta nítida em t=1
  const widthAtT = Math.max(0.008, b.maxW * Math.sqrt(t * (1 - t)) * (1.32 - 0.42 * t) * 1.9);
  const absAc = Math.abs(across);
  const edge = absAc - widthAtT;
  const ends = Math.max(-along, along - b.length);
  // Dobra em V sutil + arco longitudinal + nervura central elevada
  const curveN = b.arch * 4 * t * (1 - t) - absAc * 0.22;
  const midrib = 0.012 / (1 + across * across * 140);
  return Math.max(edge, ends, Math.abs(norm - curveN) - (b.thick * (1 - t * 0.45) + midrib)) * 0.68;
}

function pushSculptedBlossom(
  blades: ReturnType<typeof makeBlades>,
  ells: ReturnType<typeof makeEllipsoids>,
  center: Point,
  normal: Point,
  radius: number,
) {
  const nl = Math.hypot(normal[0], normal[1], normal[2]) || 1;
  const nx = normal[0] / nl, ny = normal[1] / nl, nz = normal[2] / nl;
  const ref: Point = Math.abs(ny) < 0.85 ? [0, 1, 0] : [1, 0, 0];
  let tx = ny * ref[2] - nz * ref[1];
  let ty = nz * ref[0] - nx * ref[2];
  let tz = nx * ref[1] - ny * ref[0];
  const tl = Math.hypot(tx, ty, tz) || 1;
  tx /= tl; ty /= tl; tz /= tl;
  const bx = ny * tz - nz * ty;
  const by = nz * tx - nx * tz;
  const bz = nx * ty - ny * tx;

  for (let i = 0; i < 5; i++) {
    const a = (i * Math.PI * 2) / 5 + 0.25;
    const ca = Math.cos(a), sa = Math.sin(a);
    const dx = tx * ca + bx * sa;
    const dy = ty * ca + by * sa;
    const dz = tz * ca + bz * sa;
    const base: Point = [center[0] + dx * radius * 0.14, center[1] + dy * radius * 0.14, center[2] + dz * radius * 0.14];
    const tip: Point = [
      center[0] + dx * radius * 1.15 + nx * radius * 0.22,
      center[1] + dy * radius * 1.15 + ny * radius * 0.22,
      center[2] + dz * radius * 1.15 + nz * radius * 0.22,
    ];
    blades.add(base, tip, [nx, ny, nz], radius * 0.44, radius * 0.18, 0.022, 'flower');
  }
  ells.add(
    [center[0] + nx * radius * 0.16, center[1] + ny * radius * 0.16, center[2] + nz * radius * 0.16],
    [radius * 0.24, radius * 0.24, radius * 0.24],
    'stamen',
  );
}

const cache = new Map<BriarWolfPose, ReturnType<typeof build27Pack>>();

function buildBriarWolfPosePack(pose: BriarWolfPose) {
  const cached = cache.get(pose);
  if (cached) return cached;

  const frame = Number(pose.at(-1));
  const walk = pose.startsWith('walk');
  const claw = pose.startsWith('claw');
  const slam = pose.startsWith('slam');
  const howl = pose.startsWith('howl');

  const stride = walk ? (frame * Math.PI) / 3 : 0;
  const bob = walk
    ? Math.cos(stride * 2) * 0.042
    : slam
      ? [0.05, 0.18, -0.20, -0.04][frame]
      : claw
        ? [0.02, 0.05, -0.08, -0.02][frame]
        : howl
          ? [0.07, 0.13][frame]
          : [0, 0.032, -0.024][frame] ?? 0;

  const torsoPitch = slam
    ? [-0.12, -0.34, 0.46, 0.14][frame]
    : howl
      ? [-0.26, -0.44][frame]
      : claw
        ? [-0.08, 0.10, 0.25, 0.08][frame]
        : 0.22;

  const torsoTwist = claw ? [-0.36, -0.52, 0.56, 0.16][frame] : walk ? Math.sin(stride) * 0.10 : 0;
  const headPitch = howl ? [-0.52, -0.76][frame] : slam ? [-0.22, -0.38, 0.32, 0.10][frame] : 0.16;
  const jawOpen = howl
    ? [0.42, 0.62][frame]
    : slam
      ? [0.24, 0.50, 0.28, 0.14][frame]
      : claw
        ? [0.20, 0.44, 0.36, 0.14][frame]
        : [0.16, 0.24, 0.12][frame] ?? 0.16;

  const caps = makeCapsules();
  const ells = makeEllipsoids();
  const blades = makeBlades();

  const cosT = Math.cos(torsoTwist), sinT = Math.sin(torsoTwist);
  const cosP = Math.cos(torsoPitch), sinP = Math.sin(torsoPitch);
  const pivotY = -0.10 + bob;
  const toWorld = (x: number, y: number, z: number): Point => {
    const dy = y - pivotY;
    const pz = z * cosP + dy * sinP;
    const py = pivotY + dy * cosP - z * sinP;
    return [x * cosT + pz * sinT, py, -x * sinT + pz * cosT];
  };

  // ============================================================================
  // 1. TRONCO LENHOSO MUSCULOSO (peitoral marcado, cintura afilada, dorso largo)
  // ============================================================================
  const hipP = toWorld(0, -0.10 + bob, -0.08);
  const waistP = toWorld(0, 0.12 + bob, -0.01);
  const chestP = toWorld(0, 0.40 + bob, 0.10);
  const shL = toWorld(0.40, 0.46 + bob, 0.06);
  const shR = toWorld(-0.40, 0.46 + bob, 0.06);
  const neckP = toWorld(0, 0.52 + bob, 0.25);

  caps.add(hipP, waistP, 0.20, 0.18, 'bark', true);
  caps.add(waistP, chestP, 0.19, 0.30, 'bark', true);
  caps.add(shL, shR, 0.20, 0.20, 'bark', true);
  caps.add(chestP, neckP, 0.22, 0.16, 'bark', true);
  // Peitorais & dorsais esculpidos
  for (const side of [-1, 1]) {
    ells.add(toWorld(side * 0.18, 0.36 + bob, 0.22), [0.18, 0.16, 0.14], 'bark');
    ells.add(toWorld(side * 0.20, 0.42 + bob, -0.12), [0.20, 0.20, 0.15], 'bark');
    ells.add(toWorld(side * 0.10, 0.16 + bob, 0.12), [0.11, 0.14, 0.10], 'bark');
  }

  // ============================================================================
  // 2. JUBA DE FOLHAS PONTUDAS + ESPINHOS DE OSSO + FLORES CARMESIM DE 5 PÉTALAS
  // ============================================================================
  // Camada inferior de folhas caídas em volta dos ombros, peito e costas (12 lâminas!)
  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI * 2) / 12 + 0.15;
    const sa = Math.sin(a), ca = Math.cos(a);
    const base = toWorld(sa * 0.30, 0.48 + bob, ca * 0.24 + 0.02);
    const tip = toWorld(sa * 0.62, 0.14 + bob + (i % 2) * 0.08, ca * 0.52 - 0.04);
    blades.add(base, tip, [sa, 0.45, ca], 0.15, 0.08, 0.024, 'moss');
  }
  // Camada superior de folhas arrepiadas na nuca/crista (6 lâminas!)
  for (let i = 0; i < 6; i++) {
    const side = i < 3 ? -1 : 1;
    const k = i % 3;
    const base = toWorld(side * (0.10 + k * 0.12), 0.54 + bob, 0.12 - k * 0.12);
    const tip = toWorld(side * (0.24 + k * 0.16), 0.80 + bob - k * 0.06, -0.16 - k * 0.14);
    blades.add(base, tip, [side * 0.5, 0.85, -0.3], 0.13, 0.06, 0.022, 'moss');
  }

  // Grandes espinhos de osso-marfim saindo das costas e ombros (6 espinhos icônicos!)
  for (const side of [-1, 1]) {
    // Espinho alto do ombro/dorso
    caps.add(toWorld(side * 0.24, 0.52 + bob, -0.08), toWorld(side * 0.40, 0.94 + bob, -0.34), 0.105, 0.012, 'bone');
    // Espinho médio das costas
    caps.add(toWorld(side * 0.18, 0.34 + bob, -0.18), toWorld(side * 0.32, 0.60 + bob, -0.48), 0.084, 0.010, 'bone');
    // Espinho inferior lateral das costas
    caps.add(toWorld(side * 0.14, 0.16 + bob, -0.20), toWorld(side * 0.22, 0.30 + bob, -0.44), 0.064, 0.009, 'bone');
  }
  // Espinho dorsal central na nuca
  caps.add(toWorld(0, 0.58 + bob, -0.06), toWorld(0, 0.92 + bob, -0.26), 0.092, 0.012, 'bone');

  // Flores carmesim-rosa de 5 pétalas esculpidas nos ombros e grande flor nas costas!
  pushSculptedBlossom(blades, ells, toWorld(0.42, 0.56 + bob, 0.08), [0.85, 0.55, 0.25], 0.20);
  pushSculptedBlossom(blades, ells, toWorld(-0.42, 0.56 + bob, 0.08), [-0.85, 0.55, 0.25], 0.20);
  pushSculptedBlossom(blades, ells, toWorld(0, 0.52 + bob, -0.26), [0, 0.45, -0.90], 0.24);
  pushSculptedBlossom(blades, ells, toWorld(0.22, 0.36 + bob, -0.28), [0.45, 0.20, -0.88], 0.14);
  pushSculptedBlossom(blades, ells, toWorld(-0.22, 0.36 + bob, -0.28), [-0.45, 0.20, -0.88], 0.14);

  // Tanga de folhas pontudas + flor carmesim central no quadril
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI * 2) / 8;
    const sa = Math.sin(a), ca = Math.cos(a);
    blades.add(
      toWorld(sa * 0.22, -0.04 + bob, ca * 0.18),
      toWorld(sa * 0.36, -0.32 + bob, ca * 0.30),
      [sa, 0.2, ca], 0.11, 0.05, 0.020, 'moss',
    );
  }
  pushSculptedBlossom(blades, ells, toWorld(0, -0.14 + bob, 0.24), [0, -0.1, 1], 0.11);

  // ============================================================================
  // 3. CABEÇA: CRÂNIO DE LOBO ESCULPIDO (maçãs do rosto, órbitas fundas, presas!)
  // ============================================================================
  const cosH = Math.cos(headPitch), sinH = Math.sin(headPitch);
  const headOrigin = toWorld(0, 0.52 + bob, 0.35);
  const toHead = (x: number, y: number, z: number): Point => {
    const ry = y * cosH - z * sinH;
    const rz = y * sinH + z * cosH;
    return [
      headOrigin[0] + x * cosT + rz * sinT,
      headOrigin[1] + ry,
      headOrigin[2] - x * sinT + rz * cosT,
    ];
  };

  // Caixa craniana + ponte nasal alongada + maçãs do rosto (arcos zigomáticos)
  ells.add(toHead(0, 0.07, 0.02), [0.19, 0.16, 0.22], 'bone');
  caps.add(toHead(0, 0.05, 0.08), toHead(0, -0.01, 0.46), 0.135, 0.068, 'bone', true);
  // Crista sagital no topo do crânio
  caps.add(toHead(0, 0.18, -0.08), toHead(0, 0.12, 0.24), 0.052, 0.028, 'bone');

  for (const side of [-1, 1]) {
    // Orelhas ósseas pontudas de lobo varridas para trás + chifre menor interno
    caps.add(toHead(side * 0.13, 0.14, -0.02), toHead(side * 0.27, 0.42, -0.18), 0.072, 0.010, 'bone');
    caps.add(toHead(side * 0.08, 0.18, -0.06), toHead(side * 0.12, 0.38, -0.14), 0.048, 0.008, 'bone');
    // Arco zigomático (bochecha saliente) + arcada superciliar
    caps.add(toHead(side * 0.16, 0.01, 0.04), toHead(side * 0.13, -0.02, 0.24), 0.055, 0.042, 'bone');
    caps.add(toHead(side * 0.13, 0.11, 0.12), toHead(side * 0.11, 0.09, 0.26), 0.046, 0.036, 'bone');
    // Órbita ocular funda e negra + pupila âmbar incandescente
    ells.add(toHead(side * 0.12, 0.05, 0.20), [0.060, 0.052, 0.072], 'cavity');
    ells.add(toHead(side * 0.142, 0.052, 0.235), [0.026, 0.022, 0.026], 'eye');
    // 4 pares de presas/dentes superiores recortados ao longo do focinho!
    caps.add(toHead(side * 0.062, -0.03, 0.41), toHead(side * 0.058, -0.15, 0.42), 0.026, 0.005, 'bone');
    caps.add(toHead(side * 0.076, -0.03, 0.33), toHead(side * 0.074, -0.11, 0.34), 0.020, 0.005, 'bone');
    caps.add(toHead(side * 0.086, -0.03, 0.25), toHead(side * 0.084, -0.11, 0.26), 0.020, 0.005, 'bone');
    caps.add(toHead(side * 0.094, -0.02, 0.17), toHead(side * 0.092, -0.09, 0.18), 0.018, 0.005, 'bone');
  }
  // Cavidade nasal negra na ponta do focinho
  ells.add(toHead(0, -0.01, 0.49), [0.046, 0.038, 0.036], 'cavity');

  // Mandíbula inferior articulada + interior escuro da boca + dentes inferiores
  const cosJ = Math.cos(jawOpen), sinJ = Math.sin(jawOpen);
  const toJaw = (x: number, y: number, z: number): Point => {
    const jy = y * cosJ - z * sinJ;
    const jz = y * sinJ + z * cosJ;
    return toHead(x, -0.07 + jy, 0.08 + jz);
  };
  caps.add(toJaw(0, 0, 0), toJaw(0, -0.04, 0.34), 0.098, 0.050, 'bone');
  ells.add(toHead(0, -0.06 - jawOpen * 0.09, 0.23), [0.095, 0.075, 0.16], 'cavity');
  ells.add(toHead(0, -0.08 - jawOpen * 0.08, 0.20), [0.065, 0.040, 0.11], 'gum');
  for (const side of [-1, 1]) {
    caps.add(toJaw(side * 0.052, 0.01, 0.30), toJaw(side * 0.050, 0.10, 0.31), 0.022, 0.005, 'bone');
    caps.add(toJaw(side * 0.068, 0.01, 0.21), toJaw(side * 0.066, 0.08, 0.22), 0.018, 0.005, 'bone');
    caps.add(toJaw(side * 0.078, 0.01, 0.13), toJaw(side * 0.076, 0.07, 0.14), 0.016, 0.005, 'bone');
  }

  // ============================================================================
  // 4. BRAÇOS GIGANTES COM BRAÇADEIRAS DE MUSGO, ESPINHOS, FLORES E 4 GARRAS!
  // ============================================================================
  for (const side of [-1, 1]) {
    const isRight = side < 0;
    const walkSwing = walk ? Math.sin(stride + (isRight ? Math.PI : 0)) : 0;

    let elX = side * 0.56;
    let elY = 0.00 + bob;
    let elZ = 0.10 + walkSwing * 0.22;
    let haX = side * 0.64;
    let haY = -0.56 + bob + Math.max(0, walkSwing) * 0.15;
    let haZ = 0.28 + walkSwing * 0.34;

    if (slam) {
      const lift = [0.25, 1.15, -0.24, 0.0][frame];
      const fwd = [-0.08, -0.14, 0.44, 0.18][frame];
      elX = side * (0.58 + (frame === 1 ? 0.10 : 0));
      elY = 0.04 + lift * 0.64 + bob;
      elZ = 0.12 + fwd * 0.70;
      haX = side * (0.54 - (frame === 2 ? 0.16 : 0));
      haY = -0.54 + lift * 1.12 + bob;
      haZ = 0.28 + fwd * 1.10;
    } else if (claw) {
      if (isRight) {
        elX = [-0.64, -0.80, 0.20, -0.46][frame];
        elY = [0.16, 0.36, 0.02, 0.04][frame] + bob;
        elZ = [-0.05, -0.24, 0.56, 0.20][frame];
        haX = [-0.76, -0.94, 0.48, -0.54][frame];
        haY = [-0.14, 0.24, -0.20, -0.42][frame] + bob;
        haZ = [0.12, -0.16, 0.90, 0.38][frame];
      } else {
        elX = 0.58;
        elY = 0.04 + bob;
        elZ = [0.18, 0.26, -0.14, 0.08][frame];
        haX = 0.66;
        haY = -0.46 + bob;
        haZ = [0.34, 0.44, -0.06, 0.22][frame];
      }
    } else if (howl) {
      elX = side * 0.70;
      elY = 0.16 + bob;
      elZ = -0.04;
      haX = side * 0.82;
      haY = -0.24 + bob;
      haZ = 0.14;
    }

    const sh = isRight ? shR : shL;
    const elbow = toWorld(elX, elY, elZ);
    const hand = toWorld(haX, haY, haZ);
    const midFore: Point = [(elbow[0] + hand[0]) * 0.5, (elbow[1] + hand[1]) * 0.5, (elbow[2] + hand[2]) * 0.5];
    const wrist: Point = [elbow[0] * 0.25 + hand[0] * 0.75, elbow[1] * 0.25 + hand[1] * 0.75, elbow[2] * 0.25 + hand[2] * 0.75];

    // Bíceps/deltoide lenhoso + antebraço massivo envolto em musgo/vinhas
    caps.add(sh, elbow, 0.165, 0.145, 'bark', true);
    caps.add(elbow, hand, 0.175, 0.19, 'moss');
    // Anéis de vinha + folhas na braçadeira do antebraço
    blades.add(elbow, [elbow[0] + side * 0.22, elbow[1] - 0.14, elbow[2] + 0.08], [side, 0.3, 0.4], 0.11, 0.05, 0.020, 'moss');
    blades.add(midFore, [midFore[0] + side * 0.18, midFore[1] - 0.18, midFore[2] - 0.06], [side, 0.2, -0.5], 0.10, 0.05, 0.020, 'moss');
    // 3 espinhos ósseos salientes no antebraço + flor carmesim no pulso!
    caps.add(elbow, [elbow[0] + side * 0.22, elbow[1] + 0.16, elbow[2] - 0.12], 0.072, 0.011, 'bone');
    caps.add(midFore, [midFore[0] + side * 0.20, midFore[1] + 0.08, midFore[2] - 0.08], 0.062, 0.010, 'bone');
    caps.add(wrist, [wrist[0] + side * 0.14, wrist[1] + 0.04, wrist[2] - 0.10], 0.048, 0.009, 'bone');
    pushSculptedBlossom(blades, ells, [midFore[0] + side * 0.14, midFore[1] + 0.02, midFore[2] + 0.14], [side * 0.7, 0.2, 0.7], 0.13);

    // Mão gigante lenhosa + 3 dedos longos articulados + polegar com garras curvas de osso-marfim!
    ells.add(hand, [0.17, 0.15, 0.18], 'bark');
    for (let f = -1; f <= 1; f++) {
      const knuckle: Point = [hand[0] + side * 0.03 + f * 0.115, hand[1] - 0.07, hand[2] + 0.10 - Math.abs(f) * 0.03];
      const midFinger: Point = [knuckle[0] + f * 0.04, knuckle[1] - 0.12, knuckle[2] + 0.08];
      const clawTip: Point = [midFinger[0] + f * 0.02, midFinger[1] - 0.17, midFinger[2] + 0.04];
      caps.add(knuckle, midFinger, 0.054, 0.044, 'bark');
      caps.add(midFinger, clawTip, 0.044, 0.008, 'bone');
    }
    // Polegar interno com garra
    const thumbBase: Point = [hand[0] - side * 0.12, hand[1] - 0.04, hand[2] + 0.06];
    const thumbTip: Point = [thumbBase[0] - side * 0.09, thumbBase[1] - 0.16, thumbBase[2] + 0.10];
    caps.add(thumbBase, thumbTip, 0.046, 0.009, 'bone');
  }

  // ============================================================================
  // 5. PERNAS DIGITÍGRADAS + MUSGO NAS CANELAS + FLORES + PÉS DE 3 GARRAS
  // ============================================================================
  for (const side of [-1, 1]) {
    const legPhase = walk ? stride + (side < 0 ? 0 : Math.PI) : 0;
    const stepZ = walk ? Math.sin(legPhase) * 0.24 : 0;
    const liftY = walk ? Math.max(0, Math.cos(legPhase)) * 0.14 : 0;

    const hip: Point = [side * 0.23, -0.14 + bob, -0.06];
    const knee: Point = [side * 0.34, -0.44 + bob * 0.5 + liftY * 0.5, 0.14 + stepZ * 0.6];
    const ankle: Point = [side * 0.28, -0.76 + liftY, -0.07 + stepZ];
    const foot: Point = [side * 0.30, -0.87 + liftY, 0.10 + stepZ];

    caps.add(hip, knee, 0.155, 0.13, 'bark', true);
    caps.add(knee, ankle, 0.13, 0.105, 'moss');
    caps.add(ankle, foot, 0.115, 0.115, 'bark');
    // Folhas + flor carmesim na panturrilha
    blades.add(
      [knee[0] + side * 0.06, knee[1] - 0.08, knee[2]],
      [ankle[0] + side * 0.14, ankle[1] - 0.02, ankle[2] - 0.04],
      [side, 0.2, 0.3], 0.09, 0.04, 0.018, 'moss',
    );
    pushSculptedBlossom(blades, ells, [ankle[0] + side * 0.08, ankle[1] + 0.10, ankle[2] - 0.08], [side * 0.7, 0.3, -0.6], 0.095);
    // 3 garras nos pés
    for (let t = -1; t <= 1; t++) {
      caps.add(
        [foot[0] + t * 0.068, foot[1] - 0.02, foot[2] + 0.06],
        [foot[0] + t * 0.090, foot[1] - 0.04, foot[2] + 0.21],
        0.034, 0.008, 'bone',
      );
    }
  }

  const allMinX = Math.min(caps.minX, ells.minX, blades.minX) - 0.05;
  const allMinY = Math.min(caps.minY, ells.minY, blades.minY) - 0.05;
  const allMinZ = Math.min(caps.minZ, ells.minZ, blades.minZ) - 0.05;
  const allMaxX = Math.max(caps.maxX, ells.maxX, blades.maxX) + 0.05;
  const allMaxY = Math.max(caps.maxY, ells.maxY, blades.maxY) + 0.05;
  const allMaxZ = Math.max(caps.maxZ, ells.maxZ, blades.maxZ) + 0.05;
  const result = { d: 99, mat: 'bark' };

  const evaluate: SdfEvaluator = (x, y, z) => {
    const ox = x < allMinX ? allMinX - x : x > allMaxX ? x - allMaxX : 0;
    const oy = y < allMinY ? allMinY - y : y > allMaxY ? y - allMaxY : 0;
    const oz = z < allMinZ ? allMinZ - z : z > allMaxZ ? z - allMaxZ : 0;
    if (ox > 0 || oy > 0 || oz > 0) {
      result.d = Math.hypot(ox, oy, oz) + 0.04;
      result.mat = 'bark';
      return result;
    }

    let d = 99;
    let mat = 'bark';

    for (let i = 0; i < caps.items.length; i++) {
      const c = caps.items[i];
      if (
        x < c.minX - d || x > c.maxX + d ||
        y < c.minY - d || y > c.maxY + d ||
        z < c.minZ - d || z > c.maxZ + d
      ) continue;
      const cd = sdCapsule(x, y, z, c.ax, c.ay, c.az, c.bx, c.by, c.bz, c.ra, c.rb);
      if (c.blend && c.mat === mat && d < 0.14 && cd < 0.14) {
        d = smin(d, cd, 0.05);
      } else if (cd < d) {
        d = cd;
        mat = c.mat;
      }
    }

    for (let i = 0; i < ells.items.length; i++) {
      const e = ells.items[i];
      if (
        x < e.minX - d || x > e.maxX + d ||
        y < e.minY - d || y > e.maxY + d ||
        z < e.minZ - d || z > e.maxZ + d
      ) continue;
      const ed = sdEllipsoid(x, y, z, e.cx, e.cy, e.cz, e.rx, e.ry, e.rz);
      if (ed < d) {
        d = ed;
        mat = e.mat;
      }
    }

    for (let i = 0; i < blades.items.length; i++) {
      const b = blades.items[i];
      if (
        x < b.minX - d || x > b.maxX + d ||
        y < b.minY - d || y > b.maxY + d ||
        z < b.minZ - d || z > b.maxZ + d
      ) continue;
      const bd = sdBlade(x, y, z, b);
      if (bd < d) {
        d = bd;
        mat = b.mat;
      }
    }

    result.d = d;
    result.mat = mat;
    return result;
  };

  const shade: ColorShaper = (mat, light, x, y, z) => {
    if (mat === 'cavity' || mat === 'eye' || mat === 'gum' || mat === 'stamen') return mat;
    const facet = Math.cos((Math.floor(x * 13 + z * 6) + 2 * Math.floor(y * 13 - z * 5)) * 2.39996) * 0.085;
    const v = clamp(light + facet, 0, 1);

    if (mat === 'bone') {
      const crack = Math.cos(x * 34 + y * 22 - z * 18);
      const bv = v - (crack > 0.90 ? 0.14 : 0);
      return bv > 0.80 ? 'bone4' : bv > 0.62 ? 'bone3' : bv > 0.42 ? 'bone2' : bv > 0.22 ? 'bone1' : 'bone0';
    }
    if (mat === 'flower') {
      const rib = Math.cos(x * 28 - y * 24 + z * 20);
      const fv = v + (rib > 0.65 ? 0.08 : 0);
      return fv > 0.80 ? 'flower4' : fv > 0.62 ? 'flower3' : fv > 0.42 ? 'flower2' : fv > 0.22 ? 'flower1' : 'flower0';
    }
    if (mat === 'moss') {
      const vein = Math.cos(x * 26 - z * 22 + y * 14);
      if (vein > 0.84 && light > 0.42) return 'vein';
      return v > 0.80 ? 'moss4' : v > 0.62 ? 'moss3' : v > 0.42 ? 'moss2' : v > 0.22 ? 'moss1' : 'moss0';
    }
    // Madeira fibrosa com ranhuras verticais e nós
    const grain = Math.cos(x * 30 + z * 14 + Math.sin(y * 8) * 1.4) * 0.08;
    const bv = clamp(v + grain, 0, 1);
    return bv > 0.80 ? 'bark4' : bv > 0.62 ? 'bark3' : bv > 0.42 ? 'bark2' : bv > 0.22 ? 'bark1' : 'bark0';
  };

  // Enquadramento justo (1.24×1.18) maximiza os 80×80 pixels úteis no personagem!
  const pack = build27Pack(BRIAR_PW, BRIAR_PH, 1.24, 1.18, palette, evaluate, shade, false, BRIAR_PW / BRIAR_SIZE, 320);
  cache.set(pose, pack);
  return pack;
}

export function getBriarWolfPosePack(pose: BriarWolfPose) {
  const recipe = { module: './BriarWolfSprites.ts', factory: 'getBriarWolfPosePack', args: [pose] };
  return registerAnimalSpritePack(buildBriarWolfPosePack(pose), recipe, buildBriarWolfPosePack);
}
