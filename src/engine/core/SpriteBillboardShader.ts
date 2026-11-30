import { ACTOR_SAMPLES_PER_CELL } from './PixelActorLayer';

export const SPRITE_VERTEX = /* glsl */ `
varying vec2 vUv;

void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

// Close to the reference distance, place every head texel on its own grid cell.
export const SPRITE_FACE_VERTEX = /* glsl */ `
uniform sampler2D uMap;
uniform vec2 uSpriteViewport;
varying vec2 vUv;

void main() {
  vUv = uv;
  mat4 clipFromLocal = projectionMatrix * modelViewMatrix;
  gl_Position = clipFromLocal * vec4(position, 1.0);
  if (uSpriteViewport.x == 0.0) return;
  vec4 center = clipFromLocal[3];
  if (center.w <= 0.0) return;
  vec2 toScreen = uSpriteViewport * (0.5 / center.w);
  vec2 axisX = clipFromLocal[0].xy * toScreen;
  vec2 axisY = clipFromLocal[1].xy * toScreen;
  if (axisY.y <= 0.0) return;

  float cell = ${ACTOR_SAMPLES_PER_CELL}.0;
  vec2 nativeSize = vec2(textureSize(uMap, 0)) * cell;
  vec2 scale = vec2(length(axisX), length(axisY)) / nativeSize;
  vec2 fit = smoothstep(vec2(0.67), vec2(0.87), scale)
           * (1.0 - smoothstep(vec2(1.18), vec2(1.44), scale));
  float roll = max(abs(axisX.y), abs(axisY.x)) / max(0.001, max(length(axisX), length(axisY)));
  float alignment = min(fit.x, fit.y) * (1.0 - smoothstep(0.002, 0.12, roll));
  if (alignment <= 0.0) return;

  // Keep the bottom anchored at the collar as the projection transitions to the grid.
  vec2 screenCenter = (center.xy / center.w * 0.5 + 0.5) * uSpriteViewport;
  vec2 original = screenCenter + axisX * position.x + axisY * position.y;
  vec2 origin = floor((screenCenter - 0.5 * axisY - vec2(nativeSize.x * 0.5, 0.0)) / cell + 0.5) * cell;
  vec2 raster = origin + nativeSize * vec2(axisX.x < 0.0 ? 1.0 - uv.x : uv.x, uv.y);
  vec2 screen = mix(original, raster, alignment);
  gl_Position.xy = (screen / uSpriteViewport * 2.0 - 1.0) * gl_Position.w;
}
`;

export const SPRITE_SAMPLING = /* glsl */ `
uniform sampler2D uMap;
varying vec2 vUv;

vec4 sampleSpriteCoverage(vec2 uv) {
  vec2 inside = step(vec2(0.0), uv) * step(uv, vec2(1.0));
  vec4 texel = texture2D(uMap, uv);
  texel.a *= inside.x * inside.y;
  return texel;
}

vec3 sampleSprite() {
  vec2 dx = dFdx(vUv);
  vec2 dy = dFdy(vUv);
  vec2 size = vec2(textureSize(uMap, 0));
  vec4 center = texture2D(uMap, vUv);
  float footprint = max(length(dx * size), length(dy * size));
  if (footprint <= 1.0) {
    if (center.a < 0.5) discard;
    return center.rgb;
  }

  // Keep the original contour color where a screen pixel straddles the silhouette.
  // Inside the sprite, preserve the nearest source color.
  vec3 darkest = center.rgb;
  float covered = step(0.5, center.a);
  float darkestShade = covered > 0.0 ? dot(center.rgb, vec3(0.2126, 0.7152, 0.0722)) : 2.0;
  for (int y = -1; y <= 1; y++) {
    for (int x = -1; x <= 1; x++) {
      if (x == 0 && y == 0) continue;
      vec4 tap = sampleSpriteCoverage(vUv + 0.38 * (float(x) * dx + float(y) * dy));
      if (tap.a < 0.5) continue;
      covered += 1.0;
      float shade = dot(tap.rgb, vec3(0.2126, 0.7152, 0.0722));
      if (shade < darkestShade) {
        darkest = tap.rgb;
        darkestShade = shade;
      }
    }
  }
  bool hasDarkOutline = darkestShade < 0.015;
  float minCover = hasDarkOutline ? 2.0 : 3.0;
  if (covered < minCover) discard;
  if (covered < 9.0) return darkest;
  return center.a >= 0.5 ? center.rgb : darkest;
}
`;

export const SPRITE_FLASH_FRAGMENT = /* glsl */ `
${SPRITE_SAMPLING}
uniform vec3 uFlashColor;
uniform float uFlashAmount;

void main() {
  vec3 color = sampleSprite();
  if (uFlashAmount > 0.001) {
    color = mix(color, uFlashColor * 1.4, uFlashAmount * 0.72);
  }
  gl_FragColor = vec4(color, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;
