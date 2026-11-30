import { downloadAnimalSpriteAtlas } from './AnimalSpriteAtlasDownload';

self.onmessage = async ({ data: url }: MessageEvent<string>) => {
  try {
    const buffer = await downloadAnimalSpriteAtlas(url);
    self.postMessage({ buffer }, { transfer: [buffer] });
  } catch {
    self.postMessage({ buffer: null });
  }
};
