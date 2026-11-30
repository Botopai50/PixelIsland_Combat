import { build27Pack, sdCapsule, sdEllipsoid, type SdfEvaluator } from './Animals';
import { registerAnimalSpritePack } from './AnimalSpriteCache';

export const TRAVELER_IDLE = ['idle0', 'idle1', 'idle2'] as const;
export const TRAVELER_TALK = ['talk0', 'talk1', 'talk2'] as const;
const TRAVELER_TURN = ['turnRight0', 'turnRight1', 'turnRight2', 'turnRight3',
  'turnLeft0', 'turnLeft1', 'turnLeft2', 'turnLeft3'] as const;
export type TravelerPose = typeof TRAVELER_IDLE[number] | typeof TRAVELER_TALK[number] | typeof TRAVELER_TURN[number];
export const TRAVELER_PW = 66, TRAVELER_PH = 66;
export const TRAVELER_SIZE = 2.46, TRAVELER_CENTER = 1.04;

type Point = [number, number, number];
type Distance = (x: number, y: number, z: number) => number;
type Part = { min: Point; max: Point; distance: Distance; material: string };

const colors = {
  hair: [[30, 22, 25], [62, 41, 34], [106, 70, 44]],
  beard: [[35, 25, 28], [67, 45, 37], [104, 71, 51]],
  skin: [[150, 65, 40], [222, 126, 65], [255, 177, 103]],
  scarf: [[142, 68, 13], [221, 129, 15], [255, 193, 33]],
  linen: [[93, 74, 60], [168, 144, 103], [225, 202, 153]],
  leather: [[77, 43, 29], [125, 73, 43], [169, 109, 63]],
  boot: [[43, 29, 28], [94, 52, 29], [144, 84, 40]],
  teal: [[23, 41, 43], [42, 76, 74], [70, 111, 95]],
  roll: [[25, 55, 54], [50, 91, 78], [102, 140, 105]],
  metal: [[57, 53, 54], [120, 118, 106], [204, 201, 178]],
  rust: [[78, 46, 38], [144, 80, 49], [182, 110, 61]],
  rope: [[103, 72, 43], [177, 132, 68], [239, 202, 121]],
} satisfies Record<string, [Point, Point, Point]>;
const palette: Record<string, Point> = {
  k: [24, 20, 24], eyes: [255, 232, 198], pupil: [29, 21, 24],
};
for (const [name, shades] of Object.entries(colors)) {
  shades.forEach((color, i) => { palette[name + i] = color; });
}

const rawPacks = new Map<TravelerPose, ReturnType<typeof build27Pack>>();
const gamePacks = new Map<TravelerPose, ReturnType<typeof build27Pack>>();

export function buildTravelerPosePack(pose: TravelerPose) {
  const cached = rawPacks.get(pose);
  if (cached) return cached;

  const frame = Number(pose.at(-1));
  const talking = pose.startsWith('talk');
  const turnSide = pose.startsWith('turnRight') ? 1 : pose.startsWith('turnLeft') ? -1 : 0;
  const breathe = turnSide ? 0 : [0, .018, -.009][frame];
  const tilt = talking ? [.015, -.035, .022][frame] : 0;
  const gesture = talking ? [.045, .30, .14][frame] : 0;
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

  function panel(center: Point, size: Point, material: string, angle = 0, bevel = .022) {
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
        const bevelCorner = bevel * .32;
        return Math.max(u, v, w, (u + v) * .707 + bevelCorner,
          (u + w) * .707 + bevelCorner, (v + w) * .707 + bevelCorner) - bevel;
      },
    });
  }

  function yawParts(first: number, end: number, yaw: number, pivotZ: number) {
    if (!yaw) return;
    const c = Math.cos(yaw), s = Math.sin(yaw);
    for (let i = first; i < end; i++) {
      const { min, max, distance, material } = parts[i];
      const corners = [
        [min[0], min[2] - pivotZ], [min[0], max[2] - pivotZ],
        [max[0], min[2] - pivotZ], [max[0], max[2] - pivotZ],
      ];
      const xs = corners.map(([x, z]) => x * c + z * s);
      const zs = corners.map(([x, z]) => -x * s + z * c + pivotZ);
      parts[i] = {
        min: [Math.min(...xs), min[1], Math.min(...zs)],
        max: [Math.max(...xs), max[1], Math.max(...zs)],
        material,
        distance: (x, y, z) => distance(x * c - (z - pivotZ) * s, y, x * s + (z - pivotZ) * c + pivotZ),
      };
    }
  }

  // One leg takes the weight while the inside boot lifts and repositions.
  for (const side of [-1, 1]) {
    const x = side * .18;
    const step = side === turnSide ? [0, .8, 1, 0][frame] : 0;
    const lift = side === turnSide ? [0, .070, .033, 0][frame] : 0;
    const z = side * .095 + step * .092;
    limb([side * .13, -.19, 0], [x, -.51 + lift * .4, z], .134, .113, 'teal');
    limb([x, -.51 + lift * .4, z], [side * .20, -.78 + lift, z - .014], .109, .077, 'teal');
    panel([x, -.611 + lift, z + .100], [.075, .048, .020], 'linen', side * .22);
    panel([side * .201, -.810 + lift, z + .013], [.092, .093, .101], 'boot', side * .04);
    panel([side * .201, -.844 + lift, z + .114], [.092, .025, .017], 'leather');
    panel([side * .226, -.843 + lift, z + .139], [.028, .022, .01], 'metal', .15);
    panel([side * .204, -.930 + lift, z + .033], [.090, .077, .102], 'boot', side * .10);
    panel([side * .210, -.969 + lift, z + .174], [.087, .041, .060], 'boot', side * .035, .026);
    panel([side * .205, -.922 + lift, z + .110], [.090, .018, .018], 'leather', side * .13);
    panel([side * .207, -1.009, z + .089], [.104, .017, .158], 'hair', 0, .012);
  }

  const torsoParts = parts.length;
  // Túnica, cinto e alças do equipamento.
  const chest = .28 + breathe;
  ellipsoid([0, .106 + breathe, 0], [.276, .305, .175], 'linen');
  panel([0, -.048 + breathe, .055], [.193, .174, .143], 'linen', .06, .034);
  panel([.063, -.257, .166], [.145, .156, .045], 'linen', .22);
  panel([-.113, -.197, .184], [.045, .098, .041], 'scarf', -.16);
  panel([0, -.133, .069], [.229, .032, .157], 'leather', .035);
  panel([.012, -.130, .258], [.048, .037, .013], 'metal', .04, .012);
  panel([.012, -.131, .278], [.023, .014, .013], 'hair', .04, .008);
  limb([-.20, chest + .045, .177], [.166, -.119, .245], .040, .030, 'leather');
  limb([.212, chest + .09, .128], [.157, -.123, .170], .036, .027, 'leather');
  panel([.192, .235 + breathe, .183], [.041, .028, .009], 'metal', -.24, .01);
  panel([.209, -.191, .132], [.062, .085, .065], 'leather', .18);
  panel([.218, -.167, .204], [.050, .019, .009], 'boot', .18);

  // Mochila alta com rolo verde, cantil e panela pendurada de um lado.
  panel([-.067, .178 + breathe, -.241], [.223, .278, .127], 'leather', -.08, .043);
  panel([-.105, .282 + breathe, -.383], [.182, .129, .019], 'boot', -.10, .026);
  panel([-.104, .086 + breathe, -.382], [.134, .060, .019], 'boot', -.08, .025);
  for (const x of [-.213, .031]) {
    panel([x, .238 + breathe, -.426], [.020, .168, .011], 'leather', -.10, .009);
    panel([x - .004, .150 + breathe, -.453], [.028, .031, .010], 'metal', -.10, .008);
    panel([x - .004, .151 + breathe, -.467], [.014, .017, .010], 'hair', -.10, .004);
  }
  const rollY = .481 + breathe;
  limb([-.31, rollY, -.30], [.131, rollY + .043, -.30], .097, .099, 'roll');
  for (const x of [-.233, .056]) {
    panel([x, rollY + .015, -.298], [.018, .101, .090], 'leather', -.07, .015);
    panel([x, rollY + .017, -.197], [.022, .021, .009], 'metal', -.07, .005);
  }
  ellipsoid([-.402, rollY, -.30], [.019, .049, .050], 'teal');
  panel([-.299, .004, -.293], [.060, .096, .072], 'roll', -.14, .030);
  ellipsoid([-.326, .205 + breathe, -.324], [.039, .136, .127], 'metal');
  ellipsoid([-.363, .209 + breathe, -.324], [.021, .101, .098], 'hair');

  // Braçadeiras, ombreira e mão livre que gesticula durante a conversa.
  limb([-.257, chest, .007], [-.308, .101 + breathe, .025], .103, .085, 'linen');
  limb([-.307, .090 + breathe, .04], [-.382, -.103, .085], .078, .054, 'skin');
  limb([-.379, -.102, .086], [-.424, -.185, .112], .060, .050, 'leather');
  ellipsoid([-.436, -.203, .125], [.057, .076, .048], 'skin');
  const leftWrist: Point = [.381 - gesture * .19, -.081 + gesture, .085 + gesture * .77];
  limb([.244, chest + .02, 0], [.320, .128, .033], .105, .096, 'linen');
  panel([.265, chest + .041, .104], [.103, .086, .045], 'metal', .39, .039);
  panel([.295, chest - .016, .148], [.070, .023, .018], 'rust', .39, .015);
  ellipsoid([.219, chest + .043, .157], [.021, .022, .017], 'metal');
  limb([.320, .107, .038], leftWrist, .078, .051, 'skin');
  limb([leftWrist[0], leftWrist[1] + .04, leftWrist[2] - .01], leftWrist, .060, .062, 'leather');
  ellipsoid([leftWrist[0], leftWrist[1] - .045, leftWrist[2] + .018], [.054, .058, .044], 'skin');

  // Machado longo com lâmina larga e cabo enrolado em corda.
  limb([-.387, -.114, .097], [-.752, -.805, .227], .034, .036, 'leather');
  limb([-.503, -.362, .149], [-.583, -.525, .176], .048, .043, 'rope');
  panel([-.725, -.690, .206], [.085, .124, .041], 'rust', -.44, .020);
  panel([-.790, -.705, .231], [.065, .137, .039], 'metal', -.43, .022);
  panel([-.789, -.720, .275], [.022, .086, .008], 'rust', -.43, .009);
  panel([-.854, -.764, .253], [.022, .095, .026], 'metal', -.48, .016);

  // Lenço dobrado com uma ponta solta, pescoço, rosto e cabelo facetado.
  const scarfY = .36 + breathe;
  limb([-.214, scarfY + .023, .040], [.208, scarfY + .045, .043], .084, .070, 'scarf');
  limb([-.177, scarfY + .029, .115], [.185, scarfY - .101, .162], .061, .069, 'scarf');
  limb([.202, scarfY + .043, .130], [-.141, scarfY - .098, .170], .064, .041, 'scarf');
  panel([.122, scarfY - .190, .212], [.048, .118, .025], 'scarf', -.26 - tilt);
  panel([.065, scarfY - .242, .226], [.020, .068, .018], 'scarf', -.36 - tilt);

  const headParts = parts.length;
  const headY = .605 + breathe;
  const hx = tilt;
  limb([0, .349 + breathe, .021], [hx, headY - .089, .025], .073, .084, 'skin');
  ellipsoid([hx, headY, .047], [.137, .166, .116], 'skin');
  ellipsoid([hx, headY - .088, .112], [.128, .089, .099], 'beard');
  panel([hx, headY - .100, .180], [.064, .043, .028], 'beard', -.11, .020);
  ellipsoid([hx, headY - .023, .189], [.039, .044, .045], 'skin');
  for (const side of [-1, 1]) {
    ellipsoid([hx + side * .135, headY - .009, .049], [.032, .051, .036], 'skin');
    limb([hx + side * .106, headY + .016, .109], [hx + side * .114, headY - .065, .118], .036, .032, 'beard');
    panel([hx + side * .059, headY + .029, .152], [.021, .012, .013], 'eyes', side * .05, .009);
    panel([hx + side * .058 + .006, headY + .029, .190], [.011, .013, .008], 'pupil', 0, .004);
    panel([hx + side * .054, headY + .069, .151], [.036, .010, .013], 'hair', side * .20, .009);
  }
  if (talking && frame === 1) panel([hx, headY - .075, .211], [.042, .012, .010], 'pupil', -.06, .007);

  ellipsoid([hx, headY + .104, .007], [.162, .130, .139], 'hair');
  ellipsoid([hx, headY + .021, -.065], [.143, .113, .093], 'hair');
  for (const [x, y, z, ex, ey, ez] of [
    [-.096, .079, .074, -.183, .103, .098], [-.109, .142, .054, -.186, .194, .080],
    [-.067, .178, .035, -.108, .257, .046], [.000, .182, .036, .039, .265, .062],
    [.083, .155, .046, .147, .221, .050], [.113, .100, .069, .179, .113, .101],
    [-.047, .121, .094, -.017, .092, .144], [.069, .126, .086, .115, .081, .135],
  ]) {
    limb([hx + x, headY + y, z], [hx + ex, headY + ey, ez], .055, .009, 'hair');
  }

  yawParts(torsoParts, headParts, turnSide * [.06, .18, .24, .09][frame], 0);
  yawParts(headParts, parts.length, turnSide * [.27, .57, .41, .14][frame], .045);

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
  const extent = TRAVELER_SIZE / 2;
  const pack = build27Pack(TRAVELER_PW, TRAVELER_PH, extent, extent, palette, evaluate, (mat, shade, x, y, z) => {
    if (mat === 'eyes' || mat === 'pupil' || mat === 'k') return mat;
    const patch = Math.floor(x * 16 + z * 7) + 3 * Math.floor(y * 20 - z * 5);
    const grain = Math.sin(patch * 3.1);
    const light = shade + grain * .105;
    if (mat === 'metal' && grain > .91 && y > -.80 && z > 0) return light > .68 ? 'rust2' : 'rust1';
    if (mat === 'linen' && grain > .87 && y < -.22 && y > -.44 && z > .14) return 'scarf0';
    return mat + (light > .80 ? '2' : light > .44 ? '1' : '0');
  }, true, TRAVELER_PW / TRAVELER_SIZE, 320);
  rawPacks.set(pose, pack);
  return pack;
}

export function getTravelerPosePack(pose: TravelerPose) {
  const cached = gamePacks.get(pose);
  if (cached) return cached;
  const pack = registerAnimalSpritePack({ ...buildTravelerPosePack(pose) }, {
    module: './TravelerSprites.ts', factory: 'getTravelerPosePack', args: [pose], asymmetric: true,
  }, (next: TravelerPose) => ({ ...buildTravelerPosePack(next) }));
  gamePacks.set(pose, pack);
  return pack;
}
