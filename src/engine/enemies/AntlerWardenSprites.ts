import { build27Pack, type SdfEvaluator } from './Animals';
import { registerAnimalSpritePack } from './AnimalSpriteCache';

export const WARDEN_IDLE = ['idle0', 'idle1', 'idle2'] as const;
export const WARDEN_WALK = ['walk0', 'walk1', 'walk2', 'walk3', 'walk4', 'walk5'] as const;
export const WARDEN_SWEEP = ['sweep0', 'sweep1', 'sweep2', 'sweep3'] as const;
export const WARDEN_STOMP = ['stomp0', 'stomp1', 'stomp2', 'stomp3'] as const;
export const WARDEN_STONES = ['stones0', 'stones1', 'stones2', 'stones3'] as const;
export type WardenPose = typeof WARDEN_IDLE[number] | typeof WARDEN_WALK[number]
  | typeof WARDEN_SWEEP[number] | typeof WARDEN_STOMP[number] | typeof WARDEN_STONES[number];

export const WARDEN_PW = 65, WARDEN_PH = 65;
export const WARDEN_SIZE = 9.5, WARDEN_CENTER = 3.46;
const SIZE = WARDEN_SIZE * .25;

type Point = [number, number, number];

// Primitiva plana sem closures para raymarching rápido (0 = elipsoide, 1 = cápsula).
interface Prim {
  kind: 0 | 1;
  minX: number; minY: number; minZ: number;
  maxX: number; maxY: number; maxZ: number;
  ax: number; ay: number; az: number;
  // Para elipsoide: invRx, invRy, invRz, minR; para cápsula: bax, bay, baz, invBa2, rA, dR
  p0: number; p1: number; p2: number; p3: number;
  p4: number; p5: number;
  mat: string;
}

interface Region {
  minX: number; minY: number; minZ: number;
  maxX: number; maxY: number; maxZ: number;
  prims: Prim[];
}

// Paleta natural em 4 tons por material (fenda profunda -> sombra -> meio-tom -> aresta iluminada).
const tones = {
  bark: [[34, 24, 22], [64, 46, 38], [104, 80, 64], [152, 126, 102]],
  heartwood: [[56, 36, 26], [96, 64, 42], [144, 102, 66], [192, 146, 100]],
  moss: [[22, 44, 24], [40, 76, 36], [68, 118, 52], [116, 166, 74]],
  leaf: [[18, 40, 22], [36, 70, 32], [62, 108, 46], [106, 152, 68]],
  antler: [[58, 42, 34], [116, 90, 66], [176, 150, 114], [228, 212, 178]],
  mask: [[74, 60, 50], [132, 112, 90], [186, 166, 136], [232, 218, 190]],
  stone: [[38, 42, 44], [66, 72, 72], [102, 108, 104], [142, 148, 138]],
  cloak: [[48, 28, 26], [84, 46, 38], [124, 72, 54], [164, 104, 76]],
} satisfies Record<string, [Point, Point, Point, Point]>;

const palette: Record<string, Point> = {
  k: [20, 17, 20],
  cavity: [18, 15, 18],
  eye: [255, 222, 94],
  eyeBright: [255, 248, 178],
  core0: [24, 126, 86],
  core1: [74, 224, 146],
  core2: [206, 255, 172],
  blossom: [244, 210, 122],
  blossomGlow: [255, 240, 176],
};
for (const [name, shades] of Object.entries(tones)) {
  shades.forEach((rgb, i) => { palette[name + i] = rgb; });
}

const raw = new Map<WardenPose, ReturnType<typeof build27Pack>>();
const registered = new Map<WardenPose, ReturnType<typeof build27Pack>>();

const lerpPt = (a: Point, b: Point, t: number): Point => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];

function createRegion(): Region {
  return {
    minX: Infinity, minY: Infinity, minZ: Infinity,
    maxX: -Infinity, maxY: -Infinity, maxZ: -Infinity,
    prims: [],
  };
}

function pushPrim(r: Region, p: Prim) {
  r.prims.push(p);
  if (p.minX < r.minX) r.minX = p.minX;
  if (p.minY < r.minY) r.minY = p.minY;
  if (p.minZ < r.minZ) r.minZ = p.minZ;
  if (p.maxX > r.maxX) r.maxX = p.maxX;
  if (p.maxY > r.maxY) r.maxY = p.maxY;
  if (p.maxZ > r.maxZ) r.maxZ = p.maxZ;
}

export function buildAntlerWardenPosePack(pose: WardenPose) {
  const cached = raw.get(pose);
  if (cached) return cached;

  const frame = Number(pose.at(-1));
  const walking = pose.startsWith('walk');
  const sweep = pose.startsWith('sweep');
  const stomp = pose.startsWith('stomp');
  const stones = pose.startsWith('stones');
  const stride = walking ? frame * Math.PI / 3 : 0;

  // Movimento de corpo expressivo por animação, mantendo pés ancorados e galhadas sem recorte.
  const bodyY = walking ? Math.cos(stride * 2) * .028
    : sweep ? [0, -.09, -.20, -.09][frame]
    : stomp ? [-.07, .15, -.25, -.08][frame]
    : stones ? [-.06, .09, .01, -.06][frame]
    : [0, .024, -.020][frame];

  const leanX = sweep ? [-.06, -.20, .28, .12][frame]
    : stones ? [0, -.05, .04, 0][frame]
    : walking ? Math.sin(stride) * .045 : 0;

  const lurchZ = sweep ? [.02, -.04, .30, .12][frame]
    : stomp ? [.03, -.10, .20, .06][frame]
    : stones ? [-.02, -.08, .16, .04][frame] : 0;

  const twist = sweep ? [-.10, -.42, .48, .18][frame]
    : walking ? Math.sin(stride) * .11
    : stones ? [0, -.06, .08, 0][frame] : 0;
  const ct = Math.cos(twist), st = Math.sin(twist);

  const jaw = stomp ? [.02, .14, .12, .04][frame]
    : stones ? [.03, .13, .10, .04][frame]
    : sweep ? [.02, .07, .12, .04][frame] : .026;

  const powerFlare = (stomp && (frame === 1 || frame === 2))
    || (stones && (frame === 1 || frame === 2))
    || (sweep && frame === 2);

  // 5 sub-regiões com AABBs próprios para poda espacial rápida durante o raymarching.
  const rTorso = createRegion();
  const rLegs = createRegion();
  const rLeftArm = createRegion();
  const rRightArm = createRegion();
  const rHead = createRegion();
  let active = rTorso;

  const torso = ([x, y, z]: Point): Point => {
    const rx = x * ct + z * st;
    const rz = -x * st + z * ct;
    return [
      rx + leanX * (y + .30),
      y + bodyY,
      rz + lurchZ * (y + .55),
    ];
  };

  function oval([cx, cy, cz]: Point, [rx, ry, rz]: Point, mat: string) {
    pushPrim(active, {
      kind: 0,
      minX: cx - rx, minY: cy - ry, minZ: cz - rz,
      maxX: cx + rx, maxY: cy + ry, maxZ: cz + rz,
      ax: cx, ay: cy, az: cz,
      p0: 1 / rx, p1: 1 / ry, p2: 1 / rz, p3: Math.min(rx, ry, rz),
      p4: 0, p5: 0,
      mat,
    });
  }

  function branch(a: Point, b: Point, ra: number, rb: number, mat: string) {
    const r = ra > rb ? ra : rb;
    const bax = b[0] - a[0], bay = b[1] - a[1], baz = b[2] - a[2];
    const ba2 = bax * bax + bay * bay + baz * baz;
    pushPrim(active, {
      kind: 1,
      minX: (a[0] < b[0] ? a[0] : b[0]) - r,
      minY: (a[1] < b[1] ? a[1] : b[1]) - r,
      minZ: (a[2] < b[2] ? a[2] : b[2]) - r,
      maxX: (a[0] > b[0] ? a[0] : b[0]) + r,
      maxY: (a[1] > b[1] ? a[1] : b[1]) + r,
      maxZ: (a[2] > b[2] ? a[2] : b[2]) + r,
      ax: a[0], ay: a[1], az: a[2],
      p0: bax, p1: bay, p2: baz, p3: 1 / (ba2 || 1),
      p4: ra, p5: rb - ra,
      mat,
    });
  }

  function curve(pts: Point[], radii: number[], mat: string) {
    for (let i = 1; i < pts.length; i++) {
      branch(pts[i - 1], pts[i], radii[i - 1], radii[i], mat);
    }
  }

  function blade(a: Point, tip: Point, width: number, mat: string, tipR = .014) {
    const mid = lerpPt(a, tip, .38);
    branch(a, mid, width * .56, width, mat);
    branch(mid, tip, width, tipR, mat);
  }

  // ── 1. TORSO ANCIÃO: TRONCO ESCULPIDO, COSTELAS DE CASCA E NÚCLEO ESPIRITUAL RÚNICO ──
  active = rTorso;
  oval(torso([0, -.42, -.06]), [.40, .28, .31], 'stone');
  oval(torso([0, -.36, -.10]), [.36, .24, .29], 'bark');
  branch(torso([0, -.32, -.09]), torso([0, .48, -.10]), .28, .48, 'bark');
  oval(torso([0, .46, -.08]), [.62, .38, .38], 'bark');
  oval(torso([0, .68, -.23]), [.42, .35, .32], 'bark');
  oval(torso([0, .75, -.28]), [.36, .24, .25], 'moss');
  oval(torso([0, .58, -.34]), [.26, .26, .20], 'stone');

  // Cavidade peitoral oca + coração espiritual esmeralda/âmbar pulsante
  oval(torso([0, .24, .18]), [.21, .27, .14], 'cavity');
  oval(torso([0, .26, .22]), [.13, .17, .11], powerFlare ? 'core2' : 'core1');
  oval(torso([0, .26, .25]), [.075, .10, .08], 'core2');
  branch(torso([0, .42, .24]), torso([0, -.06, .24]), .028, .018, powerFlare ? 'core2' : 'core1');
  branch(torso([-.09, .30, .24]), torso([-.15, .14, .21]), .022, .014, 'core0');
  branch(torso([.09, .30, .24]), torso([.15, .14, .21]), .022, .014, 'core0');

  // Placas de costelas de casca/cerne curvando sobre o núcleo espiritual
  for (const side of [-1, 1]) {
    for (let rib = 0; rib < 4; rib++) {
      const y = .56 - rib * .165;
      const w = .088 - rib * .010;
      const start = torso([side * (.56 - rib * .065), y + .06, .06 - rib * .01]);
      const end = torso([side * (.14 - rib * .01), y - .12, .27 - rib * .022]);
      blade(start, end, w, rib % 2 === 0 ? 'bark' : 'heartwood', .022);
    }
    branch(torso([side * .18, .58, .18]), torso([side * .60, .54, .02]), .11, .14, 'heartwood');
    branch(torso([side * .24, .68, -.32]), torso([side * .18, -.16, -.28]), .12, .085, 'bark');
  }
  oval(torso([0, -.12, .22]), [.13, .16, .095], 'stone');
  oval(torso([0, -.12, .275]), [.045, .065, .035], powerFlare ? 'core2' : 'core1');

  // Cinturão de guardião e manto esfarrapado
  branch(torso([-.38, -.41, .18]), torso([.38, -.39, .18]), .082, .078, 'cloak');
  branch(torso([-.33, -.42, -.17]), torso([.33, -.42, -.17]), .084, .080, 'cloak');
  oval(torso([0, -.43, .26]), [.13, .11, .08], 'stone');
  oval(torso([0, -.43, .31]), [.045, .045, .03], 'core1');
  const sway = walking ? Math.sin(stride) * .10 : leanX * .45;
  blade(torso([.06, -.46, .24]), [.11 + sway, -1.24 + bodyY, .32 + lurchZ * .6], .145, 'cloak');
  blade(torso([-.11, -.47, .23]), [-.15 + sway * .8, -1.06 + bodyY, .30 + lurchZ * .5], .12, 'cloak');
  blade(torso([.02, -.42, -.24]), [-.08 + sway * .5, -1.16 + bodyY, -.33], .155, 'cloak');

  // ── 2. PERNAS-PILAR ENRAIZADAS E PÉS DE RAÍZES ESPALHADAS ──
  active = rLegs;
  for (const side of [-1, 1]) {
    const s = walking ? Math.sin(stride + (side < 0 ? 0 : Math.PI)) : 0;
    const stompLift = stomp && frame === 1 && side < 0 ? .30 : 0;
    const stompWide = stomp && frame === 2 ? .15 : 0;
    const knee: Point = [
      side * (.44 + stompWide),
      -.92 + .07 * s + stompLift * .75,
      .18 + s * .15 + stompLift * .20,
    ];
    const foot: Point = [
      side * (.55 + stompWide * .65),
      -1.59 + Math.max(0, s) * .22 + stompLift,
      -.02 + s * .34 + stompLift * .18,
    ];
    branch(torso([side * .24, -.44, -.06]), knee, .25, .195, 'bark');
    oval([knee[0] + side * .02, knee[1] + .04, knee[2] + .12], [.14, .14, .12], 'stone');
    oval([knee[0] + side * .03, knee[1] + .12, knee[2] + .10], [.11, .075, .09], 'moss');
    branch(knee, foot, .19, .145, 'bark');
    blade([knee[0] + side * .02, knee[1] - .02, knee[2] + .11],
      [foot[0], foot[1] + .14, foot[2] + .10], .11, 'heartwood');
    oval([foot[0], foot[1] + .02, foot[2] + .04], [.18, .12, .22], 'bark');
    oval([foot[0], foot[1] + .08, foot[2] + .02], [.16, .08, .18], 'moss');
    for (const [tx, tz] of [[-.14, .26], [-.04, .32], [.07, .31], [.16, .22]] as const) {
      branch(
        [foot[0] + tx * .75, foot[1] - .01, foot[2] + .06],
        [foot[0] + tx * 1.25, foot[1] - .105, foot[2] + tz],
        .062, .024, 'heartwood',
      );
    }
    branch([foot[0], foot[1] - .01, foot[2] - .06], [foot[0] + side * .04, foot[1] - .10, foot[2] - .26], .065, .026, 'bark');
    blade(torso([side * .29, -.42, .04]), [side * .55, -.94 + s * .05, .06 + s * .09], .135, 'leaf');
  }

  // ── 3. OMBROS MUSGOSOS E BRAÇOS ASSIMÉTRICOS (CLAVA DE RAIZ VIVA + MANOPLA DE PEDRA) ──
  for (const side of [-1, 1]) {
    const isWeaponArm = side > 0;
    active = isWeaponArm ? rRightArm : rLeftArm;
    const k = side < 0 ? 0 : Math.PI;
    const pendulum = walking ? Math.sin(stride + k) * .20 : 0;

    let elbow: Point = [side * .88, -.02, -.04 + pendulum * .45];
    let hand: Point = [side * 1.02, -.68, .14 + pendulum];

    if (sweep) {
      if (isWeaponArm) {
        elbow = [[.88, -.02, -.02], [1.14, .18, -.32], [.62, .06, .86], [.64, -.08, .48]][frame] as Point;
        hand = [[1.04, -.64, .16], [1.34, .06, -.54], [-.44, -.24, 1.22], [.08, -.58, .66]][frame] as Point;
      } else {
        elbow = [[-.88, -.02, .02], [-.76, .08, .36], [-1.06, .04, -.24], [-.92, -.04, -.06]][frame] as Point;
        hand = [[-1.02, -.64, .18], [-.72, -.26, .68], [-1.22, -.48, -.32], [-1.04, -.60, .10]][frame] as Point;
      }
    } else if (stomp) {
      const up = [.08, .72, -.22, .12][frame];
      elbow = [side * (.96 + Math.max(0, up) * .12), .02 + up * .66, .04 + Math.max(0, up) * .32];
      hand = [side * (.96 + Math.max(0, up) * .22), -.68 + up * 1.62, .16 + Math.max(0, up) * .54];
    } else if (stones) {
      const up = [.16, .74, .28, .08][frame];
      const fwd = [0, .18, .68, .22][frame];
      elbow = [side * (.98 + Math.max(0, up) * .14), .02 + up * .62, .04 + fwd * .45];
      hand = [side * (1.02 + Math.max(0, up) * .18), -.62 + up * 1.48, .18 + fwd * .92];
    }

    const shoulder = torso([side * .60, .54, -.04]);
    const el = torso(elbow);
    const ha = torso(hand);

    oval(torso([side * .64, .60, -.06]), [.26, .22, .25], 'bark');
    oval(torso([side * .68, .69, -.05]), [.24, .13, .23], 'moss');
    if (!isWeaponArm) {
      oval(torso([side * .74, .62, .06]), [.17, .17, .18], 'stone');
      oval(torso([side * .76, .72, .05]), [.14, .08, .14], 'moss');
    }

    branch(shoulder, el, .24, .165, 'bark');
    branch(el, ha, .20, isWeaponArm ? .16 : .17, 'bark');
    blade([el[0] + side * .08, el[1] + .10, el[2] + .06],
      [ha[0] + side * .04, ha[1] + .10, ha[2] + .08], .125, 'heartwood');
    blade([el[0] + side * .06, el[1] + .08, el[2] - .06],
      [el[0] + side * .24, el[1] + .30, el[2] - .12], .10, 'leaf');

    for (let i = 0; i < 4; i++) {
      const z = .14 - i * .15;
      blade(
        torso([side * (.30 + i * .03), .78 - i * .025, z]),
        torso([side * (.92 - i * .04), .34 - i * .05, z + .14]),
        .145, i % 2 === 0 ? 'moss' : 'leaf',
      );
    }
    blade(torso([side * .25, .78, -.28]), torso([side * .42, .16, -.54]), .16, 'moss');
    blade(torso([side * .09, .80, -.32]), torso([side * .12, .08, -.58]), .14, 'leaf');

    if (isWeaponArm) {
      // ── BRAÇO DIREITO: PUNHO ENRAIZADO + CLAVA-TRONCO DE RAIZ VIVA COM RUNA ──
      oval(ha, [.18, .17, .16], 'bark');
      let dx = ha[0] - el[0], dy = ha[1] - el[1], dz = ha[2] - el[2];
      if (sweep && frame === 1) { dx = .38; dy = .52; dz = -.76; }
      else if (sweep && frame === 2) { dx = -.74; dy = -.10; dz = .66; }
      else if (stomp && frame === 1) { dx = -.24; dy = .72; dz = .45; }
      else if (stomp && frame === 2) { dx = .08; dy = -.78; dz = .62; }
      else if (stones && frame === 1) { dx = .28; dy = .82; dz = .22; }
      else { dx = dx * .55 + .18; dy = dy * .55 - .48; dz = dz * .55 + .58; }
      const len = Math.hypot(dx, dy, dz) || 1;
      dx /= len; dy /= len; dz /= len;

      const wrist = lerpPt(el, ha, .72);
      const butt: Point = [ha[0] - dx * .22, ha[1] - dy * .22, ha[2] - dz * .22];
      const midClub: Point = [ha[0] + dx * .38, ha[1] + dy * .38, ha[2] + dz * .38];
      const headClub: Point = [ha[0] + dx * .74, ha[1] + dy * .74, ha[2] + dz * .74];
      const tipClub: Point = [ha[0] + dx * .96, ha[1] + dy * .96, ha[2] + dz * .96];

      // Ponte de raízes grossas ligando solidamente o antebraço e punho ao cabo da clava
      branch(wrist, midClub, .145, .135, 'bark');
      branch(butt, midClub, .115, .145, 'heartwood');
      branch(midClub, headClub, .150, .225, 'bark');
      branch(headClub, tipClub, .210, .048, 'heartwood');
      // Pedra rúnica cravada na cabeça da clava + musgo e esporões de galho
      oval(headClub, [.165, .165, .165], 'stone');
      oval([headClub[0] + dx * .04, headClub[1] + .06, headClub[2] + .09], [.075, .075, .075], powerFlare ? 'core2' : 'core1');
      oval([midClub[0], midClub[1] + .09, midClub[2]], [.13, .09, .13], 'moss');
      branch(headClub, [headClub[0] + .18, headClub[1] + .22, headClub[2] + .10], .068, .016, 'heartwood');
      branch(headClub, [headClub[0] - .16, headClub[1] - .14, headClub[2] + .16], .064, .016, 'heartwood');
    } else {
      // ── BRAÇO ESQUERDO: MANOPLA-ESCUDO DE PEDRA MUSGOSA E GARRAS DE RAIZ ──
      const shieldMid = lerpPt(el, ha, .58);
      oval([shieldMid[0] - .11, shieldMid[1] + .02, shieldMid[2] + .06], [.15, .25, .19], 'stone');
      oval([shieldMid[0] - .14, shieldMid[1] + .14, shieldMid[2] + .05], [.12, .11, .15], 'moss');
      oval([shieldMid[0] - .18, shieldMid[1] + .02, shieldMid[2] + .12], [.045, .085, .045], powerFlare ? 'core2' : 'core1');

      oval(ha, [.17, .16, .13], 'stone');
      const raised = (stomp || stones) && frame === 1;
      const fDir = raised ? 1 : -1;
      for (const i of [-1, 0, 1]) {
        const base: Point = [ha[0] + i * .095, ha[1] + .08 * fDir, ha[2] + .04];
        const bend: Point = [base[0] + i * .065, base[1] + fDir * (.18 - Math.abs(i) * .025), base[2] + .08];
        const hook: Point = [bend[0] - i * .025, bend[1] + fDir * .10, bend[2] + .13];
        branch(base, bend, .058, .046, 'bark');
        branch(bend, hook, .046, .012, 'antler');
      }
      branch([ha[0] + .11, ha[1] + .02, ha[2] + .05],
        [ha[0] + .22, ha[1] + .12 * fDir, ha[2] + .16], .062, .024, 'bark');
    }
  }

  // ── 4. CABEÇA: MÁSCARA DE CRÂNIO-CERVO ANCIÃO, OLHOS ARDENDO E GALHADAS MAJESTOSAS ──
  active = rHead;
  const headPitch = stomp && frame === 1 ? .06 : stones && frame === 1 ? .08 : 0;
  const head = ([x, y, z]: Point): Point => torso([x, y + headPitch, z + .04]);

  branch(torso([0, .62, -.02]), head([0, .92, .14]), .22, .20, 'bark');
  oval(head([0, .90, .13]), [.29, .30, .27], 'bark');
  oval(head([0, 1.09, .08]), [.27, .16, .24], 'moss');

  oval(head([0, 1.03, .34]), [.24, .21, .19], 'mask');
  blade(head([0, 1.07, .46]), head([0, .74, .64]), .095, 'mask', .036);
  oval(head([0, .77, .48]), [.14, .18, .11], 'cavity');
  oval(head([0, .65 - jaw, .51]), [.12, .065, .13], 'mask');
  oval(head([0, 1.12, .49]), [.036, .055, .028], powerFlare ? 'core2' : 'core1');

  const eyeMat = powerFlare ? 'eyeBright' : 'eye';
  const blossomMat = powerFlare ? 'blossomGlow' : 'blossom';

  for (const side of [-1, 1]) {
    branch(head([side * .05, 1.05, .52]), head([side * .25, 1.09, .41]), .048, .058, 'bark');
    oval(head([side * .135, .95, .49]), [.092, .078, .062], 'cavity');
    oval(head([side * .142, .95, .545]), [.034, .026, .022], eyeMat);
    blade(head([side * .23, 1.06, .37]), head([side * .07, .74, .57]), .082, 'mask', .022);
    blade(head([side * .185, .88, .41]), head([side * .14, .66, .48]), .055, 'heartwood', .018);

    const asym = side > 0 ? 1.04 : .96;
    const tilt = side > 0 ? .04 : -.03;
    const p0 = head([side * .15, 1.14, .22]);
    const p1 = head([side * .38 * asym, 1.32 + tilt, .18]);
    const p2 = head([side * .70 * asym, 1.46 + tilt, .11]);
    const p3 = head([side * .98 * asym, 1.50 + tilt * .5, .04]);
    const p4 = head([side * 1.18 * asym, 1.68, -.02]);
    const p5 = head([side * 1.14 * asym, 1.94, -.06]);

    branch(p0, p1, .125, .102, 'bark');
    curve([p1, p2, p3, p4, p5], [.100, .086, .074, .056, .014], 'antler');

    branch(p1, head([side * .42 * asym, 1.56, .42]), .066, .014, 'antler');
    branch(p1, head([side * .32, 1.72, .14]), .072, .014, 'antler');
    const midFork = head([side * .76 * asym, 1.74, .03]);
    branch(p2, midFork, .074, .052, 'antler');
    branch(midFork, head([side * .64 * asym, 1.96, -.02]), .052, .012, 'antler');
    branch(midFork, head([side * .92 * asym, 1.90, .08]), .044, .012, 'antler');
    branch(p3, head([side * 1.12 * asym, 1.72, -.24]), .055, .014, 'antler');
    branch(p4, head([side * 1.32 * asym, 1.80, .06]), .042, .012, 'antler');

    blade(p2, [p2[0] + side * .02, p2[1] - .34, p2[2] + .02], .068, 'moss', .016);
    blade(p3, [p3[0] - side * .02, p3[1] - .26, p3[2] + .02], .055, 'leaf', .014);
    oval([p2[0] + side * .02, p2[1] - .16, p2[2] + .05], [.048, .048, .042], blossomMat);
    oval([midFork[0] - side * .02, midFork[1] - .06, midFork[2] + .05], [.042, .042, .038], blossomMat);
  }

  // AABB global de toda a criatura para salto imediato em espaço vazio.
  const regions = [rTorso, rHead, rRightArm, rLeftArm, rLegs];
  let gMinX = Infinity, gMinY = Infinity, gMinZ = Infinity;
  let gMaxX = -Infinity, gMaxY = -Infinity, gMaxZ = -Infinity;
  for (let i = 0; i < regions.length; i++) {
    const r = regions[i];
    if (r.minX < gMinX) gMinX = r.minX;
    if (r.minY < gMinY) gMinY = r.minY;
    if (r.minZ < gMinZ) gMinZ = r.minZ;
    if (r.maxX > gMaxX) gMaxX = r.maxX;
    if (r.maxY > gMaxY) gMaxY = r.maxY;
    if (r.maxZ > gMaxZ) gMaxZ = r.maxZ;
  }

  const out = { d: Infinity, mat: 'k' };

  const evaluate: SdfEvaluator = (x, y, z) => {
    // 1. Poda global por distância exata à caixa envolvente
    const ox = x < gMinX ? gMinX - x : x > gMaxX ? x - gMaxX : 0;
    const oy = y < gMinY ? gMinY - y : y > gMaxY ? y - gMaxY : 0;
    const oz = z < gMinZ ? gMinZ - z : z > gMaxZ ? z - gMaxZ : 0;
    if (ox > 0 || oy > 0 || oz > 0) {
      const gd = Math.sqrt(ox * ox + oy * oy + oz * oz);
      if (gd > .025) {
        out.d = gd;
        out.mat = 'k';
        return out;
      }
    }

    let d = Infinity;
    let mat = 'k';

    // 2. Poda por sub-região + avaliação inline sem closures
    for (let ri = 0; ri < regions.length; ri++) {
      const reg = regions[ri];
      const rx0 = reg.minX - x, rx1 = x - reg.maxX;
      const ry0 = reg.minY - y, ry1 = y - reg.maxY;
      const rz0 = reg.minZ - z, rz1 = z - reg.maxZ;
      const rbx = rx0 > rx1 ? rx0 : rx1;
      const rby = ry0 > ry1 ? ry0 : ry1;
      const rbz = rz0 > rz1 ? rz0 : rz1;
      const rb = rbx > rby ? (rbx > rbz ? rbx : rbz) : (rby > rbz ? rby : rbz);
      if (rb > 0 && rb >= d) continue;

      const prims = reg.prims;
      for (let pi = 0; pi < prims.length; pi++) {
        const p = prims[pi];
        const px0 = p.minX - x, px1 = x - p.maxX;
        const py0 = p.minY - y, py1 = y - p.maxY;
        const pz0 = p.minZ - z, pz1 = z - p.maxZ;
        const pbx = px0 > px1 ? px0 : px1;
        const pby = py0 > py1 ? py0 : py1;
        const pbz = pz0 > pz1 ? pz0 : pz1;
        const pb = pbx > pby ? (pbx > pbz ? pbx : pbz) : (pby > pbz ? pby : pbz);
        if (pb > 0 && pb >= d) continue;

        let next: number;
        if (p.kind === 1) {
          const pax = x - p.ax, pay = y - p.ay, paz = z - p.az;
          let h = (pax * p.p0 + pay * p.p1 + paz * p.p2) * p.p3;
          if (h < 0) h = 0; else if (h > 1) h = 1;
          const dx = pax - p.p0 * h, dy = pay - p.p1 * h, dz = paz - p.p2 * h;
          next = Math.sqrt(dx * dx + dy * dy + dz * dz) - (p.p4 + p.p5 * h);
        } else {
          const ex = (x - p.ax) * p.p0, ey = (y - p.ay) * p.p1, ez = (z - p.az) * p.p2;
          const k0 = Math.sqrt(ex * ex + ey * ey + ez * ez);
          if (k0 < 1e-6) {
            next = -p.p3;
          } else {
            const a = ex * p.p0, b = ey * p.p1, c = ez * p.p2;
            next = (k0 * (k0 - 1)) / Math.sqrt(a * a + b * b + c * c);
          }
        }
        if (next < d) {
          d = next;
          mat = p.mat;
        }
      }
    }

    out.d = d;
    out.mat = mat;
    return out;
  };

  const pack = build27Pack(WARDEN_PW, WARDEN_PH, SIZE, SIZE, palette, evaluate, (mat, shade, x, y, z) => {
    if (!(mat in tones)) return mat;

    // Textura procedural por material para realismo de casca, musgo, pedra e galhada.
    let grain = 0;
    if (mat === 'bark' || mat === 'heartwood') {
      const furrow = Math.sin(x * 26 + Math.sin(y * 7) * 1.6) * .55 + Math.sin(z * 24 + y * 5) * .45;
      grain = furrow * .135;
    } else if (mat === 'moss' || mat === 'leaf') {
      const tuft = Math.sin(Math.floor(x * 18) * 12.7 + Math.floor(y * 18) * 7.3 + Math.floor(z * 18) * 5.1);
      grain = tuft * .115;
    } else if (mat === 'stone') {
      const speckle = Math.sin(Math.floor(x * 20) * 15.1 + Math.floor(y * 16) * 9.7 + Math.floor(z * 20) * 6.3);
      grain = speckle * .095;
    } else if (mat === 'antler') {
      const heightTint = Math.max(-.14, Math.min(.16, (y - 1.48) * .28));
      const ridge = Math.sin(x * 19 + z * 19) * .06;
      grain = heightTint + ridge;
    } else {
      const weave = Math.sin(Math.floor(x * 16 + y * 10) * 9 + Math.floor(z * 14 - y * 14) * 5);
      grain = weave * .085;
    }

    const light = shade + grain;
    return mat + (light > .80 ? '3' : light > .55 ? '2' : light > .30 ? '1' : '0');
  }, true, WARDEN_PW / WARDEN_SIZE, 256);

  raw.set(pose, pack);
  return pack;
}

export function getAntlerWardenPosePack(pose: WardenPose) {
  const cached = registered.get(pose);
  if (cached) return cached;
  const pack = registerAnimalSpritePack({ ...buildAntlerWardenPosePack(pose) }, {
    module: './AntlerWardenSprites.ts', factory: 'getAntlerWardenPosePack', args: [pose], asymmetric: true,
  });
  registered.set(pose, pack);
  return pack;
}
