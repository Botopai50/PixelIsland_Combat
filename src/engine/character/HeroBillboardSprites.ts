import * as THREE from 'three';
import heroSheetUrl from './assets/hero-sprite-sheet.png';

/** Uniform texels per world meter across every hero billboard part (56 PPU). */
export const HERO_PPU = 56;

export interface BillboardPartMeta {
  /** World-space width in meters (`pixelWidth / HERO_PPU`). */
  width: number;
  /** World-space height in meters (`pixelHeight / HERO_PPU`). */
  height: number;
  /**
   * Normalized anchor point within the sprite (0..1):
   * anchorX = 0.5 is horizontally centered; anchorY = 0 is bottom, 1 is top.
   */
  anchorX: number;
  anchorY: number;
  /** Pixel dimensions of the source offscreen canvas. */
  pixelWidth: number;
  pixelHeight: number;
}

export interface EightWayTier {
  front: THREE.CanvasTexture;
  frontSide: THREE.CanvasTexture;
  side: THREE.CanvasTexture;
  backSide: THREE.CanvasTexture;
  back: THREE.CanvasTexture;
}

export interface DirectionalTextures {
  // Level tier (0°–35°)
  front: THREE.CanvasTexture;
  frontSide: THREE.CanvasTexture;
  side: THREE.CanvasTexture;
  backSide: THREE.CanvasTexture;
  back: THREE.CanvasTexture;
  // High-angle transition tier (35°–60° looking down)
  highFront: THREE.CanvasTexture;
  highSide: THREE.CanvasTexture;
  highBack: THREE.CanvasTexture;
  // Full overhead tier (60°–90°): character forward (+Z) = sprite top (row 0 / +Y)
  top: THREE.CanvasTexture;
}

export interface HeadTextures extends DirectionalTextures {
  /** Halfway looking down (~13°–33°): full 8 horizontal directions. */
  midHigh: EightWayTier;
  /** Looking down (~33°–57°): full 8 horizontal directions. */
  high: EightWayTier;
  /** Halfway looking up (~-13° to -33°): full 8 horizontal directions. */
  midLow: EightWayTier;
  /** Looking up (~-33° to -57°): full 8 horizontal directions. */
  low: EightWayTier;
  /** Full under-view (~-57° to -90°): character forward (+Z) = sprite top (row 0 / +Y). */
  bottom: THREE.CanvasTexture;
}
export type CoreTextures = DirectionalTextures;
export type ShinTextures = DirectionalTextures;

export interface BillboardPartTextures<T = THREE.CanvasTexture> {
  textures: T;
  meta: BillboardPartMeta;
}

export interface HeroSpriteSet {
  head: BillboardPartTextures<HeadTextures>;
  torso: BillboardPartTextures<CoreTextures>;
  pelvis: BillboardPartTextures<CoreTextures>;
  upperArm: BillboardPartTextures<THREE.CanvasTexture>;
  forearm: BillboardPartTextures<THREE.CanvasTexture>;
  hand: BillboardPartTextures<THREE.CanvasTexture>;
  thigh: BillboardPartTextures<THREE.CanvasTexture>;
  /** Unified lower leg + boot + foot (9 directional views) — eliminates ankle seams & depth slicing. */
  shin: BillboardPartTextures<ShinTextures>;
  /** Flat list of all generated textures for convenience/disposal. */
  allTextures: THREE.CanvasTexture[];
}

let heroSheet: HTMLImageElement | undefined;
let heroSheetLoad: Promise<void> | undefined;

export function loadHeroSpriteSheet(): Promise<void> {
  return heroSheetLoad ??= new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => {
      heroSheet = image;
      resolve();
    };
    image.onerror = () => reject(new Error('Could not load the hero sprite sheet'));
    image.src = heroSheetUrl;
  });
}

function makeMeta(
  pixelWidth: number,
  pixelHeight: number,
  anchorX: number,
  anchorY: number,
): BillboardPartMeta {
  return {
    width: pixelWidth / HERO_PPU,
    height: pixelHeight / HERO_PPU,
    anchorX,
    anchorY,
    pixelWidth,
    pixelHeight,
  };
}

/** Extracts the authored parts at their original resolution for the animated rig. */
export function createHeroSpriteSet(): HeroSpriteSet {
  const sheet = heroSheet;
  if (!sheet) throw new Error('The hero sprite sheet has not been loaded');
  const allTextures: THREE.CanvasTexture[] = [];

  const crop = (x: number, y: number, width: number, height: number): THREE.CanvasTexture => {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d')!;
    context.imageSmoothingEnabled = false;
    context.drawImage(sheet, x, y, width, height, 0, 0, width, height);
    const texture = new THREE.CanvasTexture(canvas);
    texture.magFilter = THREE.NearestFilter;
    texture.minFilter = THREE.NearestFilter;
    texture.generateMipmaps = false;
    texture.colorSpace = THREE.SRGBColorSpace;
    allTextures.push(texture);
    return texture;
  };

  // The horizontal slots are 32 pixels apart. Keep their transparent padding so the
  // attachment point stays in place when the camera picks another direction.
  const yawRow = (x: number, y: number, width: number, height: number, frontY = y): EightWayTier => ({
    front: crop(x, frontY, width, height),
    frontSide: crop(x + 32, y, width, height),
    side: crop(x + 64, y, width, height),
    backSide: crop(x + 96, y, width, height),
    back: crop(x + 128, y, width, height),
  });

  const highHead = yawRow(5, 40, 26, 26, 39);
  const head: BillboardPartTextures<HeadTextures> = {
    textures: {
      ...yawRow(5, 112, 26, 26),
      midHigh: yawRow(5, 76, 26, 26),
      high: highHead,
      midLow: yawRow(5, 148, 26, 26),
      low: yawRow(5, 184, 26, 26),
      highFront: highHead.front,
      highSide: highHead.side,
      highBack: highHead.back,
      top: crop(5, 7, 26, 26),
      bottom: crop(5, 224, 26, 26),
    },
    meta: makeMeta(26, 26, 0.5, 0.22),
  };

  const torso: BillboardPartTextures<CoreTextures> = {
    textures: {
      ...yawRow(5, 255, 26, 33),
      highFront: crop(5, 292, 26, 33),
      highSide: crop(37, 292, 26, 33),
      highBack: crop(69, 292, 26, 33),
      top: crop(101, 293, 26, 33),
    },
    meta: makeMeta(26, 33, 0.5, 0.46),
  };

  const pelvis: BillboardPartTextures<CoreTextures> = {
    textures: {
      ...yawRow(5, 335, 24, 18),
      highFront: crop(5, 371, 24, 18),
      highSide: crop(37, 371, 24, 18),
      highBack: crop(69, 371, 24, 18),
      top: crop(101, 371, 24, 18),
    },
    meta: makeMeta(24, 18, 0.5, 0.58),
  };

  const upperArm = { textures: crop(13, 476, 9, 22), meta: makeMeta(9, 22, 0.5, 0.5) };
  const forearm = { textures: crop(47, 481, 8, 16), meta: makeMeta(8, 16, 0.5, 0.5) };
  const hand = { textures: crop(77, 483, 10, 9), meta: makeMeta(10, 9, 0.5, 0.6) };
  const thigh = { textures: crop(107, 473, 13, 28), meta: makeMeta(13, 28, 0.5, 0.5) };

  const shin: BillboardPartTextures<ShinTextures> = {
    textures: {
      ...yawRow(8, 402, 20, 28),
      highFront: crop(8, 438, 20, 28),
      highSide: crop(40, 438, 20, 28),
      highBack: crop(72, 438, 20, 28),
      top: crop(104, 436, 20, 28),
    },
    meta: makeMeta(20, 28, 0.28, 0.5),
  };

  return { head, torso, pelvis, upperArm, forearm, hand, thigh, shin, allTextures };
}

/** Disposes all GPU textures allocated by `createHeroSpriteSet()`. */
export function disposeHeroSpriteSet(set: HeroSpriteSet): void {
  for (const tex of set.allTextures) {
    tex.dispose();
  }
}
