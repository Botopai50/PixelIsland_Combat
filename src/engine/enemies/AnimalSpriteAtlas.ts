import { ANIMAL_ATLAS_HEADER_BYTES, ANIMAL_ATLAS_TOP, ANIMAL_ATLAS_BOTTOM, animalAtlasDirectionCount, animalAtlasFolder } from './AnimalSpriteAtlasLayout';
import type { SpritePixels, SpriteRecipe } from './AnimalSpriteCache';
import { ANIMAL_SPRITE_POSES } from './AnimalSpritePoses';
import { downloadAnimalSpriteAtlas } from './AnimalSpriteAtlasDownload';

const MAX_ATLAS_BYTES = 96 * 1024 * 1024;
// Loading and expanding several atlases in a burst stalls the first gameplay frames.
const ATLAS_START_INTERVAL_MS = 75;
const pending = new Map<string, Promise<Uint8Array | null>>();
const decoded = new Map<string, Uint8Array>();
const unavailable = new Set<string>();
const loadQueue: { path: string; background: boolean; start: () => void }[] = [];
let loadingAtlas = false;
let nextLoadTime = 0;
let loadTimer: ReturnType<typeof setTimeout> | undefined;
let decodedBytes = 0;
let decodeWorker: Worker | null | undefined;
let finishDownload: ((buffer: ArrayBuffer | null | undefined) => void) | undefined;

function stopDecodeWorker() {
  decodeWorker?.terminate();
  decodeWorker = null;
  finishDownload?.(undefined);
  finishDownload = undefined;
}

async function readAtlasBuffer(url: string) {
  if (decodeWorker === undefined) {
    try {
      decodeWorker = new Worker(new URL('./AnimalSpriteAtlasWorker.ts', import.meta.url), { type: 'module' });
      decodeWorker.onmessage = ({ data }: MessageEvent<{ buffer: ArrayBuffer | null }>) => {
        const finish = finishDownload;
        finishDownload = undefined;
        finish?.(data.buffer);
      };
      decodeWorker.onerror = stopDecodeWorker;
      decodeWorker.onmessageerror = stopDecodeWorker;
    } catch {
      decodeWorker = null;
    }
  }
  if (decodeWorker) {
    // The queue runs one atlas at a time. Transfer its buffer without copying it.
    const buffer = await new Promise<ArrayBuffer | null | undefined>(resolve => {
      const timeout = setTimeout(stopDecodeWorker, 9000);
      finishDownload = buffer => {
        clearTimeout(timeout);
        resolve(buffer);
      };
      try {
        decodeWorker!.postMessage(url);
      } catch {
        stopDecodeWorker();
      }
    });
    if (buffer !== undefined) return buffer;
  }
  return downloadAnimalSpriteAtlas(url);
}

function atlasPath(recipe: SpriteRecipe, tier: number) {
  const folder = animalAtlasFolder(recipe.module, recipe.factory, recipe.args.slice(1));
  return `${folder}/${tier}.rgba.gz`;
}

export function hasAnimalSpriteAtlas(recipe: SpriteRecipe, tier: number) {
  return import.meta.env.PROD && typeof document !== 'undefined' && typeof DecompressionStream !== 'undefined' &&
    tier >= 0 && tier <= ANIMAL_ATLAS_BOTTOM &&
    !!ANIMAL_SPRITE_POSES[`${recipe.module}:${recipe.factory}`]?.includes(String(recipe.args[0])) &&
    !unavailable.has(atlasPath(recipe, tier));
}

async function loadAtlas(path: string): Promise<Uint8Array | null> {
  try {
    const url = new URL(`sprites/${path}`, new URL(import.meta.env.BASE_URL, document.baseURI));
    // O hash do bundle muda junto com a arte e a ordem dos quadros.
    url.searchParams.set('v', new URL(import.meta.url).pathname.split('/').at(-1) ?? '');
    const buffer = await readAtlasBuffer(url.href);
    if (!buffer || buffer.byteLength <= ANIMAL_ATLAS_HEADER_BYTES) throw new Error('Empty sprite atlas');
    const bytes = new Uint8Array(buffer);
    decoded.set(path, bytes);
    decodedBytes += bytes.byteLength;
    for (const [key, old] of decoded) {
      if (decodedBytes <= MAX_ATLAS_BYTES) break;
      decoded.delete(key);
      decodedBytes -= old.byteLength;
    }
    return bytes;
  } catch {
    unavailable.add(path);
    return null;
  }
}

function pumpAtlasQueue() {
  if (loadingAtlas || loadTimer !== undefined || !loadQueue.length) return;
  const wait = nextLoadTime - performance.now();
  if (wait > 0) {
    loadTimer = setTimeout(() => {
      loadTimer = undefined;
      pumpAtlasQueue();
    }, wait);
    return;
  }

  const foreground = loadQueue.findIndex(job => !job.background);
  const [job] = loadQueue.splice(Math.max(0, foreground), 1);
  loadingAtlas = true;
  nextLoadTime = performance.now() + ATLAS_START_INTERVAL_MS;
  job.start();
}

function scheduleAtlas(path: string, background: boolean): Promise<Uint8Array | null> {
  return new Promise(resolve => {
    loadQueue.push({
      path,
      background,
      start: () => {
        void loadAtlas(path).then(bytes => {
          loadingAtlas = false;
          resolve(bytes);
          pumpAtlasQueue();
        });
      },
    });
    pumpAtlasQueue();
  });
}

export function readAnimalSpriteAtlas(recipe: SpriteRecipe, tier: number, direction: number, background = false): Promise<SpritePixels | null> {
  const path = atlasPath(recipe, tier);
  const cached = decoded.get(path);
  let source: Promise<Uint8Array | null>;
  if (cached) {
    decoded.delete(path);
    decoded.set(path, cached);
    source = Promise.resolve(cached);
  } else {
    const inFlight = pending.get(path);
    if (inFlight && !background) {
      const queued = loadQueue.find(job => job.path === path);
      if (queued) queued.background = false;
    }
    source = inFlight ?? scheduleAtlas(path, background).finally(() => pending.delete(path));
    pending.set(path, source);
  }
  return source.then(bytes => {
    if (!bytes) return null;
    const layout = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const poses = ANIMAL_SPRITE_POSES[`${recipe.module}:${recipe.factory}`];
    const poseIndex = poses.indexOf(String(recipe.args[0]));
    if (tier >= ANIMAL_ATLAS_TOP) {
      let offset = 0;
      for (let i = 0; i <= poseIndex && offset + ANIMAL_ATLAS_HEADER_BYTES <= bytes.length; i++) {
        const width = layout.getUint16(offset, true), height = layout.getUint16(offset + 2, true);
        const start = offset + ANIMAL_ATLAS_HEADER_BYTES;
        offset = start + width * height * 4;
        if (i === poseIndex && offset <= bytes.length) return { width, height, data: bytes.slice(start, offset) };
      }
      unavailable.add(path);
      return null;
    }
    const width = layout.getUint16(0, true), height = layout.getUint16(2, true);
    const directions = animalAtlasDirectionCount(tier, recipe.asymmetric);
    const size = width * height * 4;
    if (!size || bytes.length !== ANIMAL_ATLAS_HEADER_BYTES + size * poses.length * directions) {
      unavailable.add(path);
      return null;
    }
    const offset = ANIMAL_ATLAS_HEADER_BYTES + size * (poseIndex * directions + direction);
    return { width, height, data: bytes.slice(offset, offset + size) };
  });
}
