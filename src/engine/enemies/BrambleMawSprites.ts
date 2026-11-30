import { build27Pack, clamp, sdCapsule, sdEllipsoid, smin, type SdfEvaluator } from './Animals';
import { registerAnimalSpritePack } from './AnimalSpriteCache';

export const MAW_IDLE = ['idle0', 'idle1', 'idle2'] as const;
export const MAW_WALK = ['walk0', 'walk1', 'walk2', 'walk3', 'walk4', 'walk5'] as const;
export const MAW_BITE = ['bite0', 'bite1', 'bite2', 'bite3'] as const;
export const MAW_SWEEP = ['sweep0', 'sweep1', 'sweep2', 'sweep3'] as const;
export const MAW_ROOTS = ['roots0', 'roots1', 'roots2', 'roots3'] as const;
export type MawPose = typeof MAW_IDLE[number] | typeof MAW_WALK[number]
  | typeof MAW_BITE[number] | typeof MAW_SWEEP[number] | typeof MAW_ROOTS[number];
export const MAW_PW = 64, MAW_PH = 64, MAW_SIZE = 5.4, MAW_CENTER = 1.66;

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

const palette: Record<string, [number, number, number]> = {
  k: [20, 14, 22],
  bark0: [38, 25, 29], bark1: [68, 43, 40], bark2: [106, 67, 53], bark3: [148, 98, 72],
  moss0: [27, 44, 32], moss1: [49, 79, 46], moss2: [86, 126, 61], moss3: [136, 174, 84],
  petal0: [62, 16, 36], petal1: [112, 24, 52], petal2: [166, 38, 74], petal3: [212, 68, 108], petal4: [242, 126, 158],
  vein0: [40, 10, 25], vein1: [84, 18, 44],
  maw0: [38, 12, 24], maw1: [72, 20, 38], maw2: [108, 28, 48],
  thorn0: [128, 106, 88], thorn1: [184, 160, 132], thorn2: [228, 210, 182], thorn3: [252, 244, 226],
  throat0: [18, 6, 15], throat1: [44, 11, 26],
  gum0: [106, 22, 42], gum1: [152, 40, 62],
  glow0: [194, 118, 22], glow1: [246, 194, 46], glow2: [255, 245, 148],
  jade0: [38, 138, 92], jade1: [88, 214, 134], jade2: [188, 255, 182],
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
    for (const s of [-1, 0, 1]) {
      const across = s * w;
      const px = ux * r + tx * across;
      const py = uy * r + ty * across;
      const pz = zBase + forwardArch * Math.sin(t * Math.PI * 0.85) - curlBack * t * t + Math.abs(across) * cupDepth;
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
  const midrib = (0.025 * (1 - t * 0.55)) / (1 + across * across * 95);
  // Fast quadratic arch approximation for sin(t * pi * 0.85).
  const s = t * (1.16 - t) * 3.1;
  const zCurve = p.zBase + p.forwardArch * s - p.curlBack * t * t + absAcross * p.cupDepth + midrib * 0.6;
  const thick = p.thickness * (1 - t * 0.42) + midrib;
  return Math.max(edge, ends, Math.abs(z - zCurve) - thick) * 0.66;
}

const cache = new Map<MawPose, ReturnType<typeof build27Pack>>();
function buildMawPack(pose: MawPose) {
  const cached = cache.get(pose);
  if (cached) return cached;

  const frame = Number(pose.at(-1));
  const walk = pose.startsWith('walk');
  const bite = pose.startsWith('bite');
  const sweep = pose.startsWith('sweep');
  const roots = pose.startsWith('roots');

  const stride = walk ? frame * Math.PI / 3 : 0;
  const bob = walk ? Math.cos(stride * 2) * 0.038
    : roots ? [-0.03, 0.11, -0.18, -0.06][frame]
    : bite ? [-0.03, 0.06, -0.06, -0.02][frame]
    : sweep ? [-0.02, 0.03, -0.07, -0.02][frame]
    : [0, 0.028, -0.020][frame] ?? 0;

  const headX = sweep ? [-0.16, -0.36, 0.38, 0.14][frame]
    : walk ? Math.sin(stride) * 0.04 : 0;
  const headY = 0.20 + bob
    + (bite ? [0.05, 0.11, -0.08, 0.02][frame]
      : roots ? [-0.03, 0.14, -0.15, -0.04][frame]
      : sweep ? [-0.02, 0.04, -0.10, -0.03][frame] : 0);
  const headZ = 0.21
    + (bite ? [-0.12, -0.18, 0.30, 0.07][frame]
      : roots ? [-0.04, -0.08, 0.05, 0][frame]
      : sweep ? [-0.04, -0.07, 0.12, 0.03][frame] : 0);

  const headYaw = sweep ? [-0.24, -0.54, 0.58, 0.22][frame]
    : walk ? Math.sin(stride) * 0.07 : 0;
  const headPitch = bite ? [0.15, 0.28, -0.15, 0.04][frame]
    : roots ? [0.10, 0.32, -0.16, 0.04][frame]
    : sweep ? [0.05, 0.10, -0.07, 0.03][frame]
    : [0.05, 0.10, 0.02][frame] ?? 0.05;

  const gape = bite ? [0.38, 0.72, 0.07, 0.26][frame]
    : roots ? [0.30, 0.56, 0.62, 0.36][frame]
    : sweep ? [0.28, 0.44, 0.50, 0.30][frame]
    : walk ? 0.28 + Math.sin(stride) * 0.04
    : [0.28, 0.35, 0.24][frame] ?? 0.28;

  const petalFlare = bite ? [0.14, 0.30, -0.20, 0.05][frame]
    : roots ? [0.10, 0.32, 0.38, 0.14][frame]
    : sweep ? [0.06, 0.16, -0.10, 0.04][frame]
    : walk ? Math.sin(stride) * 0.045
    : [0, 0.08, -0.05][frame] ?? 0;

  const glowBoost = (roots && (frame === 1 || frame === 2))
    || (bite && frame === 1)
    || (sweep && frame === 2);

  const yawCos = Math.cos(headYaw), yawSin = Math.sin(headYaw);
  const pitchCos = Math.cos(headPitch), pitchSin = Math.sin(headPitch);
  const upperCos = Math.cos(gape), upperSin = Math.sin(gape);
  const lowerCos = Math.cos(-gape * 0.78), lowerSin = Math.sin(-gape * 0.78);

  const legGroup = makeGroup();
  const whipLeftGroup = makeGroup();
  const whipRightGroup = makeGroup();
  const spineGroup = makeGroup();
  const headCapGroup = makeGroup();
  const petals: Petal[] = [];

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
          [mx + thornDir * 0.10, my + alt * 0.10 + 0.03, mz + 0.05 * alt],
          0.038, 0.008, 'thorn',
        );
      }
    }
    const last = points[points.length - 1];
    const prev = points[points.length - 2];
    const dx = last[0] - prev[0], dy = last[1] - prev[1], dz = last[2] - prev[2];
    const len = Math.hypot(dx, dy, dz) || 1;
    const tip: Point = [last[0] + (dx / len) * 0.12, last[1] + (dy / len) * 0.12, last[2] + (dz / len) * 0.12];
    pushCapsule(group, last, tip, radii[radii.length - 1] * 1.3, 0.011, tipMat);
  };

  // 1. Gnarled multi-root stalking legs (4 primary articulated root legs + 2 rear buttress roots).
  // Kept compactly framed so tier 0..8 views never clip the bottom or side edges.
  const rootSplay = roots && frame === 2 ? 0.09 : 0;
  for (const side of [-1, 1]) {
    for (const fore of [-1, 1]) {
      const phase = stride + (side === fore ? 0 : Math.PI);
      const step = walk ? Math.sin(phase) : 0;
      const lift = walk ? Math.max(0, Math.cos(phase)) : 0;
      const hip: Point = [side * 0.26, -0.34 + bob, fore * 0.20 - 0.12];
      const knee: Point = [
        side * (0.70 + rootSplay + Math.abs(bob) * 0.35),
        -0.14 + bob + lift * 0.12,
        fore * 0.38 - 0.10 + step * 0.14,
      ];
      const ankle: Point = [
        side * (0.91 + rootSplay),
        -0.55 + lift * 0.18,
        fore * 0.52 - 0.08 + step * 0.18,
      ];
      const foot: Point = [
        side * (0.89 + rootSplay),
        -0.90 + lift * 0.20,
        fore * 0.56 - 0.07 + step * 0.20,
      ];

      pushCapsule(legGroup, hip, knee, 0.145, 0.124, 'bark');
      pushCapsule(legGroup, knee, ankle, 0.140, 0.095, 'bark');
      pushCapsule(legGroup, ankle, foot, 0.095, 0.042, 'bark');

      // Mossy vine wrap on upper thigh.
      pushCapsule(
        legGroup,
        [hip[0] * 0.55 + knee[0] * 0.45, hip[1] * 0.55 + knee[1] * 0.45 + 0.04, hip[2] * 0.55 + knee[2] * 0.45],
        [knee[0] - side * 0.07, knee[1] + 0.04, knee[2] - fore * 0.03],
        0.088, 0.068, 'moss',
      );
      // Curved bone-ivory knee thorn & outer shin barb.
      pushCapsule(
        legGroup,
        [knee[0] - side * 0.02, knee[1] + 0.04, knee[2]],
        [knee[0] + side * 0.13, knee[1] + 0.20, knee[2] + fore * 0.06],
        0.058, 0.010, 'thorn',
      );
      pushCapsule(
        legGroup,
        [ankle[0] - side * 0.03, ankle[1] + 0.08, ankle[2]],
        [ankle[0] + side * 0.12, ankle[1] + 0.15, ankle[2] - fore * 0.05],
        0.042, 0.009, 'thorn',
      );
      // Compact forked gripping claw-roots at the foot.
      pushCapsule(legGroup, foot, [foot[0] + side * 0.11, -0.91 + lift * 0.16, foot[2] + fore * 0.09], 0.044, 0.011, 'thorn');
      pushCapsule(legGroup, foot, [foot[0] - side * 0.05, -0.91 + lift * 0.16, foot[2] + fore * 0.11], 0.040, 0.011, 'bark');
    }

    // Rear stabilizing buttress roots.
    const rHip: Point = [side * 0.20, -0.43 + bob, -0.36];
    const rMid: Point = [side * 0.46, -0.66 + bob * 0.35, -0.68];
    const rTip: Point = [side * 0.50, -0.90, -0.80];
    pushCapsule(legGroup, rHip, rMid, 0.118, 0.082, 'bark');
    pushCapsule(legGroup, rMid, rTip, 0.080, 0.022, 'bark');
    pushCapsule(legGroup, rMid, [rMid[0] + side * 0.09, rMid[1] + 0.14, rMid[2] - 0.05], 0.044, 0.009, 'thorn');
  }

  // Spine thorns along the back of the muscular stalk.
  for (let i = 0; i < 3; i++) {
    const t = i / 2;
    const sx = headX * (0.2 + t * 0.45);
    const sy = -0.22 + bob + t * (headY + 0.08);
    const sz = -0.32 + t * (headZ - 0.10);
    pushCapsule(spineGroup, [sx, sy, sz], [sx, sy + 0.07, sz - 0.19], 0.054 - i * 0.006, 0.010, 'thorn');
  }

  // 2. Coiled thorny vine-whip tendrils (dramatic choreography per attack, safely inside bounds).
  for (const side of [-1, 1]) {
    const group = side < 0 ? whipLeftGroup : whipRightGroup;
    const base: Point = [headX * 0.55 + side * 0.32, 0.02 + bob, -0.14];
    let pts: Point[];
    if (sweep) {
      if (frame === 0) {
        pts = [
          base,
          [side * 0.50 - 0.22, 0.18 + bob, -0.18],
          [side * 0.58 - 0.44, 0.36 + bob, -0.10],
          [side * 0.44 - 0.62, 0.24 + bob, 0.06],
          [side * 0.30 - 0.74, 0.06 + bob, 0.18],
        ];
      } else if (frame === 1) {
        pts = [
          base,
          [side * 0.36 - 0.38, 0.24 + bob, -0.24],
          [side * 0.32 - 0.70, 0.46 + bob, -0.22],
          [side * 0.22 - 0.92, 0.32 + bob, -0.06],
          [side * 0.16 - 1.04, 0.12 + bob, 0.10],
        ];
      } else if (frame === 2) {
        const lead = side > 0 ? 1 : 0.70;
        pts = [
          base,
          [0.20 + side * 0.28, 0.06 + bob, 0.22],
          [0.50 + side * 0.32 * lead, -0.02 + bob, 0.48],
          [0.80 + side * 0.24 * lead, -0.07 + bob, 0.58],
          [1.04 + side * 0.12 * lead, 0.02 + bob, 0.44],
        ];
      } else {
        pts = [
          base,
          [side * 0.46 + 0.20, 0.18 + bob, 0.08],
          [side * 0.64 + 0.32, 0.36 + bob, 0.18],
          [side * 0.58 + 0.38, 0.48 + bob, 0.04],
          [side * 0.42 + 0.34, 0.42 + bob, -0.10],
        ];
      }
    } else if (roots) {
      if (frame === 0) {
        pts = [
          base,
          [side * 0.60, 0.30 + bob, -0.08],
          [side * 0.78, 0.66 + bob, 0.04],
          [side * 0.68, 0.92 + bob, 0.18],
          [side * 0.50, 0.98 + bob, 0.28],
        ];
      } else if (frame === 1) {
        pts = [
          base,
          [side * 0.66, 0.44 + bob, 0.02],
          [side * 0.84, 0.84 + bob, 0.20],
          [side * 0.74, 1.02 + bob, 0.38],
          [side * 0.62, 0.84 + bob, 0.50],
        ];
      } else if (frame === 2) {
        // Plunging straight down into the earth with erupting root spikes!
        pts = [
          base,
          [side * 0.58, 0.06 + bob, 0.20],
          [side * 0.68, -0.32, 0.38],
          [side * 0.64, -0.70, 0.46],
          [side * 0.58, -0.90, 0.48],
        ];
        pushCapsule(group, [side * 0.60, -0.90, 0.48], [side * 0.80, -0.54, 0.62], 0.065, 0.012, 'thorn');
        pushCapsule(group, [side * 0.55, -0.90, 0.50], [side * 0.40, -0.58, 0.68], 0.058, 0.012, 'bark');
        pushCapsule(group, [side * 0.62, -0.90, 0.44], [side * 0.76, -0.64, 0.28], 0.052, 0.012, 'jade');
      } else {
        pts = [
          base,
          [side * 0.60, 0.08 + bob, 0.16],
          [side * 0.76, -0.18 + bob, 0.32],
          [side * 0.70, -0.46 + bob, 0.40],
          [side * 0.62, -0.60 + bob, 0.36],
        ];
      }
    } else if (bite) {
      const forward = frame === 2 ? 0.48 : frame === 3 ? 0.20 : -0.20;
      const spread = frame === 2 ? 0.68 : 0.94;
      pts = [
        base,
        [side * (spread * 0.64), 0.20 + bob, -0.08 + forward * 0.35],
        [side * spread, 0.46 + bob, 0.04 + forward * 0.65],
        [side * (spread * 0.90), 0.60 + bob - (frame === 2 ? 0.26 : 0), 0.14 + forward * 0.92],
        [side * (spread * 0.72), 0.48 + bob - (frame === 2 ? 0.32 : 0), 0.18 + forward * 1.05],
      ];
    } else {
      const sway = walk ? Math.sin(stride + side) * 0.08 : [0, 0.07, -0.06][frame] ?? 0;
      pts = [
        base,
        [side * 0.58, 0.20 + bob, -0.10 + sway * 0.5],
        [side * 0.86, 0.50 + bob + sway * 0.35, 0.02 + sway],
        [side * 0.92, 0.78 + bob - sway * 0.25, 0.14 + sway * 0.7],
        [side * 0.76, 0.90 + bob, 0.24 + sway * 0.5],
      ];
    }
    addVineChain(group, pts, [0.090, 0.078, 0.064, 0.050, 0.034], 'moss', side, glowBoost ? 'glow' : 'jade');
  }

  // 3. Layered multi-petal carnivorous floral crown (in head-local space).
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

  // Outer ring: 7 massive broad recurved crimson-burgundy petals.
  for (let i = 0; i < 7; i++) {
    const angle = i * (Math.PI * 2 / 7);
    pushPetal(makePetal(
      angle,
      0.22,
      0.58 + petalFlare * 0.12,
      0.23,
      -0.06,
      0.24 - petalFlare * 0.09,
      0.20 + petalFlare * 0.24,
      0.15,
      0.034,
      'petal',
    ));
    const ux = Math.sin(angle), uy = Math.cos(angle);
    pushCapsule(
      headCapGroup,
      [ux * 0.56, uy * 0.56, -0.02],
      [ux * 0.72, uy * 0.72, -0.17 - petalFlare * 0.10],
      0.042, 0.009, 'thorn',
    );
  }

  // Inner ring: 5 lush steeper rose-magenta petals cupping the gaping maw.
  for (let i = 0; i < 5; i++) {
    const angle = i * (Math.PI * 2 / 5) + Math.PI / 5;
    pushPetal(makePetal(
      angle,
      0.19,
      0.42 + petalFlare * 0.09,
      0.175,
      0.04,
      0.25 - petalFlare * 0.05,
      0.11 + petalFlare * 0.16,
      0.20,
      0.028,
      'petal',
    ));
  }

  // 6 mossy pointed calyx sepals cradling the back of the floral head.
  for (let i = 0; i < 6; i++) {
    const angle = i * (Math.PI * 2 / 6) + Math.PI / 6;
    const ux = Math.sin(angle), uy = Math.cos(angle);
    pushCapsule(headCapGroup, [ux * 0.22, uy * 0.22, -0.15], [ux * 0.52, uy * 0.52, -0.32], 0.110, 0.068, 'moss');
    pushCapsule(headCapGroup, [ux * 0.52, uy * 0.52, -0.32], [ux * 0.66, uy * 0.66, -0.46], 0.066, 0.012, 'moss');
  }

  // Glowing pollen-stamen filaments emerging from the bioluminescent throat.
  for (const s of [-1, 0, 1]) {
    const sx = s * 0.10;
    const sy = s === 0 ? 0.08 : -0.02;
    pushCapsule(
      headCapGroup,
      [sx * 0.55, sy * 0.5, 0.05],
      [sx * 1.35, sy + 0.07, 0.25 + (glowBoost ? 0.05 : 0)],
      0.022, 0.036, glowBoost ? 'glow' : 'jade',
    );
  }

  // Compute tight overall world-space AABB for O(1) empty-space early-out.
  const headRadius = 1.08;
  const allMinX = Math.min(legGroup.minX, whipLeftGroup.minX, whipRightGroup.minX, spineGroup.minX, headX - headRadius, -0.46);
  const allMinY = Math.min(legGroup.minY, whipLeftGroup.minY, whipRightGroup.minY, spineGroup.minY, headY - headRadius, -0.72 + bob);
  const allMinZ = Math.min(legGroup.minZ, whipLeftGroup.minZ, whipRightGroup.minZ, spineGroup.minZ, headZ - headRadius, -0.62);
  const allMaxX = Math.max(legGroup.maxX, whipLeftGroup.maxX, whipRightGroup.maxX, spineGroup.maxX, headX + headRadius, 0.46);
  const allMaxY = Math.max(legGroup.maxY, whipLeftGroup.maxY, whipRightGroup.maxY, spineGroup.maxY, headY + headRadius, 0.35 + bob);
  const allMaxZ = Math.max(legGroup.maxZ, whipLeftGroup.maxZ, whipRightGroup.maxZ, spineGroup.maxZ, headZ + headRadius, 0.36);

  // Trunk & stalk tight AABB.
  const trunkMinX = Math.min(-0.46, headX - 0.32) - 0.16;
  const trunkMaxX = Math.max(0.46, headX + 0.32) + 0.16;
  const trunkMinY = -0.72 + bob - 0.16;
  const trunkMaxY = Math.max(0.18 + bob, headY + 0.22) + 0.16;
  const trunkMinZ = -0.62 - 0.16;
  const trunkMaxZ = Math.max(0.34, headZ + 0.12) + 0.16;

  const worldGroups = [legGroup, whipLeftGroup, whipRightGroup, spineGroup];
  const fangXs = [-0.25, -0.155, -0.058, 0.058, 0.155, 0.25];
  const res = { d: 0, mat: 'bark' };

  const evaluate: SdfEvaluator = (x, y, z) => {
    // O(1) whole-creature AABB early-out for empty space raymarch steps (strictly > hitEps).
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
    let mat = 'bark';

    // Smooth-blended trunk, root-belly, and curving muscular stalk (skipped when > 0.03 outside trunk AABB).
    const tx = x < trunkMinX ? trunkMinX - x : x > trunkMaxX ? x - trunkMaxX : 0;
    const ty = y < trunkMinY ? trunkMinY - y : y > trunkMaxY ? y - trunkMaxY : 0;
    const tz = z < trunkMinZ ? trunkMinZ - z : z > trunkMaxZ ? z - trunkMaxZ : 0;
    const trunkBoxD = (tx > 0 || ty > 0 || tz > 0) ? Math.sqrt(tx * tx + ty * ty + tz * tz) : 0;
    if (trunkBoxD <= 0.03) {
      const belly = sdEllipsoid(x, y, z, 0, -0.35 + bob, -0.14, 0.43, 0.34, 0.44);
      const stalkLow = sdCapsule(x, y, z, 0, -0.26 + bob, -0.14, headX * 0.45, 0.00 + bob, -0.16, 0.26, 0.21);
      const stalkHigh = sdCapsule(x, y, z, headX * 0.45, 0.00 + bob, -0.16, headX * 0.92, headY - 0.08, headZ - 0.18, 0.21, 0.24);
      d = smin(smin(belly, stalkLow, 0.15), stalkHigh, 0.15);
    } else {
      d = trunkBoxD;
    }

    // Grouped world-space capsules (legs, left whip, right whip, spine thorns).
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

    // Transform into head-local space for the floral crown, calyx, and gaping fanged maw.
    const dx = x - headX;
    const dy = y - headY;
    const dz = z - headZ;
    const headDist = Math.sqrt(dx * dx + dy * dy + dz * dz) - headRadius;
    if (headDist < d) {
      const hx = dx * yawCos - dz * yawSin;
      const rz0 = dx * yawSin + dz * yawCos;
      const hy = dy * pitchCos - rz0 * pitchSin;
      const hz = dy * pitchSin + rz0 * pitchCos;

      // Bulbous mossy calyx cup cradling the blossom.
      let hd = sdEllipsoid(hx, hy, hz, 0, -0.02, -0.14, 0.38, 0.34, 0.28);
      if (hd < d) { d = hd; mat = 'moss'; }

      // Deep abyssal throat & glowing toxic-amber/jade bioluminescent nectar core.
      hd = sdEllipsoid(hx, hy, hz, 0, 0, 0.05, 0.28, 0.23, 0.25);
      if (hd < d) { d = hd; mat = 'throat'; }
      hd = sdEllipsoid(hx, hy, hz, 0, -0.02, 0.14, 0.135, 0.105, 0.125);
      if (hd < d) { d = hd; mat = glowBoost ? 'glow' : 'jade'; }
      // Two eerie bioluminescent jade lure-eyes on the upper brow cleft.
      hd = sdEllipsoid(Math.abs(hx), hy, hz, 0.20, 0.21, 0.15, 0.062, 0.045, 0.052);
      if (hd < d) { d = hd; mat = glowBoost ? 'glow' : 'jade'; }

      // Sculpted layered petals (with group AABB check).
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

      // Head-local capsules (calyx sepals, petal rim thorns, glowing stamens).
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

      // Hinged upper & lower carnivorous jaws with deeply darkened inner cavity and bone-ivory fangs.
      if (hz > -0.20 && Math.abs(hx) < 0.52 && Math.abs(hy) < 0.58) {
        const jz0 = hz + 0.02;
        for (let jaw = 0; jaw < 2; jaw++) {
          const upper = jaw === 0;
          const cos = upper ? upperCos : lowerCos;
          const sin = upper ? upperSin : lowerSin;
          const jy = hy * cos - jz0 * sin;
          const jz = hy * sin + jz0 * cos;
          const side = upper ? 1 : -1;
          const bw = upper ? 0.36 : 0.33;
          const outer = sdEllipsoid(hx, jy, jz, 0, side * 0.08, 0.22, bw, 0.145, 0.32);
          // Deeper, wider inner hollow so the shadowed gullet behind the fangs pops sharply.
          const hollow = sdEllipsoid(hx, jy, jz, 0, -side * 0.05, 0.27, bw - 0.042, 0.150, 0.30);
          const jawD = Math.max(outer, -hollow);
          if (jawD < d) {
            d = jawD;
            const lip = Math.abs(jy - side * 0.014) < 0.044 && jz > 0.12;
            mat = -hollow > outer - 0.01 ? 'throat' : lip ? 'gum' : 'maw';
          }

          if (!upper) {
            const td = sdEllipsoid(hx, jy, jz, 0, -0.02, 0.28, 0.15, 0.042, 0.17);
            if (td < d) { d = td; mat = glowBoost ? 'glow' : 'gum'; }
          }

          // Serrated curved bone-ivory fangs along the jaw rim.
          if (jz > 0.20 && Math.abs(jy) < 0.23) {
            for (let fi = 0; fi < fangXs.length; fi++) {
              const fx = fangXs[fi];
              const fz = 0.51 - Math.abs(fx) * 0.52;
              const isCanine = fi === 0 || fi === fangXs.length - 1;
              const fangLen = isCanine ? 0.160 : 0.112 + (fi === 2 || fi === 3 ? 0.018 : 0);
              const fd = sdCapsule(
                hx, jy, jz,
                fx, side * 0.02, fz,
                fx * 0.86, -side * fangLen, fz - 0.042,
                isCanine ? 0.050 : 0.039, 0.008,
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

  const pack = build27Pack(MAW_PW, MAW_PH, 1.64, 1.64, palette, evaluate, (mat, light, x, y, z) => {
    if (mat === 'glow') {
      const pulse = glowBoost ? 0.18 : 0.06;
      const l = light + pulse + Math.sin(x * 16 + y * 14) * 0.06;
      return l > 0.62 ? 'glow2' : l > 0.32 ? 'glow1' : 'glow0';
    }
    if (mat === 'jade') {
      const pulse = glowBoost ? 0.16 : 0.05;
      const l = light + pulse + Math.cos(x * 14 - y * 12) * 0.06;
      return l > 0.64 ? 'jade2' : l > 0.34 ? 'jade1' : 'jade0';
    }
    if (mat === 'throat') {
      return light > 0.64 ? 'throat1' : 'throat0';
    }
    if (mat === 'gum') {
      return light > 0.54 ? 'gum1' : 'gum0';
    }
    if (mat === 'maw') {
      const ridge = Math.sin(x * 24 + y * 14) * 0.08;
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
      const majorVein = Math.abs(Math.sin(a * 7 + Math.sin(r * 13) * 0.22));
      const minorVein = Math.abs(Math.sin(a * 21 - r * 7.5));
      if (majorVein < 0.12 || (r > 0.32 && minorVein < 0.085)) {
        return light > 0.52 ? 'vein1' : 'vein0';
      }
      const grad = (r - 0.38) * 0.48;
      const l = light + grad + Math.cos(a * 14 + r * 10) * 0.05;
      return l > 0.84 ? 'petal4' : l > 0.64 ? 'petal3' : l > 0.44 ? 'petal2' : l > 0.24 ? 'petal1' : 'petal0';
    }
    if (mat === 'moss') {
      const dapple = Math.cos(x * 15 + z * 11) * Math.sin(y * 14 - z * 9);
      const l = light + dapple * 0.11;
      return l > 0.74 ? 'moss3' : l > 0.48 ? 'moss2' : l > 0.24 ? 'moss1' : 'moss0';
    }
    // Bark: vertical fibrous wood-grain ridges + mossy forest accents in lower crevices.
    const angle = Math.atan2(x, z);
    const ridge = Math.sin(angle * 13 + y * 4.5 + Math.sin(y * 11) * 0.85);
    if (y < -0.12 && ridge < -0.64 && light > 0.30) {
      return light > 0.58 ? 'moss2' : 'moss1';
    }
    const l = light + ridge * 0.13 + Math.cos(y * 16 + x * 9) * 0.04;
    return l > 0.74 ? 'bark3' : l > 0.50 ? 'bark2' : l > 0.26 ? 'bark1' : 'bark0';
  }, false, MAW_PW / MAW_SIZE, 320);

  cache.set(pose, pack);
  return pack;
}

export function getBrambleMawPosePack(pose: MawPose) {
  return registerAnimalSpritePack(buildMawPack(pose), {
    module: './BrambleMawSprites.ts', factory: 'getBrambleMawPosePack', args: [pose],
  }, buildMawPack);
}
