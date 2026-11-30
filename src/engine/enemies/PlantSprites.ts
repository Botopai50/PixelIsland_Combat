import { build27Pack, clamp, sdCapsule, sdEllipsoid, smin, type SdfEvaluator } from './Animals';
import { registerAnimalSpritePack } from './AnimalSpriteCache';

export const PLANT_IDLE = ['idle0', 'idle1', 'idle2'] as const;
export const PLANT_BITE = ['bite0', 'bite1', 'bite2', 'bite3'] as const;
export const PLANT_WHIP = ['whip0', 'whip1', 'whip2', 'whip3'] as const;
export const PLANT_SPIT = ['spit0', 'spit1', 'spit2', 'spit3'] as const;
export type PlantPose =
  | typeof PLANT_IDLE[number]
  | typeof PLANT_BITE[number]
  | typeof PLANT_WHIP[number]
  | typeof PLANT_SPIT[number];

export const PLANT_PW = 64, PLANT_PH = 64, PLANT_W = 4.8, PLANT_H = 4.8, PLANT_CENTER_Y = 1.55;

type Point = [number, number, number];

type Capsule = {
  ax: number; ay: number; az: number;
  bx: number; by: number; bz: number;
  ra: number; rb: number; mat: string;
  minX: number; minY: number; minZ: number;
  maxX: number; maxY: number; maxZ: number;
};

type CapsuleGroup = {
  items: Capsule[];
  minX: number; minY: number; minZ: number;
  maxX: number; maxY: number; maxZ: number;
};

type Petal = {
  ux: number; uy: number; tx: number; ty: number;
  rStart: number; invLength: number; length: number; maxWidth: number;
  zBase: number; forwardArch: number; curlBack: number; cupDepth: number;
  thickness: number; mat: string;
  minX: number; minY: number; minZ: number;
  maxX: number; maxY: number; maxZ: number;
};

type BasalLeaf = {
  bx: number; by: number; bz: number;
  sin: number; cos: number;
  length: number; invLength: number; width: number; rise: number;
  mat: string;
  minX: number; minY: number; minZ: number;
  maxX: number; maxY: number; maxZ: number;
};

const palette: Record<string, [number, number, number]> = {
  k: [20, 14, 22],
  bark0: [38, 25, 29], bark1: [68, 43, 40], bark2: [106, 67, 53], bark3: [148, 98, 72],
  moss0: [24, 42, 30], moss1: [46, 78, 44], moss2: [82, 124, 58], moss3: [130, 170, 80], moss4: [178, 206, 110],
  vein0: [32, 52, 34], vein1: [158, 192, 92],
  petal0: [58, 14, 34], petal1: [108, 22, 50], petal2: [164, 36, 72], petal3: [212, 66, 104], petal4: [244, 126, 156],
  pvein0: [38, 9, 24], pvein1: [84, 18, 44],
  maw0: [40, 12, 26], maw1: [76, 20, 40], maw2: [114, 30, 52],
  throat0: [16, 6, 14], throat1: [42, 10, 26],
  gum0: [104, 22, 42], gum1: [156, 40, 62],
  tongue0: [126, 26, 52], tongue1: [192, 54, 86], tongue2: [240, 108, 138],
  thorn0: [128, 106, 88], thorn1: [184, 160, 132], thorn2: [228, 210, 182], thorn3: [252, 244, 226],
  glow0: [196, 120, 22], glow1: [248, 198, 48], glow2: [255, 246, 154],
  jade0: [34, 140, 92], jade1: [86, 218, 134], jade2: [192, 255, 184],
};

function makeGroup(): CapsuleGroup {
  return { items: [], minX: 99, minY: 99, minZ: 99, maxX: -99, maxY: -99, maxZ: -99 };
}

function pushCapsule(group: CapsuleGroup, a: Point, b: Point, ra: number, rb: number, mat: string) {
  const r = Math.max(ra, rb);
  const minX = Math.min(a[0], b[0]) - r;
  const minY = Math.min(a[1], b[1]) - r;
  const minZ = Math.min(a[2], b[2]) - r;
  const maxX = Math.max(a[0], b[0]) + r;
  const maxY = Math.max(a[1], b[1]) + r;
  const maxZ = Math.max(a[2], b[2]) + r;
  group.items.push({
    ax: a[0], ay: a[1], az: a[2],
    bx: b[0], by: b[1], bz: b[2],
    ra, rb, mat, minX, minY, minZ, maxX, maxY, maxZ,
  });
  if (minX < group.minX) group.minX = minX;
  if (minY < group.minY) group.minY = minY;
  if (minZ < group.minZ) group.minZ = minZ;
  if (maxX > group.maxX) group.maxX = maxX;
  if (maxY > group.maxY) group.maxY = maxY;
  if (maxZ > group.maxZ) group.maxZ = maxZ;
}

function makePetal(
  angle: number,
  rStart: number,
  length: number,
  maxWidth: number,
  zBase: number,
  forwardArch: number,
  curlBack: number,
  cupDepth: number,
  thickness: number,
  mat: string,
): Petal {
  const ux = Math.sin(angle);
  const uy = Math.cos(angle);
  const tx = Math.cos(angle);
  const ty = -Math.sin(angle);
  let minX = 99, minY = 99, minZ = 99;
  let maxX = -99, maxY = -99, maxZ = -99;
  for (let i = 0; i <= 4; i++) {
    const t = i / 4;
    const r = rStart + t * length;
    const w = maxWidth * Math.sqrt(t * (1 - t)) * (1.28 - 0.32 * t) * 1.85;
    const arch = t * (1.16 - t) * 3.1;
    for (const s of [-1, 0, 1]) {
      const across = s * w;
      const px = ux * r + tx * across;
      const py = uy * r + ty * across;
      const pz = zBase + forwardArch * arch - curlBack * t * t + Math.abs(across) * cupDepth;
      if (px < minX) minX = px;
      if (px > maxX) maxX = px;
      if (py < minY) minY = py;
      if (py > maxY) maxY = py;
      if (pz < minZ) minZ = pz;
      if (pz > maxZ) maxZ = pz;
    }
  }
  const pad = thickness + 0.05;
  return {
    ux, uy, tx, ty, rStart, invLength: 1 / length, length, maxWidth,
    zBase, forwardArch, curlBack, cupDepth, thickness, mat,
    minX: minX - pad, minY: minY - pad, minZ: minZ - pad,
    maxX: maxX + pad, maxY: maxY + pad, maxZ: maxZ + pad,
  };
}

function sdPetal(x: number, y: number, z: number, p: Petal) {
  const along = x * p.ux + y * p.uy - p.rStart;
  const across = x * p.tx + y * p.ty;
  const t = clamp(along * p.invLength, 0, 1);
  const widthAtT = Math.max(0.012, p.maxWidth * Math.sqrt(t * (1 - t)) * (1.28 - 0.32 * t) * 1.85);
  const absAcross = Math.abs(across);
  const edge = absAcross - widthAtT;
  const ends = Math.max(-along, along - p.length);
  const midrib = (0.024 * (1 - t * 0.55)) / (1 + across * across * 95);
  const s = t * (1.16 - t) * 3.1;
  const zCurve = p.zBase + p.forwardArch * s - p.curlBack * t * t + absAcross * p.cupDepth + midrib * 0.6;
  const thick = p.thickness * (1 - t * 0.42) + midrib;
  return Math.max(edge, ends, Math.abs(z - zCurve) - thick) * 0.66;
}

function makeBasalLeaf(
  bx: number, by: number, bz: number,
  angle: number, length: number, width: number, rise: number, mat: string,
): BasalLeaf {
  const sin = Math.sin(angle);
  const cos = Math.cos(angle);
  let minX = 99, minY = 99, minZ = 99;
  let maxX = -99, maxY = -99, maxZ = -99;
  for (let i = 0; i <= 4; i++) {
    const t = i / 4;
    const along = t * length;
    const span = width * Math.max(0.02, Math.sqrt(t * (1 - t)) * 1.92 * (1.18 - 0.26 * t));
    for (const s of [-1, 0, 1]) {
      const across = s * span;
      const px = bx + along * sin + across * cos;
      const pz = bz + along * cos - across * sin;
      const py = by + rise * (2.82 * t - 2.42 * t * t) - Math.abs(across) * 0.32;
      if (px < minX) minX = px;
      if (px > maxX) maxX = px;
      if (py < minY) minY = py;
      if (py > maxY) maxY = py;
      if (pz < minZ) minZ = pz;
      if (pz > maxZ) maxZ = pz;
    }
  }
  const pad = 0.06;
  return {
    bx, by, bz, sin, cos, length, invLength: 1 / length, width, rise, mat,
    minX: minX - pad, minY: minY - pad, minZ: minZ - pad,
    maxX: maxX + pad, maxY: maxY + pad, maxZ: maxZ + pad,
  };
}

function sdBasalLeaf(x: number, y: number, z: number, l: BasalLeaf) {
  const dx = x - l.bx;
  const dz = z - l.bz;
  const along = dx * l.sin + dz * l.cos;
  const across = dx * l.cos - dz * l.sin;
  const t = clamp(along * l.invLength, 0, 1);
  const absAcross = Math.abs(across);
  const bladeY = l.by + l.rise * (2.82 * t - 2.42 * t * t) - absAcross * 0.32;
  const span = l.width * Math.max(0.018, Math.sqrt(t * (1 - t)) * 1.92 * (1.18 - 0.26 * t));
  const edge = absAcross - span;
  const ends = Math.max(-along, along - l.length);
  const midrib = 0.020 / (1 + across * across * 95);
  return Math.max(edge, ends, Math.abs(y - bladeY) - (0.026 + midrib)) * 0.66;
}

const cache = new Map<PlantPose, ReturnType<typeof build27Pack>>();

function buildPlantPosePack(pose: PlantPose) {
  const cached = cache.get(pose);
  if (cached) return cached;

  const frame = Number(pose.at(-1));
  const bite = pose.startsWith('bite');
  const whip = pose.startsWith('whip');
  const spit = pose.startsWith('spit');

  // Expressive 3D head & stalk choreography across all 4 animation sets.
  const headX = whip ? [-0.24, 0.26, 0.32, 0.09][frame]
    : bite ? [0, 0, 0, 0.03][frame]
    : spit ? [0, 0, 0, -0.02][frame]
    : [0.0, 0.075, -0.068][frame] ?? 0;

  const headY = bite ? [0.54, 0.45, -0.05, 0.22][frame]
    : whip ? [0.45, 0.32, 0.26, 0.40][frame]
    : spit ? [0.36, 0.54, 0.38, 0.35][frame]
    : [0.43, 0.51, 0.36][frame] ?? 0.43;

  const headZ = bite ? [-0.22, -0.06, 0.72, 0.28][frame]
    : whip ? [-0.04, 0.22, 0.08, 0.12][frame]
    : spit ? [0.04, -0.22, 0.44, 0.15][frame]
    : [0.14, 0.19, 0.09][frame] ?? 0.14;

  const headYaw = whip ? [-0.46, 0.52, 0.58, 0.16][frame]
    : bite ? [0, 0, 0, 0.06][frame]
    : spit ? [0, 0, 0, -0.04][frame]
    : [0.0, 0.10, -0.09][frame] ?? 0;

  const headPitch = bite ? [0.22, 0.30, -0.20, -0.04][frame]
    : whip ? [0.08, -0.06, -0.08, 0.03][frame]
    : spit ? [0.14, 0.46, -0.04, -0.08][frame]
    : [0.04, 0.11, -0.02][frame] ?? 0.04;

  const gape = bite ? [0.52, 0.84, 0.06, 0.28][frame]
    : whip ? [0.38, 0.54, 0.34, 0.30][frame]
    : spit ? [0.26, 0.58, 0.68, 0.28][frame]
    : [0.30, 0.41, 0.20][frame] ?? 0.30;

  const tongueOut = bite ? [0.32, 0.96, 0.08, 0.22][frame]
    : whip ? [0.20, 0.42, 0.18, 0.14][frame]
    : spit ? [0.16, 0.36, 0.48, 0.14][frame]
    : [0.18, 0.32, 0.10][frame] ?? 0.18;

  const petalFlare = bite ? [0.16, 0.34, -0.22, 0.04][frame]
    : whip ? [0.10, 0.20, -0.08, 0.04][frame]
    : spit ? [0.12, 0.28, -0.18, 0.02][frame]
    : [0.0, 0.10, -0.06][frame] ?? 0;

  const throatSwell = spit ? [0.15, 0.23, 0.05, 0.03][frame] : 0;
  const acidCharge = spit ? [0.72, 1.0, 0.88, 0.25][frame] : 0;
  const glowPulse = bite ? [0.80, 1.0, 0.72, 0.48][frame]
    : whip ? [0.65, 0.95, 0.62, 0.45][frame]
    : spit ? [0.90, 1.0, 0.96, 0.42][frame]
    : [0.58, 0.90, 0.34][frame] ?? 0.58;

  const glowBoost = (bite && frame === 1) || (whip && frame === 1) || (spit && (frame === 0 || frame === 1 || frame === 2));

  const yawCos = Math.cos(headYaw), yawSin = Math.sin(headYaw);
  const pitchCos = Math.cos(headPitch), pitchSin = Math.sin(headPitch);
  const upperCos = Math.cos(gape), upperSin = Math.sin(gape);
  const lowerCos = Math.cos(-gape * 0.64), lowerSin = Math.sin(-gape * 0.64);

  // Sinuous S-curve stalk waypoints (anchored at earth, flexing expressively to head).
  const midX = headX * 0.52;
  const midY = -0.24 + (headY - 0.43) * 0.35;
  const midZ = -0.34 + headZ * 0.32 - (spit && frame === 1 ? 0.10 : 0);
  const neckX = headX * 0.86;
  const neckY = headY - 0.16;
  const neckZ = headZ - 0.14;

  const rootGroup = makeGroup();
  const spineGroup = makeGroup();
  const whipLeftGroup = makeGroup();
  const whipRightGroup = makeGroup();
  const headCapGroup = makeGroup();
  const petals: Petal[] = [];
  const basalLeaves: BasalLeaf[] = [];

  const addVineChain = (
    group: CapsuleGroup,
    points: Point[],
    radii: number[],
    mat: string,
    thornDir: number,
    tipMat: string,
  ) => {
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1], b = points[i];
      pushCapsule(group, a, b, radii[i - 1], radii[i], mat);
      if (i >= 1 && i < points.length - 1) {
        const mx = (a[0] + b[0]) * 0.5;
        const my = (a[1] + b[1]) * 0.5;
        const mz = (a[2] + b[2]) * 0.5;
        const alt = (i & 1) === 0 ? 1 : -1;
        pushCapsule(
          group,
          [mx, my, mz],
          [mx + thornDir * 0.095, my + alt * 0.09 + 0.03, mz + 0.055 * alt],
          0.036, 0.008, 'thorn',
        );
      }
    }
    const last = points[points.length - 1];
    const prev = points[points.length - 2];
    const dx = last[0] - prev[0], dy = last[1] - prev[1], dz = last[2] - prev[2];
    const len = Math.hypot(dx, dy, dz) || 1;
    const tip: Point = [last[0] + (dx / len) * 0.13, last[1] + (dy / len) * 0.13, last[2] + (dz / len) * 0.13];
    pushCapsule(group, last, tip, radii[radii.length - 1] * 1.35, 0.010, tipMat);
  };

  // 1. Gnarled mossy root claws gripping earth (6 articulated woody claws + secondary forks & moss wraps).
  const rootAngles = [0.42, 1.48, 2.55, 3.68, 4.74, 5.76];
  for (let i = 0; i < rootAngles.length; i++) {
    const a = rootAngles[i];
    const sa = Math.sin(a), ca = Math.cos(a);
    const reachR = i % 2 === 0 ? 0.72 : 0.64;
    const hip: Point = [sa * 0.18, -0.82, ca * 0.18];
    const arch: Point = [sa * (reachR * 0.56), -0.71, ca * (reachR * 0.56)];
    const clawBase: Point = [sa * (reachR * 0.88), -0.94, ca * (reachR * 0.88)];
    const clawTip: Point = [sa * (reachR * 1.06), -1.01, ca * (reachR * 1.06)];

    pushCapsule(rootGroup, hip, arch, 0.112, 0.088, 'bark');
    pushCapsule(rootGroup, arch, clawBase, 0.086, 0.054, 'bark');
    pushCapsule(rootGroup, clawBase, clawTip, 0.052, 0.014, 'thorn');

    // Forked gripping side-spur and mossy ridge on upper arch.
    const perpX = ca, perpZ = -sa;
    const sideSign = (i & 1) === 0 ? 1 : -1;
    pushCapsule(
      rootGroup,
      clawBase,
      [clawBase[0] + sa * 0.10 + perpX * sideSign * 0.12, -1.00, clawBase[2] + ca * 0.10 + perpZ * sideSign * 0.12],
      0.040, 0.012, 'bark',
    );
    pushCapsule(
      rootGroup,
      [hip[0] * 0.4 + arch[0] * 0.6, arch[1] + 0.05, hip[2] * 0.4 + arch[2] * 0.6],
      [arch[0] + sa * 0.08, arch[1] - 0.02, arch[2] + ca * 0.08],
      0.058, 0.036, 'moss',
    );
    if (i % 2 === 0) {
      pushCapsule(
        rootGroup,
        arch,
        [arch[0] + sa * 0.08, arch[1] + 0.15, arch[2] + ca * 0.08],
        0.038, 0.008, 'thorn',
      );
    }
  }

  // 2. Basal rosette of 6 broad arched predatory leaves framing the root crown.
  let blMinX = 99, blMinY = 99, blMinZ = 99, blMaxX = -99, blMaxY = -99, blMaxZ = -99;
  const basalSpecs: readonly [number, number, number, number, number, number, number][] = [
    [0.02, -0.82, 0.04, 0.28, 0.88, 0.23, 0.36],
    [-0.03, -0.83, 0.05, 1.36, 0.92, 0.24, 0.46],
    [0.03, -0.84, 0.00, 2.46, 0.84, 0.22, 0.38],
    [-0.02, -0.82, -0.04, 3.52, 0.82, 0.23, 0.50],
    [0.01, -0.82, -0.04, 4.58, 0.92, 0.25, 0.42],
    [0.02, -0.85, 0.06, 5.60, 0.78, 0.21, 0.32],
  ];
  for (let i = 0; i < basalSpecs.length; i++) {
    const [bx, by, bz, ang, len, w, rise] = basalSpecs[i];
    const bl = makeBasalLeaf(bx, by, bz, ang, len, w, rise, 'leaf');
    basalLeaves.push(bl);
    if (bl.minX < blMinX) blMinX = bl.minX;
    if (bl.minY < blMinY) blMinY = bl.minY;
    if (bl.minZ < blMinZ) blMinZ = bl.minZ;
    if (bl.maxX > blMaxX) blMaxX = bl.maxX;
    if (bl.maxY > blMaxY) blMaxY = bl.maxY;
    if (bl.maxZ > blMaxZ) blMaxZ = bl.maxZ;
  }

  // 3. Dorsal bone-ivory stalk thorns & glowing stalk nodes.
  for (let i = 0; i < 4; i++) {
    const t = i / 3;
    const sx = midX * (0.35 + t * 0.65);
    const sy = -0.60 + t * (neckY + 0.52);
    const sz = midZ * (0.45 + t * 0.55) - 0.12;
    pushCapsule(spineGroup, [sx, sy, sz], [sx, sy + 0.08, sz - 0.19], 0.048 - i * 0.005, 0.009, 'thorn');
    const side = (i & 1) === 0 ? 1 : -1;
    pushCapsule(
      spineGroup,
      [sx + side * 0.13, sy + 0.02, sz + 0.10],
      [sx + side * 0.16, sy + 0.06, sz + 0.13],
      0.044, 0.036, acidCharge > 0.5 ? 'jade' : (glowBoost ? 'glow' : 'jade'),
    );
  }

  // 4. Two expressive whip-vine tendrils with distinct choreography per animation set.
  for (const side of [-1, 1]) {
    const group = side < 0 ? whipLeftGroup : whipRightGroup;
    const base: Point = [midX + side * 0.15, midY + 0.06, midZ + 0.04];
    let pts: Point[];
    if (whip) {
      if (frame === 0) {
        // Wind-up: both tendrils coil far back to the left side!
        pts = [
          base,
          [side * 0.24 - 0.36, midY + 0.24, midZ - 0.16],
          [side * 0.22 - 0.72, midY + 0.44, midZ - 0.12],
          [side * 0.16 - 0.98, midY + 0.34, midZ + 0.08],
          [side * 0.12 - 1.12, midY + 0.12, midZ + 0.22],
        ];
      } else if (frame === 1) {
        // Wide horizontal lash sweeping across the entire front!
        const lead = side > 0 ? 1.0 : 0.72;
        pts = [
          base,
          [0.14 + side * 0.26, midY + 0.14, 0.24],
          [0.46 + side * 0.32 * lead, midY + 0.10, 0.58],
          [0.82 + side * 0.26 * lead, midY + 0.04, 0.74],
          [1.08 + side * 0.14 * lead, midY + 0.12, 0.54],
        ];
      } else if (frame === 2) {
        // Follow-through wrapping to the right side!
        pts = [
          base,
          [0.24 + side * 0.24, midY + 0.22, 0.18],
          [0.60 + side * 0.22, midY + 0.40, 0.22],
          [0.88 + side * 0.16, midY + 0.52, 0.02],
          [0.98 + side * 0.12, midY + 0.40, -0.22],
        ];
      } else {
        // Return uncoiling toward guard stance.
        pts = [
          base,
          [side * 0.46 + 0.14, midY + 0.22, 0.08],
          [side * 0.72 + 0.18, midY + 0.44, 0.22],
          [side * 0.76 + 0.14, midY + 0.62, 0.26],
          [side * 0.62 + 0.10, midY + 0.66, 0.16],
        ];
      }
    } else if (bite) {
      if (frame === 0) {
        // Coiled back tight at flanks.
        pts = [
          base,
          [side * 0.46, midY + 0.18, midZ - 0.10],
          [side * 0.74, midY + 0.46, midZ - 0.14],
          [side * 0.78, midY + 0.74, midZ - 0.04],
          [side * 0.60, midY + 0.84, midZ + 0.12],
        ];
      } else if (frame === 1) {
        // Flared wide & high during gaping telegraph.
        pts = [
          base,
          [side * 0.54, midY + 0.24, 0.02],
          [side * 0.90, midY + 0.56, 0.16],
          [side * 1.04, midY + 0.86, 0.28],
          [side * 0.88, midY + 1.00, 0.42],
        ];
      } else if (frame === 2) {
        // Thrusting forward flanking the violent bite lunge!
        pts = [
          base,
          [side * 0.44, midY + 0.08, 0.18],
          [side * 0.66, midY + 0.02, 0.52],
          [side * 0.60, midY - 0.08, 0.82],
          [side * 0.44, midY - 0.02, 0.96],
        ];
      } else {
        // Recoil trailing back.
        pts = [
          base,
          [side * 0.48, midY + 0.18, 0.08],
          [side * 0.74, midY + 0.34, 0.28],
          [side * 0.72, midY + 0.42, 0.44],
          [side * 0.56, midY + 0.36, 0.48],
        ];
      }
    } else if (spit) {
      if (frame === 0) {
        // Braced low while throat swells.
        pts = [
          base,
          [side * 0.48, midY + 0.02, 0.02],
          [side * 0.78, midY - 0.10, 0.18],
          [side * 0.86, midY - 0.24, 0.32],
          [side * 0.72, midY - 0.34, 0.42],
        ];
      } else if (frame === 1) {
        // Raised defensively as head tilts back charging acid.
        pts = [
          base,
          [side * 0.52, midY + 0.26, -0.08],
          [side * 0.84, midY + 0.58, 0.02],
          [side * 0.90, midY + 0.88, 0.12],
          [side * 0.72, midY + 0.98, 0.24],
        ];
      } else if (frame === 2) {
        // Thrown wide outward from spit recoil!
        pts = [
          base,
          [side * 0.56, midY + 0.18, 0.12],
          [side * 0.94, midY + 0.36, 0.28],
          [side * 1.12, midY + 0.26, 0.40],
          [side * 1.06, midY + 0.08, 0.48],
        ];
      } else {
        // Settling back to guard.
        pts = [
          base,
          [side * 0.48, midY + 0.16, 0.04],
          [side * 0.76, midY + 0.38, 0.18],
          [side * 0.80, midY + 0.58, 0.24],
          [side * 0.64, midY + 0.66, 0.22],
        ];
      }
    } else {
      // Idle undulation.
      const sway = [0.0, 0.09, -0.08][frame] ?? 0;
      const lift = [0.0, 0.08, -0.07][frame] ?? 0;
      pts = [
        base,
        [side * 0.48, midY + 0.18 + lift * 0.4, 0.02 + sway * 0.4],
        [side * 0.78, midY + 0.44 + lift + sway * side * 0.3, 0.14 + sway * 0.7],
        [side * 0.84, midY + 0.68 + lift * 0.8 - sway * side * 0.2, 0.24 + sway * 0.5],
        [side * 0.68, midY + 0.76 + lift * 0.5, 0.32 + sway * 0.3],
      ];
    }
    addVineChain(group, pts, [0.080, 0.068, 0.056, 0.042, 0.028], 'stem', side, glowBoost ? 'glow' : 'jade');
  }

  // 5. Head-local dramatic layered leaf collar & split-petal predatory hood.
  let pMinX = 99, pMinY = 99, pMinZ = 99, pMaxX = -99, pMaxY = -99, pMaxZ = -99;
  const pushPetal = (p: Petal) => {
    petals.push(p);
    if (p.minX < pMinX) pMinX = p.minX;
    if (p.minY < pMinY) pMinY = p.minY;
    if (p.minZ < pMinZ) pMinZ = p.minZ;
    if (p.maxX > pMaxX) pMaxX = p.maxX;
    if (p.maxY > pMaxY) pMaxY = p.maxY;
    if (p.maxZ > pMaxZ) pMaxZ = p.maxZ;
  };

  // Dramatic 5-petal predatory split-petal hood & cheek frills (crimson-magenta veined petals).
  const hoodAngles = [0, 0.86, -0.86, 1.88, -1.88];
  for (let i = 0; i < hoodAngles.length; i++) {
    const angle = hoodAngles[i];
    const isCrown = i === 0;
    const isCheek = i >= 3;
    pushPetal(makePetal(
      angle,
      0.20,
      (isCrown ? 0.56 : isCheek ? 0.48 : 0.52) + petalFlare * 0.14,
      isCrown ? 0.22 : 0.19,
      -0.02,
      0.22 - petalFlare * 0.08,
      0.22 + petalFlare * 0.22,
      0.16,
      0.032,
      'petal',
    ));
    // Bone-ivory rim horn on each hood petal.
    const ux = Math.sin(angle), uy = Math.cos(angle);
    pushCapsule(
      headCapGroup,
      [ux * 0.50, uy * 0.50, -0.03],
      [ux * 0.68, uy * 0.68, -0.20 - petalFlare * 0.10],
      0.044, 0.009, 'thorn',
    );
  }

  // Layered 6-leaf predatory calyx collar cradling the back of the head & throat.
  for (let i = 0; i < 6; i++) {
    const angle = i * (Math.PI * 2 / 6) + Math.PI / 6;
    pushPetal(makePetal(
      angle,
      0.18,
      0.46 + petalFlare * 0.10,
      0.165,
      -0.14,
      0.12 - petalFlare * 0.06,
      0.24 + petalFlare * 0.14,
      0.14,
      0.028,
      'leaf',
    ));
  }

  // Angler-stamen glowing lure filament curving from the upper palate.
  pushCapsule(headCapGroup, [0, 0.16, 0.08], [0, 0.14, 0.30], 0.020, 0.016, 'jade');
  pushCapsule(headCapGroup, [0, 0.14, 0.30], [0, 0.06, 0.42 + (glowBoost ? 0.04 : 0)], 0.018, 0.036, glowBoost ? 'glow' : 'jade');

  // Spit acid-nectar projectile orb/jet right inside/emerging from the maw during spit1 & spit2!
  if (spit && frame === 1) {
    pushCapsule(headCapGroup, [0, -0.02, 0.18], [0, 0.02, 0.42], 0.11, 0.085, 'jade');
  } else if (spit && frame === 2) {
    pushCapsule(headCapGroup, [0, -0.02, 0.24], [0, 0.00, 0.72], 0.105, 0.055, 'jade');
    pushCapsule(headCapGroup, [0, 0.00, 0.72], [0, -0.02, 0.90], 0.075, 0.025, 'glow');
  }

  // Compute tight overall world-space AABB for O(1) empty-space early-out.
  const headRadius = 1.06;
  const allMinX = Math.min(rootGroup.minX, spineGroup.minX, whipLeftGroup.minX, whipRightGroup.minX, blMinX, headX - headRadius, -0.45);
  const allMinY = Math.min(rootGroup.minY, spineGroup.minY, whipLeftGroup.minY, whipRightGroup.minY, blMinY, headY - headRadius, -1.04);
  const allMinZ = Math.min(rootGroup.minZ, spineGroup.minZ, whipLeftGroup.minZ, whipRightGroup.minZ, blMinZ, headZ - headRadius, -0.60);
  const allMaxX = Math.max(rootGroup.maxX, spineGroup.maxX, whipLeftGroup.maxX, whipRightGroup.maxX, blMaxX, headX + headRadius, 0.45);
  const allMaxY = Math.max(rootGroup.maxY, spineGroup.maxY, whipLeftGroup.maxY, whipRightGroup.maxY, blMaxY, headY + headRadius, 0.40);
  const allMaxZ = Math.max(rootGroup.maxZ, spineGroup.maxZ, whipLeftGroup.maxZ, whipRightGroup.maxZ, blMaxZ, headZ + headRadius, 0.45);

  // Tight AABB for the smooth-blended root-crown + stalk + swollen throat.
  const swellPad = 0.24 + throatSwell;
  const trunkMinX = Math.min(-0.42, midX - swellPad, neckX - swellPad, headX - swellPad) - 0.16;
  const trunkMaxX = Math.max(0.42, midX + swellPad, neckX + swellPad, headX + swellPad) + 0.16;
  const trunkMinY = -1.04;
  const trunkMaxY = Math.max(headY + swellPad, neckY + swellPad) + 0.16;
  const trunkMinZ = Math.min(-0.40, midZ - swellPad, neckZ - swellPad, headZ - swellPad) - 0.16;
  const trunkMaxZ = Math.max(0.40, midZ + swellPad, neckZ + swellPad, headZ + swellPad) + 0.16;

  const worldGroups = [rootGroup, spineGroup, whipLeftGroup, whipRightGroup];
  const fangXs = [-0.36, -0.26, -0.155, -0.052, 0.052, 0.155, 0.26, 0.36];
  const res = { d: 0, mat: 'bark' };

  const evaluate: SdfEvaluator = (x, y, z) => {
    // 1. O(1) whole-creature AABB early-out for empty space raymarch steps.
    const ox = x < allMinX ? allMinX - x : x > allMaxX ? x - allMaxX : 0;
    const oy = y < allMinY ? allMinY - y : y > allMaxY ? y - allMaxY : 0;
    const oz = z < allMinZ ? allMinZ - z : z > allMaxZ ? z - allMaxZ : 0;
    if (ox > 0 || oy > 0 || oz > 0) {
      const boxD = Math.sqrt(ox * ox + oy * oy + oz * oz);
      if (boxD > 0.03) {
        res.d = boxD;
        res.mat = 'bark';
        return res;
      }
    }

    let d = 99;
    let mat = 'stem';

    // 2. Smooth-blended root crown, sinuous armored vine-stalk, and swelling acid throat.
    const tx = x < trunkMinX ? trunkMinX - x : x > trunkMaxX ? x - trunkMaxX : 0;
    const ty = y < trunkMinY ? trunkMinY - y : y > trunkMaxY ? y - trunkMaxY : 0;
    const tz = z < trunkMinZ ? trunkMinZ - z : z > trunkMaxZ ? z - trunkMaxZ : 0;
    const trunkBoxD = (tx > 0 || ty > 0 || tz > 0) ? Math.sqrt(tx * tx + ty * ty + tz * tz) : 0;
    if (trunkBoxD <= 0.03) {
      const rootCrown = sdEllipsoid(x, y, z, 0, -0.88, 0.02, 0.40, 0.18, 0.36);
      const stalkLow = sdCapsule(x, y, z, 0, -0.86, 0.04, midX * 0.55, -0.52, midZ * 0.45, 0.20, 0.165);
      const stalkMid = sdCapsule(x, y, z, midX * 0.55, -0.52, midZ * 0.45, midX, midY, midZ, 0.165, 0.145);
      const stalkNeck = sdCapsule(
        x, y, z,
        midX, midY, midZ,
        neckX, neckY, neckZ,
        0.145 + throatSwell * 0.25,
        0.165 + throatSwell * 0.72,
      );
      const stalkD = smin(smin(stalkLow, stalkMid, 0.13), stalkNeck, 0.15);
      if (rootCrown < stalkD - 0.02) {
        d = smin(rootCrown, stalkD, 0.10);
        mat = 'bark';
      } else {
        d = smin(rootCrown, stalkD, 0.10);
        mat = 'stem';
      }

      // Swollen glowing acid sac on the upper throat during spit wind-up & charge.
      if (throatSwell > 0.04) {
        const sacX = midX * 0.3 + neckX * 0.7;
        const sacY = midY * 0.3 + neckY * 0.7 - 0.02;
        const sacZ = midZ * 0.3 + neckZ * 0.7 + 0.08;
        const sacD = sdEllipsoid(
          x, y, z,
          sacX, sacY, sacZ,
          0.16 + throatSwell * 0.75,
          0.15 + throatSwell * 0.65,
          0.15 + throatSwell * 0.75,
        );
        if (sacD < d) {
          d = sacD;
          mat = acidCharge > 0.8 ? 'jade' : 'stem';
        }
      }
    } else {
      d = trunkBoxD;
    }

    // 3. Basal rosette leaves (with group AABB check).
    if (x >= blMinX - d && x <= blMaxX + d && y >= blMinY - d && y <= blMaxY + d && z >= blMinZ - d && z <= blMaxZ + d) {
      for (let i = 0; i < basalLeaves.length; i++) {
        const bl = basalLeaves[i];
        if (x < bl.minX - d || x > bl.maxX + d || y < bl.minY - d || y > bl.maxY + d || z < bl.minZ - d || z > bl.maxZ + d) {
          continue;
        }
        const ld = sdBasalLeaf(x, y, z, bl);
        if (ld < d) { d = ld; mat = bl.mat; }
      }
    }

    // 4. Grouped world-space capsules (root claws, dorsal thorns/nodes, left & right whip tendrils).
    for (let g = 0; g < worldGroups.length; g++) {
      const grp = worldGroups[g];
      if (x < grp.minX - d || x > grp.maxX + d || y < grp.minY - d || y > grp.maxY + d || z < grp.minZ - d || z > grp.maxZ + d) {
        continue;
      }
      const items = grp.items;
      for (let i = 0; i < items.length; i++) {
        const c = items[i];
        if (x < c.minX - d || x > c.maxX + d || y < c.minY - d || y > c.maxY + d || z < c.minZ - d || z > c.maxZ + d) {
          continue;
        }
        const cd = sdCapsule(x, y, z, c.ax, c.ay, c.az, c.bx, c.by, c.bz, c.ra, c.rb);
        if (cd < d) { d = cd; mat = c.mat; }
      }
    }

    // 5. Head-local predatory maw, split-petal hood, calyx collar, lure glands, fangs & curling tongue.
    const dx = x - headX;
    const dy = y - headY;
    const dz = z - headZ;
    const headDist = Math.sqrt(dx * dx + dy * dy + dz * dz) - headRadius;
    if (headDist < d) {
      const hx = dx * yawCos - dz * yawSin;
      const rz0 = dx * yawSin + dz * yawCos;
      const hy = dy * pitchCos - rz0 * pitchSin;
      const hz = dy * pitchSin + rz0 * pitchCos;

      // Bulbous mossy calyx cup at the back of the head.
      let hd = sdEllipsoid(hx, hy, hz, 0, -0.02, -0.14, 0.34, 0.30, 0.26);
      if (hd < d) { d = hd; mat = 'moss'; }

      // Cavernous dark throat & glowing nectar/acid lure core.
      hd = sdEllipsoid(hx, hy, hz, 0, 0.0, 0.06, 0.30, 0.25, 0.27);
      if (hd < d) { d = hd; mat = 'throat'; }
      hd = sdEllipsoid(hx, hy, hz, 0, -0.01, 0.16, 0.15 + acidCharge * 0.04, 0.12 + acidCharge * 0.03, 0.14);
      if (hd < d) { d = hd; mat = acidCharge > 0.6 ? 'jade' : 'glow'; }

      // Sculpted split-petal hood & calyx collar leaves.
      if (hx >= pMinX - d && hx <= pMaxX + d && hy >= pMinY - d && hy <= pMaxY + d && hz >= pMinZ - d && hz <= pMaxZ + d) {
        for (let i = 0; i < petals.length; i++) {
          const p = petals[i];
          if (hx < p.minX - d || hx > p.maxX + d || hy < p.minY - d || hy > p.maxY + d || hz < p.minZ - d || hz > p.maxZ + d) {
            continue;
          }
          const pd = sdPetal(hx, hy, hz, p);
          if (pd < d) { d = pd; mat = p.mat; }
        }
      }

      // Head-local capsules (hood horns, angler lure, spit acid orb).
      if (hx >= headCapGroup.minX - d && hx <= headCapGroup.maxX + d
        && hy >= headCapGroup.minY - d && hy <= headCapGroup.maxY + d
        && hz >= headCapGroup.minZ - d && hz <= headCapGroup.maxZ + d) {
        const items = headCapGroup.items;
        for (let i = 0; i < items.length; i++) {
          const c = items[i];
          if (hx < c.minX - d || hx > c.maxX + d || hy < c.minY - d || hy > c.maxY + d || hz < c.minZ - d || hz > c.maxZ + d) {
            continue;
          }
          const cd = sdCapsule(hx, hy, hz, c.ax, c.ay, c.az, c.bx, c.by, c.bz, c.ra, c.rb);
          if (cd < d) { d = cd; mat = c.mat; }
        }
      }

      // Hinged massive upper & lower predatory jaws, glowing brow glands, interlocking fangs & curling tongue.
      if (hz > -0.20 && Math.abs(hx) < 0.64 && Math.abs(hy) < 0.72) {
        const jz0 = hz + 0.02;
        for (let jaw = 0; jaw < 2; jaw++) {
          const upper = jaw === 0;
          const cos = upper ? upperCos : lowerCos;
          const sin = upper ? upperSin : lowerSin;
          const jy = hy * cos - jz0 * sin;
          const jz = hy * sin + jz0 * cos;
          const side = upper ? 1 : -1;
          const bw = upper ? 0.50 : 0.45;
          const outer = sdEllipsoid(hx, jy, jz, 0, side * 0.11, 0.30, bw, 0.21, 0.45);
          const hollow = sdEllipsoid(hx, jy, jz, 0, -side * 0.08, 0.36, bw - 0.056, 0.195, 0.40);
          const jawD = Math.max(outer, -hollow);
          if (jawD < d) {
            d = jawD;
            const isLip = Math.abs(jy - side * 0.016) < 0.056 && jz > 0.10;
            const isInside = -hollow > outer - 0.012;
            mat = isInside ? (jz < 0.36 ? 'throat' : 'gum') : isLip ? 'gum' : 'maw';
          }

          if (upper) {
            // Glowing amber/jade lure glands on upper brow ridge + lateral cheek sacs.
            const ax = Math.abs(hx);
            const browD = sdEllipsoid(ax, jy, jz, 0.27, 0.16, 0.24, 0.072, 0.050, 0.068);
            if (browD < d) { d = browD; mat = acidCharge > 0.5 ? 'jade' : 'glow'; }
            const cheekD = sdEllipsoid(ax, jy, jz, 0.42, 0.09, 0.14, 0.052, 0.042, 0.055);
            if (cheekD < d) { d = cheekD; mat = glowBoost ? 'glow' : 'jade'; }
          } else {
            // Articulated curling predatory tongue (3-segment S-curl emerging from lower jaw).
            const tLen = 0.24 + tongueOut * 0.52;
            const tMidZ = 0.22 + tLen * 0.48;
            const tMidY = -0.04 + tongueOut * 0.06;
            const tEndZ = 0.22 + tLen;
            const tEndY = -0.05 - tongueOut * 0.18;
            const tCurlZ = tEndZ + 0.04 - tongueOut * 0.05;
            const tCurlY = tEndY - 0.09 * tongueOut;
            const t1 = sdCapsule(hx, jy, jz, 0, -0.05, 0.18, 0, tMidY, tMidZ, 0.125, 0.088);
            const t2 = sdCapsule(hx, jy, jz, 0, tMidY, tMidZ, 0, tEndY, tEndZ, 0.088, 0.044);
            const t3 = sdCapsule(hx, jy, jz, 0, tEndY, tEndZ, 0, tCurlY, tCurlZ, 0.044, 0.016);
            const td = Math.min(t1, t2, t3);
            if (td < d) { d = td; mat = 'tongue'; }
          }

          // Curved interlocking bone-ivory fangs along the entire jaw rim.
          if (jz > 0.28 && Math.abs(jy) < 0.28) {
            for (let fi = 0; fi < fangXs.length; fi++) {
              const fx = fangXs[fi];
              const absFx = Math.abs(fx);
              const fz = 0.72 - absFx * 0.56;
              const isCanine = fi === 1 || fi === fangXs.length - 2;
              const isFront = fi === 3 || fi === 4;
              const fangLen = isCanine ? 0.205 : isFront ? 0.155 : 0.130;
              const fd = sdCapsule(
                hx, jy, jz,
                fx, side * 0.022, fz,
                fx * 0.85, -side * fangLen, fz - 0.062,
                isCanine ? 0.054 : 0.042, 0.008,
              );
              if (fd < d) { d = fd; mat = 'thorn'; }
            }
          }
        }
      }
    }

    res.d = d;
    res.mat = mat;
    return res;
  };

  const pack = build27Pack(PLANT_PW, PLANT_PH, 1.60, 1.60, palette, evaluate, (mat, light, x, y, z) => {
    if (mat === 'glow') {
      const l = light * 0.52 + glowPulse * 0.58 + Math.sin(x * 16 + y * 14) * 0.05;
      return l > 0.70 ? 'glow2' : l > 0.40 ? 'glow1' : 'glow0';
    }
    if (mat === 'jade') {
      const boost = acidCharge > 0.5 ? 0.22 : 0.05;
      const l = light * 0.55 + glowPulse * 0.45 + boost + Math.cos(x * 14 - y * 12) * 0.05;
      return l > 0.70 ? 'jade2' : l > 0.38 ? 'jade1' : 'jade0';
    }
    if (mat === 'throat') {
      return light > 0.58 ? 'throat1' : 'throat0';
    }
    if (mat === 'gum') {
      return light > 0.52 ? 'gum1' : 'gum0';
    }
    if (mat === 'tongue') {
      const sheen = Math.sin(z * 20 + y * 12) * 0.06;
      const l = light + sheen;
      return l > 0.66 ? 'tongue2' : l > 0.36 ? 'tongue1' : 'tongue0';
    }
    if (mat === 'maw') {
      const ridge = Math.sin(x * 24 + y * 14) * 0.09;
      const l = light + ridge;
      return l > 0.66 ? 'maw2' : l > 0.36 ? 'maw1' : 'maw0';
    }
    if (mat === 'thorn') {
      const l = light + Math.sin(y * 18 + x * 10) * 0.04;
      return l > 0.76 ? 'thorn3' : l > 0.52 ? 'thorn2' : l > 0.26 ? 'thorn1' : 'thorn0';
    }
    if (mat === 'petal') {
      const dx = x - headX, dy = y - headY, dz = z - headZ;
      const hx = dx * yawCos - dz * yawSin;
      const rz0 = dx * yawSin + dz * yawCos;
      const hy = dy * pitchCos - rz0 * pitchSin;
      const r = Math.hypot(hx, hy);
      const a = Math.atan2(hx, hy);
      const majorVein = Math.abs(Math.sin(a * 5 + Math.sin(r * 12) * 0.20));
      const minorVein = Math.abs(Math.sin(a * 15 - r * 7.0));
      if (majorVein < 0.11 || (r > 0.30 && minorVein < 0.08)) {
        return light > 0.52 ? 'pvein1' : 'pvein0';
      }
      const grad = (r - 0.34) * 0.48;
      const l = light + grad + Math.cos(a * 12 + r * 10) * 0.05;
      return l > 0.84 ? 'petal4' : l > 0.64 ? 'petal3' : l > 0.44 ? 'petal2' : l > 0.24 ? 'petal1' : 'petal0';
    }
    if (mat === 'leaf') {
      const vein = Math.cos(x * 22 - z * 22);
      if (vein > 0.82 && light > 0.36) return 'vein1';
      if (vein < -0.84 && light < 0.42) return 'vein0';
      const dapple = Math.cos(x * 14 + z * 10) * Math.sin(y * 12 - z * 8);
      const l = light + dapple * 0.09;
      return l > 0.78 ? 'moss4' : l > 0.60 ? 'moss3' : l > 0.42 ? 'moss2' : l > 0.24 ? 'moss1' : 'moss0';
    }
    if (mat === 'stem') {
      // Spiral armored vine ridges + glowing acid veins during spit charge.
      const spiral = Math.cos(Math.atan2(x - midX * 0.5, z + 0.16) * 4 - y * 13);
      if (acidCharge > 0.55 && y > -0.15 && spiral > 0.62) {
        return acidCharge > 0.85 ? 'jade2' : 'jade1';
      }
      if (spiral > 0.66 && light > 0.36) return 'vein1';
      const l = light + spiral * 0.10;
      return l > 0.76 ? 'moss4' : l > 0.56 ? 'moss3' : l > 0.38 ? 'moss2' : l > 0.22 ? 'moss1' : 'moss0';
    }
    if (mat === 'moss') {
      const dapple = Math.cos(x * 15 + z * 11) * Math.sin(y * 14 - z * 9);
      const l = light + dapple * 0.11;
      return l > 0.74 ? 'moss3' : l > 0.48 ? 'moss2' : l > 0.24 ? 'moss1' : 'moss0';
    }
    // Bark: fibrous wood-grain ridges with mossy accents in lower root crevices.
    const angle = Math.atan2(x, z);
    const ridge = Math.sin(angle * 13 + y * 4.5 + Math.sin(y * 11) * 0.85);
    if (y < -0.78 && ridge < -0.60 && light > 0.30) {
      return light > 0.58 ? 'moss2' : 'moss1';
    }
    const l = light + ridge * 0.13 + Math.cos(y * 16 + x * 9) * 0.04;
    return l > 0.74 ? 'bark3' : l > 0.50 ? 'bark2' : l > 0.26 ? 'bark1' : 'bark0';
  }, false, PLANT_PW / PLANT_W, 320);

  cache.set(pose, pack);
  return pack;
}

export function getPlantPosePack(pose: PlantPose) {
  return registerAnimalSpritePack(buildPlantPosePack(pose), {
    module: './PlantSprites.ts', factory: 'getPlantPosePack', args: [pose],
  }, buildPlantPosePack);
}
