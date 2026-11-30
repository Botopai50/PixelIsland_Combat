import * as THREE from 'three';
import { HERO_PPU } from '../engine/character/HeroBillboardSprites';
import { ACTOR_SAMPLES_PER_CELL, PIXEL_ACTOR_LAYER } from '../engine/core/PixelActorLayer';
import { defaultTuning } from '../engine/core/Tuning';

const reference = defaultTuning();
const referencePixelsPerTexel = 1 / (2 * reference.camDistance * Math.tan(THREE.MathUtils.degToRad(reference.fov) / 2) * HERO_PPU);

/**
 * Tamanho da célula da grade em pixels de tela. Fica fracionário de propósito:
 * arredondar fazia 1 texel do herói virar 1,09 célula (ex.: 3,28 px -> 3 px),
 * o que gerava reamostragem e distorção. Assim, na câmera padrão, 1 texel = 1 célula exata.
 */
export function actorPixelSize(bufferHeight: number) {
  return Math.max(1, bufferHeight * referencePixelsPerTexel);
}

const QUAD_VERTEX = 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }';
const COMPOSITE_FRAGMENT = /* glsl */ `
  uniform sampler2D uColor;
  uniform sampler2D uDepth;
  uniform vec2 uSize;
  uniform float uCell;

  float luma(vec3 c) {
    return dot(c, vec3(0.2126, 0.7152, 0.0722));
  }

  vec4 fetchColor(vec2 cell) {
    if (cell.x < 0.0 || cell.y < 0.0 || cell.x >= uSize.x || cell.y >= uSize.y) return vec4(0.0);
    return texture2D(uColor, (cell + 0.5) / uSize);
  }

  float fetchDepth(vec2 cell) {
    if (cell.x < 0.0 || cell.y < 0.0 || cell.x >= uSize.x || cell.y >= uSize.y) return 1.0;
    return texture2D(uDepth, (cell + 0.5) / uSize).r;
  }

  bool isOpaque(vec4 p) { return p.a > 0.5; }
  // uColor está em espaço linear (colorspace_fragment roda só no final): 0.015 linear ≈ 0.14 sRGB (#24).
  bool isOutline(vec4 p) { return p.a > 0.5 && luma(p.rgb) < 0.015; }

  void main() {
    vec2 cell = floor(gl_FragCoord.xy / uCell);
    vec4 C = fetchColor(cell);

    vec4 N  = fetchColor(cell + vec2( 0.0,  1.0));
    vec4 S  = fetchColor(cell + vec2( 0.0, -1.0));
    vec4 E  = fetchColor(cell + vec2( 1.0,  0.0));
    vec4 W  = fetchColor(cell + vec2(-1.0,  0.0));
    vec4 NE = fetchColor(cell + vec2( 1.0,  1.0));
    vec4 NW = fetchColor(cell + vec2(-1.0,  1.0));
    vec4 SE = fetchColor(cell + vec2( 1.0, -1.0));
    vec4 SW = fetchColor(cell + vec2(-1.0, -1.0));

    bool oC  = isOpaque(C);
    bool oN  = isOpaque(N),  oS  = isOpaque(S),  oE  = isOpaque(E),  oW  = isOpaque(W);
    bool oNE = isOpaque(NE), oNW = isOpaque(NW), oSE = isOpaque(SE), oSW = isOpaque(SW);

    const vec3 FALLBACK_OUTLINE = vec3(0.005, 0.004, 0.005); // linear -> ~#151215 sRGB

    if (!oC) discard;

    bool kC = isOutline(C);
    bool kN = isOutline(N), kS = isOutline(S), kE = isOutline(E), kW = isOutline(W);
    bool kNE = isOutline(NE), kNW = isOutline(NW), kSE = isOutline(SE), kSW = isOutline(SW);

    // 1. Regra de Pixel Art — Remoção de "Doubles" externos (cantos em L de 2px em diagonais).
    // Só descarta C quando C e os dois vizinhos ortogonais JÁ são contorno preto,
    // garantindo que nunca expõe pixel interno sem contorno.
    bool outerDouble = kC && (
      (kN && kE && !oS && !oW && oNE) ||
      (kN && kW && !oS && !oE && oNW) ||
      (kS && kE && !oN && !oW && oSE) ||
      (kS && kW && !oN && !oE && oSW)
    );
    if (outerDouble) discard;

    // 2. Regra de Pixel Art — Remoção de "Jaggies" (pixel solto de 1px protuberante sobre contorno reto).
    bool jaggyN = kS && !oN && !oE && !oW && kSE && kSW;
    bool jaggyS = kN && !oS && !oE && !oW && kNE && kNW;
    bool jaggyE = kW && !oE && !oN && !oS && kNW && kSW;
    bool jaggyW = kE && !oW && !oN && !oS && kNE && kSE;
    if (jaggyN || jaggyS || jaggyE || jaggyW) discard;

    vec3 outColor = C.rgb;

    // 3. Regra de Pixel Art — Contorno estritamente de 1px (remove doubles internos E contorno de 2px).
    // Só atua em pixels escuros estritamente internos à silhueta (oN && oS && oE && oW),
    // e apenas quando o vizinho externo já encosta no fundo vazio (preserva olhos, cintos e listras internas).
    if (kC && oN && oS && oE && oW) {
      bool oNN = isOpaque(fetchColor(cell + vec2( 0.0,  2.0)));
      bool oSS = isOpaque(fetchColor(cell + vec2( 0.0, -2.0)));
      bool oEE = isOpaque(fetchColor(cell + vec2( 2.0,  0.0)));
      bool oWW = isOpaque(fetchColor(cell + vec2(-2.0,  0.0)));
      if (kN && kE && !kS && !kW && !oNE) outColor = S.rgb;
      else if (kN && kW && !kS && !kE && !oNW) outColor = S.rgb;
      else if (kS && kE && !kN && !kW && !oSE) outColor = N.rgb;
      else if (kS && kW && !kN && !kE && !oSW) outColor = N.rgb;
      // Só afina contorno reto de 2px quando o vizinho externo está em uma borda plana (oNE && oNW etc.),
      // garantindo que ele nunca será descartado ao mesmo tempo por outerDouble/jaggy!
      else if (kN && !oNN && !kS && oNE && oNW) outColor = S.rgb;
      else if (kS && !oSS && !kN && oSE && oSW) outColor = N.rgb;
      else if (kE && !oEE && !kW && oNE && oSE) outColor = W.rgb;
      else if (kW && !oWW && !kE && oNW && oSW) outColor = E.rgb;
    } else if (!kC && (!oN || !oS || !oE || !oW)) {
      // 4. Continuidade garantida do contorno preto de 1px em toda a silhueta externa:
      // restaura com a cor exata do contorno vizinho (ou FALLBACK_OUTLINE se vários pixels sumiram seguidos).
      vec3 darkCol = FALLBACK_OUTLINE;
      float darkLuma = 10.0;
      if (kN) { float l = luma(N.rgb); if (l < darkLuma) { darkLuma = l; darkCol = N.rgb; } }
      if (kS) { float l = luma(S.rgb); if (l < darkLuma) { darkLuma = l; darkCol = S.rgb; } }
      if (kE) { float l = luma(E.rgb); if (l < darkLuma) { darkLuma = l; darkCol = E.rgb; } }
      if (kW) { float l = luma(W.rgb); if (l < darkLuma) { darkLuma = l; darkCol = W.rgb; } }
      if (kNE) { float l = luma(NE.rgb); if (l < darkLuma) { darkLuma = l; darkCol = NE.rgb; } }
      if (kNW) { float l = luma(NW.rgb); if (l < darkLuma) { darkLuma = l; darkCol = NW.rgb; } }
      if (kSE) { float l = luma(SE.rgb); if (l < darkLuma) { darkLuma = l; darkCol = SE.rgb; } }
      if (kSW) { float l = luma(SW.rgb); if (l < darkLuma) { darkLuma = l; darkCol = SW.rgb; } }
      outColor = darkCol;
    }

    gl_FragDepth = fetchDepth(cell);
    gl_FragColor = vec4(outColor, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

const RESOLVE_FRAGMENT = /* glsl */ `
  uniform sampler2D uColor;
  uniform sampler2D uDepth;
  uniform vec2 uSize;
  uniform float uCell;
  uniform mat4 projectionMatrix;
  #ifdef SOLID_ACTORS
    uniform sampler2D uPrevious;
    uniform bool uHasPrevious;
  #endif

  bool sameColor(vec3 a, vec3 b) {
    return all(lessThanEqual(abs(a - b), vec3(0.0001)));
  }

  bool sameOpaqueSample(vec4 a, vec4 b) {
    return a.a == 1.0 && b.a == 1.0 && sameColor(a.rgb, b.rgb);
  }

  void consider(vec4 sampleColor, vec2 uv, vec3 average, vec4 previous, bool edge,
                inout float bestError, inout vec3 chosenColor, inout vec2 chosenUv) {
    if (sampleColor.a == 0.0) return;
    vec3 color = sampleColor.rgb / sampleColor.a;
    vec3 delta = color - average;
    float error = dot(delta, delta);
    // Células de borda: o contorno (mais escuro) vence a média, senão pedaços dele somem de longe.
    if (edge) error = dot(color, vec3(0.299, 0.587, 0.114));
    // A cor anterior precisa estar entre as amostras deste quadro.
    else if (previous.a > 0.0 && sameColor(color, previous.rgb)) error = -1.0;
    if (error + 0.000001 < bestError) {
      bestError = error;
      chosenColor = color;
      chosenUv = uv;
    }
  }

  void main() {
    vec2 cell = floor(gl_FragCoord.xy / uCell);
    vec2 step = 0.5 / uSize;
    vec2 a = (cell + 0.25) / uSize;
    vec2 b = a + vec2(step.x, 0.0);
    vec2 c = a + vec2(0.0, step.y);
    vec2 d = a + step;
    vec4 ca = texture2D(uColor, a);
    vec4 cb = texture2D(uColor, b);
    vec4 cc = texture2D(uColor, c);
    vec4 cd = texture2D(uColor, d);
    vec4 total = ca + cb + cc + cd;
    vec4 previous = vec4(0.0);
    #ifdef SOLID_ACTORS
      if (total.a < 1.0) discard;
      // Só seres distantes (além de ~1,5x a câmera padrão) preservam contorno fino;
      // de perto a grade já coincide com os texels e o herói não pode ser alterado.
      float nearest = 1.0;
      if (ca.a > 0.0) nearest = min(nearest, texture2D(uDepth, a).r);
      if (cb.a > 0.0) nearest = min(nearest, texture2D(uDepth, b).r);
      if (cc.a > 0.0) nearest = min(nearest, texture2D(uDepth, c).r);
      if (cd.a > 0.0) nearest = min(nearest, texture2D(uDepth, d).r);
      float dist = projectionMatrix[3][2] / (nearest * 2.0 - 1.0 + projectionMatrix[2][2]);
      bool distant = dist > 6.5;
      if (total.a < 2.0 && !distant) discard;
      if (total.a < 2.0) {
        // Uma única amostra só sobrevive se for escura (contorno fino à distância).
        vec4 only = ca.a > 0.0 ? ca : (cb.a > 0.0 ? cb : (cc.a > 0.0 ? cc : cd));
        if (dot(only.rgb / only.a, vec3(0.2126, 0.7152, 0.0722)) > 0.08) discard;
      }
      if (uHasPrevious) previous = texture2D(uPrevious, (cell + 0.5) / uSize);
      // Três amostras iguais já indicam que o detalhe avançou para a célula.
      if (previous.a > 0.0 && total.a >= 3.0) {
        bool ab = sameOpaqueSample(ca, cb);
        bool ac = sameOpaqueSample(ca, cc);
        bool ad = sameOpaqueSample(ca, cd);
        bool bcd = sameOpaqueSample(cb, cc) && sameOpaqueSample(cb, cd);
        if ((ab && (ac || ad)) || (ac && ad) || bcd) previous.a = 0.0;
      }
    #else
      if (total.a == 0.0) discard;
    #endif
    bool edge = false;
    #ifdef SOLID_ACTORS
      // Só em seres distantes (> 6.5m) prioriza o contorno no 2×2; de perto evita engrossar para 2px.
      edge = distant && total.a < 3.5;
    #endif
    vec3 average = total.rgb / total.a;
    vec3 chosenColor = vec3(0.0);
    vec2 chosenUv = a;
    float bestError = 1e20;
    consider(ca, a, average, previous, edge, bestError, chosenColor, chosenUv);
    consider(cb, b, average, previous, edge, bestError, chosenColor, chosenUv);
    consider(cc, c, average, previous, edge, bestError, chosenColor, chosenUv);
    consider(cd, d, average, previous, edge, bestError, chosenColor, chosenUv);
    #ifdef SOLID_ACTORS
      gl_FragDepth = texture2D(uDepth, chosenUv).r;
      gl_FragColor = vec4(chosenColor, 1.0);
    #else
      gl_FragColor = vec4(chosenColor, total.a * 0.25);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    #endif
  }
`;

export class PixelActorRenderer {
  readonly camera = new THREE.PerspectiveCamera();
  readonly size = new THREE.Vector2();
  readonly sampleSize = new THREE.Vector2();
  private readonly buffer = new THREE.Vector2();
  private readonly gridProjection = new THREE.Matrix4();
  private readonly target: THREE.WebGLRenderTarget;
  private readonly cell = { value: 1 };
  private readonly history: [THREE.WebGLRenderTarget, THREE.WebGLRenderTarget];
  private readonly resolveScene = new THREE.Scene();
  private readonly resolveMaterial: THREE.ShaderMaterial;
  private readonly compositeMaterial: THREE.ShaderMaterial;
  private readonly composite: THREE.Mesh;
  private readonly viewmodelComposite = new THREE.Scene();
  private historyIndex = 0;
  private hasHistory = false;

  constructor(private readonly renderer: THREE.WebGLRenderer, scene: THREE.Scene) {
    renderer.info.autoReset = false;
    const type = renderer.extensions.has('EXT_color_buffer_float') ? THREE.HalfFloatType : THREE.UnsignedByteType;
    const makeTarget = () => new THREE.WebGLRenderTarget(1, 1, {
      type,
      minFilter: THREE.NearestFilter,
      magFilter: THREE.NearestFilter,
      depthTexture: new THREE.DepthTexture(1, 1, THREE.UnsignedIntType),
    });
    this.target = makeTarget();
    this.history = [makeTarget(), makeTarget()];
    const geometry = new THREE.PlaneGeometry(2, 2);
    const addQuad = (destination: THREE.Scene, material: THREE.ShaderMaterial) => {
      const quad = new THREE.Mesh(geometry, material);
      quad.frustumCulled = false;
      quad.renderOrder = -Infinity;
      destination.add(quad);
      return quad;
    };
    const source = {
      uColor: { value: this.target.texture },
      uDepth: { value: this.target.depthTexture },
      uSize: { value: this.size },
      uCell: this.cell,
    };
    this.resolveMaterial = new THREE.ShaderMaterial({
      uniforms: {
        ...source,
        uCell: { value: 1 },
        uPrevious: { value: this.history[0].texture },
        uHasPrevious: { value: false },
      },
      defines: { SOLID_ACTORS: 1 },
      vertexShader: QUAD_VERTEX,
      fragmentShader: RESOLVE_FRAGMENT,
      toneMapped: false,
    });
    addQuad(this.resolveScene, this.resolveMaterial);
    this.compositeMaterial = new THREE.ShaderMaterial({
      uniforms: {
        uColor: { value: this.history[0].texture },
        uDepth: { value: this.history[0].depthTexture },
        uSize: { value: this.size },
        uCell: this.cell,
      },
      vertexShader: QUAD_VERTEX,
      fragmentShader: COMPOSITE_FRAGMENT,
    });
    this.composite = addQuad(scene, this.compositeMaterial);
    this.composite.visible = false;
    scene.traverse(object => {
      if ((object as THREE.Light).isLight) object.layers.enable(PIXEL_ACTOR_LAYER);
    });

    addQuad(this.viewmodelComposite, new THREE.ShaderMaterial({
      uniforms: source,
      vertexShader: QUAD_VERTEX,
      fragmentShader: RESOLVE_FRAGMENT,
      transparent: true,
      depthTest: false,
      depthWrite: false,
    }));
  }

  prepare(camera: THREE.PerspectiveCamera, enabled: boolean) {
    this.composite.visible = enabled;
    if (!enabled) {
      camera.layers.enable(PIXEL_ACTOR_LAYER);
      this.hasHistory = false;
      return;
    }
    camera.layers.disable(PIXEL_ACTOR_LAYER);
    this.renderer.getDrawingBufferSize(this.buffer);
    const cell = actorPixelSize(this.buffer.y);
    const width = Math.max(1, Math.ceil(this.buffer.x / cell));
    const height = Math.max(1, Math.ceil(this.buffer.y / cell));
    if (this.size.x !== width || this.size.y !== height) {
      for (const target of this.history) target.setSize(width, height);
      this.hasHistory = false;
    }
    this.cell.value = cell;
    this.size.set(width, height);
    this.sampleSize.copy(this.size).multiplyScalar(ACTOR_SAMPLES_PER_CELL);
    this.target.setSize(this.sampleSize.x, this.sampleSize.y);

    // A última célula pode ficar parcialmente fora da tela sem mudar o tamanho de nenhuma outra.
    const x = this.buffer.x / (width * cell);
    const y = this.buffer.y / (height * cell);
    this.gridProjection.set(x, 0, 0, x - 1, 0, y, 0, y - 1, 0, 0, 1, 0, 0, 0, 0, 1);
    this.camera.copy(camera, false);
    this.camera.projectionMatrix.premultiply(this.gridProjection);
    this.camera.projectionMatrixInverse.copy(this.camera.projectionMatrix).invert();
  }

  render(scene: THREE.Scene, camera: THREE.PerspectiveCamera, viewmodel?: THREE.Scene) {
    const renderer = this.renderer;
    renderer.info.reset();
    this.camera.layers.set(PIXEL_ACTOR_LAYER);
    this.renderActors(scene);
    this.resolveActors(camera);
    // O passe dos seres já calculou as matrizes da cena para este quadro.
    const updateMatrices = scene.matrixWorldAutoUpdate;
    scene.matrixWorldAutoUpdate = false;
    try {
      // O quad escreve a profundidade dos seres antes de desenhar o cenário.
      renderer.render(scene, camera);
    } finally {
      scene.matrixWorldAutoUpdate = updateMatrices;
    }
    if (viewmodel) {
      this.camera.layers.mask = camera.layers.mask;
      this.renderActors(viewmodel);
      const autoClear = renderer.autoClear;
      renderer.autoClear = false;
      try {
        renderer.render(this.viewmodelComposite, camera);
      } finally {
        renderer.autoClear = autoClear;
      }
    }
  }

  private resolveActors(camera: THREE.Camera) {
    const renderer = this.renderer;
    const clearAlpha = renderer.getClearAlpha();
    const previous = this.history[this.historyIndex];
    this.historyIndex = 1 - this.historyIndex;
    const current = this.history[this.historyIndex];
    this.resolveMaterial.uniforms.uPrevious.value = previous.texture;
    this.resolveMaterial.uniforms.uHasPrevious.value = this.hasHistory;
    renderer.setClearAlpha(0);
    renderer.setRenderTarget(current);
    try {
      renderer.render(this.resolveScene, camera);
    } finally {
      renderer.setRenderTarget(null);
      renderer.setClearAlpha(clearAlpha);
    }
    this.hasHistory = true;
    this.compositeMaterial.uniforms.uColor.value = current.texture;
    this.compositeMaterial.uniforms.uDepth.value = current.depthTexture;
  }

  private renderActors(scene: THREE.Scene) {
    const renderer = this.renderer;
    const background = scene.background;
    const clearAlpha = renderer.getClearAlpha();
    const updateShadows = renderer.shadowMap.autoUpdate;
    scene.background = null;
    renderer.setClearAlpha(0);
    renderer.shadowMap.autoUpdate = false;
    renderer.setRenderTarget(this.target);
    try {
      renderer.render(scene, this.camera);
    } finally {
      renderer.setRenderTarget(null);
      renderer.shadowMap.autoUpdate = updateShadows;
      renderer.setClearAlpha(clearAlpha);
      scene.background = background;
    }
  }
}
