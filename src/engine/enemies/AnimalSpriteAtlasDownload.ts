/** Downloads either a gzip asset or a response that HTTP already decompressed. */
export async function downloadAnimalSpriteAtlas(url: string): Promise<ArrayBuffer> {
  const response = await fetch(url, { signal: AbortSignal.timeout(8000) });
  if (!response.ok || !response.body) throw new Error(`Sprite atlas HTTP ${response.status}`);
  const encodings = response.headers.get('content-encoding')?.toLowerCase().split(',');
  const alreadyDecoded = encodings?.some(encoding => encoding.trim() === 'gzip');
  const stream = alreadyDecoded ? response.body : response.body.pipeThrough(new DecompressionStream('gzip'));
  return new Response(stream).arrayBuffer();
}
